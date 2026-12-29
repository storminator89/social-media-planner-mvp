import {scaleItems, union, center, normalizeLayer, shorter} from './layers.js';
import {layoutGuides} from './guide-math.js';

export function batches(items) {
  const groups = new Map();
  for (const l of items) {
    if (l.hidden || l.locked || !l.opacity || l.type === 'blank') continue;
    const key = l.group ? 'group:' + l.group : 'item:' + l.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  return [...groups.values()].map(layers => ({layers, box: union(layers)}));
}
const available = (dim, n, gutter) => (dim - gutter * (n - 1)) / n;
export function tidyOptions(groups, size) {
  const portrait = size.height > size.width * 1.6;
  const ratio =
    groups.reduce((sum, g) => sum + Math.max(0.25, Math.min(4, g.box.w / g.box.h)), 0) / groups.length;
  const balanced = Math.sqrt((groups.length * size.width) / size.height / ratio);
  const columns = Math.max(
    1,
    Math.min(12, groups.length, Math.round(balanced), Math.ceil(Math.sqrt(groups.length) * 1.6))
  );
  return {
    columns: groups.length === 2 && !portrait && ratio <= 1.2 ? 2 : columns,
    margin: Math.round(shorter(size) * 0.05),
    gap: Math.round(shorter(size) * 0.022),
    canvas: true,
    mode: 'fit',
    guides: false,
    order: 'visual'
  };
}
export function fitsPhotos(groups) {
  return groups.every(g => g.layers.length === 1 && g.layers[0].type === 'photo' && !g.layers[0].angle);
}

export function tidyPage(page, size, ids, options) {
  const selection = new Set(ids),
    items = page.layers.filter(l => selection.has(l.id));
  const {columns, margin, gap, canvas, mode, guides, order} = options;
  const groups = batches(items);
  if (groups.length < 2) throw Error('Wähle mindestens zwei sichtbare Elemente oder Gruppen.');
  if (items.some(l => l.locked || l.hidden || !l.opacity || l.type === 'blank'))
    throw Error('Bitte nur sichtbare, entsperrte Ebenen auswählen.');
  const named = new Set(items.filter(l => l.group).map(l => l.group));
  if (page.layers.some(l => l.group && named.has(l.group) && !selection.has(l.id)))
    throw Error('Bitte die ganze Gruppe auswählen.');
  if (
    !Number.isInteger(columns) ||
    columns < 1 ||
    columns > Math.min(groups.length, 12) ||
    !Number.isInteger(gap) ||
    gap < 0 ||
    !Number.isInteger(margin) ||
    margin < 0
  )
    throw Error('Spalten, Rand und Abstand prüfen.');
  const rows = Math.ceil(groups.length / columns);
  const rect = canvas
    ? {x: margin, y: margin, w: size.width - 2 * margin, h: size.height - 2 * margin}
    : union(items);
  const w = available(rect.w, columns, gap),
    h = available(rect.h, rows, gap);
  if (Math.min(w, h) < 2) throw Error('Bitte den Rand oder den Abstand verkleinern.');
  if (mode === 'crop' && !fitsPhotos(groups))
    throw Error('Für bündige Kacheln nur ungedrehte Fotos auswählen.');
  if (order === 'visual') groups.sort((a, b) => center(a.box).y - center(b.box).y);
  if (order === 'reverse') groups.reverse();
  const commonScale = Math.min(...groups.map(({box}) => Math.min(w / box.w, h / box.h)));
  const next = new Map();
  for (let row = 0; row < rows; row++) {
    const line = groups.slice(row * columns, (row + 1) * columns);
    if (order === 'visual') line.sort((a, b) => center(a.box).x - center(b.box).x);
    for (const [col, {box, layers}] of line.entries()) {
      const ratio = mode === 'equal' ? commonScale : Math.min(w / box.w, h / box.h);
      const target = {w: ratio * box.w, h: ratio * box.h};
      const x = rect.x + col * (w + gap),
        y = rect.y + row * (h + gap);
      target.x = x + (w - target.w) / 2;
      target.y = y + (h - target.h) / 2;
      const output =
        mode === 'crop'
          ? [normalizeLayer({...layers[0], x, y, w, h, fit: 'cover', zoom: 1, panX: 0.5, panY: 0.5})]
          : scaleItems(layers, box, target);
      for (const item of output) {
        // A manually arranged photo no longer belongs to a previous collage.
        delete item.grid;
        if (item.type === 'text') delete item.autoHeight;
        next.set(item.id, item);
      }
    }
  }
  const result = {...page, layers: page.layers.map(l => next.get(l.id) || l)};
  if (canvas && guides) {
    if (page.guides?.locked) throw Error('Bitte zuerst die Hilfslinien entsperren.');
    result.guides = layoutGuides(size, {columns, rows, gap, margin});
  }
  return result;
}
