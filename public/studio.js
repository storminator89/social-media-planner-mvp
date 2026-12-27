import {createStudioChannels, createStudioReview} from './studio-channels.js';
import {createStudioPreview, sceneButton, acceptsSceneAsset, maxMediaSize} from './studio-preview.js';
import {createStudioExport} from './studio-export.js';
import {createStudioAI} from './studio-ai.js';
import {brandPicker} from './ai-brands.js';
import {saveImage} from './ai-gallery.js';
import {openAIDesk} from './ai-desk.js';
import {createActionIcon} from './takt-icons.js';
import {shortRenderCapability} from './short-renderer.js';
import {openClips} from './clips.js';
import {newStudioDraftId, saveStudioDraft, studioVideoCaptionOptional} from './studio-drafts.js';

const byId = id => document.getElementById(id);
const value = id => byId(id).value;
const setValue = (id, value) => {
  byId(id).value = value;
};
const maxScenes = 8;
const tasks = {
  caption: ['Thema und Stichpunkte', 'Schreibe einen Beitrag aus den Stichpunkten.'],
  improve: ['Ausgangstext', 'Verbessere den Text. Erhalte Bedeutung und Fakten.'],
  hashtags: ['Beitragstext oder Thema', 'Schlage passende, konkrete Hashtags vor.'],
  first_comment: ['Beitragstext', 'Entwirf den ersten Kommentar zum Beitrag.'],
  reply: ['Kommentar und Kontext', 'Entwirf eine respektvolle Antwort auf den Kommentar.'],
  insights: [
    'Kennzahlen und Beobachtungen',
    'Analysiere die angegebenen Daten. Nenne konkrete nächste Schritte und kennzeichne fehlende Kennzahlen.'
  ]
};

let scenes = [];
let sceneIndex = 0;
let audio = null;
let activeOperation = null;
let aiEnabled = false;
let imageEnabled = false;
let writingTask = null;
let draftId = null;
let savedId = null;
let saveWasUncertain = false;
let noticeTimer;

const movie = createStudioExport({byId});
const preview = createStudioPreview({
  byId,
  onScene(index) {
    sceneIndex = index;
    showStoryboard({fromPlayer: true});
  }
});
const destinations = createStudioChannels({
  byId,
  updateControls,
  invalidateSave,
  editing: () => scenes.length > 0 || Boolean(activeOperation)
});
const {selected, channelTexts, refreshChannels, showChannelTexts} = destinations;
const refreshTikTokReview = createStudioReview({
  link: byId('studio-tiktok-upload'),
  eligibleDraft: () =>
    !document.hidden && movie.current && selected.has('tiktok') && draftId === savedId ? savedId : null
});
const {probeAI, brandColors, generate, generateImage} = createStudioAI({
  byId,
  getBrand: () => brands,
  busy: () => Boolean(activeOperation),
  updateTask,
  maxMediaSize,
  applyStatus(modes) {
    ({aiEnabled, imageEnabled} = modes);
    if (!aiEnabled) writingTask = 'caption';
    updateControls();
  }
});
const brands = brandPicker(byId('studio-brand'), {warn: notice, changed: brandColors});

for (const node of document.querySelectorAll('[data-icon]')) node.prepend(createActionIcon(node.dataset.icon));
for (const node of document.querySelectorAll('[data-trailing-icon]'))
  node.append(createActionIcon(node.dataset.trailingIcon));

function notice(message = '') {
  const box = byId('studio-notice');
  clearTimeout(noticeTimer);
  box.hidden = !message;
  box.textContent = message;
  if (message && !message.endsWith('…'))
    noticeTimer = setTimeout(() => {
      box.hidden = true;
    }, 6500);
}

function totalSeconds() {
  return scenes.reduce((total, scene) => total + scene.seconds, 0);
}

