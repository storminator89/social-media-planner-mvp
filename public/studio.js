import {brandPicker} from './ai-brands.js';
import {saveImage} from './ai-gallery.js';
import {showModels, modelHeader} from './ai-model.js';
import {openAIDesk} from './ai-desk.js';
import {channelIconName,createActionIcon} from './takt-icons.js';
import {CHANNELS} from './model.js';
import {createTaktStore} from './data-client/takt-adapter.mjs';
import {channelDisclosure} from './composer-shelf.js';
import {scenePlayer} from './scene-player.js';
import {shortPreviewPainter, renderShort, shortRenderCapability} from './short-renderer.js';
import {openClips} from './clips.js';
import {loadStudioChannels, newStudioDraftId, saveStudioDraft, studioTikTokHandoff, studioVideoCaptionOptional} from './studio-drafts.js';

const byId = id => document.getElementById(id);
const value = id => byId(id).value;
const setValue = (id, value) => { byId(id).value = value; };
const maxScenes = 8;
const maxMediaSize = 20 * 1024 * 1024;
const sceneAssetTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']);
const tasks = {
  caption: ['Thema und Stichpunkte', 'Schreibe einen Beitrag aus den Stichpunkten.'],
  improve: ['Ausgangstext', 'Verbessere den Text. Erhalte Bedeutung und Fakten.'],
  hashtags: ['Beitragstext oder Thema', 'Schlage passende, konkrete Hashtags vor.'],
  first_comment: ['Beitragstext', 'Entwirf den ersten Kommentar zum Beitrag.'],
  reply: ['Kommentar und Kontext', 'Entwirf eine respektvolle Antwort auf den Kommentar.'],
  insights: ['Kennzahlen und Beobachtungen', 'Analysiere die angegebenen Daten. Nenne konkrete nächste Schritte und kennzeichne fehlende Kennzahlen.'],
};

let scenes = [];
let sceneIndex = 0;
let audio = null;
let rendered = null;
let previewAsset = null;
let activeOperation = null;
let aiEnabled = false;
let imageEnabled = false;
let channels = [];
let writingTask = null;
let draftId = null;
let savedId = null;
let reviewVersion = 0;
let automaticAlt = '';
let saveWasUncertain = false;
let noticeTimer;
const updateChannelCount = channelDisclosure(byId('studio-channels'),document.querySelector('.studio-platforms legend span'));
let drawPreview;
const player = scenePlayer(byId('studio-player'), {
  onScene(index) {
    sceneIndex = index;
    showStoryboard({fromPlayer:true});
  },
  paint: paintFrame
});
const selected = new Set();
const channelTexts = new Map();
let paletteVersion=0,studioPreset=null;
async function brandColors(id){
  const version=++paletteVersion;
  const host=byId('studio-palette'),picker=byId('studio-color');
  host.replaceChildren();host.hidden=true;
  const apply=color=>{
    if(activeOperation)return;
    picker.value=color;
    picker.dispatchEvent(new Event('input',{bubbles:true}));
    studioPreset=picker.value;
  };
  if(!id){if(studioPreset&&picker.value===studioPreset)apply(picker.defaultValue);return}
  try{
    const reply=await fetch('/api/ai/knowledge/palette',{credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{'X-Planner-Request':'1','X-Takt-Brand':id},signal:AbortSignal.timeout(10000)});
    const {colors}=await reply.json();
    if(version!==paletteVersion||brands.id!==id)return;
    if(!reply.ok||!Array.isArray(colors)||!colors.length){if(studioPreset&&picker.value===studioPreset)apply(picker.defaultValue);return}
    for(const color of colors){
      const choice=document.createElement('button');
      choice.type='button';choice.title='Akzent '+color;choice.setAttribute('aria-label',choice.title);
      choice.style.backgroundColor=color;choice.onclick=()=>apply(color);
      host.append(choice);
    }
    host.hidden=false;
    if(picker.value===(studioPreset||picker.defaultValue))apply(colors[0]);
  }catch{if(version===paletteVersion&&studioPreset&&picker.value===studioPreset)apply(picker.defaultValue)}
}
const brands=brandPicker(byId('studio-brand'),{warn:notice,changed:brandColors});

for (const node of document.querySelectorAll('[data-icon]')) node.prepend(createActionIcon(node.dataset.icon));
for (const node of document.querySelectorAll('[data-trailing-icon]')) node.append(createActionIcon(node.dataset.trailingIcon));

