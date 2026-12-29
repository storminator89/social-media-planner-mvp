import {designBrushes} from '../workflows/design-model.mjs';
import {btn, esc, icon} from './ui.js';
import {clamp, shorter} from './layers.js';
import {newLayerStyle, contrast} from './style-engine.js';
import {strokeWidth, restroke} from './stroke-geometry.js';
import {paintStroke} from './stroke-paint.js';

const sizes = {pen: 11, brush: 25, marker: 48, neon: 15, dots: 18, dashes: 13, arrow: 13};
const colors = ['#231f38', '#ffffff', '#ff456c', '#ff9941', '#ffdb40', '#31b28e', '#2484ff', '#6b4df9'];
const tools = {...designBrushes, erase: 'Radierer'};
const defaultWidth = (s, brush) => Math.max(1, Math.round(((sizes[brush] || 11) * shorter(s.size)) / 1080));
const editStroke = ctx => ctx.panel === 'stroke' && ctx.s.item?.shape === 'ink' && !ctx.s.locked;

export function drawingOptions(ctx) {
  if (editStroke(ctx)) {
    const layer = ctx.s.item;
    return {
      brush: layer.stroke.brush,
      width: strokeWidth(layer),
      color: layer.color,
      smooth: layer.stroke.smooth
    };
  }
  const {s} = ctx;
  const ink =
    newLayerStyle(s.page, 'shape').color ||
    (s.page.background === 'transparent' || contrast('#231f38', s.page.background) > 4.5
      ? '#231f38'
      : '#ffffff');
  return (ctx.pens ??= {
    brush: 'pen',
    color: ink,
    width: defaultWidth(s, 'pen'),
    widths: {},
    smooth: true,
    straight: false,
    assist: true
  });
}

export const drawEntry =
  () => `<button type="button" class="gd-draw-start" data-gd="start-draw" aria-keyshortcuts="D">
 <svg viewBox="0 0 64 34" aria-hidden="true"><path d="M5 22Q14 2 22 9T35 21Q43 10 55 10" fill="none" stroke="#f8a6bb" stroke-linecap="round" stroke-width="9"/><path d="M5 18C17 -6 22 44 31 16S37 35 46 20Q53 11 59 16" stroke="#3b318f" stroke-width="3" stroke-linecap="round" fill="none"/></svg>
 <b>Zeichnen</b><kbd>D</kbd></button>`;

export function drawPanel(ctx) {
  const edit = editStroke(ctx),
    settings = drawingOptions(ctx);
  const {color, brush, smooth, straight} = settings;
  const width = Math.max(1, Math.round(settings.width));
  const max = Math.min(1000, Math.max(width, Math.round(shorter(ctx.s.size) * 0.12)));
  const palette = [...new Set([...(ctx.s.page.style?.colors || []), ...colors])].slice(0, 8);
  const list = Object.entries(edit ? designBrushes : tools)
    .map(
      ([id, title]) =>
        `<button type="button" class="gd-tip" data-gd="choose-tip" data-value="${id}" aria-pressed="${brush === id}" title="${id === 'erase' ? 'Ganze Striche entfernen' : title}">${id === 'erase' ? icon('eraser') : '<canvas width="184" height="48" aria-hidden="true"></canvas>'}<span>${title}</span></button>`
    )
    .join('');
  const option = (id, title, checked) =>
    `<label class="gd-check"><input type="checkbox" data-stroke="${id}" ${checked ? 'checked' : ''}>${title}</label>`;
  return `<div class="gd-draw-panel">
   <div class="gd-tips" role="group" aria-label="Stiftspitze">${list}</div>
   ${
     brush === 'erase'
       ? `<div class="gd-erase-note">Strich berühren zum Entfernen.</div>`
       : `
   <div class="gd-draw-paints" role="group" aria-label="Zeichenfarbe">
     <input type="color" aria-label="Eigene Stiftfarbe" data-stroke="color" value="${esc(color)}">
     ${palette.map(c => `<button type="button" data-gd="tip-color" data-value="${esc(c)}" aria-label="Farbe ${esc(c)}" aria-pressed="${color === c}"></button>`).join('')}
   </div>
   <label class="gd-stroke-width"><span>Stärke</span><input type="range" min="1" max="${max}" step="1" value="${width}" data-stroke="width"><output>${width} px</output></label>
   <div class="gd-row gd-stroke-options">${option('smooth', 'Glätten', smooth)}${edit ? '' : option('straight', 'Gerade', straight)}</div>`
   }
   ${edit ? curveTools(ctx.s.item) : brush !== 'erase' && !straight ? `<div class="gd-draw-assist">${option('assist', 'Halten für Formen', settings.assist)}</div>` : ''}
   ${edit ? btn('close-panel', 'check', 'Fertig', 'gd-primary') : ''}
  </div>`;
}