function updateControls() {
  const busy = Boolean(activeOperation);
  const rendered = movie.current;
  byId('clips-open').disabled = busy;
  byId('studio-player').inert = busy;
  if (busy) preview.pause();
  byId('studio-brand').inert = busy;
  const captionReady =
    value('studio-caption').trim() ||
    [...selected].some(channel => channelTexts.get(channel)?.trim()) ||
    studioVideoCaptionOptional([...selected], value('studio-title'));
  const altReady = value('studio-alt').trim();
  const missing = !selected.size
    ? ['studio-channels', 'Kanal wählen']
    : !captionReady
      ? ['studio-caption', 'Beitragstext ergänzen']
      : !altReady
        ? ['studio-alt', 'Videobeschreibung ergänzen']
        : null;
  byId('studio-generate').disabled = busy || !aiEnabled || !value('studio-prompt').trim();
  byId('studio-text-generate').disabled = busy || !aiEnabled || !value('studio-text-source').trim();
  byId('studio-generate-cancel').hidden = activeOperation?.name !== 'storyboard';
  byId('studio-text-cancel').hidden = activeOperation?.name !== 'text';
  byId('studio-manual').disabled = busy;
  byId('studio-manual').hidden = Boolean(scenes.length);
  const durationInvalid = Boolean(scenes.length) && !byId('studio-scene-seconds').validity.valid;
  byId('studio-seconds-note').hidden = !durationInvalid;
  byId('studio-render').disabled =
    busy ||
    !shortRenderCapability({audio: Boolean(audio)}).supported ||
    !scenes.length ||
    durationInvalid ||
    totalSeconds() > 60;
  byId('studio-save').disabled = busy || durationInvalid || !rendered || Boolean(savedId || missing);
  const renderButton = byId('studio-render');
  const renderIcon = rendered ? 'refresh' : 'play';
  if (renderButton.dataset.icon !== renderIcon) {
    renderButton.dataset.icon = renderIcon;
    renderButton.querySelector('svg').replaceWith(createActionIcon(renderIcon));
    renderButton.querySelector('span').textContent = renderButton.title = rendered
      ? 'Neu erstellen'
      : 'Video erstellen';
  }
  const next = byId('studio-save-guidance');
  next.hidden = Boolean(savedId || !rendered || !missing);
  next.disabled = busy;
  if (!next.hidden) {
    next.setAttribute('aria-controls', missing[0]);
    next.querySelector('span').textContent = missing[1];
  }
  byId('studio-save').hidden = !next.hidden || Boolean(savedId);
  byId('studio-recipe').disabled = busy || !value('studio-prompt').trim() || !selected.size;
  byId('studio-scene-add').disabled = busy || scenes.length >= maxScenes || totalSeconds() >= 60;
  byId('studio-scene-delete').disabled = busy || scenes.length < 2;
  byId('studio-scene-earlier').disabled = busy || sceneIndex === 0;
  byId('studio-scene-later').disabled = busy || sceneIndex >= scenes.length - 1;
  byId('studio-image').disabled = busy || !scenes.length;
  byId('studio-voice').disabled = busy || !scenes.length;
  const scene = scenes[sceneIndex];
  byId('studio-image-generate').hidden = !imageEnabled;
  byId('studio-image-generate').disabled = busy || !scene || !(scene.heading.trim() || scene.text.trim());
  byId('studio-image-cancel').hidden = activeOperation?.name !== 'image';
  for (const id of [
    'studio-title',
    'studio-scene-heading',
    'studio-scene-text',
    'studio-scene-seconds',
    'studio-color',
    'studio-audio',
    'studio-image-clear',
    'studio-audio-clear'
  ])
    byId(id).disabled = busy;
  for (const id of ['studio-caption', 'studio-tags', 'studio-alt'])
    byId(id).readOnly = activeOperation?.name === 'save';
  byId('studio-prompt').readOnly = activeOperation?.name === 'storyboard';
  byId('studio-duration').disabled = activeOperation?.name === 'storyboard';
  for (const id of ['studio-text-mode', 'studio-text-prompt', 'studio-text-source']) {
    byId(id).disabled = activeOperation?.name === 'text';
  }
  for (const input of document.querySelectorAll('#studio-channels input'))
    input.disabled = busy || input.dataset.inactive === 'true';
  for (const input of document.querySelectorAll('#studio-channel-texts textarea'))
    input.readOnly = activeOperation?.name === 'save';
  for (const button of byId('studio-scene-list').querySelectorAll('button')) button.disabled = busy;
  const output = value('studio-text-result').trim();
  byId('studio-copy').disabled = !output;
  byId('studio-accept').disabled = !output || busy || !['caption', 'improve'].includes(writingTask);
}

