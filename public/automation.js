import {createActionIcon} from './takt-icons.js';

const modes = {
  draft: 'Legt einen Entwurf im Planer an.',
  plan: 'Reserviert einen redaktionellen Termin.',
  schedule: 'Gibt den Meta-Versand zum angegebenen Termin frei.',
  publish: 'Gibt den Meta-Versand ab sofort frei.'
};

const modePicker = document.querySelector('#api-modes');
const postCode = document.querySelector('#api-post-code');
const modeDetail = document.querySelector('#api-mode-detail');
const copyStatus = document.querySelector('#api-copy-status');
const minute = 60_000;
const exampleTime = new Date(Math.ceil(Date.now() / minute + 120) * minute).toISOString();

function showMode(mode) {
  if (!Object.hasOwn(modes, mode)) return;
  const post = {mode, text: 'Ein Blick ins Studio.', channels: [{id: 'facebook'}]};
  if (mode === 'plan' || mode === 'schedule') {
    post.scheduledAt = exampleTime;
    post.timezone = 'Europe/Berlin';
  }
  const fields = Object.entries(post).map(([key, value]) => '    ' + JSON.stringify(key) + ': ' + JSON.stringify(value));
  postCode.textContent = [
    'curl --include --fail-with-body "$TAKT_API_URL/api/v1/posts" \\',
    '  -H "Authorization: Bearer $TAKT_API_TOKEN" \\',
    '  -H "Content-Type: application/json" \\',
    '  -H "Idempotency-Key: studio-' + mode + '-01" \\',
    "  --data '{\n" + fields.join(',\n') + "\n  }'"
  ].join('\n');
  modeDetail.textContent = modes[mode];
}

function showCopyButton(button, icon, label) {
  button.replaceChildren(createActionIcon(icon));
  if (!button.classList.contains('icon-button')) button.append(label);
}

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

modePicker.addEventListener('change', event => showMode(event.target.value));
modePicker.hidden = false;
void showWorkspace();
