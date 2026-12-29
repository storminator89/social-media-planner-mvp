import {popup} from './ui.js';
import {designLimits} from '../workflows/design-model.mjs';
import {currentStyle} from './style-engine.js';
import {mapEditor, paintSamples} from './recolor-controls.js';
import {paint, sourceBox} from './render.js';
import {replaceColors, sampleHex, recolorSurface, spotPalette} from './recolor.js';

const defaults = ['#00b095', '#ffb900', '#ef3e6e', '#ff6920', '#386af1', '#804bd5', '#181728', '#f8f6e8'];
const valid = c => /^#[0-9a-f]{6}$/i.test(c);
const normalize = c => c.toLowerCase();
const paletteOf = list => [...new Set(list.filter(valid).map(normalize))];
const pair = color => ({from: color, to: color, range: 32, strength: 100});

export function applyMap(s, item, map, copy = false) {
  if (s.item !== item || item?.type !== 'photo' || s.locked) return;
  function apply(l) {
    if (map) l.recolor = structuredClone(map);
    else delete l.recolor;
  }
  if (!copy)
    return s.patch(l => {
      if (l.id === item.id) apply(l);
    });
  if (s.data.pages.length >= designLimits.pages) throw Error('Das Design hat bereits zehn Seiten.');
  const page = structuredClone(s.page);
  apply(page.layers.find(l => l.id === item.id));
  const index = s.index + 1;
  return s.change(d => d.pages.splice(index, 0, page), {index, event: 'page', select: [item.id]});
}
export async function recolorDialog(ctx) {
  const {root, s, pictures, library} = ctx;
  const {page, item} = s;
  if (item?.type !== 'photo' || s.locked) return;
  const source = item.source;
  const active = () =>
    root.isConnected && s.item === item && item.source === source && s.page === page && !s.locked;
  const image = await pictures.load(source);
  if (!active() || !image) return;
  const preview = recolorSurface(image, sourceBox(image, source), 1180, 0.96);
  const {width, height} = preview.canvas;
  const raw = preview.getImageData(0, 0, width, height);
  const layer = preview.createImageData(width, height);
  const samples = spotPalette(raw);
  const brand = library.index.market?.profile?.colors || [];
  const palette = paletteOf([...brand, ...currentStyle(page).colors.slice(0, 3), ...defaults]).slice(0, 8);
  const dlg = popup(root, 'Farbtausch', mapEditor(samples, palette), 'gd-fill-modal gd-hue');
  const q = selector => dlg.querySelector(selector);
  const cmd = key => q('[data-gd=hue-' + key + ']');
  const field = key => q('[data-hue-field=' + key + ']');
  const canvas = q('[data-hue-preview]');
  const note = q('[role=status]');
  const mask = q('[data-gd=hue-view][data-value=mask]');
  let rev = 0;
  const initial = item.recolor ? structuredClone(item.recolor) : null;
  const spots = structuredClone(initial?.spots || []);
  for (const p of spots) {
    p.from = normalize(p.from);
    p.to = normalize(p.to);
  }
  const first = () => pair(samples[0] || '#888888');
  if (!spots.length) spots.push(first());
  let selected = 0,
    mode = 'photo',
    compare = false,
    raf = 0,
    invalid = false;
  const isolate = q('[data-hue-isolate]');
  isolate.checked = initial?.isolate ?? false;
  const next = () => [...samples, ...palette, ...defaults].find(c => !spots.some(p => p.from === c));
  const chosen = () => spots[selected];
  function value() {
    const keep = spots.filter(p => isolate.checked || (p.from !== p.to && p.strength));
    return keep.length ? {spots: keep, isolate: isolate.checked} : null;
  }
  function status(msg, problem = false) {
    note.classList.toggle('gd-batch-error', problem);
    note.textContent = msg;
  }
  function render() {
    if (!dlg.open) return;
    const maskMode = mode === 'mask' && !compare;
    layer.data.set(raw.data);
    const map = maskMode ? {spots, isolate: isolate.checked} : value();
    if (!compare && map) replaceColors(layer.data, map, maskMode ? selected : -1);
    preview.putImageData(layer, 0, 0);
    if (mode === 'page') {
      // The preview canvas mutates in place. Invalidate the composite
      // used by shadows and duotone for each freshly rendered frame.
      const me = 'preview:' + ++rev;
      const clone = {...item, source: me};
      delete clone.recolor;
      const view = {...page, layers: page.layers.map(l => (l === item ? clone : l))};
      paint(
        canvas,
        view,
        s.size,
        {get: id => (id === me ? preview.canvas : pictures.get(id))},
        {maxSide: 1030}
      );
    } else {
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      canvas.getContext('2d').putImageData(layer, 0, 0);
    }
  }
  function update(editing) {
    const spot = chosen();
    paintSamples(dlg, spots, selected);
    for (const key of ['from', 'to']) {
      q('[data-hue-picker=' + key + ']').value = spot[key];
      if (editing !== key) {
        field(key).value = spot[key].toUpperCase();
        field(key).removeAttribute('aria-invalid');
      }
    }
    for (const input of dlg.querySelectorAll('[data-hue-range]')) {
      const v = spot[input.dataset.hueRange];
      input.value = v;
      input.closest('label').querySelector('output').textContent = v + ' %';
    }
    for (const b of dlg.querySelectorAll('[data-gd=hue-view]'))
      b.setAttribute('aria-pressed', String(b.dataset.value === mode));
    canvas.dataset.target = mode;
    const before = cmd('before');
    before.setAttribute('aria-pressed', String(compare));
    before.querySelector('span').textContent = compare ? 'Nachher' : 'Vorher';
    const duplicate = spots.some((v, i) => v.from === spot.from && i !== selected);
    const empty = q('[data-hue-field][aria-invalid=true]');
    invalid = !!empty || duplicate;
    field('from').setAttribute('aria-invalid', String(duplicate || empty === field('from')));
    cmd('add').disabled = spots.length >= 5 || !next() || invalid;
    for (const b of dlg.querySelectorAll('[data-gd=hue-select]'))
      b.disabled = invalid && Number(b.dataset.value) !== selected;
    cmd('use').disabled = invalid || JSON.stringify(initial) === JSON.stringify(value());
    cmd('copy').disabled = cmd('use').disabled || s.data.pages.length >= designLimits.pages;
    cmd('clear').disabled = !invalid && spots.length === 1 && !value();
    mask.disabled = invalid;
    if (invalid)
      status(
        duplicate ? 'Diese Ausgangsfarbe ist schon ausgewählt.' : 'Bitte sechs Hex-Zeichen eingeben.',
        true
      );
    else if (compare) status('Originalfarben');
    else if (mode === 'page') status('Vorschau mit Rahmen und Filtern');
    else
      status(
        mode === 'mask'
          ? 'Violett zeigt den gewählten Farbbereich.'
          : 'Zum Auswählen auf eine Farbe im Foto klicken.'
      );
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(render);
  }
  function reset() {
    selected = 0;
    spots.splice(0, spots.length, first());
    isolate.checked = false;
  }
  function pick(rawColor, add = false) {
    const c = normalize(rawColor);
    const index = spots.findIndex(p => p.from === c);
    if (index !== -1) selected = index;
    else if (add && spots.length < 5) {
      selected = spots.length;
      spots.push(pair(c));
    } else {
      const p = chosen();
      if (p.to === p.from) p.to = c;
      p.from = c;
    }
  }
  canvas.addEventListener('click', event => {
    if (mode === 'page') return;
    const bounds = canvas.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) * width) / bounds.width - 0.5;
    const y = ((event.clientY - bounds.top) * height) / bounds.height - 0.5;
    const c = sampleHex(raw, x, y);
    if (!c) return status('Die gewählte Stelle ist transparent.', true);
    if (event.shiftKey && spots.length === 5) return status('Bis zu fünf Farbpaare pro Foto.');
    compare = false;
    pick(c, event.shiftKey && !invalid);
    update();
  });
  dlg.addEventListener('input', e => {
    const {hueRange: key, huePicker: picker, hueField: input} = e.target.dataset;
    const v = e.target.value;
    compare = false;
    const spot = chosen();
    if (input || picker) {
      const color = normalize(v.startsWith('#') ? v : '#' + v);
      if (input) e.target.setAttribute('aria-invalid', String(!valid(color)));
      if (valid(color)) {
        if ((input || picker) === 'from' && spot.to === spot.from) spot.to = color;
        spot[input || picker] = color;
      }
    } else if (key) spot[key] = Number(v);
    update(input);
  });
  dlg.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || button.disabled || !dlg.open) return;
    const {gd: key, value: arg} = button.dataset;
    if (key !== 'hue-before') compare = false;
    switch (key) {
      case 'hue-select':
        selected = Number(arg);
        break;
      case 'hue-view':
        mode = arg;
        break;
      case 'hue-from':
        pick(arg);
        break;
      case 'hue-to':
        chosen().to = arg;
        break;
      case 'hue-add':
        if (spots.length < 5 && next()) pick(next(), true);
        break;
      case 'hue-delete':
        if (spots.length === 1) reset();
        else {
          spots.splice(selected, 1);
          selected = Math.min(selected, spots.length - 1);
        }
        break;
      case 'hue-clear':
        reset();
        break;
      case 'hue-switch': {
        const p = chosen();
        [p.from, p.to] = [p.to, p.from];
        break;
      }
      case 'hue-before':
        compare = !compare;
        break;
      case 'hue-copy':
      case 'hue-use': {
        if (ctx.busy() || invalid) return;
        if (!active()) {
          status('Bitte das Foto erneut öffnen.', true);
          return;
        }
        try {
          applyMap(s, item, value(), key === 'hue-copy');
        } catch {
          status('Dieses Design ist zu groß. Entferne eine Seite oder Ebene.', true);
          return;
        }
        dlg.close();
        return;
      }
      default:
        return;
    }
    update();
  });
  dlg.addEventListener(
    'close',
    () => {
      cancelAnimationFrame(raf);
      preview.canvas.width = canvas.width = 1;
    },
    {once: true}
  );
  update();
}
