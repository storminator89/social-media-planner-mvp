import {createActionIcon} from './takt-icons.js';
import {socialTextLimits} from './social-text.js';

const modes = {
  draft: 'Legt einen Entwurf im Planer an.',
  plan: 'Reserviert einen redaktionellen Termin ohne Versand.',
  schedule: 'Startet den Versand zum Termin. Plane 1 Minute bis 30 Tage im Voraus.',
  publish: 'Startet den Versand beim nächsten Scheduler-Lauf.'
};
const providers = ['facebook','instagram','linkedin','threads'];
const minute = 60_000;

// Only fixed examples go into a shell command. No workspace data or credentials are interpolated.
export function automationExample(mode,selected,now) {
  if (typeof mode !== 'string' || !Object.hasOwn(modes, mode) || !Array.isArray(selected) || !selected.length ||
      !Number.isSafeInteger(now) || now < 0 || now > 8.64e15 - 121 * minute) return null;
  const targets = providers.filter(id => selected.includes(id));
  if (targets.length !== selected.length) return null;
  const channels = targets.map(id => id === 'instagram' ? {id,mediaIds:['uploaded-media-id']} : {id});
  const post = {mode, text: 'Ein Blick ins Studio.', channels};
  if (mode === 'plan' || mode === 'schedule') {
    post.scheduledAt = new Date((Math.ceil(now / minute) + 120) * minute).toISOString();
    post.timezone = 'Europe/Berlin';
  }
  const fields = Object.entries(post).map(([key, value]) => '    ' + JSON.stringify(key) + ': ' + JSON.stringify(value));
  const command = [
    'curl --include --fail-with-body "$TAKT_API_URL/api/v1/posts" \\',
    '  -H "Authorization: Bearer $TAKT_API_TOKEN" \\',
    '  -H "Content-Type: application/json" \\',
    '  -H "Idempotency-Key: studio-' + mode + '-' + targets.join('-') + '-' + now.toString(36) + '" \\',
    "  --data '{\n" + fields.join(',\n') + "\n  }'"
  ].join('\n');
  const sending = mode === 'publish' || mode === 'schedule';
  const hints = [modes[mode]];
  if (sending && targets.includes('linkedin')) hints.push('LinkedIn · nur Text bis ' + socialTextLimits.linkedin + ' Zeichen.');
  if (sending && targets.includes('threads')) hints.push('Threads · nur Text bis ' + socialTextLimits.threads + ' Zeichen. Emojis zählen mehrfach.');
  if (targets.includes('instagram')) hints.push('Instagram · Ersetze uploaded-media-id durch die ID aus dem JPG-Upload.');
  return {command,detail:hints.join(' '),sending};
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
  const targets = [...targetPicker.querySelectorAll('[data-channel]')];
  const postCode = document.querySelector('#api-post-code');
  const copyPost = document.querySelector('[data-copy="api-post-code"]');
  // Keep the key and request body stable when changing and restoring an example.
  const now = Date.now();

  function update() {
    const mode = modePicker.querySelector(':checked')?.value;
    const selected = targets.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.dataset.channel);
    const example = automationExample(mode,selected,now);
    postCode.textContent = example?.command ?? '';
    postCode.parentElement.hidden = !example;
    copyPost.disabled = !example;
    showCopyButton(copyPost,'copy','Kopieren');
    document.querySelector('#api-mode-detail').textContent = example?.detail ?? 'Wähle mindestens einen Kanal.';
    document.querySelector('#api-media').hidden = !selected.includes('instagram');
    document.querySelector('#api-send-setup').hidden = !example?.sending;
    document.querySelector('#api-meta-setup').hidden = !selected.includes('facebook') && !selected.includes('instagram');
    document.querySelector('#api-social-setup').hidden = !selected.includes('linkedin') && !selected.includes('threads');
    for (const id of ['instagram','linkedin','threads']) {
      document.querySelector('#api-' + id + '-setup').hidden = !selected.includes(id);
    }
  }

  for (const button of targets) {
    button.prepend(createActionIcon(button.dataset.channel));
    button.addEventListener('click', () => {
      button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed') !== 'true'));
      update();
    });
  }
  for (const summary of document.querySelectorAll('#api-media summary, #api-send-setup summary')) {
    const chevron = createActionIcon('chevron-down');
    chevron.classList.add('api-chevron');
    summary.append(chevron);
  }
  modePicker.addEventListener('change',update);
  modePicker.hidden = targetPicker.hidden = false;
  update();
}

if (typeof document !== 'undefined') {
  wireCopyButtons();
  setupExamples();
  void showWorkspace();
}
