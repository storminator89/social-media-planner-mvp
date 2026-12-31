import {safeArea, designSize, formatFor} from '../workflows/design-formats.mjs';
import {inspectDesign} from '../workflows/design-model.mjs';
import {adaptPage} from './templates.js';
import {union, scaleItems, hits, clamp, snapMove} from './layers.js';

export const variantKey = f => f.id + '-' + f.width + 'x' + f.height;
export const variantModes = {auto: 'Automatisch', fit: 'Einpassen', fill: 'Füllen', safe: 'Schutzbereich'};
export function safeRect(size) {
  const area = safeArea(size),
    w = size.width,
    h = size.height;
  if (area.circle) {
    const ratio = Math.SQRT1_2;
    return {x: (w * (1 - ratio)) / 2, y: (h * (1 - ratio)) / 2, w: w * ratio, h: h * ratio};
  }
  return {x: w * area.x, y: h * area.y, w: w * area.w, h: h * area.h};
}
const isBackdrop = (l, size) =>
  !l.group &&
  !l.angle &&
  (l.type === 'photo' || l.shape === 'rect') &&
  !l.vector &&
  !l.panorama &&
  !l.projection &&
  l.x <= 1 &&
  l.y <= 1 &&
  l.x + l.w >= size.width - 1 &&
  l.y + l.h >= size.height - 1;
function floating(page, size) {
  const fixed = new Set(page.layers.filter(l => isBackdrop(l, size)).map(l => l.id));
  if (page.template === 'mockup')
    for (const l of page.layers) if (l.id.startsWith('mockup-')) fixed.add(l.id);
  return page.layers.filter(l => !fixed.has(l.id));
}
function place(page, items, from, to) {
  if (!items.length) return page;
  const byId = new Map(scaleItems(items, from, to).map(l => [l.id, l]));
  return {...page, layers: page.layers.map(l => byId.get(l.id) || l)};
}
function align(frame, area, scale) {
  return {
    x: area.x + (area.w - frame.w * scale) / 2,
    y: area.y + (area.h - frame.h * scale) / 2,
    w: frame.w * scale,
    h: frame.h * scale
  };
}
function protect(page, size) {
  const area = safeRect(size);
  const items = floating(page, size);
  const important = items.filter(
    l =>
      !l.hidden &&
      l.opacity > 0 &&
      (l.type === 'chart' || l.type === 'qr' || l.type === 'text' || l.id === 'logo')
  );
  const subject = important.length ? important : items.filter(l => !l.hidden && l.opacity > 0);
  if (!subject.length) return page;
  const box = union(subject);
  const k = Math.min(1, area.w / box.w, area.h / box.h);
  const end = align(box, area, k);
  // A single translation and scale preserves every relationship, including
  // the old price, its line, the price ticket and the product photo.
  end.x = clamp(box.x + (box.w * (1 - k)) / 2, area.x, area.x + area.w - end.w);
  end.y = clamp(box.y + (box.h * (1 - k)) / 2, area.y, area.y + area.h - end.h);
  return place(page, items, box, end);
}
export function variantPage(source, from, to, mode = 'auto') {
  if (!formatFor(to) || !Object.hasOwn(variantModes, mode)) throw Error('Das Format ist nicht verfügbar.');
  const page = structuredClone(source);
  if (mode === 'auto' || mode === 'safe') {
    const next = variantKey(from) === variantKey(to) ? page : adaptPage(page, from, to);
    return mode === 'safe' ? protect(next, to) : next;
  }
  const start = {x: 0, y: 0, w: from.width, h: from.height};
  const ratio = (mode === 'fit' ? Math.min : Math.max)(to.width / from.width, to.height / from.height);
  const end = align(start, {x: 0, y: 0, w: to.width, h: to.height}, ratio);
  const frame = place(page, page.layers, start, end);
  if (mode === 'fit' && page.template !== 'mockup') {
    for (let i = 0; i < page.layers.length; i++)
      if (isBackdrop(page.layers[i], from)) {
        const l = frame.layers[i];
        if (l.shape === 'rect') {
          l.x = Math.min(0, l.x);
          l.y = Math.min(0, l.y);
          l.w = Math.max(l.w, to.width);
          l.h = Math.max(l.h, to.height);
        }
      }
  }
  return frame;
}
export function variantTarget(page, size, point) {
  const item = hits(page.layers, point).find(l => !isBackdrop(l, size));
  if (!item) return '';
  if (item.grid || item.panorama || (page.template === 'mockup' && item.id.startsWith('mockup-')))
    return null;
  return variantItems(page, size, item.id).length ? item.id : null;
}
export function variantItems(page, size, id) {
  const base = page.layers.find(l => l.id === id);
  if (id && !base) return [];
  if (base) {
    const group = base.group ? page.layers.filter(l => l.group === base.group) : [base];
    if (group.some(l => l.locked || l.grid || l.panorama)) return [];
    return group;
  }
  const fixed = new Set(
    page.layers
      .filter(l => l.locked || l.grid || l.panorama)
      .map(l => l.group)
      .filter(Boolean)
  );
  return floating(page, size).filter(l => !l.locked && !l.grid && !l.panorama && !fixed.has(l.group));
}
export function transformVariant(page, size, id, {dx = 0, dy = 0, scale = 1, threshold = 0}) {
  const items = variantItems(page, size, id);
  const visible = items.filter(l => !l.hidden && l.opacity > 0);
  if (!visible.length) return {page, guides: []};
  const start = union(visible);
  const scaled = align(start, start, clamp(scale, 0.1, 5));
  const rect = safeRect(size);
  const offset = snapMove(scaled, dx, dy, size, [], threshold, {
    x: [rect.x, rect.x + rect.w],
    y: [rect.y, rect.y + rect.h]
  });
  const end = {...scaled, x: scaled.x + offset.x, y: scaled.y + offset.y};
  return {page: place(page, items, start, end), guides: offset.guides};
}

export function variantDocument(data, size, indices, page, label = '') {
  if (
    !indices.length ||
    new Set(indices).size !== indices.length ||
    indices.some(i => !Number.isInteger(i) || !data.pages[i])
  )
    throw Error('Bitte gültige Seiten wählen.');
  const suffix = ' · ' + label.slice(0, 47).trim().toWellFormed();
  const name = label
    ? data.name
        .slice(0, 90 - suffix.length)
        .trim()
        .toWellFormed() + suffix
    : data.name;
  const next = {
    schema: 1,
    name,
    size: designSize(size),
    pages: indices.map(index => structuredClone(page(index)))
  };
  inspectDesign(next);
  return next;
}
