import {projectionDialog} from './projection-dialog.js';
import {tracePhoto} from './trace-dialog.js';
import {photoFrames, photoFilters} from '../workflows/design-model.mjs';
import {detachPanorama} from './panorama.js';
import {retouchPhoto} from './retouch.js';
import {recolorDialog} from './recolor-dialog.js';
import {cutout} from './cutout.js';
import {effectControls} from './effect-controls.js';
import {presetPhoto, photoPaintKeys} from './photo-presets.js';
import {range} from './appearances.js';
import {applyPhotoLook, cropDefaults, filterDefaults, toneDefaults} from './styling.js';
import {sourceBox} from './photo-paint.js';
import {cropAspect, focalPoint, focusPhoto} from './photo-geometry.js';
import {clamp, degrees} from './layers.js';
import {btn, small, esc, tabs} from './ui.js';

const imageTabs = [
  ['filter', 'Filter'],
  ['tone', 'Regler'],
  ['effects', 'Effekte'],
  ['frame', 'Rahmen']
];
const aspects = [
  ['square', '1:1', 1],
  ['portrait', '4:5', 0.8],
  ['story', '9:16', 0.5625],
  ['wide', '16:9', 16 / 9]
];
const flipTools = item =>
  small('flip', 'flip', 'Horizontal spiegeln', '', `aria-pressed="${item.flip}"`) +
  small('flip-y', 'flip-y', 'Vertikal spiegeln', '', `aria-pressed="${!!item.flipY}"`);
const amount = (name, field, item, def = 0) =>
  range(name, field, {[field]: item[field] ?? def}, 0, 100, 1, 100, '%');