function notice(message = '') {
  const box = byId('studio-notice');
  clearTimeout(noticeTimer);
  box.hidden = !message;
  box.textContent = message;
  if (message && !message.endsWith('…')) noticeTimer = setTimeout(() => { box.hidden = true; }, 6500);
}

async function probeAI() {
  const status = byId('studio-service');
  try {
    const response = await fetch('/api/ai/status', {cache: 'no-store'});
    if (response.ok) {
      const settings = await response.json();
      if(settings.choices || aiEnabled || imageEnabled){
        showModels(byId('story-model'),settings,'text');
        showModels(byId('writing-model'),settings,'text');
        showModels(byId('scene-model'),settings,'image');
      }
      aiEnabled = settings.enabled === true;
      imageEnabled = settings.imageEnabled === true;
    }
  } catch {
    // Studio rendering and draft editing work independently of the text model.
  }
  status.textContent = aiEnabled ? 'KI bereit' : imageEnabled ? 'Bild-KI bereit' : 'KI nicht eingerichtet';
  status.classList.toggle('is-ready', aiEnabled || imageEnabled);
  byId('studio-generate').hidden = !aiEnabled;
  if(aiEnabled){
    byId('studio-writing-title').textContent='Schreibhilfe';
    byId('studio-text-mode').closest('label').hidden=false;
    byId('studio-text-prompt').closest('label').hidden=false;
    byId('studio-text-generate').closest('.studio-actions').hidden=false;
    byId('studio-result-title').textContent='Vorschlag';
    byId('studio-text-result-label').textContent='Textvorschlag bearbeiten';
    byId('studio-text-result').placeholder='Hier erscheint der Textvorschlag';
    updateTask();
  }
  if (!aiEnabled) {
    // Preserve imported notes (including analysis) but don't offer a disabled AI workflow.
    byId('studio-writing-title').textContent = 'Notizen';
    byId('studio-text-source-label').textContent = location.hash === '#analysis' ? 'Kennzahlen' : 'Stichpunkte';
    byId('studio-text-mode').closest('label').hidden = true;
    byId('studio-text-prompt').closest('label').hidden = true;
    byId('studio-text-generate').closest('.studio-actions').hidden = true;
    byId('studio-result-title').textContent = 'Dein Text';
    byId('studio-text-result-label').textContent = 'Text bearbeiten';
    byId('studio-text-result').placeholder = 'Text schreiben …';
    writingTask = 'caption';
  }
  byId('studio-manual').classList.toggle('primary', !aiEnabled);
  byId('studio-manual').classList.toggle('quiet', aiEnabled);
  updateControls();
}

function totalSeconds() {
  return scenes.reduce((total, scene) => total + scene.seconds, 0);
}

