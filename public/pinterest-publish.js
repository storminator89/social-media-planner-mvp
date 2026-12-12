import {linkBackToPost} from './queue-return.js';
import {createSocialSchedule,readScheduleIssue,showSocialTime} from './social-schedule.js';
import {boundedMastodonRequest as boundedRequest} from './mastodon-request.js';
import {createActionIcon} from './takt-icons.js';
import {createPlannerClient} from './data-client/client.mjs';
import {PINTEREST_MAX_IMAGE_BYTES,pinterestImageType as mediaType} from './data-client/planner-targets.mjs';
import {validSocialURL} from './social-text.js';

const messages = {
  SOCIAL_DISABLED:'Verbinde Pinterest mit Versandfreigabe.',
  SOCIAL_SOURCE_CHANGED:'Der Beitrag hat sich geändert. Öffne ihn erneut in der Queue.',
  SOCIAL_TEXT_INVALID:'Prüfe die Beschreibung im Planer.',
  SOCIAL_REVIEW_EXPIRED:'Die Vorschau ist abgelaufen. Prüfe den Pin erneut.',
  SOCIAL_DUPLICATE:'Bereits freigegeben. Prüfe den Versandverlauf in der Queue.',
  SOCIAL_SCHEDULE_UNAVAILABLE:'Dieser Termin ist nicht mehr verfügbar.',
  SOCIAL_REVIEW_MISSING:'Der Beleg ist nicht verfügbar.',
  SOCIAL_REVIEW_LIMIT:'Zu viele offene Vorschauen. Versuche es in fünf Minuten erneut.',
  SOCIAL_UNAVAILABLE:'Pinterest ist gerade nicht erreichbar.',
  PIN_ACCOUNT_CHANGED:'Pinterest-Konto geändert. Prüfe die Pinnwand erneut.',
  PIN_BOARD_INVALID:'Wähle eine eigene öffentliche Pinnwand.',
  PIN_MEDIA_INVALID:'Wähle ein gespeichertes JPG- oder PNG-Bild bis 2 MB.',
  PIN_FIELDS_INVALID:'Prüfe die Zeichenlimits und den Ziellink.'
};
const outcomes = {
  scheduled:['Versand geplant','calendar','normal'],
  published:['Veröffentlicht','circle-check','success'],
  rejected:['Versand abgelehnt','alert','error'],
  blocked:['Versand blockiert','lock','error'],
  cancelled:['Termin gestoppt','stop','normal'],
  expired:['Termin abgelaufen','clock','error'],
  unconfirmed:['Ausgang offen','clock','pending']
};
const limits = {title:100,description:800,alt:500};
const matches = (value,pattern) => typeof value === 'string' && pattern.test(value);
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const receiptPattern = /^[A-Za-z0-9_-]{43}$/;
const boardPattern = /^[1-9]\d{0,31}$/;
const bookmarkPattern = /^[\x21-\x7e]{1,2048}$/;
const label = (value,max = 255) => typeof value === 'string' && !!value.trim() && Array.from(value).length <= max &&
  !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(value);