function cropControls(item) {
  const scale = (...args) => range(...args).replace('data-range=', 'data-crop-range data-range=');
  return `<div class="gd-panel-stack">
    <div class="gd-mode-row">${tabs(
      [
        ['cover', 'Füllen'],
        ['contain', 'Einpassen']
      ],
      item.fit,
      'photo-fit'
    )}</div>
    ${btn('auto-crop', 'sparkles', 'Motiv zentrieren', 'gd-soft')}
    ${scale('Zoom', 'zoom', item, 100, 500, 1, 100, '%')}
    <div class="gd-two-fields">
      ${scale('Horizontal', 'panX', item, 0, 100, 1, 100, '%')}
      ${scale('Vertikal', 'panY', item, 0, 100, 1, 100, '%')}
    </div>
    ${scale('Ausrichten', 'tilt', {tilt: item.tilt || 0}, -180, 180, 1, 1, '°')}
    <div class="gd-row gd-turns">
       ${small('turn', 'undo', '90° nach links', '-90')}
       ${small('turn', 'redo', '90° nach rechts', '90')}
       ${flipTools(item)}
    </div>
    <h3>Seitenverhältnis</h3>
    <div class="gd-mode-row">${tabs([['base', 'Vorlage'], ...aspects.map(([key, label]) => [key, label])], aspects.find(e => Math.abs(e[2] - item.w / item.h) < 0.001)?.[0] || 'base', 'crop-aspect')}</div>
    ${btn('reset-crop', 'refresh', 'Zuschnitt zurücksetzen', 'gd-outline')}
  </div>`;
}
export function frameOptions(item) {
  return `<div class="gd-preset-grid gd-frame-grid">${Object.entries(photoFrames)
    .map(
      ([name, label]) =>
        `<button type="button" class="gd-preset" data-gd="${item ? 'frame' : 'new-frame'}" data-value="${name}" ${item ? `aria-pressed="${(item.frame || (item.radius === 50 ? 'oval' : 'rect')) === name}"` : ''}>
    <canvas aria-hidden="true" data-mask="${name}" data-art="${esc(item?.source || 'art:beach')}"></canvas><span>${label}</span></button>`
    )
    .join('')}</div>`;
}
function frameControls(item) {
  return `${frameOptions(item)}
    ${!item.frame || item.frame === 'rect' ? range('Ecken', 'radius', item, 0, 50, 1, 1, '%') : ''}
    <div class="gd-edge-control">
    ${range('Rand', 'border', {border: item.border || 0}, 0, 15, 0.5, 100, '%')}
    <input type="color" data-edge aria-label="Randfarbe" value="${item.edgeColor || '#ffffff'}"></div>
    ${btn('unframe', 'box', 'Rahmen lösen', 'gd-outline')}`;
}
function filterControls(item) {
  return `${amount('Intensität', 'intensity', item, 1)}
    <div class="gd-preset-grid gd-photo-filters">${Object.entries(photoFilters)
      .map(
        ([key, title]) =>
          `<button type="button" class="gd-preset" data-gd="filter" data-value="${key}" aria-pressed="${key === (item.filter || 'original')}">
     <canvas data-filter="${key}" data-art="${esc(item.source)}" aria-hidden="true"></canvas>
     <span>${title}</span></button>`
      )
      .join('')}</div>`;
}
function toneControls(item) {
  const photo = {...toneDefaults, ...item};
  return `${btn('auto-tone', 'sparkles', 'Automatisch anpassen', 'gd-soft')}
    ${range('Helligkeit', 'brightness', photo, 0, 200, 1, 100, '%')}
    ${range('Kontrast', 'contrast', photo, 0, 200, 1, 100, '%')}
    ${range('Sättigung', 'saturation', photo, 0, 200, 1, 100, '%')}
    ${range('Wärme', 'temperature', photo, -100, 100, 1, 100)}
    ${range('Farbton', 'hue', photo, -180, 180, 1, 1, '°')}
    ${amount('Vignette', 'vignette', photo)}
    ${amount('Weichzeichnen', 'blur', photo)}
    ${btn('reset-tone', 'refresh', 'Korrekturen zurücksetzen', 'gd-outline')}`;
}
export function photoPanel({s, stage, photoTab}) {
  if (stage.crop) return cropControls(stage.crop);
  const tab = photoTab || 'filter',
    item = s.item;
  const counts = s.layers.filter(
    l => l.type === 'photo' && !l.locked && !l.hidden && l.id !== 'logo' && l !== item
  ).length;
  return `<div class="gd-panel-stack gd-adjust">
    <div class="gd-mode-row gd-photo-tabs">${tabs(imageTabs, tab, 'photo-tab')}</div>
    ${
      tab === 'frame'
        ? frameControls(item)
        : `
      <div class="gd-row gd-photo-edits">
        ${btn('retouch', 'heal', 'Retusche', 'gd-outline')}
        ${small('compare', 'eye', 'Vorher · Gedrückt halten für das Original', '', 'aria-pressed="false"')}
        ${btn('cutout', 'cutout', 'Freistellen', 'gd-outline')}
      </div>
      <div class="gd-row gd-photo-edits">${btn('panorama', 'panorama', item.panorama ? 'Panorama bearbeiten' : 'Panorama', item.panorama ? 'gd-soft' : 'gd-outline')}${item.panorama ? small('detach-panorama', 'image', 'Einzelfoto mit ganzem Motiv verwenden') : ''}</div>
      ${item.id === 'mockup-print' ? btn('mockup', 'mockup', 'Mockup bearbeiten', 'gd-soft') : ''}
      ${btn('perspective', 'perspective', item.projection ? 'Perspektive bearbeiten' : 'Perspektive', item.projection ? 'gd-soft' : 'gd-outline')}
      ${btn('trace-photo', 'trace', 'In Pfade umwandeln', 'gd-outline')}
      ${btn('recolor', 'palette', item.recolor ? 'Farbtausch · ' + item.recolor.spots.length : 'Farbtausch', item.recolor ? 'gd-soft' : 'gd-outline')}
      ${tab === 'tone' ? toneControls(item) : tab === 'effects' ? effectControls(item) : filterControls(item)}
      ${counts ? btn('look-page', 'brush', 'Auf ' + counts + ' weitere' + (counts === 1 ? 's Foto' : ' Fotos') + ' anwenden', 'gd-outline') : ''}
    `
    }
  </div>`;
}

// Estimate a restrained exposure and contrast correction from the centre of
// the luminance distribution. Ignore transparent padding of isolated products.
export function autoTone(data) {
  const histogram = new Uint32Array(256);
  let samples = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 160) continue;
    const y = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    histogram[y]++;
    samples++;
  }
  if (!samples) return {brightness: 1, contrast: 1, saturation: 1};
  function quantile(p) {
    let count = samples * p;
    for (let i = 0; i < 256; i++) if ((count -= histogram[i]) <= 0) return i;
    return 255;
  }
  const round = n => Math.round(n * 100) / 100;
  const center = quantile(0.5),
    width = quantile(0.96) - quantile(0.04);
  return {
    brightness: round(clamp(1 + (133 - center) / 345, 0.88, 1.3)),
    contrast: round(clamp(1 + (225 - width) / 520, 0.97, 1.24)),
    saturation: 1.07
  };
}
function sample(image, item) {
  if (!image) throw Error('Foto wird noch geladen.');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  const {x, y, w, h} = sourceBox(image, item.source);
  ctx.drawImage(image, x, y, w, h, 0, 0, 96, 96);
  return ctx.getImageData(0, 0, 96, 96);
}

