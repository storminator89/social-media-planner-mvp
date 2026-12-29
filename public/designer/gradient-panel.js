import {
  assignFill,
  clearFill,
  direction,
  fillBox,
  legacyFill,
  addStop,
  reverseStops,
  makeGradient,
  gradientTypes,
  angleAxis,
  gradientPaint,
  supportsGradient
} from './gradients.js';
import {gradientPresets, gradientCount, paintKey} from './gradient-presets.js';
import {btn, esc, icon, small} from './ui.js';
import {clamp} from './layers.js';
import {pagePalette} from './palette.js';

function current(ctx) {
  const {s} = ctx;
  if (s.ids.length && !supportsGradient(s.item)) return null;
  const layer = s.item || s.page,
    fill = legacyFill(layer);
  const selected = clamp(ctx.gradIndex || 0, 0, (fill?.stops.length || 1) - 1);
  return {layer, fill, selected, box: fillBox(layer, s.size)};
}
export function gradientLink(s, field) {
  if (field !== 'background' && (field !== 'color' || !supportsGradient(s.item))) return '';
  const layer = field === 'background' ? s.page : s.item;
  return `<button type="button" class="gd-btn gd-outline gd-grad-link" data-gd="open-gradient" data-value="${esc(field)}"><span class="gd-grad-demo"></span>${legacyFill(layer) ? 'Verlauf bearbeiten' : 'Farbverlauf'}${icon('chevron-right')}</button>`;
}
export function paintGradientLink(s, body) {
  const el = body.querySelector('.gd-grad-demo');
  if (!el) return;
  const target = el.parentElement.dataset.value === 'background' ? s.page : s.item;
  const fill = legacyFill(target);
  if (fill) el.style.backgroundImage = paintKey(fill);
}
const range = (
  key,
  name,
  value,
  min,
  max,
  unit
) => `<label class="gd-slider"><span>${name}<output>${value}${unit}</output></span>
 <input data-grad-input="${key}" type="range" min="${min}" max="${max}" step="1" value="${value}" data-unit="${unit}" aria-label="${name}"></label>`;
function stopEditor({fill, selected, box}) {
  const stops = fill.stops,
    stop = stops[selected];
  const middle = selected > 0 && selected < stops.length - 1;
  const types = Object.entries(gradientTypes)
    .map(([id, label]) => btn('grad-kind', '', label, 'gd-tab', id, `aria-pressed="${fill.kind === id}"`))
    .join('');
  return `<div class="gd-mode-row">${types}</div>
  <div class="gd-grad-live">
    <canvas aria-hidden="true"></canvas>
    <div class="gd-grad-stops">${stops.map((s, i) => `<button type="button" class="gd-grad-stop" data-gd="grad-select" data-value="${i}" aria-pressed="${i === selected}" aria-label="Farbpunkt ${i + 1}, ${s.at} Prozent" title="${s.color} · ${s.at} %"></button>`).join('')}</div>
  </div>
  <div class="gd-grad-buttons">
   <label title="Farbe wählen"><input type="color" aria-label="Farbe des Farbpunkts" data-grad-input="color" value="${esc(stop.color)}"></label>
   <input type="text" spellcheck="false" maxlength="7" aria-label="Hex-Farbcode" data-grad-input="hex" value="${esc(stop.color)}">
   ${small('grad-add', 'plus', 'Farbpunkt hinzufügen', '', stops.length >= 5 ? 'disabled' : '')}
   ${small('grad-remove', 'minus', 'Farbpunkt entfernen', '', stops.length <= 2 ? 'disabled' : '')}
   ${small('grad-reverse', 'flip', 'Farben umkehren')}
  </div>
  ${middle ? range('at', 'Position', stop.at, stops[selected - 1].at + 1, stops[selected + 1].at - 1, '%') : ''}
  ${range('opacity', 'Deckkraft', stop.opacity, 0, 100, '%')}
  ${range('angle', 'Winkel', direction(fill, box), 0, 359, '°')}`;
}

