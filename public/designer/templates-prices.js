import {template, white, left, right} from './artboard.js';
import {marketExamples, refreshDiscount, nextWeek} from './offers.js';

// The text remains ordinary editable type. Only the small percentage seal
// is derived again when the user explicitly changes either price.
const schemes = [
  ['pick', 'Vorher & jetzt', 2, '#062b24', '#fff8db', '#ddff60', '#fc6349', 'black', 'JETZT GÜNSTIGER'],
  ['basket', 'Preissturz', 7, '#ffec62', '#222455', '#e52830', '#242776', 'poster', 'PREISSTURZ'],
  ['orchard', 'Erntepreis', 6, '#f9dfcc', '#472535', '#7a2a3c', '#e2a8b7', 'serif', 'Frisch gepflückt'],
  ['breakfast', 'Frühstücksdeal', 11, '#3b1c16', '#ffeed0', '#ffcc76', '#fa6c3e', 'serif', 'Nur am Sonntag'],
  ['fresh', 'Wochenknaller', 8, '#1036c7', '#ffffff', '#fff24a', '#fe604b', 'poster', 'WOCHENKNALLER'],
  ['change', 'Neuer Aktionspreis', 5, '#fff8df', '#092e43', '#d62334', '#143e52', 'black', 'PREIS-HIT']
];
function comparison([name, title, index, bg, fg, now, spot, font, lead]) {
  const item = marketExamples[index];
  const bright = ['basket', 'orchard', 'change'].includes(name);
  return template(name, title, 'Vorher & jetzt', bg, ({text, photo, shape, label, at, wide, banner, page}) => {
    const alt = bright ? white : '#1c1c26';
    const sticker = {group: 'saving', angle: -12},
      ticket = {group: 'ticket'};
    const center = wide ? 'left' : 'center';
    shape('pattern', 'dots', fg, at([63, 18, 47, 37], [61, 16, 42, 71]), {opacity: 0.13, angle: 14, bleed: true});
    shape(
      'halo',
      font === 'poster' ? 'burst' : 'ellipse',
      bright ? '#ffffff' : fg,
      at([9, 18, 82, 39], [53, 12, 43, 73]),
      {square: true, opacity: bright ? 0.66 : 0.18}
    );
    photo('item0-photo', item.source, at([8, 19, 84, 38], [52, 13, 46, 74], [57, 7, 43, 81]), {
      fit: 'contain',
      angle: -4
    });
    label('brand', 'MARKT AM PARK', at([5, 2, 53, 6], [4, 4, 45, 8]), fg, left);
    text('week', nextWeek(), at([59, 2, 36, 6], [57, 4, 39, 7]), banner ? 7 : 3.7, fg, 'sans', {
      ...right,
      bold: true
    });
    text('title', lead, at([5, 8, 90, 11], [4, 15, 51, 13]), banner ? 14 : 10, fg, font, {
      align: center,
      tracking: font === 'poster' ? 0.018 : -0.03
    });
    text('item0-name', item.name, at([5, 57, 90, 10], [4, 31, 47, 14]), banner ? 16 : 9.1, fg, 'sans', {
      align: center,
      bold: true,
      tracking: -0.055
    });
    text('item0-unit', item.unit, at([5, 67, 90, 5], [4, 45, 44, 8]), banner ? 8 : 4.7, fg, 'sans', {
      align: center
    });
    const stamp = at([69, 20, 28, 21], [78, 13, 20, 32], [77, 21, 17, 46]);
    shape('item0-seal', font === 'serif' ? 'ellipse' : 'burst', spot, stamp, {...sticker, square: true});
    text(
      'item0-saving',
      '',
      at([72, 26, 22, 9], [80, 21, 16, 16], [79, 33, 13, 22]),
      banner ? 15 : 7.7,
      bright && name !== 'orchard' ? white : '#211828',
      'black',
      {...sticker, tracking: -0.05}
    );
    text('item0-was', 'VORHER', at([3, 73, 28, 6], [3, 57, 15, 8]), banner ? 7 : 3.4, fg, 'sans', {
      bold: true,
      tracking: 0.13,
      group: 'before'
    });
    text('item0-old', item.old, at([3, 79, 28, 10], [3, 66, 15, 13]), banner ? 13 : 7.4, fg, 'sans', {
      strike: true,
      bold: true,
      group: 'before'
    });
    shape('item0-tag', 'rect', now, at([34, 73, 62, 18], [20, 55, 31, 27], [21, 54, 30, 31]), {
      ...ticket,
      radius: 14
    });
    text('item0-now', 'JETZT', at([35.5, 77, 14, 9], [21, 63, 7, 10]), banner ? 7 : 3.2, alt, 'sans', {
      ...ticket,
      bold: true,
      tracking: 0.06
    });
    text('item0-price', item.price, at([51, 75, 43, 14], [28, 58, 22, 21]), banner ? 23 : 14.5, alt, 'black', {
      ...ticket,
      tracking: -0.04
    });
    text('item0-base', item.base, at([50, 92, 44, 6], [22, 83, 27, 9]), banner ? 7 : 3.75, fg, 'sans');
    text('address', '', at([4, 92, 44, 6], [55, 90, 41, 7]), banner ? 5.4 : 3, fg, 'sans', left);
    refreshDiscount(page);
  });
}
export const priceTemplates = schemes.map(comparison);
