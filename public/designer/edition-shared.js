import {template, left, right} from './artboard.js';
import {makeGradient} from './gradients.js';
import {normalizeLayer} from './layers.js';

export const cream = '#fff8db';
export const mono = {weight: 600, tracking: 0.018};
export const tight = {tracking: -0.058, leading: 0.95};
export function edition(id, name, bg, draw, tags, retail = false) {
  return template('edition-' + id, name, 'Edition', bg, draw, {
    tags: 'Studio Edition Editorial Poster ' + tags,
    ...(retail ? {retail: true} : {})
  });
}

// Keep the printed field aligned with the live text area on stories.
// Only extend its outer edges to the edges of the actual bitmap.
export function edge(board, item, edges) {
  const size = board.box([0, 0, 100, 100], false, true);
  if (edges.includes('l')) {
    item.w += item.x;
    item.x = 0;
  }
  if (edges.includes('t')) {
    item.h += item.y;
    item.y = 0;
  }
  if (edges.includes('r')) item.w = size.w - item.x;
  if (edges.includes('b')) item.h = size.h - item.y;
  return normalizeLayer(item);
}
export function darken(a, id, color, box, from, opacity = 100) {
  const axis =
    from === 'bottom' ? [500, 1000, 500, 0] : from === 'top' ? [500, 0, 500, 1000] : [0, 500, 1000, 500];
  a.shape(id, 'rect', color, box, {
    bleed: true,
    gradient: makeGradient([color, color, color], 'linear', axis, [opacity, Math.round(opacity * 0.61), 0])
  });
}
export function imprint(a, brand, line, color) {
  const {text, at, banner} = a;
  text('brand', brand, at([4, 2, 53, 5], [4, 3, 42, 7]), banner ? 5.7 : 3.2, color, 'spacegrotesk', {
    ...left,
    weight: 700,
    tracking: 0.035
  });
  text('sub', line, at([58, 2, 38, 5], [55, 3, 41, 7]), banner ? 5.5 : 3.1, color, 'jetbrainsmono', {
    ...right,
    ...mono
  });
}