export function gradientsPanel(ctx) {
  const active = current(ctx);
  if (!active) return '';
  const brand = ctx.library.index.market?.profile?.colors;
  const photo = pagePalette(ctx.s.page, ctx.pictures);
  ctx.gradSamples = gradientPresets(brand, photo);
  const {fill} = active;
  const count = ctx.gradSamples.length - gradientCount;
  const sample = (swatch, i) =>
    `<button type="button" data-gd="grad-use" data-value="${i}" title="${esc(swatch.name)}" aria-label="${esc(swatch.name)}">${i < count ? `<span>${esc(swatch.name)}</span>` : ''}</button>`;
  return `<div class="gd-panel-stack gd-grad-panel">
   <div class="gd-grad-top">${btn('colors', 'chevron-left', 'Farben', 'gd-plain', ctx.s.item ? 'color' : 'background')}${fill ? btn('grad-solid', '', 'Einfarbig', 'gd-plain') : ''}</div>
   ${fill ? stopEditor(active) : btn('grad-new', 'plus', 'Eigener Verlauf', 'gd-soft')}
   ${count ? `<div class="gd-grad-custom">${ctx.gradSamples.slice(0, count).map(sample).join('')}</div>` : ''}
   <div class="gd-grad-presets">${ctx.gradSamples
     .slice(count)
     .map((swatch, i) => sample(swatch, i + count))
     .join('')}</div>
   ${fill ? btn('close-panel', 'check', 'Fertig', 'gd-primary') : ''}
 </div>`;
}
function drawPreview(ctx, body, fill = current(ctx)?.fill) {
  if (!fill) return;
  const canvas = body.querySelector('.gd-grad-live canvas');
  if (!canvas) return;
  canvas.width = 540;
  canvas.height = 132;
  const pen = canvas.getContext('2d');
  pen.fillStyle = gradientPaint(pen, {...fill, kind: 'linear', axis: [0, 500, 1000, 500]}, 500, 132, 20);
  pen.fillRect(0, 0, 540, 132);
  body.querySelectorAll('.gd-grad-stop').forEach((el, i) => {
    const stop = fill.stops[i];
    el.style.backgroundColor = stop.color;
    el.style.left = stop.at + '%';
    el.setAttribute('aria-label', 'Farbpunkt ' + (i + 1) + ', ' + stop.at + ' Prozent');
    el.title = stop.color + ' · ' + stop.at + ' %';
  });
}
function preset(ctx, id) {
  const {kind, axis, stops} = ctx.gradSamples[id];
  return {kind, axis, stops};
}
function draggableStops(ctx, body) {
  const track = body.querySelector('.gd-grad-stops');
  if (!track) return;
  track.onpointerdown = e => {
    const button = e.target.closest('.gd-grad-stop');
    const active = current(ctx);
    if (!button || e.button !== 0 || !active?.fill) return;
    const i = Number(button.dataset.value);
    const {layer} = active;
    const fill = structuredClone(active.fill);
    if (!i || i === fill.stops.length - 1) return;
    const bounds = track.getBoundingClientRect();
    const original = fill.stops[i].at;
    let moved = false;
    button.setPointerCapture(e.pointerId);
    button.onpointermove = event => {
      if (event.pointerId !== e.pointerId || ctx.busy()) return;
      const delta = event.clientX - e.clientX;
      if (!moved && Math.abs(delta) < 3) return;
      moved = true;
      fill.stops[i].at = clamp(
        original + Math.round((delta / bounds.width) * 100),
        fill.stops[i - 1].at + 1,
        fill.stops[i + 1].at - 1
      );
      const preview = structuredClone(ctx.s.page);
      assignFill(layer.type ? preview.layers.find(l => l.id === layer.id) : preview, fill);
      ctx.stage.previewPage(preview);
      drawPreview(ctx, body, fill);
    };
    button.onpointerup =
      button.onpointercancel =
      button.onlostpointercapture =
        event => {
          if (event.pointerId !== e.pointerId) return;
          button.onpointermove =
            button.onpointerup =
            button.onpointercancel =
            button.onlostpointercapture =
              null;
          if (!moved) return;
          ctx.stage.previewPage();
          if (event.type === 'pointerup' && current(ctx)?.layer === layer && track.isConnected) {
            ctx.gradIndex = i;
            if (ctx.s.change(() => assignFill(layer, fill))) return;
          }
          drawPreview(ctx, body);
        };
  };
}
export function showGradients(ctx, body) {
  drawPreview(ctx, body);
  draggableStops(ctx, body);
  const {s, stage} = ctx;
  for (const el of body.querySelectorAll('[data-gd="grad-use"]')) {
    const fill = preset(ctx, el.dataset.value);
    el.style.backgroundImage = paintKey(fill);
    const preview = () => {
      if (ctx.panel !== 'gradient' || ctx.busy()) return;
      const page = structuredClone(s.page);
      const target = s.item ? page.layers.find(l => l.id === s.item.id) : page;
      if (!target) return;
      assignFill(target, fill);
      stage.previewPage(page);
    };
    el.onpointerenter = e => {
      if (e.pointerType === 'mouse') preview();
    };
    el.onfocus = () => {
      if (el.matches(':focus-visible')) preview();
    };
    el.onpointerleave = el.onblur = () => stage.previewPage();
  }
}
export function gradientAction(ctx, key, value) {
  const {s} = ctx;
  if (key === 'open-gradient') {
    if (value === 'background' && s.ids.length) s.select([]);
    ctx.gradIndex = 0;
    return ctx.selectPanel('gradient');
  }
  const active = current(ctx);
  if (!active || ctx.panel !== 'gradient') return;
  const {layer, selected} = active;
  let fill = structuredClone(active.fill);
  if (key === 'grad-solid') {
    const color = fill.stops[selected].color;
    s.change(() => {
      clearFill(layer);
      if (layer.type) layer.color = color;
      else layer.background = color;
      if (layer.shape === 'wash' || layer.shape === 'haze') layer.shape = 'rect';
    });
    ctx.ink = layer.type ? 'color' : 'background';
    return ctx.selectPanel('colors');
  }
  if (key === 'grad-use' || key === 'grad-new') {
    ctx.gradIndex = 0;
    const from = layer.type ? layer.color : layer.background === 'transparent' ? '#ffffff' : layer.background;
    const end = from.toLowerCase() === '#865aff' ? '#ffc68f' : '#865aff';
    fill = key === 'grad-new' ? makeGradient([from, end]) : preset(ctx, value);
  } else if (!fill) return;
  else if (key === 'grad-select') {
    ctx.gradIndex = Number(value);
    ctx.update('change');
    return;
  } else if (key === 'grad-kind') {
    if (fill.kind === value) return;
    fill.kind = value;
    fill.axis = angleAxis(direction(fill, active.box), active.box, value);
  } else if (key === 'grad-add') {
    ctx.gradIndex = addStop(fill, selected);
  } else if (key === 'grad-remove' && fill.stops.length > 2) {
    fill.stops.splice(selected, 1);
    fill.stops[0].at = 0;
    fill.stops.at(-1).at = 100;
    ctx.gradIndex = Math.max(0, selected - 1);
  } else if (key === 'grad-reverse') {
    reverseStops(fill);
    ctx.gradIndex = fill.stops.length - 1 - selected;
  } else return;
  ctx.stage.previewPage();
  s.change(() => assignFill(layer, fill));
}

