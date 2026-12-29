import {createLayer, normalizeLayer, shorter, uid} from './layers.js';
import {collageLayouts, designLimits} from '../workflows/design-model.mjs';
import {cropDefaults, photoLook, applyPhotoLook} from './styling.js';

function tiled(cols, rows, x = 0, y = 0, w = 1, h = 1) {
  return Array.from({length: cols * rows}, (_, i) => [
    x + ((i % cols) * w) / cols,
    y + (Math.floor(i / cols) * h) / rows,
    w / cols,
    h / rows
  ]);
}
export const layouts = {
  diptych: ['Zwei Spalten', tiled(2, 1)],
  rows: ['Zwei Reihen', tiled(1, 2)],
  left: ['Großes Foto links', [[0, 0, 0.61, 1], ...tiled(1, 2, 0.61, 0, 0.39, 1)]],
  top: ['Großes Foto oben', [[0, 0, 1, 0.6], ...tiled(2, 1, 0, 0.6, 1, 0.4)]],
  columns: ['Drei Spalten', tiled(3, 1)],
  strips: ['Drei Reihen', tiled(1, 3)],
  quad: ['Vier Felder', tiled(2, 2)],
  focus: ['Titelbild und Streifen', [[0, 0, 1, 0.66], ...tiled(3, 1, 0, 0.66, 1, 0.34)]],
  film: [
    'Versetzt',
    [
      [0, 0, 0.5, 0.63],
      [0.5, 0, 0.5, 0.37],
      [0, 0.63, 0.5, 0.37],
      [0.5, 0.37, 0.5, 0.63]
    ]
  ],
  mix: ['Zwei und drei', [...tiled(2, 1, 0, 0, 1, 0.57), ...tiled(3, 1, 0, 0.57, 1, 0.43)]],
  wall: ['Drei mal zwei', tiled(3, 2)],
  stack: ['Zwei mal drei', tiled(2, 3)]
};

export function gridBox({layout, slot, gap, inset}, size) {
  const scale = shorter(size) / 100,
    gutter = gap * scale,
    padding = inset * scale;
  const [x, y, w, h] = layouts[layout][1][slot];
  const a = size.width + gutter - 2 * padding,
    b = size.height + gutter - 2 * padding;
  return {x: x * a + padding, y: y * b + padding, w: w * a - gutter, h: h * b - gutter, angle: 0};
}

const samples = ['art:beach', 'art:alley', 'art:spritz', 'art:pasta', 'art:coast', 'art:gelato'];
export function gridState(s, grid) {
  const original = grid ? s.layers.filter(l => l.grid?.id === grid.id) : [];
  if (original.some(l => l.locked || l.hidden))
    throw Error('Bitte zuerst alle Fotos der Collage einblenden und entsperren.');
  const id = grid?.id || uid();
  const options = {
    id,
    layout: grid?.layout || (s.size.width > s.size.height ? 'left' : 'top'),
    gap: grid?.gap ?? 1.2,
    inset: grid?.inset ?? 1.2,
    radius: original.find(l => l.grid.slot === grid.slot)?.radius ?? 0
  };
  const cells = samples.map((source, slot) => {
    const layer = original.find(l => l.grid.slot === slot);
    return layer ? structuredClone(layer) : createLayer('photo', {x: 0, y: 0, w: 1, h: 1}, {source});
  });
  return {original, options, cells};
}
export function gridLayers({cells, options, original}, size) {
  const {id, layout, gap, inset, radius} = options;
  return cells.slice(0, collageLayouts[layout]).map((cell, slot) => {
    const grid = {id, layout, slot, gap, inset};
    const old = original.find(l => l.id === cell.id);
    // Replacing a picture or changing the gutter should never flatten
    // individual crops, rotated frames or manual nudges.
    const box = gridBox(grid, size);
    if (old && old.grid.layout === layout) {
      const base = gridBox(old.grid, size);
      for (const field of ['x', 'y', 'w', 'h']) box[field] += old[field] - base[field];
      box.angle = old.angle;
    }
    const corners = old && !options.rounded ? old.radius : radius;
    return normalizeLayer({...cell, ...box, grid, radius: corners});
  });
}
export function exchangePhotos(a, b) {
  if (!a || !b || [a, b].some(l => l.locked || l.type !== 'photo')) return;
  const image = l => ({
    source: l.source,
    ...Object.fromEntries(Object.keys(cropDefaults).map(key => [key, l[key] ?? cropDefaults[key]]))
  });
  const first = image(a),
    tone = photoLook(a);
  Object.assign(a, image(b));
  Object.assign(b, first);
  applyPhotoLook(a, b);
  applyPhotoLook(b, tone);
}

export function composeGrid(page, grid, photos, newPage) {
  if (newPage) return {template: 'blank', layers: photos, background: page.background, alt: ''};
  const replacing = new Set(grid.original.map(l => l.id));
  const result = [];
  // Preserve the z-order of the other layers, including captions placed
  // between two grid pictures. New grids sit under existing text.
  const replacements = new Map(photos.map(l => [l.id, l]));
  for (const item of page.layers) {
    if (!replacing.has(item.id)) result.push(item);
    else if (replacements.has(item.id)) {
      result.push(replacements.get(item.id));
      replacements.delete(item.id);
    }
  }
  const pos = result.findIndex(l => l.type === 'text');
  result.splice(pos < 0 ? result.length : pos, 0, ...replacements.values());
  return {...page, layers: result};
}
export function commitGrid(s, grid, newPage) {
  if (newPage && s.data.pages.length >= designLimits.pages)
    throw Error('Bis zu zehn Seiten pro Design sind möglich.');
  const photos = gridLayers(grid, s.size);
  const next = composeGrid(s.page, grid, photos, newPage);
  const index = s.index + Number(newPage);
  s.change(doc => doc.pages.splice(index, newPage ? 0 : 1, next), {
    select: [photos.find(l => l.id === s.item?.id)?.id || photos[0].id],
    event: newPage ? 'page' : 'change',
    index
  });
}
