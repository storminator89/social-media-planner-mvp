import {channelIconName,createActionIcon} from './takt-icons.js';
import {socialTextLimits} from './social-text.js';
import {readBatchBoards} from './queue-batch-pinterest.js';

const modes = {
  draft: 'Legt einen Entwurf im Planer an.',
  plan: 'Reserviert einen redaktionellen Termin ohne Versand.',
  schedule: 'Startet den Versand zum Termin. Plane 1 Minute bis 30 Tage im Voraus.',
  publish: 'Startet den Versand beim nächsten Scheduler-Lauf.'
};
const social = ['linkedin','threads','pinterest'];
const planning = ['bluesky','mastodon','reddit','tiktok','x','youtube'];
const providers = ['facebook','instagram',...social,...planning];
const needsVideo = id => id === 'tiktok' || id === 'youtube';
const sends = mode => mode === 'publish' || mode === 'schedule';
const minute = 60_000;

// Only decimal board IDs may enter the fixed shell example. Never coerce them to numbers.
export function automationExample(mode,selected,now,boardId) {
  if (typeof mode !== 'string' || !Object.hasOwn(modes, mode) || !Array.isArray(selected) || !selected.length ||
      !Number.isSafeInteger(now) || now < 0 || now > 8.64e15 - 121 * minute) return null;
  const targets = providers.filter(id => selected.includes(id));
  const sending = sends(mode);
  if (targets.length !== selected.length || sending && targets.some(id => planning.includes(id))) return null;
  const video = targets.some(needsVideo);
  const pin = targets.includes('pinterest');
  const sendPin = sending && pin;
  if (sendPin && (typeof boardId !== 'string' || !/^[1-9][0-9]{0,31}$/.test(boardId))) return null;
  const channels = targets.map(id => {
    if (needsVideo(id)) return {id,mediaIds:['uploaded-video-id']};
    if (id !== 'instagram' && id !== 'pinterest') return {id};
    return {id,mediaIds:['uploaded-media-id'],...(id === 'pinterest' && sendPin ? {boardId} : {})};
  });
  const title = pin || video || targets.includes('reddit');
  const post = {mode,...(title ? {title:'Im Studio'} : {}),text:'Ein Blick ins Studio.',channels};
  if (mode === 'plan' || mode === 'schedule') {
    post.scheduledAt = new Date((Math.ceil(now / minute) + 120) * minute).toISOString();
    post.timezone = 'Europe/Berlin';
  }
  const fields = Object.entries(post).map(([key,value]) => {
    const json = key === 'channels' && value.length > 1 ?
      '[\n      ' + value.map(channel=>JSON.stringify(channel)).join(',\n      ') + '\n    ]' : JSON.stringify(value);
    return '    ' + JSON.stringify(key) + ': ' + json;
  });
  const command = [
    'curl --include --fail-with-body "$TAKT_API_URL/api/v1/posts" \\',
    '  -H "Authorization: Bearer $TAKT_API_TOKEN" \\',
    '  -H "Content-Type: application/json" \\',
    '  -H "Idempotency-Key: studio-' + mode + '-' + targets.join('-') + (sendPin ? '-' + boardId : '') + '-' + now.toString(36) + '" \\',
    "  --data '{\n" + fields.join(',\n') + "\n  }'"
  ].join('\n');
  const hints = [modes[mode]];
  if (sending && targets.includes('linkedin')) hints.push('LinkedIn · nur Text bis ' + socialTextLimits.linkedin + ' Zeichen.');
  if (sending && targets.includes('threads')) hints.push('Threads · nur Text bis ' + socialTextLimits.threads + ' Zeichen. Emojis zählen mehrfach.');
  const image = pin || targets.includes('instagram');
  if (image && video) hints.push('Ersetze uploaded-media-id und uploaded-video-id durch die IDs der Uploads.');
  else if (video) hints.push('Ersetze uploaded-video-id durch die ID aus dem MP4-Upload.');
  else if (image) hints.push('Ersetze uploaded-media-id durch die ID aus dem JPG-Upload.');
  return {command,detail:hints.join(' '),sending};
}