function updateControls() {
  const busy = Boolean(activeOperation);
  byId('clips-open').disabled=busy;
  byId('studio-player').inert = busy;
  if (busy) player.pause();
  byId('studio-brand').inert=busy;
  const captionReady = value('studio-caption').trim() || [...selected].some(channel => channelTexts.get(channel)?.trim()) ||
    studioVideoCaptionOptional([...selected],value('studio-title'));
  const altReady = value('studio-alt').trim();
  const missing = !selected.size ? ['studio-channels','Kanal wählen'] :
    !captionReady ? ['studio-caption','Beitragstext ergänzen'] : !altReady ? ['studio-alt','Videobeschreibung ergänzen'] : null;
  byId('studio-generate').disabled = busy || !aiEnabled || !value('studio-prompt').trim();
  byId('studio-text-generate').disabled = busy || !aiEnabled || !value('studio-text-source').trim();
  byId('studio-generate-cancel').hidden = activeOperation?.name !== 'storyboard';
  byId('studio-text-cancel').hidden = activeOperation?.name !== 'text';
  byId('studio-manual').disabled = busy;
  byId('studio-manual').hidden = Boolean(scenes.length);
  const durationInvalid = Boolean(scenes.length) && !byId('studio-scene-seconds').validity.valid;
  byId('studio-seconds-note').hidden = !durationInvalid;
  byId('studio-render').disabled = busy || !shortRenderCapability({audio: Boolean(audio)}).supported || !scenes.length ||
    durationInvalid || totalSeconds() > 60;
  byId('studio-save').disabled = busy || durationInvalid || !rendered || Boolean(savedId || missing);
  const renderButton = byId('studio-render');
  const renderIcon = rendered ? 'refresh' : 'play';
  if (renderButton.dataset.icon !== renderIcon) {
    renderButton.dataset.icon = renderIcon;
    renderButton.querySelector('svg').replaceWith(createActionIcon(renderIcon));
    renderButton.querySelector('span').textContent = renderButton.title = rendered ? 'Neu erstellen' : 'Video erstellen';
  }
  const next = byId('studio-save-guidance');
  next.hidden = Boolean(savedId || !rendered || !missing);
  next.disabled = busy;
  if (!next.hidden) {
    next.setAttribute('aria-controls',missing[0]);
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
    'studio-title', 'studio-scene-heading', 'studio-scene-text', 'studio-scene-seconds',
    'studio-color', 'studio-audio', 'studio-image-clear', 'studio-audio-clear'
  ]) byId(id).disabled = busy;
  for (const id of ['studio-caption', 'studio-tags', 'studio-alt']) byId(id).readOnly = activeOperation?.name === 'save';
  byId('studio-prompt').readOnly = activeOperation?.name === 'storyboard';
  byId('studio-duration').disabled = activeOperation?.name === 'storyboard';
  for (const id of ['studio-text-mode', 'studio-text-prompt', 'studio-text-source']) {
    byId(id).disabled = activeOperation?.name === 'text';
  }
  for (const input of document.querySelectorAll('#studio-channels input')) input.disabled = busy || input.dataset.inactive === 'true';
  for (const input of document.querySelectorAll('#studio-channel-texts textarea')) input.readOnly = activeOperation?.name === 'save';
  for (const button of byId('studio-scene-list').querySelectorAll('button')) button.disabled = busy;
  const output = value('studio-text-result').trim();
  byId('studio-copy').disabled = !output;
  byId('studio-accept').disabled = !output || busy || !['caption', 'improve'].includes(writingTask);
}

