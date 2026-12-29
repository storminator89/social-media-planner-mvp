import {left, right} from './artboard.js';
import {nextWeek, refreshDiscount} from './offers.js';
const bold = {weight: 800, tracking: -0.045};
const title = {tracking: -0.045, leading: 0.98};
export function shopHeader({text, at, banner}, name, color, validity = nextWeek()) {
  const size = banner ? 6 : 3.4;
  text('brand', name, at([5, 2, 52, 6], [4, 2, 51, 7]), size, color, 'spacegrotesk', {
    ...left,
    bold: true,
    tracking: 0.065
  });
  text('week', validity, at([57, 2, 38, 6], [57, 2, 39, 7]), size, color, 'spacegrotesk', {
    ...right,
    bold: true
  });
  text('address', '', at([5, 94, 46, 5], [4, 91, 41, 7]), banner ? 5 : 3, color, 'sans', left);
}
export function details(a, product, fg, accent = fg, type = 'unbounded') {
  const {text, at, wide, banner} = a;
  const [name, unit, old, price, base = ''] = product;
  text('item0-name', name, at([5, 74, 51, 10], [4, 43, 43, 12]), wide ? 10 : 7.7, fg, 'spacegrotesk', {
    ...bold,
    ...left,
    leading: 0.93
  });
  text('item0-unit', unit, at([5, 84, 53, 8], [4, 55, 43, 9]), banner ? 6 : 3.9, fg, 'spacegrotesk', left);
  text('item0-old', old, at([66, 71, 29, 7], [4, 67, 13, 14]), banner ? 9 : 5.2, fg, 'sans', {
    strike: true,
    ...right
  });
  text('item0-price', price, at([58, 77, 37, 15], [18, 63, 29, 22]), wide ? 18 : 11.5, accent, type, {
    ...right,
    ...title,
    weight: type === 'unbounded' ? 850 : 700
  });
  text('item0-base', base, at([53, 92, 42, 7], [11, 85, 36, 6]), banner ? 5 : 3.3, fg, 'sans', right);
}
export function saleSeal(a, bg, fg, style = 'burst') {
  const {at, shape, text, wide, banner} = a;
  const stamp = {angle: -10, group: 'saving'};
  shape('item0-seal', style, bg, at([70, 25, 26, 21], [74, 10, 23, 29]), {...stamp, square: true});
  text(
    'item0-saving',
    '',
    at([73.5, 31.7, 19, 7.6], [77, 18, 17, 13]),
    banner ? 14 : wide ? 9 : 6,
    fg,
    'black',
    {...stamp, tracking: -0.055}
  );
  refreshDiscount(a.page);
}
