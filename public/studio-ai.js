import {normalizeStoryboard} from './workflows/generated-copy.mjs';
import {CHANNELS} from './data-client/planner-targets.mjs';
import {showModels, modelHeader} from './ai-model.js';
import {requestAI} from './ai-request.js';
import {createLatestRead} from './latest-read.js';

const channelLimits = new Map(CHANNELS.map(channel => [channel.id, channel.limit]));

export function renderStudioAIStatus({byId, hash, updateTask}, settings) {
  const aiEnabled = settings.enabled === true,
    imageEnabled = settings.imageEnabled === true;
  const status = byId('studio-service');
  for (const [id, kind] of [
    ['story-model', 'text'],
    ['writing-model', 'text'],
    ['scene-model', 'image']
  ]) {
    const select = byId(id);
    showModels(select, settings, kind, select.value);
  }
  status.textContent = aiEnabled ? 'KI bereit' : imageEnabled ? 'Bild-KI bereit' : 'KI nicht eingerichtet';
  status.classList.toggle('is-ready', aiEnabled || imageEnabled);
  byId('studio-generate').hidden = !aiEnabled;
  if (aiEnabled) {
    byId('studio-writing-title').textContent = 'Schreibhilfe';
    byId('studio-text-mode').closest('label').hidden = false;
    byId('studio-text-prompt').closest('label').hidden = false;
    byId('studio-text-generate').closest('.studio-actions').hidden = false;
    byId('studio-result-title').textContent = 'Vorschlag';
    byId('studio-text-result-label').textContent = 'Textvorschlag bearbeiten';
    byId('studio-text-result').placeholder = 'Hier erscheint der Textvorschlag';
    updateTask();
  } else {
    // Preserve imported notes (including analysis) but don't offer a disabled AI workflow.
    byId('studio-writing-title').textContent = 'Notizen';
    byId('studio-text-source-label').textContent = hash === '#analysis' ? 'Kennzahlen' : 'Stichpunkte';
    byId('studio-text-mode').closest('label').hidden = true;
    byId('studio-text-prompt').closest('label').hidden = true;
    byId('studio-text-generate').closest('.studio-actions').hidden = true;
    byId('studio-result-title').textContent = 'Dein Text';
    byId('studio-text-result-label').textContent = 'Text bearbeiten';
    byId('studio-text-result').placeholder = 'Text schreiben …';
  }
  byId('studio-manual').classList.toggle('primary', !aiEnabled);
  byId('studio-manual').classList.toggle('quiet', aiEnabled);
  return {aiEnabled, imageEnabled};
}

export function createStudioAI({
  byId,
  getBrand,
  busy,
  updateTask,
  applyStatus,
  maxMediaSize,
  readHash = () => location.hash,
  request = requestAI
}) {
  const status = createLatestRead(),
    palette = createLatestRead();
  let studioPreset = null;
  async function probeAI() {
    const settings = await status.run(signal => request('status', {signal, timeoutMs: 12000})).catch(() => ({}));
    if (!settings) return;
    const modes = renderStudioAIStatus({byId, hash: readHash(), updateTask}, settings);
    applyStatus(modes);
  }

  async function brandColors(id) {
    palette.cancel();
    const host = byId('studio-palette'),
      picker = byId('studio-color');
    host.replaceChildren();
    host.hidden = true;
    const apply = color => {
      if (busy()) return;
      picker.value = color;
      picker.dispatchEvent(new Event('input', {bubbles: true}));
      studioPreset = picker.value;
    };
    const reset = () => {
      if (studioPreset && picker.value === studioPreset) apply(picker.defaultValue);
    };
    if (!id) return reset();
    const result = await palette
      .run(signal =>
        request('knowledge/palette', {
          headers: {'X-Takt-Brand': id},
          signal,
          timeoutMs: 10000
        })
      )
      .catch(() => ({}));
    if (!result || getBrand().id !== id) return;
    const colors = result.colors;
    if (
      !Array.isArray(colors) ||
      !colors.length ||
      !colors.every(color => typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color))
    )
      return reset();
    for (const color of colors) {
      const choice = host.ownerDocument.createElement('button');
      choice.type = 'button';
      choice.title = 'Akzent ' + color;
      choice.setAttribute('aria-label', choice.title);
      choice.style.backgroundColor = color;
      choice.onclick = () => apply(color);
      host.append(choice);
    }
    host.hidden = false;
    if (picker.value === (studioPreset || picker.defaultValue)) apply(colors[0]);
  }

  const headers = id => ({...getBrand().headers(), ...modelHeader(byId(id))});
  async function generate(payload, signal) {
    const short = payload.kind === 'short';
    const {result} = await request('generate', {
      data: payload,
      signal,
      headers: headers(short ? 'story-model' : 'writing-model'),
      fallback: 'KI-Vorschlag war nicht verfügbar.'
    });
    signal.throwIfAborted();
    const suggestion = short ? normalizeStoryboard(result, payload.channels, channelLimits) : result;
    if (!suggestion || (!short && (typeof suggestion.text !== 'string' || !suggestion.text.trim())))
      throw Error('KI-Vorschlag war nicht verfügbar.');
    return suggestion;
  }
  async function generateImage(prompt, signal) {
    const image = await request('image', {
      data: {prompt},
      signal,
      headers: headers('scene-model'),
      fallback: 'Das KI-Bild war nicht verfügbar.'
    });
    signal.throwIfAborted();
    if (image.type !== 'image/png' || !image.size || image.size > maxMediaSize)
      throw Error('Das KI-Bild hat ein ungültiges Format.');
    return image;
  }
  return {probeAI, brandColors, generate, generateImage};
}