export function previewOriginal(ctx, show) {
  const item = ctx.s.item;
  if (item?.type !== 'photo' || ctx.stage.crop) return;
  const original = {...item, ...toneDefaults, ...filterDefaults};
  for (const key of photoPaintKeys) delete original[key];
  delete original.projection;
  ctx.stage.layerPreview(show ? original : null);
  ctx.root.querySelector('[data-gd="compare"]')?.setAttribute('aria-pressed', String(show));
}

const cropActions = ['turn', 'reset-crop', 'photo-fit', 'crop-aspect', 'flip', 'flip-y', 'auto-crop'];
export function cropAction(ctx, key, value) {
  const {stage, s} = ctx;
  const item = stage.crop;
  if (item && cropActions.includes(key)) {
    const base = stage.cropBase;
    const props = {};
    if (key === 'auto-crop') {
      const image = ctx.pictures.get(item.source);
      const focus = focalPoint(sample(image, item));
      Object.assign(props, focusPhoto(item, sourceBox(image, item.source), focus));
    }
    if (key === 'photo-fit') Object.assign(props, {fit: value, zoom: 1, panX: 0.5, panY: 0.5});
    if (key === 'reset-crop') Object.assign(props, base, cropDefaults);
    if (key === 'turn') props.tilt = degrees((item.tilt || 0) + Number(value));
    if (key === 'flip') props.flip = !item.flip;
    if (key === 'flip-y') props.flipY = !item.flipY;
    if (key === 'crop-aspect') {
      const ratio = aspects.find(e => e[0] === value)?.[2];
      const {x, y, w, h} = ratio ? cropAspect(base, ratio) : base;
      Object.assign(props, {x, y, w, h});
    }
    stage.adjustCrop(props, true);
    return true;
  }
  if (!item && key === 'crop' && s.item?.type === 'photo') {
    ctx.beforeCrop = ctx.panel;
    stage.cropMode(true);
    ctx.selectPanel('photo');
    return true;
  }
  if (!item) return false;
  if (['fit', 'zoom', 'help'].includes(key)) return false;
  const cancel = ['cancel-crop', 'undo'].includes(key);
  stage.cropMode(false, !cancel);
  ctx.selectPanel(ctx.beforeCrop || '');
  return cancel || ['finish-crop', 'crop', 'close-panel'].includes(key);
}
export function photoAction(ctx, key, value) {
  const {s, pictures, stage, selectPanel} = ctx;
  const item = s.item;
  if (item?.type !== 'photo' || item.locked) return;
  switch (key) {
    case 'perspective':
      return projectionDialog(ctx);
    case 'recolor':
      return recolorDialog(ctx);
    case 'detach-panorama':
      return s.patch(detachPanorama);
    case 'trace-photo':
      return tracePhoto(ctx);
    case 'retouch':
      return retouchPhoto(ctx);
    case 'cutout':
      return cutout(ctx);
    case 'photo-tab':
      ctx.photoTab = value;
      selectPanel('photo');
      return;
    case 'frame':
      return s.patch({frame: value, radius: 0});
    case 'flip-y':
      return s.patch(l => (l.flipY = !l.flipY));
    case 'filter':
      stage.layerPreview(null);
      return s.patch({filter: value, intensity: 1});
    case 'photo-preset':
      stage.layerPreview(null);
      return s.patch(l => {
        const next = presetPhoto(l, ...value.split(':'));
        if (next === l) return;
        for (const key of photoPaintKeys) delete l[key];
        Object.assign(l, next);
      });
    case 'reverse-duo':
      if (item.duoLow) return s.patch({duoLow: item.duoHigh, duoHigh: item.duoLow});
      return;
    case 'reset-tone':
      return s.patch(toneDefaults);
    case 'auto-tone':
      return s.patch(autoTone(sample(pictures.get(item.source), item).data));
    case 'unframe': {
      const image = pictures.get(item.source);
      if (!image) return;
      const {w, h} = sourceBox(image, item.source);
      const k = Math.min(item.w / w, item.h / h);
      return s.patch(l => {
        l.x += (l.w - w * k) / 2;
        l.y += (l.h - h * k) / 2;
        Object.assign(l, {...cropDefaults, w: w * k, h: h * k, fit: 'contain', radius: 0});
        for (const name of ['grid', 'frame', 'border', 'edgeColor']) delete l[name];
      });
    }
    case 'look-page':
      s.change((doc, page) => {
        for (const target of page.layers) {
          if (
            target.type === 'photo' &&
            target !== item &&
            !target.locked &&
            !target.hidden &&
            target.id !== 'logo'
          )
            applyPhotoLook(target, item);
        }
      });
      ctx.notify('Bildlook auf diese Seite angewendet.');
  }
}