function chooseTab(panel, {focus = false, changeHash = true} = {}) {
  const text = panel === 'text';
  if (text) preview.pause();
  const shortTab = byId('studio-tab-short');
  const textTab = byId('studio-tab-text');
  for (const [tab, selected] of [
    [shortTab, !text],
    [textTab, text]
  ]) {
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  byId('studio-short').hidden = text;
  byId('studio-write').hidden = !text;
  if (focus) (text ? textTab : shortTab).focus();
  if (changeHash) {
    const url = new URL(location.href);
    url.hash = text ? (value('studio-text-mode') === 'insights' ? '#analysis' : '#writing') : '';
    history.replaceState(null, '', url);
  }
}

function updateTask() {
  byId('studio-text-source-label').textContent = tasks[value('studio-text-mode')][0];
}

function selectInitialTab() {
  if (location.hash === '#analysis') {
    setValue('studio-text-mode', 'insights');
    try {
      const storageKey = 'takt.studio.analysis.v1';
      const source = sessionStorage.getItem(storageKey);
      sessionStorage.removeItem(storageKey);
      if (source && !value('studio-text-source')) setValue('studio-text-source', source.slice(0, 2000));
    } catch {
      // The form remains editable without session storage.
    }
    updateTask();
    chooseTab('text', {changeHash: false});
  } else if (location.hash === '#writing') {
    chooseTab('text', {changeHash: false});
  }
}

function invalidateSave() {
  if (savedId || (draftId && !saveWasUncertain && activeOperation?.name !== 'save')) {
    savedId = null;
    draftId = null;
    byId('studio-open-draft').hidden = true;
    void refreshTikTokReview();
    byId('studio-render-note').textContent = '';
  }
  updateControls();
}

function clearRendered() {
  movie.clear();
  invalidateSave();
}

function storyboard() {
  return {
    title: value('studio-title').trim(),
    scenes: scenes.map(({heading, text, seconds}) => ({heading: heading.trim(), text: text.trim(), seconds}))
  };
}

function paintPreview() {
  preview.reset({
    items: scenes,
    sceneIndex,
    title: value('studio-title'),
    color: value('studio-color'),
    rendered: movie.current
  });
}

function sceneTile(index) {
  return sceneButton(scenes[index], index, index === sceneIndex, document);
}

function showSceneLengths() {
  const time = totalSeconds();
  byId('studio-length').textContent = time + ' / 60 Sek.';
  byId('studio-length').classList.toggle('is-overflow', time > 60);
}

function showAssetNames() {
  byId('studio-image-name').textContent = scenes[sceneIndex]?.image?.name ?? '';
  byId('studio-image-clear').hidden = !scenes[sceneIndex]?.image;
  byId('studio-audio-name').textContent = audio?.name ?? '';
  byId('studio-audio-clear').hidden = !audio;
}

function showStoryboard({fromPlayer = false} = {}) {
  byId('studio-storyboard').hidden = !scenes.length;
  byId('studio-scene-list').replaceChildren(...scenes.map((_scene, index) => sceneTile(index)));
  const current = scenes[sceneIndex];
  if (current) {
    setValue('studio-scene-heading', current.heading);
    setValue('studio-scene-text', current.text);
    setValue('studio-scene-seconds', current.seconds);
  }
  showAssetNames();
  showSceneLengths();
  if (!fromPlayer) paintPreview();
  updateControls();
}

function changeScene(next) {
  sceneIndex = next;
  showStoryboard();
  byId('studio-scene-list')
    .querySelector('[data-scene="' + next + '"]')
    ?.focus();
}

function addScene(length = 4) {
  const available = 60 - totalSeconds();
  if (available < 1 || scenes.length >= maxScenes) return;
  clearRendered();
  scenes.push({heading: '', text: '', seconds: Math.min(available, length)});
  sceneIndex = scenes.length - 1;
  showStoryboard();
  byId('studio-scene-heading').focus();
}

function moveScene(offset) {
  const next = sceneIndex + offset;
  if (next < 0 || next >= scenes.length) return;
  clearRendered();
  [scenes[sceneIndex], scenes[next]] = [scenes[next], scenes[sceneIndex]];
  changeScene(next);
}

function updateScene(input, property) {
  const scene = scenes[sceneIndex];
  if (!scene) return;
  if (property === 'seconds') {
    if (!input.validity.valid || !input.value) {
      updateControls();
      return;
    }
    scene.seconds = input.valueAsNumber;
  } else {
    scene[property] = input.value;
  }
  clearRendered();
  if (property === 'heading' || property === 'seconds') {
    byId('studio-scene-list').children[sceneIndex]?.replaceWith(sceneTile(sceneIndex));
  }
  showSceneLengths();
  paintPreview();
  updateControls();
}

function begin(name) {
  if (activeOperation) return null;
  const controller = new AbortController();
  activeOperation = {name, controller};
  updateControls();
  return controller;
}

function end(controller) {
  if (activeOperation?.controller === controller) activeOperation = null;
  updateControls();
}

function brief(kind) {
  return {kind, brand: value('studio-brand-notes').trim(), channels: [...selected]};
}

async function createStoryboard(event) {
  event.preventDefault();
  const prompt = value('studio-prompt').trim();
  if (!prompt || !aiEnabled) return;
  if (scenes.length && !window.confirm('Storyboard, Beitragstext und Szenenmedien ersetzen?')) return;
  const controller = begin('storyboard');
  if (!controller) return;
  let generated = false;
  notice('Storyboard wird erstellt …');
  try {
    const response = await generate(
      {...brief('short'), prompt, duration: Number(value('studio-duration'))},
      controller.signal
    );
    clearRendered();
    scenes = response.scenes;
    sceneIndex = 0;
    setValue('studio-title', response.title);
    setValue('studio-caption', response.caption);
    setValue('studio-tags', (response.tags ?? []).join(', '));
    channelTexts.clear();
    for (const [id, text] of Object.entries(response.channelTexts ?? {})) {
      channelTexts.set(id, text);
    }
    showStoryboard();
    showChannelTexts();
    generated = true;
    notice('Storyboard ist bereit zur Prüfung.');
  } catch (error) {
    if (!controller.signal.aborted) notice(error.message);
  } finally {
    end(controller);
    if (generated) byId('studio-title').focus();
  }
}

async function createText(event) {
  event.preventDefault();
  const source = value('studio-text-source').trim();
  if (!source || !aiEnabled) return;
  const controller = begin('text');
  if (!controller) return;
  const kind = value('studio-text-mode');
  const prompt = value('studio-text-prompt').trim() || tasks[kind][1];
  notice('Vorschlag wird erstellt …');
  try {
    const {text} = await generate({...brief(kind), prompt, source}, controller.signal);
    writingTask = kind;
    setValue('studio-text-result', text);
    byId('studio-text-result').focus();
    notice('Vorschlag ist bereit zur Prüfung.');
  } catch (error) {
    if (!controller.signal.aborted) notice(error.message);
  } finally {
    end(controller);
  }
}

function setAsset(input, kind) {
  const file = input.files[0];
  if (!file) return;
  input.value = '';
  if (file.size === 0 || file.size > maxMediaSize) {
    notice('Wähle eine Datei zwischen 1 Byte und 20 MiB.');
    return;
  }
  if (kind === 'scene' && !acceptsSceneAsset(file)) {
    notice('Wähle ein JPEG-, PNG- oder WebP-Bild oder einen MP4- oder WebM-Clip.');
    return;
  }
  if (kind === 'audio' && !shortRenderCapability({audio: true}).supported) {
    notice('Der Browser unterstützt aktuell keinen Videoexport mit Ton.');
    return;
  }
  clearRendered();
  if (kind === 'scene' && scenes.length) scenes[sceneIndex].image = file;
  if (kind === 'audio') audio = file;
  showAssetNames();
  paintPreview();
  notice();
}

async function createSceneImage() {
  const scene = scenes[sceneIndex];
  if (!imageEnabled || !scene || !(scene.heading.trim() || scene.text.trim())) return;
  if (scene.image && !window.confirm('Szenenmedium durch ein KI-Bild ersetzen?')) return;
  const controller = begin('image');
  if (!controller) return;
  const prompt = [
    'Vertikales, bildfüllendes Szenenmotiv für ein Kurzvideo. Keine eingebettete Schrift.',
    value('studio-title').trim(),
    scene.heading.trim(),
    scene.text.trim(),
    value('studio-brand-notes').trim()
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000)
    .toWellFormed();
  notice('Bild wird erstellt …');
  try {
    const image = await generateImage(prompt, controller.signal);
    if (scene !== scenes[sceneIndex]) return;
    clearRendered();
    scene.image = new File([image], 'KI-Szene-' + (sceneIndex + 1) + '.png', {type: 'image/png'});
    showAssetNames();
    paintPreview();
    try {
      await saveImage(scene.image);
      if (controller.signal.aborted) return;
      notice('Bild in Szene und Mediathek gespeichert.');
    } catch {
      if (controller.signal.aborted) return;
      notice('Bild in der Szene eingefügt. Speicherung in der Mediathek bitte prüfen.');
    }
  } catch (error) {
    if (!controller.signal.aborted) notice(error.message);
  } finally {
    end(controller);
  }
}

async function makeVideo() {
  const draft = storyboard();
  if (!draft.title) {
    notice('Gib dem Short einen Titel.');
    byId('studio-title').focus();
    return;
  }
  if (draft.scenes.some(scene => !scene.heading && !scene.text)) {
    notice('Gib jeder Szene eine Einblendung oder einen Text.');
    const empty = draft.scenes.findIndex(scene => !scene.heading && !scene.text);
    changeScene(empty);
    byId('studio-scene-heading').focus();
    return;
  }
  const controller = begin('render');
  if (!controller) return;
  clearRendered();
  notice();

  try {
    await movie.render(draft, {
      images: scenes.map(scene => scene.image ?? null),
      audio,
      brandColor: value('studio-color'),
      signal: controller.signal
    });
  } finally {
    paintPreview();
    end(controller);
  }
}

async function saveDraft() {
  const rendered = movie.current;
  if (!rendered) return;
  const controller = begin('save');
  if (!controller) return;
  draftId ??= newStudioDraftId();
  byId('studio-render-note').textContent = 'Entwurf wird gespeichert …';
  try {
    const {id} = await saveStudioDraft({
      id: draftId,
      file: rendered.file,
      title: value('studio-title').trim(),
      caption: value('studio-caption').trim(),
      channels: [...selected],
      channelTexts: Object.fromEntries([...channelTexts].filter(([id, text]) => selected.has(id) && text.trim())),
      tags: value('studio-tags')
        .split(',')
        .map(tag => tag.trim())
        .filter(Boolean),
      altText: value('studio-alt').trim()
    });
    savedId = id;
    saveWasUncertain = false;
    const link = byId('studio-open-draft');
    link.href = '/#drafts?post=' + encodeURIComponent(id);
    link.lastChild.textContent = 'Entwurf öffnen';
    link.hidden = false;
    byId('studio-render-note').textContent = 'Im Planer als Entwurf gespeichert.';
    if (brands.id)
      try {
        await brands.bind([id], brands.id, false);
      } catch {
        byId('studio-render-note').textContent = 'Entwurf gespeichert. Bitte Marke im Beitrag prüfen.';
      }
    link.focus();
    void refreshTikTokReview();
  } catch (error) {
    saveWasUncertain ||= ['STUDIO_SAVE_UNCONFIRMED', 'STUDIO_UPLOAD_UNCONFIRMED'].includes(error.code);
    if (saveWasUncertain) {
      const link = byId('studio-open-draft');
      link.href = '/#drafts?post=' + encodeURIComponent(draftId);
      link.lastChild.textContent = 'Entwürfe prüfen';
      link.hidden = false;
    }
    byId('studio-render-note').textContent =
      error.message || 'Speichern fehlgeschlagen. Du kannst dieselbe Aktion erneut versuchen.';
  } finally {
    end(controller);
  }
}

function exportRecipe() {
  const prompt = value('studio-prompt').trim();
  if (!prompt || !selected.size) return;
  const id =
    (value('studio-title').trim() || prompt)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48)
      .replace(/-+$/g, '') || 'short';
  const recipe = {
    id,
    prompt,
    brand: value('studio-brand-notes').trim(),
    duration: Number(value('studio-duration')),
    channels: [...selected],
    timezone: 'Europe/Berlin',
    time: '09:00',
    days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
    count: 1,
    brandColor: value('studio-color')
  };
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(recipe, null, 2) + '\n'], {type: 'application/json'}));
  link.href = url;
  link.download = id + '-rezept.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice('Serienrezept exportiert.');
}

