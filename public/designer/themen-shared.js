import {template, left, right} from './artboard.js';
import {mono, edge} from './edition-shared.js';
import {makeGradient} from './gradients.js';

export function subject(id, name, bg, draw, tags, retail = false) {
  return template('thema-' + id, name, 'Themen', bg, draw, {tags, ...(retail ? {retail: true} : {})});
}
export function linePair(a, top, values, fg, when = 'date') {
  const {at, text, banner} = a;
  const bottom = top > 50;
  const row = bottom ? 84 : 4;
  const y = bottom ? 90 : top;
  text('brand', values[0], at([4, y, 57, 7], [4, row, 43, 9]), banner ? 7 : 3.85, fg, 'spacegrotesk', {
    ...left,
    weight: 730,
    tracking: 0.033
  });
  text(when, values[1], at([61, y, 35, 7], [52, row, 44, 9]), banner ? 6.6 : 3.85, fg, 'jetbrainsmono', {
    ...right,
    ...mono
  });
}
export function fade(a, id, tint, top, bottom, opacity, end = 0) {
  const item = a.shape(id, 'rect', tint, [0, top, 100, bottom - top], {bleed: true});
  item.gradient = makeGradient([tint, tint], 'linear', [500, 0, 500, 1000], [opacity, end]);
}
export function splitPhoto(a, source, tint, y, wideY = 0.48, portion = 45, id = 'hero') {
  const {wide, at, photo, shape} = a;
  edge(
    a,
    photo(id, source, at([0, 0, 100, 100], [portion, 0, 100 - portion, 100]), {
      panY: wide ? wideY : y,
      bleed: !wide
    }),
    wide ? 'rtb' : 'lrtb'
  );
  // The backing is also used on vertical stories. Keep the same IDs in
  // both orientations so the editor can reflow custom layout changes.
  const field = at([0, 0, 100, 100], [0, 0, portion, 100]);
  edge(a, shape('field', 'rect', tint, field, {opacity: wide ? 1 : 0}), wide ? 'ltb' : 'ltrb');
}