function chooseTab(panel, {focus = false, changeHash = true} = {}) {
  const text = panel === 'text';
  if (text) player.pause();
  const shortTab = byId('studio-tab-short');
  const textTab = byId('studio-tab-text');
  for (const [tab, selected] of [[shortTab, !text], [textTab, text]]) {
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  byId('studio-short').hidden = text;
  byId('studio-write').hidden = !text;
  if (focus) (text ? textTab : shortTab).focus();
  if (changeHash) {
    const url = new URL(location.href);
    url.hash = text ? value('studio-text-mode') === 'insights' ? '#analysis' : '#writing' : '';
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

function channelList(list) {
  channels = list;
  const controls = channels.map(channel => {
    const label = document.createElement('label');
    label.className = 'studio-channel';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = channel.id;
    checkbox.dataset.inactive = String(!channel.enabled);
    checkbox.disabled = !channel.enabled;
    checkbox.checked = channel.enabled && selected.has(channel.id);
    const icon = createActionIcon(channelIconName(channel.platform ?? channel.id));
    const platform = CHANNELS.find(item => item.id === (channel.platform ?? channel.id));
    if (platform) icon.style.color = platform.color;
    const name = document.createElement('span');
    name.textContent = label.title = channel.name;
    label.append(checkbox, icon, name);
    return label;
  });
  byId('studio-channels').replaceChildren(...controls);
  updateChannelCount();
  updateControls();
}

async function refreshChannels() {
  try {
    const params=new URLSearchParams(location.search);
    const draftId=params.get('draft');
    const ideaId = draftId||params.get('idea');
    if (!ideaId || !/^[A-Za-z0-9_-]{1,100}$/.test(ideaId) || byId('studio-short').hidden) {
      channelList(await loadStudioChannels());
      return;
    }
    const state = await createTaktStore({channels: CHANNELS, timezone: 'Europe/Berlin'}).load();
    channelList(state.channels);
    if (!value('studio-prompt') && !byId('studio-short').hidden) {
      const idea = state.posts.find(post => post.id === ideaId &&
        (draftId?['draft','scheduled'].includes(post.status):post.status==='idea'));
      if (idea) {
        const title = idea.title?.trim();
        const text = idea.text.trim();
        const prompt = !title || text.split('\n', 1)[0].trim() === title ? text :
          [title, text].filter(Boolean).join('\n\n');
        setValue('studio-prompt', prompt.slice(0, 2000).toWellFormed());
        if(draftId){
          setValue('studio-duration','30');
          setValue('studio-title',title?.slice(0,120)??'');
          setValue('studio-caption',text.slice(0,2200).toWellFormed());
          const ids=idea.channels.filter(id=>state.channels.some(c=>c.id===id&&c.enabled));
          if(ids.length){selected.clear();ids.forEach(id=>selected.add(id));channelList(state.channels)}
        }
        updateControls();
      }
    }
  } catch {
    channelList(CHANNELS.map(({id, name}) => ({id, name, enabled: true})));
  }
}

function showChannelTexts() {
  const controls = channels.filter(channel => selected.has(channel.id)).map(channel => {
    const label = document.createElement('label');
    label.className = 'studio-field';
    label.textContent = channel.name;
    const input = document.createElement('textarea');
    input.rows = 2;
    input.maxLength = 4000;
    input.placeholder = 'Basistext übernehmen';
    input.value = channelTexts.get(channel.id) ?? '';
    input.addEventListener('input', () => {
      channelTexts.set(channel.id, input.value);
      invalidateSave();
    });
    label.append(input);
    return label;
  });
  byId('studio-channel-texts').replaceChildren(...controls);
  byId('studio-channel-details').hidden = !controls.length;
  if (controls.some(label => label.querySelector('textarea').value.trim())) byId('studio-channel-details').open = true;
}

async function refreshTikTokReview() {
  const version = ++reviewVersion;
  const link = byId('studio-tiktok-upload');
  link.hidden = true;
  link.removeAttribute('href');
  const id = savedId;
  if (!id || document.hidden || !rendered || !selected.has('tiktok')) return;
  const href = await studioTikTokHandoff(id);
  if (!href || version !== reviewVersion || savedId !== id || draftId !== id) return;
  link.href = href;
  link.hidden = false;
}

function invalidateSave() {
  if (savedId || draftId && !saveWasUncertain && activeOperation?.name !== 'save') {
    savedId = null;
    draftId = null;
    byId('studio-open-draft').hidden = true;
    void refreshTikTokReview();
    byId('studio-render-note').textContent = '';
  }
  updateControls();
}

function clearRendered() {
  if (rendered) {
    const video = byId('studio-video');
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(rendered.url);
    rendered = null;
  }
  byId('studio-video').hidden = true;
  byId('studio-download').hidden = true;
  byId('studio-download').removeAttribute('href');
  byId('studio-save-options').hidden = true;
  byId('studio-render-note').textContent = '';
  invalidateSave();
}

function storyboard() {
  return {title: value('studio-title').trim(), scenes: scenes.map(({heading, text, seconds}) =>
    ({heading: heading.trim(), text: text.trim(), seconds}))};
}

function showPreviewAsset(file) {
  if (previewAsset?.file === file) return previewAsset.ready ? previewAsset.element : undefined;
  if (previewAsset) {
    previewAsset.element.pause?.();
    previewAsset.element.removeAttribute('src');
    previewAsset.element.load?.();
    URL.revokeObjectURL(previewAsset.url);
    previewAsset = null;
  }
  if (!(file instanceof Blob) || !sceneAssetTypes.has(file.type) || !file.size || file.size > maxMediaSize) return;
  const video = file.type.startsWith('video/');
  const element = document.createElement(video ? 'video' : 'img');
  if (video) {
    element.muted = true;
    element.playsInline = true;
    element.preload = 'auto';
  }
  // The display URL always belongs to a media-only Blob. Keep the original
  // File only for identity checks and export, never as a URL or markup.
  const media = new Blob([file], {type: file.type});
  const asset = {file, element, url: URL.createObjectURL(media), ready: false};
  previewAsset = asset;
  element.addEventListener(video ? 'loadeddata' : 'load', () => {
    if (previewAsset !== asset) return;
    asset.ready = true;
    player.repaint();
  }, {once: true});
  if (video) element.addEventListener('seeked', () => {
    if (previewAsset === asset && element.paused) player.repaint();
  });
  element.src = asset.url;
}

function paintFrame({index, local, progress}, playing) {
  const image = showPreviewAsset(scenes[index].image ?? null);
  if (image?.tagName === 'VIDEO') {
    // Match the export, including the last frame of footage shorter than a scene.
    const seek = Math.min(local, Math.max(0,image.duration - .04));
    if (!playing) image.pause();
    if (Number.isFinite(seek) && Math.abs(image.currentTime - seek) > (playing ? .25 : .04)) {
      image.currentTime = seek;
    }
    if (playing && image.paused && local < image.duration && !previewAsset.blocked) {
      const current = previewAsset;
      image.play().catch(() => { if (image.paused) current.blocked = true; });
    }
  }
  drawPreview(index, image, progress);
}

function paintPreview() {
  const canvas = byId('studio-canvas');
  byId('studio-cover').hidden = scenes.length !== 0;
  canvas.hidden = !scenes.length || Boolean(rendered);
  if (canvas.hidden) {
    player.reset([]);
    showPreviewAsset(null);
    drawPreview = null;
    return;
  }
  drawPreview = shortPreviewPainter(canvas, {
    title: value('studio-title').trim() || 'Short',
    scenes: scenes.map(({heading, text}, index) => ({
      heading: heading.trim() || (text.trim() ? '' : 'Szene ' + (index + 1)), text: text.trim(), seconds: 1
    }))
  }, value('studio-color'));
  player.reset(scenes, sceneIndex);
}

function showSceneLengths() {
  const time = totalSeconds();
  byId('studio-length').textContent = time + ' / 60 Sek.';
  byId('studio-length').classList.toggle('is-overflow', time > 60);
}

function sceneButton(index) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button studio-scene-tab';
  button.dataset.scene = index;
  const title = document.createElement('span'), duration = document.createElement('small');
  const label = 'Szene ' + (index + 1), heading = scenes[index].heading.trim();
  title.textContent = heading || label;
  duration.textContent = scenes[index].seconds + ' s';
  button.append(title, duration);
  button.setAttribute('aria-pressed', String(index === sceneIndex));
  button.setAttribute('aria-label', [label, heading, duration.textContent].filter(Boolean).join(', '));
  return button;
}

function showAssetNames() {
  byId('studio-image-name').textContent = scenes[sceneIndex]?.image?.name ?? '';
  byId('studio-image-clear').hidden = !scenes[sceneIndex]?.image;
  byId('studio-audio-name').textContent = audio?.name ?? '';
  byId('studio-audio-clear').hidden = !audio;
}

function showStoryboard({fromPlayer=false}={}) {
  byId('studio-storyboard').hidden = !scenes.length;
  byId('studio-scene-list').replaceChildren(...scenes.map((_scene, index) => sceneButton(index)));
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
  byId('studio-scene-list').querySelector('[data-scene="' + next + '"]')?.focus();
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
    byId('studio-scene-list').children[sceneIndex]?.replaceWith(sceneButton(sceneIndex));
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

async function generate(payload, signal) {
  const response = await fetch('/api/ai/generate', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'X-Planner-Request': '1',
      ...brands.headers(),...modelHeader(byId(payload.kind==='short'?'story-model':'writing-model'))},
    body: JSON.stringify(payload),
    signal,
  });
  const reply = await response.json().catch(() => null);
  if (!response.ok || !reply?.result) throw new Error(reply?.error?.message || 'KI-Vorschlag war nicht verfügbar.');
  return reply.result;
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
    const response = await generate({...brief('short'), prompt, duration: Number(value('studio-duration'))}, controller.signal);
    clearRendered();
    scenes = response.scenes.map(({heading, text, seconds}) => ({heading, text, seconds}));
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
  if (kind === 'scene' && !sceneAssetTypes.has(file.type)) {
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
    value('studio-title').trim(), scene.heading.trim(), scene.text.trim(), value('studio-brand-notes').trim()
  ].filter(Boolean).join('\n').slice(0, 2000).toWellFormed();
  notice('Bild wird erstellt …');
  try {
    const response = await fetch('/api/ai/image', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Planner-Request': '1', ...brands.headers(), ...modelHeader(byId('scene-model'))},
      body: JSON.stringify({prompt}),
      signal: controller.signal,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error?.message || 'Das KI-Bild war nicht verfügbar.');
    }
    const image = await response.blob();
    if (image.type !== 'image/png' || image.size === 0 || image.size > maxMediaSize) {
      throw new Error('Das KI-Bild hat ein ungültiges Format.');
    }
    clearRendered();
    scene.image = new File([image], 'KI-Szene-' + (sceneIndex + 1) + '.png', {type: 'image/png'});
    showAssetNames();
    paintPreview();
    try {
      await saveImage(scene.image);
      notice('Bild in Szene und Mediathek gespeichert.');
    } catch {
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
  byId('studio-progress-box').hidden = false;
  byId('studio-progress').value = 0;
  byId('studio-render-note').textContent = 'Video wird gerendert …';
  try {
    const result = await renderShort(draft, {
      images: scenes.map(scene => scene.image ?? null), audio, brandColor: value('studio-color'),
      signal: controller.signal, onProgress: progress => { byId('studio-progress').value = progress * 100; }
    });
    const renderBox = byId('studio-render').getBoundingClientRect();
    const watching = !document.hidden && renderBox.height && renderBox.bottom > 0 && renderBox.top < innerHeight;
    const url = URL.createObjectURL(result.file);
    rendered = {...result, url};
    byId('studio-video').src = url;
    byId('studio-video').hidden = false;
    const download = byId('studio-download');
    download.href = url;
    download.download = result.file.name;
    download.hidden = false;
    byId('studio-save-options').hidden = false;
    const duration = result.duration.toLocaleString('de-DE', {maximumFractionDigits: 1});
    byId('studio-render-note').textContent = duration + ' Sek. · ' + (result.file.type === 'video/mp4' ? 'MP4' : 'WebM');
    if (!value('studio-alt').trim() || value('studio-alt') === automaticAlt) {
      automaticAlt = [draft.title, ...draft.scenes.flatMap(({heading, text}) => [heading, text])].filter(Boolean).join('. ').slice(0, 2000);
      setValue('studio-alt', automaticAlt);
    }
    // Short screens may lose the top of the player when the export form
    // appears. Keep it in sight only while the user is still watching.
    if (watching) requestAnimationFrame(() => {
      if (rendered?.url !== url || document.hidden) return;
      const preview = byId('studio-preview');
      const bounds = preview.getBoundingClientRect();
      const top = document.querySelector('.sky-bar')?.getBoundingClientRect().bottom || 0;
      if (bounds.height && (bounds.top < top || bounds.bottom > innerHeight))
        preview.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    });
  } catch (error) {
    byId('studio-render-note').textContent = controller.signal.aborted ? 'Rendern abgebrochen.' : error.message;
  } finally {
    byId('studio-progress-box').hidden = true;
    paintPreview();
    end(controller);
  }
}

async function saveDraft() {
  if (!rendered) return;
  const controller = begin('save');
  if (!controller) return;
  draftId ??= newStudioDraftId();
  byId('studio-render-note').textContent = 'Entwurf wird gespeichert …';
  try {
    const {id} = await saveStudioDraft({
      id: draftId, file: rendered.file, title: value('studio-title').trim(), caption: value('studio-caption').trim(),
      channels: [...selected], channelTexts: Object.fromEntries([...channelTexts].filter(([id, text]) => selected.has(id) && text.trim())),
      tags: value('studio-tags').split(',').map(tag => tag.trim()).filter(Boolean), altText: value('studio-alt').trim()
    });
    savedId = id;
    saveWasUncertain = false;
    const link = byId('studio-open-draft');
    link.href = '/#drafts?post=' + encodeURIComponent(id);
    link.lastChild.textContent = 'Entwurf öffnen';
    link.hidden = false;
    byId('studio-render-note').textContent = 'Im Planer als Entwurf gespeichert.';
    if(brands.id)try{await brands.bind([id],brands.id,false)}
    catch{byId('studio-render-note').textContent='Entwurf gespeichert. Bitte Marke im Beitrag prüfen.'}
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
    byId('studio-render-note').textContent = error.message || 'Speichern fehlgeschlagen. Du kannst dieselbe Aktion erneut versuchen.';
  } finally {
    end(controller);
  }
}

function exportRecipe() {
  const prompt = value('studio-prompt').trim();
  if (!prompt || !selected.size) return;
  const id = (value('studio-title').trim() || prompt).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/g, '') || 'short';
  const recipe = {id, prompt, brand: value('studio-brand-notes').trim(), duration: Number(value('studio-duration')),
    channels: [...selected], timezone: 'Europe/Berlin', time: '09:00', days: ['mon','tue','wed','thu','fri','sat','sun'],
    count: 1, brandColor: value('studio-color')};
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(recipe, null, 2) + '\n'], {type: 'application/json'}));
  link.href = url;
  link.download = id + '-rezept.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice('Serienrezept exportiert.');
}

