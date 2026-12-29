import {citrus, crimson, ink, left, right, white, template, display, paper} from './artboard.js';

// Semantic slot IDs let the offers panel update a price, while the actual
// visible layers stay fully movable and editable with the regular tools.
export const shopTemplates = [
  template('sprint', 'Sneaker-Drop', 'Produkte', '#1132c8', ({photo, text, shape, label, at, wide, banner}) => {
    photo('item0-photo', 'sprint', at([0, 17, 100, 72], [46, 0, 54, 100], [64, 0, 31, 100]), {
      bleed: wide,
      fit: 'contain'
    });

    label('brand', 'NORTH   /   MOTION', at([5, 2, 60, 6], [5, 7, 40, 7]), white, left);
    text(
      'item0-name',
      'PACE  02',
      at([4, 7, 92, 16], [4, 21, 43, 32], [5, 20, 41, 38]),
      wide ? 32 : 22,
      citrus,
      'poster',
      {...left, tracking: -0.02}
    );
    text(
      'item0-unit',
      'Limitierte Edition',
      at([6, 90, 57, 6], [5, 56, 40, 8], [5, 65, 41, 10]),
      banner ? 7 : 4.7,
      white,
      'sans',
      {...left, bold: true}
    );
    const badge = at([69, 69, 29, 25], [28, 64, 18, 32], [46, 12, 16, 76]);
    shape('ticket', 'burst', citrus, badge, {square: true, angle: -12, group: 'sticker'});
    text(
      'item0-price',
      '89 €',
      at([71, 75.2, 25, 11], [29, 74, 16, 12], [47, 34, 14, 32]),
      banner ? 22 : 9.1,
      '#0a1f96',
      'black',
      {angle: -12, tracking: -0.06, group: 'sticker'}
    );
    text(
      'item0-old',
      '119 €',
      at([75, 84, 17, 5], [31, 85, 12, 5], [49, 60, 10, 12]),
      banner ? 10 : 4,
      '#0a1f96',
      'sans',
      {angle: -12, strike: true, group: 'sticker', bold: true}
    );
  }),
  template(
    'cafe',
    'Kaffee & Croissant',
    'Produkte',
    '#f8edcc',
    ({photo, text, shape, label, at, wide, banner}) => {
      const green = '#144b3a';
      photo('item0-photo', 'coffee', at([4, 24, 92, 60], [49, 0, 51, 100], [57, 0, 43, 100]), {
        radius: wide ? 0 : 3
      });
      label('brand', 'CAFÉ  BONJOUR', at([8, 2, 84, 6], [4, 8, 40, 9]), green);
      text(
        'item0-name',
        'Petit matin',
        at([3, 7, 94, 15], [3, 21, 43, 24], [4, 20, 47, 26]),
        wide ? 18 : 16,
        green,
        'serif',
        {tracking: -0.04}
      );
      text(
        'item0-unit',
        'Cappuccino & Croissant',
        at([5, 89, 64, 7], [4, 47, 40, 11]),
        banner ? 8 : 4.9,
        green,
        'sans',
        {bold: true, align: wide ? 'center' : 'left'}
      );
      const pos = at([67, 69, 30, 27], [14, 60, 20, 35], [46, 28, 15, 48]);
      shape('tag', 'ellipse', '#f8652b', pos, {group: 'ticket', square: true});
      text(
        'item0-price',
        '5,90 €',
        at([69, 77, 26, 10], [16, 71, 16, 12], [47, 42, 13, 18]),
        banner ? 13 : 8,
        '#251321',
        'serif',
        {group: 'ticket', angle: -9}
      );
      label('week', 'BIS 11 UHR', at([6, 84.6, 56, 3.8], [5, 83, 23, 4], [5, 72, 37, 8]), green, {
        ...left,
        opacity: wide && !banner ? 0 : 1
      });
    }
  ),
  template('spring', 'Blumenabo', 'Produkte', '#53152c', ({shape, photo, label, text, at, wide, banner}) => {
    const blush = '#fee3d5',
      lime = '#edff95';
    photo('item0-photo', 'bloom', at([4, 4, 92, 53], [51, 0, 49, 100], [65, 0, 35, 100]), {radius: wide ? 0 : 46});
    text(
      'item0-name',
      'Blütenpost',
      at([5, 58, 90, 16], [5, 22, 44, 21], [4, 20, 42, 36]),
      banner ? 29 : 17,
      blush,
      'serif',
      {tracking: -0.04, ...left}
    );
    text(
      'item0-unit',
      'Ein frischer Strauß im Monat',
      at([5, 76, 71, 6], [5, 46, 43, 10], [5, 61, 44, 10]),
      banner ? 7 : 4.3,
      blush,
      'sans',
      left
    );
    label('brand', 'STUDIO   /   FLEUR', at([5, 88, 58, 6], [5, 8, 42, 6]), blush, left);
    const pos = at([68, 75, 29, 21], [5, 68, 31, 18], [49, 23, 14, 54]);
    shape('price-tag', 'rect', lime, pos, {radius: 49, group: 'ticket'});
    text(
      'item0-price',
      '29 €',
      at([70, 78, 25, 15], [7, 71, 27, 12], [50, 32, 12, 36]),
      banner ? 19 : 10,
      '#53152c',
      'sans',
      {bold: true, group: 'ticket'}
    );
  }),
  template('avocado', 'Tagesangebot', 'Produkte', '#edfb83', ({text, label, shape, photo, wide, banner, at}) => {
    const green = '#104335';
    label('brand', 'GRÜNMARKT', at([6, 4, 45, 6], [6, 6, 40, 8]), green, left);
    text('week', 'Nur heute', at([55, 4, 39, 7], [66, 5, 28, 10]), banner ? 10 : 6, green, 'hand', right);
    text('item0-name', 'AVOCADO', at([5, 12, 90, 20], [5, 19, 47, 27]), banner ? 25 : 23, green, 'poster', left);
    photo('item0-photo', 'avocado', at([2, 26, 96, 55], [46, 12, 52, 84]), {fit: 'contain', angle: -7});
    shape('ticket', 'ellipse', '#fa5742', at([60, 68, 39, 30], [3, 51, 29, 46], [36, 35, 20, 62]), {
      group: 'ticket',
      square: true
    });
    text(
      'item0-price',
      '0,99 €',
      at([63, 76, 32, 12], [5, 66, 24, 15], [39, 53, 14, 23]),
      banner ? 18 : 10.4,
      white,
      'black',
      {tracking: -0.06, group: 'ticket', angle: -8}
    );
    text(
      'item0-old',
      '1,49 €',
      at([68, 86, 24, 6], [10, 81, 18, 8], [40, 76, 12, 13]),
      banner ? 10 : 5,
      white,
      'sans',
      {strike: true, bold: true, group: 'ticket', angle: -8}
    );
    text(
      'item0-unit',
      'Pro Stück',
      at([6, 83, 48, 9], [31, 67, 22, 11], [6, 65, 27, 13]),
      banner ? 10 : 6,
      green,
      'sans',
      {...left, bold: true}
    );
  }),
  template('sale', 'Schlussverkauf', 'Aktionen', '#fb482a', ({shape, label, rule, text, at, wide, banner}) => {
    const pale = '#ffeddb',
      dark = '#371b19';
    shape('print', 'dots', pale, at([63, 46, 57, 56], [55, 5, 55, 90]), {bleed: true, opacity: 0.32, angle: -10});
    label('brand', 'STUDIO  /  LIMA', [5, 4, 57, 6], pale, left);
    label('week', 'FR – SO', [63, 4, 32, 6], pale, right);
    rule('hr', pale, 5, 12, 90);
    text('title', 'SALE', at([3, 12, 94, 42], [4, 19, 56, 61]), banner ? 58 : 45, pale, 'poster', {
      tracking: -0.013,
      ...left
    });
    const sticker = at([30, 47, 66, 49], [61, 18, 37, 66]);
    shape('star', 'burst', '#fdff74', sticker, {square: true, angle: 7, group: 'stamp'});
    text('deal', '−40 %', at([38, 63, 49, 17], [64, 39, 31, 26]), banner ? 21 : 17, dark, 'black', {
      angle: -11,
      group: 'stamp',
      tracking: -0.01
    });
    text('footer', 'Nur diese\nWoche', at([5, 72, 28, 16], [5, 80, 54, 15]), banner ? 6.6 : 5.2, pale, 'sans', {
      bold: true,
      ...left
    });
  }),
  template('kiln', 'Neue Kollektion', 'Produkte', '#f2eadd', ({label, text, photo, at, wide, banner, rule}) => {
    const brown = '#492718';
    photo('item0-photo', 'clay', at([0, 0, 100, 53], [0, 0, 49, 100], [0, 0, 37, 100]), {bleed: true});
    label('brand', 'HANDGEMACHT   /   Nº 01', at([6, 63, 88, 6], [55, 9, 39, 7], [40, 10, 56, 9]), brown, left);
    text(
      'item0-name',
      'Rohe Erde',
      at([5, 69, 90, 14], [54, 25, 42, 19], [40, 24, 56, 31]),
      banner ? 26 : 15,
      brown,
      'serif',
      {...display}
    );
    rule('line', brown, wide ? (banner ? 40 : 55) : 6, wide ? 59 : 86, wide ? (banner ? 55 : 39) : 88);
    text(
      'item0-unit',
      'Vase aus Steinzeug',
      at([6, 88, 61, 7], [55, 64, 39, 10], [40, 65, 31, 14]),
      banner ? 9 : 4.9,
      brown,
      'sans',
      left
    );
    text(
      'item0-price',
      '49 €',
      at([68, 88, 26, 7], [55, 77, 39, 11], [75, 62, 20, 21]),
      banner ? 17 : 6.5,
      brown,
      'sans',
      {bold: true, align: wide && !banner ? 'left' : 'right'}
    );
  })
];