export function gradientInput(ctx, input, commit) {
  if (ctx.panel !== 'gradient') return;
  const active = current(ctx);
  if (!active?.fill) return;
  const {layer, selected, box} = active;
  const fill = structuredClone(active.fill),
    stop = fill.stops[selected];
  const key = input.dataset.gradInput;
  const body = input.closest('.gd-grad-panel');
  if (key === 'color' || key === 'hex') {
    let color = input.value.trim().replace(/^#/, '');
    if (!/^[a-f0-9]{6}$/i.test(color)) {
      if (commit) input.value = stop.color;
      return;
    }
    stop.color = '#' + color;
    const other = key === 'color' ? 'hex' : 'color';
    body.querySelector('[data-grad-input=' + other + ']').value = stop.color;
  } else {
    const n = input.valueAsNumber;
    if (!Number.isInteger(n)) return;
    if (key === 'angle') fill.axis = angleAxis(n, box, fill.kind);
    if (key === 'opacity' || key === 'at') stop[key] = n;
    input.closest('label').querySelector('output').textContent = n + input.dataset.unit;
  }
  ctx.s.change(() => assignFill(layer, fill), {
    key: 'gradient/' + (layer.id || 'page') + '/' + selected + '/' + key,
    event: 'input'
  });
  drawPreview(ctx, body);
}