const instant = value => matches(value,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const invalid = () => Error('SOCIAL_UNAVAILABLE');
const text = (value,max) => typeof value === 'string' && value.length <= max*2 &&
  !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(value) && Array.from(value).length <= max;
export {text as validPinField,checkSlot as checkPinSlot};

export function pinErrorMessage(code) {
  return typeof code === 'string' && Object.hasOwn(messages,code) ? messages[code] : messages.SOCIAL_UNAVAILABLE;
}

export function readPinRoute(search,hash) {
  if (search || typeof hash !== 'string') return null;
  if (!hash) return {};
  const receipt = /^#receipt=([A-Za-z0-9_-]{43})$/.exec(hash)?.[1];
  if (receipt) return {receipt};
  const fields = new URLSearchParams(hash.slice(1));
  const postId = fields.get('planner'), channelId = fields.get('channel'), version = fields.get('revision');
  if (hash[0] !== '#' || fields.size !== 3 || !matches(postId,idPattern) || !matches(channelId,idPattern) ||
      !matches(version,/^(?:0|[1-9]\d*)$/) || !Number.isSafeInteger(Number(version))) return null;
  return {source:{postId,channelId,revision:Number(version)}};
}

export function readPinImage(value) {
  const {id,name,alt,type,size} = value ?? {};
  return matches(id,idPattern) && typeof name === 'string' && name.length <= 255 && text(alt,2000) &&
    mediaType(type) && Number.isSafeInteger(size) && size > 0 && size <= PINTEREST_MAX_IMAGE_BYTES ? {id,name,alt,type,size} : null;
}

export function readBoards(data) {
  const {boards,bookmark} = data ?? {};
  if (!Array.isArray(boards) || boards.length > 20 || bookmark !== null && !matches(bookmark,bookmarkPattern)) throw invalid();
  const ids = new Set();
  return {boards:boards.map(board => {
    const {id,name} = board ?? {};
    if (!matches(id,boardPattern) || !label(name,200) || name.trim() !== name || ids.has(id)) throw invalid();
    ids.add(id);
    return {id,name};
  }),bookmark};
}

// Never infer a destination from a filtered list or a partial first page.
export function solePinBoard({boards,bookmark}) {
  return boards.length === 1 && bookmark === null ? boards[0] : null;
}

export function validPinLink(link) {
  if (link === null) return true;
  if (!text(link,2048) || !/^https:\/\/[^/\\?#\s@]+(?:[/?#]|$)/i.test(link) || /[\s\\]/u.test(link)) return false;
  try {
    const url = new URL(link);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

function checkSlot(scheduledAt,timezone) {
  if (scheduledAt === null && timezone === null) return;
  if (!instant(scheduledAt) || !label(timezone) || /^[+-]/.test(timezone)) throw invalid();
  try { new Intl.DateTimeFormat('de-DE',{timeZone:timezone}); } catch { throw invalid(); }
}

export function readPinResult(data,expectedId = null,now = Date.now()) {
  const {id,provider,state,targetLabel,scheduledAt,timezone} = data ?? {};
  if (provider !== 'pinterest' || !matches(id,receiptPattern) || expectedId !== null && expectedId !== id ||
      !label(targetLabel)) throw invalid();
  checkSlot(scheduledAt,timezone);
  const base = {id,provider,state,targetLabel,scheduledAt,timezone,...readScheduleIssue(data)};
  if (state === 'review') {
    const {pin,expiresAtMs,canSchedule} = data;
    const {boardId,boardName,title,description,alt,link,type,mediaId} = pin ?? {};
    if (!matches(boardId,boardPattern) || !label(boardName,200) || !matches(mediaId,idPattern) || !mediaType(type) ||
        !text(title,limits.title) || !text(description,limits.description) || !text(alt,limits.alt) || !validPinLink(link) ||
        !Number.isSafeInteger(expiresAtMs) || typeof canSchedule !== 'boolean' || canSchedule && !scheduledAt) throw invalid();
    if (expiresAtMs <= now) throw Error('SOCIAL_REVIEW_EXPIRED');
    return {...base,expiresAtMs,canSchedule,pin:{boardId,boardName,title,description,alt,link,type,mediaId}};
  }
  const {postId,channelId,recordedAt,remoteUrl,boardName} = data;
  if (typeof state !== 'string' || !Object.hasOwn(outcomes,state) || !instant(recordedAt) || !label(boardName,200) ||
      (postId === null ? channelId !== null : !matches(postId,idPattern) || !matches(channelId,idPattern)) ||
      state === 'scheduled' && (!scheduledAt || postId === null) ||
      remoteUrl !== null && (state !== 'published' || !validSocialURL(provider,remoteUrl))) throw invalid();
  return {...base,postId,channelId,recordedAt,remoteUrl,boardName};
}

export async function pinRequest(action,input = null) {
  const post = ['source','preview','publish','schedule','cancel'].includes(action);
  let query = '';
  if (action === 'status' && matches(input,receiptPattern)) query = '?id='+input;
  else if (action === 'boards' && matches(input,bookmarkPattern)) query = '?bookmark='+encodeURIComponent(input);
  else if (!post && (input !== null || !['readiness','boards'].includes(action))) throw invalid();
  if (['publish','schedule','cancel'].includes(action) &&
      (!matches(input?.id,receiptPattern) || input.confirm !== true || Object.keys(input).length !== 2)) throw invalid();
  const headers = {Accept:'application/json','X-Planner-Request':'1'};
  if (post) headers['Content-Type'] = 'application/json';
  const {response,value} = await boundedRequest('/api/providers/pinterest/publishing/'+action+query,{
    method:post?'POST':'GET',headers,body:post?JSON.stringify(input):undefined,
    credentials:'same-origin',cache:'no-store',redirect:'error'
  },{timeoutMs:post?35000:10000});
  if (response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw invalid();
  if (!response.ok) {
    const code = value?.error?.code;
    if (typeof code === 'string' && Object.hasOwn(messages,code)) throw Error(code);
    throw invalid();
  }
  return value;
}

const get = id => document.getElementById(id);
const imageURL = id => '/api/planner/media/'+id;

// Only the board cursor goes to the provider. Both searches are local.
function setupPicker(mode,select) {
  const boards = mode === 'boards';
  const dialog = get('picker');
  const items = new Map();
  let selected,bookmark = null,loading = false,loaded = false,failed = false;
  function active() { return dialog.open && get('choices').dataset.mode === mode; }
  function render() {
    if (!active()) return;
    const search = get('search').value.trim().toLocaleLowerCase('de');
    const choices = [...items.values()].filter(item => item.name.toLocaleLowerCase('de').includes(search));
    get('choices').replaceChildren(...choices.map(item => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button';
      button.setAttribute('aria-pressed',String(item.id === selected));
      if (boards) button.append(createActionIcon(item.id === selected ? 'check' : 'grid'));
      else {
        const image = document.createElement('img');
        image.loading = 'lazy';
        image.src = imageURL(item.id);
        image.alt = '';
        button.append(image);
      }
      const name = document.createElement('span');
      name.textContent = item.name || 'Bild';
      name.dir = 'auto';
      button.append(name);
      button.addEventListener('click',() => {
        selected = item.id;
        select(item);
        dialog.close();
      });
      return button;
    }));
    get('more').hidden = loading || failed || !bookmark;
    get('reload').hidden = !failed;
    get('library').hidden = boards || loading || !!items.size;
    get('picker-status').textContent = loading ? 'Wird geladen …' :
      failed ? (boards ? 'Pinnwände nicht verfügbar.' : 'Bilder nicht verfügbar.') : choices.length ? '' :
      search ? 'Keine Treffer.' : boards ? 'Keine eigene öffentliche Pinnwand gefunden.' : 'Keine JPG- oder PNG-Bilder bis 2 MB.';
  }
  async function load(preload = false) {
    if ((!preload && !active()) || loading) return;
    loading = true;
    failed = false;
    render();
    try {
      if (boards) {
        const page = readBoards(await pinRequest('boards',bookmark));
        const only = !loaded && solePinBoard(page);
        if (only) {
          selected = only.id;
          select(only);
        }
        for (const board of page.boards) items.set(board.id,board);
        bookmark = bookmark === page.bookmark ? null : page.bookmark;
      } else {
        const planner = createPlannerClient({fetcher:(url,options) => fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)})});
        const {media} = await planner.load();
        if (!Array.isArray(media) || media.length > 100) throw invalid();
        for (const asset of media) {
          const image = readPinImage({id:asset?.id,name:asset?.filename,alt:asset?.altText,type:asset?.mimeType,size:asset?.size});
          if (image) items.set(image.id,image);
        }
      }
      loaded = true;
    } catch { failed = true; }
    finally { loading = false; }
    render();
  }
  get(boards?'choose-board':'choose-image').addEventListener('click',() => {
    get('picker-heading').textContent = boards ? 'Öffentliche Pinnwände' : 'Mediathek';
    get('choices').dataset.mode = mode;
    get('search').value = '';
    dialog.showModal();
    render();
    if (!loaded) void load();
  });
  get('search').addEventListener('input',render);
  get('more').addEventListener('click',() => load());
  get('reload').addEventListener('click',() => load());
  return () => {
    items.clear();
    bookmark = selected = null;
    loaded = false;
    return load(true);
  };
}

function mount() {
  // Opening a different planner item or receipt in this tab must discard the previous review.
  window.addEventListener('hashchange',() => location.reload());
  const route = readPinRoute(location.search,location.hash);
  if (route?.source) linkBackToPost(route.source.postId);
  for (const item of document.querySelectorAll('[data-icon]')) item.prepend(createActionIcon(item.dataset.icon));
  if (!route || location.protocol !== 'https:' && !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) {
    get('progress').textContent = 'Dieser Link ist ungültig. Öffne den Pin erneut in Takt.';
    return;
  }
  const {source} = route;
  const originalHash = location.hash;
  const schedule = createSocialSchedule(get,source?.postId);
  let busy = false, current = null, expiryTimer;
  let receipt = route.receipt;
  let board,image,saved,target;

  function display(section) {
    for (const id of ['editor','review','outcome']) get(id).hidden = id !== section;
    get('confirmation').hidden = true;
    get('controls').hidden = false;
  }
  function account(name,boardName) {
    get('account').hidden = false;
    get('target').textContent = name;
    get('avatar').textContent = Array.from(name.replace(/^@/,''))[0]?.toUpperCase() ?? '';
    get('destination').textContent = boardName ? 'Öffentlich · '+boardName : 'Öffentlich';
  }
  function validate() {
    const linkValid = validPinLink(get('link').value || null);
    get('link-error').hidden = linkValid;
    get('link').setAttribute('aria-invalid',String(!linkValid));
    let valid = linkValid && !!board && !!image;
    for (const [field,max] of Object.entries(limits)) {
      const value = get(field).value;
      const ok = text(value,max);
      const count = get(field+'-count');
      count.textContent = Array.from(value).length+' / '+max;
      count.dataset.invalid = String(!ok);
      get(field).setAttribute('aria-invalid',String(!ok));
      valid &&= ok;
    }
    get('preview').disabled = busy || !valid;
    return valid;
  }
  function selectImage(next) {
    if (image?.id !== next.id) get('alt').value = next.alt;
    image = next;
    get('image').src = imageURL(image.id);
    get('image').alt = image.alt;
    get('image').hidden = false;
    get('choose-image').querySelector('span').textContent = 'Bild wechseln';
    validate();
  }
  function checkImage() {
    const preview = get('pin-image');
    const ready = preview.complete && preview.naturalWidth > 0;
    schedule.setDisabled(busy || !ready);
    return ready;
  }
  function setBusy(progress) {
    busy = !!progress;
    get('progress').textContent = progress;
    for (const item of document.querySelectorAll('article button,article input,article textarea')) item.disabled = busy;
    checkImage();
    validate();
  }
  function showError(code,canRetry = false) {
    if (code === 'PIN_BOARD_INVALID' && !get('editor').hidden) {
      board = null;
      get('selection').textContent = 'Pinnwand wählen';
      get('choose-board').removeAttribute('aria-label');
      void loadBoards();
    }
    get('error').textContent = pinErrorMessage(code);
    get('error').hidden = false;
    get('connect').hidden = code !== 'SOCIAL_DISABLED';
    get('retry').hidden = !canRetry;
    get('recovery').hidden = get('connect').hidden && get('retry').hidden;
    get('error').scrollIntoView({block:'nearest'});
  }
  function reset() {
    clearTimeout(expiryTimer);
    schedule.clear();
    get('error').hidden = get('recovery').hidden = true;
  }
  function backToEditor() {
    if (receipt && !route.receipt) {
      receipt = null;
      history.replaceState(null,'',location.pathname+originalHash);
    }
    current = null;
    display('editor');
    account(target);
    get('choose-board').focus();
  }
  function expire() {
    if (busy || current?.state !== 'review' || current.expiresAtMs > Date.now()) return false;
    schedule.clear();
    current = null;
    if (route.receipt) display(null);
    else backToEditor();
    showError('SOCIAL_REVIEW_EXPIRED');
    return true;
  }
  function review(data) {
    current = data;
    display('review');
    const {pin} = data;
    account(data.targetLabel,pin.boardName);
    get('pin-image').src = imageURL(pin.mediaId);
    get('pin-image').alt = pin.alt;
    get('pin-title').textContent = pin.title || 'Pin-Vorschau';
    get('pin-description').textContent = pin.description;
    get('pin-alt').hidden = !pin.alt;
    get('pin-alt').open = false;
    get('pin-alt').querySelector('p').textContent = pin.alt;
    get('pin-link').hidden = !pin.link;
    get('pin-link').querySelector('bdi').textContent = pin.link || '';
    get('edit').hidden = !!route.receipt;
    schedule.review(data);
    expiryTimer = setTimeout(expire,Math.max(1,data.expiresAtMs-Date.now()));
    get('pin-title').focus();
    get('account').scrollIntoView({block:'nearest'});
  }
  function outcome(data) {
    current = data;
    display('outcome');
    const {state,targetLabel,remoteUrl,boardName} = data;
    const [name,icon,tone] = outcomes[state];
    account(targetLabel,boardName);
    get('result').replaceChildren(createActionIcon(icon),name);
    get('result').dataset.tone = tone;
    const scheduled = state === 'scheduled';
    showSocialTime(get('when'),scheduled ? data.scheduledAt : data.recordedAt,scheduled ? data.timezone : undefined);
    get('warning').hidden = state !== 'unconfirmed';
    get('check').hidden = !scheduled && state !== 'unconfirmed';
    get('cancel').hidden = !scheduled;
    get('new').hidden = state === 'unconfirmed';
    get('remote').hidden = !remoteUrl;
    if (remoteUrl) get('remote').href = remoteUrl;
    else get('remote').removeAttribute('href');
    get('result').focus();
  }
  async function checkReceipt() {
    if (!receipt || busy) return;
    current = null;
    reset();
    setBusy('Status wird geprüft …');
    try {
      const result = readPinResult(await pinRequest('status',receipt),receipt);
      if (result.state === 'review') review(result);
      else outcome(result);
    } catch (error) {
      display(null);
      showError(error.message,error.message !== 'SOCIAL_REVIEW_EXPIRED');
    } finally { setBusy(''); }
  }
  async function start() {
    if (busy) return;
    if (receipt) return checkReceipt();
    reset();
    setBusy('Konto wird geprüft …');
    try {
      const info = await pinRequest('readiness');
      if (info?.ready === false) throw Error('SOCIAL_DISABLED');
      if (info?.ready !== true || !label(info.targetLabel)) throw invalid();
      target = info.targetLabel;
      account(target);
      if (source) {
        saved = await pinRequest('source',{source});
        const photo = readPinImage(saved?.image);
        if (!photo) throw Error('PIN_MEDIA_INVALID');
        if (!text(saved.title,2000) || !text(saved.description,limits.description)) throw Error('SOCIAL_TEXT_INVALID');
        checkSlot(saved.scheduledAt,saved.timezone);
        get('title').value = saved.title;
        get('description').value = saved.description;
        get('description').readOnly = true;
        get('saved').hidden = false;
        get('choose-image').hidden = true;
        selectImage(photo);
      }
      display('editor');
      void loadBoards();
    } catch (error) {
      showError(error.message,!['SOCIAL_DISABLED','SOCIAL_SOURCE_CHANGED','SOCIAL_TEXT_INVALID','PIN_MEDIA_INVALID'].includes(error.message));
    } finally { setBusy(''); }
  }
  async function preview() {
    const fields = {boardId:board.id,title:get('title').value,alt:get('alt').value,link:get('link').value || null};
    const description = source ? saved.description : get('description').value;
    const input = {...fields,...(source ? {source} : {description,mediaId:image.id})};
    const data = readPinResult(await pinRequest('preview',input));
    // Bind the review to the selected board and media, even after an account or planner change.
    if (data.state !== 'review' || data.targetLabel !== target || data.scheduledAt !== (saved?.scheduledAt ?? null) ||
        data.timezone !== (saved?.timezone ?? null) || data.pin.description !== description ||
        data.pin.mediaId !== image.id || data.pin.type !== image.type ||
        Object.entries(fields).some(([key,value]) => data.pin[key] !== value)) throw Error('SOCIAL_SOURCE_CHANGED');
    review(data);
  }
  async function commit(action,confirmed = false) {
    if (busy || !current || expire()) return;
    const cancelling = action === 'cancel';
    if (cancelling ? current.state !== 'scheduled' || get('confirmation').hidden :
        current.state !== 'review' || !checkImage() || !schedule.approve(action,confirmed)) return;
    reset();
    setBusy(cancelling ? 'Termin wird gestoppt …' : action === 'schedule' ? 'Wird geplant …' : 'Wird veröffentlicht …');
    const {id,targetLabel} = current;
    const boardName = current.pin?.boardName ?? current.boardName;
    receipt = id;
    try {
      history.replaceState(null,'','#receipt='+id);
      const result = readPinResult(await pinRequest(action,{id,confirm:true}),id);
      if (result.state === 'review') throw invalid();
      outcome(result);
    } catch (error) {
      if (Object.hasOwn(messages,error.message) && error.message !== 'SOCIAL_UNAVAILABLE') {
        current = null;
        display(null);
        if (!cancelling && !route.receipt && ['SOCIAL_REVIEW_EXPIRED','SOCIAL_SCHEDULE_UNAVAILABLE','PIN_BOARD_INVALID'].includes(error.message)) backToEditor();
        showError(error.message,cancelling);
        if (action === 'schedule' && error.message === 'SOCIAL_SCHEDULE_UNAVAILABLE') schedule.refused();
      } else {
        // A lost write response is never permission to submit a second time.
        outcome({state:'unconfirmed',targetLabel,boardName});
      }
    } finally { setBusy(''); }
  }

  const loadBoards = setupPicker('boards',item => {
    board = item;
    get('selection').textContent = board.name;
    get('choose-board').setAttribute('aria-label','Pinnwand wechseln, aktuell '+board.name);
    validate();
  });
  if (!source) setupPicker('images',selectImage);
  get('close').addEventListener('click',() => get('picker').close());
  get('editor').addEventListener('input',validate);
  get('editor').addEventListener('submit',async event => {
    event.preventDefault();
    if (busy || get('editor').hidden || !validate()) return;
    reset();
    setBusy('Vorschau wird geladen …');
    try { await preview(); }
    catch (error) { showError(error.message); }
    finally { setBusy(''); }
  });
  get('pin-image').addEventListener('load',checkImage);
  get('pin-image').addEventListener('error',() => {
    if (current?.state !== 'review' || checkImage()) return;
    showError('PIN_MEDIA_INVALID',!!route.receipt);
  });
  get('edit').addEventListener('click',() => {
    if (busy || current?.state !== 'review' || get('edit').hidden) return;
    reset();
    backToEditor();
  });
  get('publish').addEventListener('click',() => commit('publish'));
  get('publish-confirm').addEventListener('click',() => commit('publish',true));
  get('schedule').addEventListener('click',() => commit('schedule'));
  get('check').addEventListener('click',checkReceipt);
  get('retry').addEventListener('click',start);
  function confirmCancel(open) {
    if (busy || current?.state !== 'scheduled') return;
    get('controls').hidden = open;
    get('confirmation').hidden = !open;
    get(open ? 'keep' : 'cancel').focus();
  }
  get('cancel').addEventListener('click',() => confirmCancel(true));
  get('keep').addEventListener('click',() => confirmCancel(false));
  get('stop').addEventListener('click',() => commit('cancel'));
  document.addEventListener('keydown',event => {
    if (event.key === 'Escape') schedule.back();
    if (event.key === 'Escape' && !get('confirmation').hidden) confirmCancel(false);
  });
  window.addEventListener('focus',() => { if (!expire()) schedule.recheck(); });
  void start();
}

// The planner imports the validators without starting the standalone Pin editor.
if (globalThis.document?.querySelector?.('#editor #choose-board')) mount();