for (const [id, panel] of [
  ['studio-tab-short', 'short'],
  ['studio-tab-text', 'text']
]) {
  const tab = byId(id);
  tab.addEventListener('click', () => chooseTab(panel));
  tab.addEventListener('keydown', event => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next =
        event.key === 'Home' ? 'short' : event.key === 'End' ? 'text' : panel === 'short' ? 'text' : 'short';
      chooseTab(next, {focus: true});
    }
  });
}
byId('studio-brief').addEventListener('submit', createStoryboard);
for (const id of ['studio-generate-cancel', 'studio-text-cancel', 'studio-image-cancel'])
  byId(id).addEventListener('click', () => {
    activeOperation?.controller.abort();
    notice('KI-Erstellung abgebrochen.');
  });
byId('studio-manual').addEventListener('click', () => {
  const duration = Number(value('studio-duration'));
  scenes = Array.from({length: Math.ceil(duration / 15)}, (_, index) => ({
    heading: '',
    text: '',
    seconds: Math.min(15, duration - index * 15)
  }));
  sceneIndex = 0;
  showStoryboard();
  byId('studio-title').focus();
});
byId('studio-scene-add').addEventListener('click', () => addScene());
byId('studio-scene-earlier').addEventListener('click', () => moveScene(-1));
byId('studio-scene-later').addEventListener('click', () => moveScene(1));
byId('studio-scene-delete').addEventListener('click', () => {
  if (scenes.length < 2) return;
  clearRendered();
  scenes.splice(sceneIndex, 1);
  changeScene(Math.min(sceneIndex, scenes.length - 1));
});
byId('studio-scene-list').addEventListener('click', event => {
  const button = event.target.closest('button[data-scene]');
  if (button) changeScene(Number(button.dataset.scene));
});
for (const [id, prop] of [
  ['studio-scene-heading', 'heading'],
  ['studio-scene-text', 'text'],
  ['studio-scene-seconds', 'seconds']
]) {
  byId(id).addEventListener('input', event => updateScene(event.target, prop));
}
byId('studio-scene-seconds').addEventListener('change', () => {
  if (!byId('studio-scene-seconds').validity.valid)
    notice('Ungültige Dauer. ' + scenes[sceneIndex].seconds + ' Sek. bleiben erhalten.');
  setValue('studio-scene-seconds', scenes[sceneIndex].seconds);
  updateControls();
});
for (const id of ['studio-title', 'studio-color'])
  byId(id).addEventListener('input', () => {
    clearRendered();
    paintPreview();
  });