// Keep manual input independent of the current Planner grant. Changing modes,
// reloading or a failed page invalidates only an ID obtained through the picker.
export function automationBoards({render,fetcher}) {
  let page,request,selected,boards=[],value='';
  function draw(status) {
    const label = selected?.name ?? (boards.length || page?.bookmark ? 'Öffentliche Pinnwände' : 'Keine öffentlichen Pinnwände');
    // A follow-up page rechecks the grant before a previous selection can be copied again.
    render({value:selected && request ? '' : value,boards,selectedId:selected?.id ?? '',loading:!!request,more:!!page?.bookmark,
      status:status ?? (page ? page.targetLabel+' · '+label : '')});
  }
  function clear() {
    request?.abort();
    if (selected) value = '';
    request = page = selected = null;
    boards = [];
  }
  function reset(manualValue) {
    clear();
    if (typeof manualValue === 'string') value = manualValue;
    draw();
  }
  async function load(more=false) {
    if (request || more && !page?.bookmark) return;
    if (!more) clear();
    request = new AbortController();
    const {signal} = request;
    draw('Pinnwände werden geladen …');
    try {
      const next = await readBatchBoards(page?.bookmark ?? null,{previousPage:page,signal,fetcher});
      if (signal.aborted) return;
      page = next;
      boards = [...boards,...page.boards];
    } catch {
      if (signal.aborted) return;
      clear();
      return draw('Pinnwände nicht verfügbar. ID manuell eingeben.');
    }
    request = null;
    draw();
  }
  function choose(id) {
    if (request || !page) return;
    selected = boards.find(board=>board.id===id);
    value = selected?.id ?? '';
    draw();
  }
  return {reset,load,choose};
}

function showCopyButton(button, icon, label) {
  button.replaceChildren(createActionIcon(icon));
  if (!button.classList.contains('icon-button')) button.append(label);
}

async function showWorkspace() {
  try {
    const response = await fetch('/api/automation/setup', {cache: 'no-store', credentials: 'same-origin', redirect: 'error'});
    if (!response.ok) return;
    const {ownerId, siteOrigin} = await response.json();
    if (typeof ownerId !== 'string' || !ownerId.trim() || ownerId.length > 256 ||
        typeof siteOrigin !== 'string' || new URL(siteOrigin).origin !== siteOrigin) return;
    document.querySelector('#api-owner-id').textContent = ownerId;
    document.querySelector('#api-site-origin').textContent = siteOrigin;
    document.querySelector('#api-workspace').hidden = false;
  } catch {
    // The examples also work when setup data is unavailable.
  }
}

function wireCopyButtons() {
  const copyStatus = document.querySelector('#api-copy-status');
  for (const button of document.querySelectorAll('[data-copy]')) {
    const source = document.getElementById(button.dataset.copy);
    let reset;
    showCopyButton(button, 'copy', 'Kopieren');
    button.hidden = false;
    button.addEventListener('click', async () => {
      clearTimeout(reset);
      try {
        await navigator.clipboard.writeText(source.textContent);
        copyStatus.textContent = 'Kopiert.';
        showCopyButton(button, 'check', 'Kopiert');
      } catch {
        const range = document.createRange();
        range.selectNodeContents(source);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        copyStatus.textContent = 'Text markiert. Du kannst ihn jetzt kopieren.';
        showCopyButton(button, 'file', 'Markiert');
      }
      reset = setTimeout(() => showCopyButton(button, 'copy', 'Kopieren'), 1800);
    });
  }
}

