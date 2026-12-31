import {template, left, right} from './artboard.js';
import {presetLetters} from './letter-curves.js';
import {mono} from './edition-shared.js';

// Each sheet has its own responsive layout. Even the labels on the small
// die-cut stickers are real text, grouped only for moving and rotating.
export function freistil(id, name, bg, draw, tags, retail = false) {
  return template('freistil-' + id, name, 'Freistil', bg, draw, {
    tags: 'Freistil Plakat Grafik Collage Poster ' + tags,
    ...(retail ? {retail: true} : {})
  });
}
export function sticker(a, id, caption, box, fg, bg, angle = -12, cut = 'ellipse') {
  const [x, y, w, h] = box;
  const props = {group: id + '-stamp', square: true, angle};
  a.shape(id + '-paper', cut, bg, box, props);
  a.text(
    id,
    caption,
    [x + w * 0.15, y + h * 0.15, w * 0.7, h * 0.7],
    a.banner ? 11 : 7,
    fg,
    'leaguespartan',
    {...props, tracking: -0.034, leading: 0.92, weight: 800}
  );
}
export function strip(a, caption, date, fg, top = 88) {
  const {text, shape, at, banner} = a;
  shape('rule', 'line', fg, at([4, top, 92, 0.21], [4, 78, 40, 0.34]));
  text('place', caption, at([4, top + 0.9, 56, 8], [4, 80, 25, 11]), banner ? 7 : 4, fg, 'jetbrainsmono', {
    ...left,
    ...mono
  });
  text('date', date, at([61, top + 0.6, 35, 8.5], [30, 80, 14, 11]), banner ? 7 : 4.7, fg, 'spacegrotesk', {
    ...right,
    weight: 710,
    tracking: -0.02
  });
}
export function curved(style, props = {}) {
  return {...props, letterPath: presetLetters(style)};
}