byId('studio-image').addEventListener('change', event => setAsset(event.target, 'scene'));
byId('studio-image-generate').addEventListener('click', createSceneImage);
document.addEventListener('takt-ai-changed', () => void probeAI());
byId('studio-voice').addEventListener('click', () => {
  if (activeOperation || !scenes.length) return;
  const origin = scenes;
  const script =
    scenes
      .map(item => item.text || item.heading)
      .join('\n')
      .trim() || value('studio-prompt');
  openAIDesk({
    mode: 'voice',
    brands,
    target: null,
    source: script,
    script,
    audio: async file => {
      if (origin !== scenes || activeOperation) throw Error('Storyboard prüfen.');
      if (!shortRenderCapability({audio: true}).supported)
        throw Error('Dieser Browser unterstützt keinen Export mit Ton. Nutze den Download.');
      if (audio && !confirm('Bisherige Tonspur ersetzen?')) throw Error('Bisherige Tonspur bleibt erhalten.');
      setAsset({files: [file]}, 'audio');
    }
  });
});
byId('studio-audio').addEventListener('change', event => setAsset(event.target, 'audio'));
byId('studio-image-clear').addEventListener('click', () => {
  clearRendered();
  delete scenes[sceneIndex].image;
  showAssetNames();
  paintPreview();
});
byId('studio-audio-clear').addEventListener('click', () => {
  clearRendered();
  audio = null;
  showAssetNames();
  paintPreview();
});
for (const id of ['studio-caption', 'studio-tags', 'studio-alt'])
  byId(id).addEventListener('input', invalidateSave);