function setupExamples() {
  const modePicker = document.querySelector('#api-modes');
  const targetPicker = document.querySelector('#api-targets');
  const extraTargets = document.querySelector('#api-more-targets');
  const extraCount = document.querySelector('#api-more-count');
  const targets = [...targetPicker.querySelectorAll('[data-channel]')];
  const postCode = document.querySelector('#api-post-code');
  const copyPost = document.querySelector('[data-copy="api-post-code"]');
  const board = document.querySelector('#api-board-id');
  const detail = document.querySelector('#api-mode-detail');
  const socialSetup = document.querySelector('#api-social-setup');
  const choose = document.querySelector('#api-choose-board');
  const select = document.querySelector('#api-board-select');
  const more = document.querySelector('#api-board-more');
  const status = document.querySelector('#api-board-status');
  // Keep the key and request body stable when changing and restoring an example.
  const now = Date.now();

  function update() {
    const mode = modePicker.querySelector(':checked')?.value;
    const active = targets.filter(button => button.getAttribute('aria-pressed') === 'true');
    const selected = active.map(button => button.dataset.channel);
    const extra = active.filter(button => planning.includes(button.dataset.channel));
    const blocked = sends(mode) && extra.length > 0;
    extraCount.textContent = extra.length ? extra.length+' gewählt' : '';
    extraTargets.classList.toggle('api-blocked',blocked);
    if (blocked) extraTargets.open = true;
    const pin = selected.includes('pinterest');
    const needsBoard = pin && sends(mode) && !blocked;
    const example = automationExample(mode,selected,now,board.value);
    document.querySelector('#api-pin').hidden = board.disabled = !needsBoard;
    board.setAttribute('aria-invalid',String(needsBoard && !!board.value && !example));
    postCode.textContent = example?.command ?? '';
    postCode.parentElement.hidden = !example;
    copyPost.disabled = !example;
    showCopyButton(copyPost,'copy','Kopieren');
    const missing = needsBoard ? (board.value ? '1 bis 32 Ziffern ohne führende Null.' : 'Wähle eine öffentliche Pinnwand oder gib ihre ID ein.') :
      'Wähle mindestens einen Kanal.';
    const message = blocked ? extra.map(button=>button.textContent).join(', ') +
      ' · Nur Entwurf und Kalender. Für den Versand abwählen.' : example?.detail ?? missing;
    detail.classList.toggle('api-blocked',blocked);
    // Avoid announcing the same limits for every digit entered.
    if (detail.textContent !== message) detail.textContent = message;
    document.querySelector('#api-media').hidden = blocked || !pin && !selected.includes('instagram');
    document.querySelector('#api-video').hidden = blocked || !selected.some(needsVideo);
    document.querySelector('#api-pin-limits').hidden = !needsBoard;
    document.querySelector('#api-send-setup').hidden = blocked || !selected.length || !sends(mode);
    document.querySelector('#api-meta-setup').hidden = !selected.includes('facebook') && !selected.includes('instagram');
    const names = active.filter(button => social.includes(button.dataset.channel)).map(button => button.textContent);
    socialSetup.hidden = !names.length;
    socialSetup.querySelector('dt').textContent = names.join(' · ');
    document.querySelector('#api-pinterest-automation').hidden = !pin;
    for (const id of ['instagram',...social]) {
      document.querySelector('#api-' + id + '-setup').hidden = !selected.includes(id);
    }
  }

  const picker = automationBoards({render({value,boards,selectedId,loading,more:hasMore,status:message}) {
    if (board.value !== value) board.value = value;
    choose.disabled = select.disabled = more.disabled = loading;
    choose.querySelector('span').textContent = boards.length || hasMore ? 'Neu laden' : 'Pinnwand wählen';
    select.hidden = !boards.length;
    more.hidden = !hasMore;
    status.hidden = !message;
    status.textContent = message;
    if (select.options.length !== boards.length+1) {
      const counts = new Map();
      for (const {name} of boards) counts.set(name,(counts.get(name)??0)+1);
      select.options.length = 1;
      for (const {id,name} of boards) select.add(new Option(counts.get(name)>1 ? name+' · '+id : name,id));
    }
    select.value = selectedId;
    update();
  }});
  choose.addEventListener('click',()=>{if (!board.disabled) void picker.load();});
  more.addEventListener('click',()=>{if (!board.disabled) void picker.load(true);});
  select.addEventListener('change',()=>picker.choose(select.value));
  for (const button of targets) {
    button.prepend(createActionIcon(channelIconName(button.dataset.channel)));
    button.addEventListener('click', () => {
      button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed') !== 'true'));
      if (button.dataset.channel === 'pinterest' || planning.includes(button.dataset.channel)) picker.reset();
      else update();
    });
  }
  for (const summary of document.querySelectorAll('#api-more-targets summary, #api-video summary, #api-media summary, #api-send-setup summary, #api-pin-boards summary')) {
    const chevron = createActionIcon('chevron-down');
    chevron.classList.add('api-chevron');
    summary.append(chevron);
  }
  board.addEventListener('input',()=>picker.reset(board.value));
  modePicker.addEventListener('change',()=>picker.reset());
  window.addEventListener('pagehide',()=>picker.reset());
  modePicker.hidden = targetPicker.hidden = false;
  update();
}

if (typeof document !== 'undefined') {
  wireCopyButtons();
  setupExamples();
  void showWorkspace();
}