function curveTools(item) {
  const path = item.stroke.points;
  if (path.length < 4) return '';
  const open = path[0] !== path.at(-2) || path[1] !== path.at(-1);
  const wide = item.w > strokeWidth(item) * 2,
    high = item.h > strokeWidth(item) * 2;
  const list = [];
  if (open) list.push(['line', 'Linie'], ['arc', 'Bogen']);
  if (wide && high) list.push(['oval', 'Oval'], ['rect', 'Rechteck'], ['triangle', 'Dreieck']);
  return `<div class="gd-curve-tools">${list.map(([id, text]) => btn('curve-preset', 'draw-' + id, '', 'gd-icon gd-soft', id, `title="${text}" aria-label="${text}"`)).join('')}</div>`;
}
export function paintNibs(root) {
  const sample = Array.from({length: 35}, (_, i) => ({x: 14 + 4.5 * i, y: 25 + 10 * Math.sin(i / 5 - 2.9)}));
  root.querySelectorAll('.gd-tip canvas').forEach(canvas => {
    const brush = canvas.parentElement.dataset.value;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    paintStroke(ctx, sample, {
      brush,
      width: {pen: 5, brush: 16, marker: 21, neon: 8, dots: 8, dashes: 5, arrow: 6}[brush],
      smooth: true,
      color: brush === 'neon' ? '#6741ff' : brush === 'marker' ? '#ff8b19' : '#302655'
    });
    ctx.restore();
  });
  for (const b of root.querySelectorAll('[data-gd="tip-color"]')) b.style.backgroundColor = b.dataset.value;
}

export function chooseTip(ctx, key, value) {
  const {s} = ctx;
  const edit = editStroke(ctx);
  if (!edit && ctx.panel !== 'draw') return;
  const drawing = drawingOptions(ctx);
  if (key === 'tip-color') {
    if (!/^#[a-f0-9]{6}$/i.test(value)) return;
    if (edit) return s.patch({color: value});
    drawing.color = value;
  } else {
    if (!Object.hasOwn(edit ? designBrushes : tools, value)) return;
    if (edit) return s.patch(restroke(s.item, {brush: value}));
    drawing.widths[drawing.brush] = drawing.width;
    if (value === 'erase' && drawing.brush !== 'erase') drawing.previous = drawing.brush;
    drawing.brush = value;
    drawing.width = drawing.widths[value] || defaultWidth(s, value);
  }
  ctx.selectPanel('draw');
}

export function strokeInput(ctx, input, commit) {
  const {s} = ctx,
    edit = editStroke(ctx);
  if (!edit && ctx.panel !== 'draw') return;
  const key = input.dataset.stroke;
  const options = drawingOptions(ctx);
  let value;
  if (key === 'width') {
    value = clamp(input.valueAsNumber, 1, 1000);
    input.parentElement.querySelector('output').textContent = value + ' px';
  } else if (key === 'color') {
    value = input.value;
    for (const b of ctx.root.querySelectorAll('[data-gd="tip-color"]'))
      b.setAttribute('aria-pressed', String(b.dataset.value === value));
  } else if (key === 'smooth' || key === 'straight' || key === 'assist') value = input.checked;
  else return;
  if (edit) {
    if (key === 'straight') return;
    if (commit) {
      ctx.update('change');
      return;
    }
    const patch = key === 'color' ? {color: value} : restroke(s.item, {[key]: value});
    s.patch(patch, 'ink-' + key, 'input');
  } else {
    options[key] = value;
    if (key === 'straight' && commit) ctx.selectPanel('draw');
  }
}