for (const id of ['studio-prompt', 'studio-text-source', 'studio-text-result'])
  byId(id).addEventListener('input', updateControls);
byId('clips-open').addEventListener('click', () => {
  if (!activeOperation) openClips({brandId: brands.id, selected: [...selected], channels: destinations.channels});
});
byId('studio-render').addEventListener('click', makeVideo);
byId('studio-save-guidance').addEventListener('click', event => {
  const id = event.currentTarget.getAttribute('aria-controls');
  const target =
    id === 'studio-channels' ? byId(id).querySelector('input:enabled') || byId('channel-details') : byId(id);
  target.focus({preventScroll: true});
  byId(id).scrollIntoView({
    block: 'center',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  });
});
byId('studio-render-cancel').addEventListener('click', () => activeOperation?.controller.abort());
byId('studio-save').addEventListener('click', saveDraft);
byId('studio-recipe').addEventListener('click', exportRecipe);
byId('studio-text-mode').addEventListener('change', updateTask);
byId('studio-text-form').addEventListener('submit', createText);
byId('studio-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(value('studio-text-result'));
    notice('Text kopiert.');
  } catch {
    byId('studio-text-result').select();
    notice('Text markiert.');
  }
});
byId('studio-accept').addEventListener('click', () => {
  if (
    value('studio-caption').trim() &&
    value('studio-caption') !== value('studio-text-result') &&
    !window.confirm('Bisherigen Beitragstext ersetzen?')
  )
    return;
  setValue('studio-caption', value('studio-text-result'));
  invalidateSave();
  chooseTab('short');
  byId('studio-caption').focus();
});
// A return from TikTok review may already have an upload in progress.
document.addEventListener('visibilitychange', refreshTikTokReview);
window.addEventListener('pagehide', () => {
  if (activeOperation?.name !== 'save') activeOperation?.controller.abort();

  preview.release();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) preview.repaint();
});
if (!shortRenderCapability().supported)
  byId('studio-render-note').textContent = 'Videorendering ist in diesem Browser nicht verfügbar.';
selectInitialTab();
probeAI();
refreshChannels();
updateControls();
