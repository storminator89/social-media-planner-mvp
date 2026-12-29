import {blendPanel} from './blend-panel.js';
import {canFill} from './photo-fill.js';
import {gradientLink} from './gradient-panel.js';
import {newLayerStyle} from './style-engine.js';
import {designShapes, designWeights, textEffects} from '../workflows/design-model.mjs';
import {fontWeight, atStyle} from './text.js';
import {createLayer, centerBox, shorter} from './layers.js';
import {activeValue} from './toolbar.js';
import {btn, esc, icon, small, tabs} from './ui.js';
import {drawLayer} from './render.js';
import {colorTargets} from './palette.js';

const palette = [
  '#ffffff',
  '#f7f4e8',
  '#d0d6df',
  '#8f93a0',
  '#1b1933',
  '#000000',
  '#ffd0ca',
  '#ff8a75',
  '#f4472e',
  '#d61427',
  '#b63557',
  '#6c1843',
  '#fff165',
  '#ffde89',
  '#ffb239',
  '#ea701e',
  '#9a5329',
  '#442317',
  '#deff5d',
  '#b0e8a9',
  '#64c777',
  '#00a26a',
  '#03755e',
  '#043533',
  '#bdebf4',
  '#4ad0ef',
  '#0094de',
  '#1c59ed',
  '#2544c2',
  '#10135d',
  '#f9c9f3',
  '#ff82bd',
  '#d772ec',
  '#9d82fe',
  '#7241dd',
  '#462c83'
];
export function range(label, field, layer, min, max, step = 1, scale = 1, suffix = '') {
  const value = Math.round(layer[field] * scale * 100) / 100;
  return `<label class="gd-slider"><span>${label}<output>${value}${suffix}</output></span>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-range="${field}" data-unit="${suffix}" data-scale="${scale}"></label>`;
}
const radius = l => range('Ecken', 'radius', l, 0, 50, 1, 1, '%');
function swatch(color, key, chosen) {
  return `<button type="button" class="gd-swatch" title="${esc(color)}" aria-label="Farbe ${esc(color)}"
   data-gd="${key}" data-value="${esc(color)}" aria-pressed="${color === chosen}">${color === chosen ? icon('check') : ''}</button>`;
}
export function paintSamples(container) {
  container.querySelectorAll('.gd-swatch').forEach(button => {
    button.style.backgroundColor = button.dataset.value;
  });
}
function documentColors(s) {
  const colors = new Set();
  for (const p of s.data.pages) {
    if (p.background !== 'transparent') colors.add(p.background);
    for (const stop of p.gradient?.stops || []) colors.add(stop.color);
    for (const l of p.layers) {
      if (l.color) colors.add(l.color);
      for (const stop of l.gradient?.stops || []) colors.add(stop.color);
      if (l.border && l.edgeColor) colors.add(l.edgeColor);
      for (const name of ['shadowColor', 'duoLow', 'duoHigh', 'shadeColor']) if (l[name]) colors.add(l[name]);
      if (l.effect && l.effect !== 'none') colors.add(l.accent);
      for (const mark of l.marks || [])
        for (const v of [mark.style.color, mark.style.highlight]) if (v) colors.add(v);
    }
  }
  return [...colors].slice(0, 30);
}
export function currentColor(s, ink, range) {
  if (ink === 'background' || !s.item) return s.page.background;
  if (ink === 'accent') return s.item.accent;
  return activeValue(s.item, range, ink) || '#ffe770';
}
function textureLink(item) {
  if (!canFill(item)) return '';
  return `<div class="gd-fill-links">${btn('photo-fill', 'image', item.photoFill ? 'Fotofüllung ändern' : 'Fotofüllung', item.photoFill ? 'gd-soft' : 'gd-outline')}
  ${item.photoFill ? small('photo-fill-reset', 'x', 'Fotofüllung entfernen') : ''}</div>`;
}
export function colorPanel(s, field, range, photoColors = [], brandColors = [], swap) {
  const color = currentColor(s, field, range),
    item = s.item;
  const count = swap?.to === color && swap.from !== color ? colorTargets(s.data, swap.from).length : 0;
  const hue = color === 'transparent' ? '#ffffff' : color;
  const options =
    item?.type === 'text'
      ? [
          ['color', 'Text'],
          ['highlight', 'Markierung'],
          ['accent', 'Effekt']
        ]
      : [];
  const swatches = values =>
    `<div class="gd-palette">${values.map(c => swatch(c, 'swatch', color)).join('')}</div>`;
  return `<div class="gd-panel-stack">
    ${options.length ? `<div class="gd-mode-row">${options.map(([k, label]) => btn('colors', '', label, 'gd-tab', k, `aria-pressed="${k === field}"`)).join('')}</div>` : ''}
    ${gradientLink(s, field)}
    ${field === 'color' ? textureLink(item) : ''}
    <div class="gd-color-row"><input type="color" aria-label="Farbe wählen" value="${hue}" data-hue>
      <input type="text" aria-label="Hex-Farbcode" data-hex value="${hue}" maxlength="7" spellcheck="false">
      ${typeof window.EyeDropper === 'function' ? small('eyedropper', 'palette', 'Farbe vom Bildschirm aufnehmen') : ''}
    </div>
    ${field === 'background' ? btn('transparent', '', 'Transparenter Hintergrund', 'gd-outline', '', `aria-pressed="${color === 'transparent'}"`) : ''}
    ${field === 'highlight' ? btn('no-mark', '', 'Markierung entfernen', 'gd-outline') : ''}
    ${count ? btn('replace-ink', 'brush', swap.from.toUpperCase() + ' überall ersetzen (' + count + ')', 'gd-soft') : ''}
    ${brandColors.length ? `<h3>Marktfarben</h3>${swatches(brandColors)}` : ''}
    <h3>Im Design</h3>${swatches(documentColors(s))}
    ${photoColors.length ? `<h3>Aus Bildern</h3>${swatches(photoColors)}` : ''}
    <h3>Palette</h3>${swatches(palette)}
  </div>`;
}
export function shapeGrid(chosen = '', keys = Object.keys(designShapes)) {
  return `<div class="gd-shape-grid">${keys
    .map(k => [k, designShapes[k]])
    .map(
      ([k, name]) =>
        `<button type="button" data-gd="shape" data-value="${k}" title="${name}" aria-label="${name}" aria-pressed="${chosen === k}"><canvas aria-hidden="true"></canvas></button>`
    )
    .join('')}</div>`;
}
export function drawShapes(container) {
  container.querySelectorAll('.gd-shape-grid canvas').forEach(canvas => {
    const shape = canvas.parentElement.dataset.value;
    canvas.width = canvas.height = 120;
    const ctx = canvas.getContext('2d');
    const box = shape === 'line' ? {x: 8, y: 54, w: 104, h: 12} : {x: 10, y: 10, w: 100, h: 100};
    drawLayer(ctx, createLayer('shape', box, {shape, color: '#302854'}));
  });
}
export function shapeElement(s, shape) {
  const edge = shorter(s.size) * 0.35;
  const w = ['line', 'arrow', 'scribble', 'wave'].includes(shape) ? edge * 1.35 : edge;
  const h = shape === 'line' ? edge * 0.06 : w > edge ? edge * 0.52 : edge;
  const color = s.page.background === '#6852df' ? '#ffbf6b' : '#6852df';
  return createLayer('shape', centerBox(s.size, w, h), {shape, color, ...newLayerStyle(s.page, 'shape')});
}
const effectLook = Object.keys(textEffects);
function numeric(label, field, value, min, max) {
  return `<label>${label}<input type="number" step="any" min="${min}" max="${max}" data-position="${field}" value="${Math.round(value * 100) / 100}"></label>`;
}
function position(s) {
  const item = s.item;
  const buttons = (options, action) =>
    options.map(([key, label]) => btn(action, '', label, 'gd-outline', key)).join('');
  return `<div class="gd-panel-stack"><h3>Reihenfolge</h3>
   <div class="gd-alignment gd-order-buttons">
   ${buttons(
     [
       ['up', 'Nach vorne'],
       ['down', 'Nach hinten'],
       ['front', 'Ganz vor'],
       ['back', 'Ganz zurück']
     ],
     'order'
   )}</div>
   ${btn('panel', 'gridlines', 'Hilfslinien', 'gd-soft', 'guides')}
   ${s.ids.length >= 2 && !s.grouped ? btn('arrange', 'gridlines', 'Als Raster anordnen', 'gd-outline') : ''}
   <h3>Ausrichten</h3><div class="gd-alignment">
   ${buttons(
     [
       ['left', 'Links'],
       ['center', 'Mittig'],
       ['right', 'Rechts'],
       ['top', 'Oben'],
       ['middle', 'Zentral'],
       ['bottom', 'Unten']
     ],
     'align'
   )}</div>
   ${
     s.ids.length > 2
       ? `<h3>Verteilen</h3><div class="gd-alignment gd-order-buttons">${buttons(
           [
             ['spread-x', 'Horizontal'],
             ['spread-y', 'Vertikal']
           ],
           'align'
         )}</div>`
       : ''
   }
   ${
     item
       ? `<h3>Maße in Pixeln</h3>
    <div class="gd-two-fields">${numeric('Breite', 'w', item.w, 1, 16384)}${numeric('Höhe', 'h', item.h, 1, 16384)}
    ${numeric('X', 'x', item.x, -16384, 16384)}${numeric('Y', 'y', item.y, -16384, 16384)}</div>
    ${range('Drehung', 'angle', item, -180, 180, 1, 1, '°')}`
       : ''
   }
  </div>`;
}
export function lookPanel(key, s, selection) {
  const item = s.item;
  switch (key) {
    case 'position':
      return position(s);
    case 'opacity':
      return `<div class="gd-panel-stack">${range('Deckkraft', 'opacity', s.selected[0], 0, 100, 1, 100, '%')}${blendPanel(s)}</div>`;
    case 'lists':
      return `<div class="gd-actions">${btn('letters', 'bullets', 'Aufzählung', '', 'bullet')}
      ${btn('letters', 'numbered', 'Nummerierung', '', 'number')}
      ${btn('letters', 'checklist', 'Checkliste', '', 'check')}</div>`;
    case 'spacing':
      return `<div class="gd-panel-stack">
      ${designWeights[item.font] ? range('Schriftstärke', 'weight', {weight: fontWeight(item)}, ...designWeights[item.font], 10) : ''}
      ${range('Zeilenabstand', 'leading', item, 0.75, 2, 0.01)}
      ${range('Buchstabenabstand', 'tracking', item, -10, 50, 1, 100, '%')}
      ${btn('normal-space', 'refresh', 'Abstände zurücksetzen', 'gd-outline')}
      <h3>Im Textfeld</h3>
      <div class="gd-mode-row">${tabs(
        [
          ['fixed', 'Feste Höhe'],
          ['auto', 'Mitwachsen']
        ],
        item.autoHeight ? 'auto' : 'fixed',
        'text-height'
      )}</div>
      <div class="gd-mode-row">${tabs(
        [
          ['top', 'Oben'],
          ['middle', 'Mittig'],
          ['bottom', 'Unten']
        ],
        item.valign || 'middle',
        'valign'
      )}</div>
      <h3>Zeichen</h3>
      <div class="gd-mode-row">${tabs(
        [
          ['super', 'x²  Hoch'],
          ['sub', 'x₂  Tief']
        ],
        atStyle(item, selection?.from || 0, 'script'),
        'script'
      )}</div>
      ${btn('clear-styles', 'clearType', 'Formatierung löschen', 'gd-outline')}</div>`;
    case 'shape':
      return `<div class="gd-panel-stack">${radius(item)}${shapeGrid(item.shape)}</div>`;
    case 'effects':
      return `<div class="gd-panel-stack">${textureLink(item)}<div class="gd-effects">${effectLook.map(k => `<button data-gd="effect" data-value="${k}" aria-pressed="${item.effect === k}"><b>Aa</b><span>${esc(textEffects[k])}</span></button>`).join('')}</div>
      ${!['none', 'gradient'].includes(item.effect) ? range('Stärke', 'strength', {strength: item.strength ?? 1}, 5, 250, 1, 100, '%') : ''}
      ${item.effect === 'gradient' ? gradientLink(s, 'color') : !['none', 'hollow'].includes(item.effect) ? btn('colors', 'palette', 'Effektfarbe', 'gd-outline', 'accent') : ''}
      <div class="gd-separator"></div>
      ${btn('text-path', 'route', item.letterPath ? 'Textpfad bearbeiten' : 'Text auf Pfad', 'gd-soft')}
      ${
        item.letterPath
          ? btn('unbend', 'undo', 'Gerader Text', 'gd-plain')
          : `${range('Biegung', 'bend', {bend: item.bend || 0}, -180, 180, 1, 1, '°')}
      <div class="gd-mode-row">${tabs(
        [
          ['100', 'Bogen'],
          ['0', 'Gerade'],
          ['-100', 'Mulde']
        ],
        String(item.bend || 0),
        'bend'
      )}</div>`
      }
      </div>`;
    default:
      return '';
  }
}