for (const [id, panel] of [['studio-tab-short', 'short'], ['studio-tab-text', 'text']]) {
  const tab = byId(id);
  tab.addEventListener('click', () => chooseTab(panel));
  tab.addEventListener('keydown', event => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 'short' : event.key === 'End' ? 'text' : panel === 'short' ? 'text' : 'short';
      chooseTab(next, {focus: true});
    }
  });
}
byId('studio-brief').addEventListener('submit', createStoryboard);
for (const id of ['studio-generate-cancel', 'studio-text-cancel', 'studio-image-cancel']) byId(id).addEventListener('click', () => {
  activeOperation?.controller.abort();
  notice('KI-Erstellung abgebrochen.');
});
byId('studio-manual').addEventListener('click', () => {
  const duration = Number(value('studio-duration'));
  scenes = Array.from({length: Math.ceil(duration / 15)}, (_, index) =>
    ({heading: '', text: '', seconds: Math.min(15, duration - index * 15)}));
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
for (const [id, prop] of [['studio-scene-heading', 'heading'], ['studio-scene-text', 'text'], ['studio-scene-seconds', 'seconds']]) {
  byId(id).addEventListener('input', event => updateScene(event.target, prop));
}
byId('studio-scene-seconds').addEventListener('change', () => {
  if (!byId('studio-scene-seconds').validity.valid) notice('Ungültige Dauer. ' + scenes[sceneIndex].seconds + ' Sek. bleiben erhalten.');
  setValue('studio-scene-seconds', scenes[sceneIndex].seconds);
  updateControls();
});
for (const id of ['studio-title', 'studio-color']) byId(id).addEventListener('input', () => {
  clearRendered();
  paintPreview();
});
byId('studio-image').addEventListener('change', event => setAsset(event.target, 'scene'));
byId('studio-image-generate').addEventListener('click', createSceneImage);
document.addEventListener('takt-ai-changed',()=>void probeAI());
byId('studio-voice').addEventListener('click',()=>{
  if(activeOperation||!scenes.length)return;
  const origin=scenes;
  const script=scenes.map(item=>item.text||item.heading).join('\n').trim()||value('studio-prompt');
  openAIDesk({mode:'voice',brands,target:null,source:script,script,audio:async file=>{
    if(origin!==scenes||activeOperation)throw Error('Storyboard prüfen.');
    if(!shortRenderCapability({audio:true}).supported)throw Error('Dieser Browser unterstützt keinen Export mit Ton. Nutze den Download.');
    if(audio&&!confirm('Bisherige Tonspur ersetzen?'))throw Error('Bisherige Tonspur bleibt erhalten.');
    setAsset({files:[file]},'audio');
  }});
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
byId('studio-channels').addEventListener('change', event => {
  if (event.target.checked) selected.add(event.target.value);
  else selected.delete(event.target.value);
  showChannelTexts();
  invalidateSave();
});
for (const id of ['studio-caption', 'studio-tags', 'studio-alt']) byId(id).addEventListener('input', invalidateSave);
for (const id of ['studio-prompt', 'studio-text-source', 'studio-text-result']) byId(id).addEventListener('input', updateControls);
byId('clips-open').addEventListener('click',()=>{
  if(!activeOperation)openClips({brandId:brands.id,selected:[...selected],channels});
});
byId('studio-render').addEventListener('click', makeVideo);
byId('studio-save-guidance').addEventListener('click', event => {
  const id = event.currentTarget.getAttribute('aria-controls');
  const target = id === 'studio-channels' ? byId(id).querySelector('input:enabled') || byId('channel-details') : byId(id);
  target.focus({preventScroll:true});
  byId(id).scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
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
  if (value('studio-caption').trim() && value('studio-caption') !== value('studio-text-result') &&
      !window.confirm('Bisherigen Beitragstext ersetzen?')) return;
  setValue('studio-caption', value('studio-text-result'));
  invalidateSave();
  chooseTab('short');
  byId('studio-caption').focus();
});
// A return from TikTok review may already have an upload in progress.
document.addEventListener('visibilitychange', refreshTikTokReview);
window.addEventListener('pagehide', () => {
  if (activeOperation?.name !== 'save') activeOperation?.controller.abort();
  showPreviewAsset(null);
});
if (!shortRenderCapability().supported) byId('studio-render-note').textContent = 'Videorendering ist in diesem Browser nicht verfügbar.';
selectInitialTab();
probeAI();
refreshChannels();
updateControls();
