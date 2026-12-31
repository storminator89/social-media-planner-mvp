import {left, right, white} from './artboard.js';
import {freistil, sticker, curved} from './freistil-shared.js';
import {header, discount} from './edition-offers.js';
import {receipt} from './edition-launch.js';
import {mono, tight, cream, edge} from './edition-shared.js';

const citrus = '#ecff58',
  cobalt = '#18229b',
  pink = '#ffb7d9',
  ink = '#201021',
  jade = '#073f30',
  orange = '#fc4c17',
  marine = '#001460';
function series(id, name, tags, rows, render, retail = false) {
  const [first, ...slides] = rows.map(([bg, ...data], i) =>
    freistil(id + (i ? '-' + (i + 1) : ''), name, bg, a => render(a, data, i, rows.length), tags, retail)
  );
  return {...first, slides};
}
// A poster wall with moveable die-cuts, not a composited background.
function bazaar(a) {
  const {at, shape, text, photo, wide, banner} = a;
  const card = at([9, 11, 82, 77], [3, 12, 46, 74]);
  shape('flyer', 'rect', citrus, card, {angle: -6});
  text('brand', 'HINTERHOF   17', at([4, 1, 55, 7], [4, 2, 47, 8]), banner ? 7 : 4, cream, 'jetbrainsmono', {
    ...left,
    ...mono
  });
  text('date', '07.   SEP', at([60, 1, 36, 7], [61, 2, 35, 8]), banner ? 7 : 4, cream, 'jetbrainsmono', {
    ...right,
    ...mono
  });
  text('title', 'Kunst &\nKram', at([10, 12, 76, 31], [5, 18, 42, 44]), wide ? 25 : 22, ink, 'fraunces', {
    ...tight,
    weight: 900,
    angle: -6,
    leading: 0.87
  });
  photo('hero', 'palmdog', at([25, 36, 78, 54], [52, 5, 45, 73]), {fit: 'contain', angle: -11});
  photo('flower', 'popflower', at([0, 44, 41, 38], [42, 46, 25, 48]), {fit: 'contain', angle: -18});
  photo('tape', 'tapespin', at([55, 66, 34, 25], [78, 60, 21, 34]), {fit: 'contain', angle: 18});
  sticker(a, 'hours', '10 – 18\nUHR', at([70, 34, 25, 22], [69, 53, 18, 28]), cream, orange, 12, 'burst');
  text(
    'sub',
    'DESIGNMARKT',
    at([4, 90, 92, 8], [6, 63, 33, 14]),
    banner ? 13 : 7,
    wide ? ink : cream,
    'unbounded',
    {...tight, weight: 760, align: wide ? 'left' : 'center'}
  );
}
function fruit(a) {
  const {at, text, shape, photo, banner, wide} = a;
  header(a, 'KIOSK  AM  SEE', ink);
  text('title', 'FRISCH', at([4, 8, 92, 20], [4, 12, 42, 20]), wide ? 21 : 24, ink, 'poster', {
    tracking: -0.02,
    align: wide ? 'left' : 'center'
  });
  text('item0-name', 'Mango', at([3, 26, 94, 16], [4, 32, 42, 21]), wide ? 21 : 17, ink, 'unbounded', {
    ...tight,
    weight: 760,
    align: wide ? 'left' : 'center'
  });
  shape('ring', 'ellipse', '#f66d18', at([4, 44, 92, 26], [50, 32, 46, 44]), {angle: banner ? -6 : -15});
  photo('item0-photo', 'mango', at([4, 37.5, 92, 40.5], [47, 11, 52, 84]), {fit: 'contain', angle: -6});
  shape('spark', 'spark', ink, at([13, 49, 9, 10], [54, 29, 6, 9]), {square: true});
  shape('spark2', 'spark', white, at([9, 45, 5, 6], [51, 26, 4, 5]), {square: true});
  discount(a, at([69, 53, 25, 21], [74, 55, 21, 39]), cream, ink, 'ellipse', 10);
  edge(a, shape('stub', 'rect', '#fff1d2', at([0, 76, 100, 24], [0, 62, 47, 38])), wide ? 'lb' : 'lbr');
  shape('scan', 'stripes', ink, at([4, 72, 17, 3.8], [4, 55, 19, 6]));
  receipt(a, ['pro Stück', '2,99 €', '1,99 €'], ink, 'unbounded');
}
function film(a, data, i, count) {
  const {at, shape, text, photo, banner, wide} = a;
  const [fg, art, name, day, time, caption] = data;
  text('brand', 'STUDIO LICHT', at([4, 2, 62, 7], [4, 4, 34, 8]), banner ? 6.6 : 4, fg, 'leaguespartan', {
    ...left,
    weight: 780
  });
  text(
    'folio',
    String(i + 1).padStart(2, '0') + '  /  ' + String(count).padStart(2, '0'),
    at([67, 2, 29, 7], [36, 4, 11, 8]),
    banner ? 6.1 : 3.3,
    fg,
    'jetbrainsmono',
    {...right, ...mono}
  );
  const window = at([4, 9, 92, 51], [51, 4, 46, 92]);
  photo('hero', art, window, {frame: 'arch', panY: [0.46, 0.53, 0.42][i]});
  const ticket = at([9, 53, 40, 9], [42, 61, 30, 13]);
  shape('card', 'rect', fg, ticket, {angle: -6, group: 'when'});
  text(
    'date',
    day + ' / ' + time,
    at([10, 53.8, 38, 7.4], [43, 61.7, 28, 11.6]),
    banner ? 8 : 4.7,
    a.page.background,
    'spacegrotesk',
    {angle: -6, group: 'when', weight: 700}
  );
  text('title', name, at([3.5, 64, 93, 15], [3, 18, 44, 25]), banner ? 22 : 14, fg, 'fraunces', {
    ...tight,
    ...left,
    weight: 710
  });
  text('sub', caption, at([4, 79, 92, 8], [4, 43, 42, 13]), banner ? 9.5 : 5.8, fg, 'sourceserif4', {
    ...left,
    italic: true,
    tracking: -0.023
  });
  shape('rule', 'line', fg, at([4, 89, 92, 0.2], [4, 77, 41, 0.35]));
  text(
    'place',
    'FILMWOCHE  /  SAAL  1',
    at([4, 90, 76, 8], [4, 79, 35, 12]),
    banner ? 6.4 : 3.5,
    fg,
    'jetbrainsmono',
    {...left, ...mono}
  );
  shape('more', i + 1 === count ? 'spark' : 'arrow', fg, at([84, 92, 12, 4.2], [40, 82, 5, 6]));
}
function cold(a, data, i, count) {
  const {at, shape, photo, text, wide, banner} = a;
  const [fg, accent, art, name, unit, old, price, base] = data;
  header(a, 'GELATO   CLUB', fg);
  text('title', 'EISZEIT', at([4, 8, 66, 8], [4, 12, 27, 11]), banner ? 8 : 5.3, fg, 'barlowcondensed', {
    ...left,
    weight: 810,
    tracking: 0.13
  });
  text(
    'number',
    i + 1 + ' / ' + count,
    at([69, 8, 27, 8], [32, 12, 14, 11]),
    banner ? 7 : 4.2,
    fg,
    'jetbrainsmono',
    {...right, ...mono}
  );
  const badge = at([13, 25, 74, 45], [48, 13, 52, 86]);
  shape('halo', 'flower', accent, badge, {angle: 20 + i * 10, square: true});
  text(
    'item0-name',
    name,
    at([4, 14, 92, 23], [3, 25, 43, 28]),
    wide ? 20 : 17,
    fg,
    'lilitaone',
    curved('arch', {tracking: -0.026})
  );
  photo('item0-photo', art, at([8, 29, 84, 45], [46, 13, 54, 85]), {
    fit: 'contain',
    angle: i % 2 === 0 ? -8 : 7
  });
  discount(a, at([67, 50, 27, 22], [75, 58, 21, 36]), a.page.background, fg, 'scallop', 8);
  shape('spark', 'spark', fg, at([7, 48, 9, 9], [51, 36, 6, 9]), {square: true});
  shape('bling', 'spark', fg, at([14, 42, 5, 5], [57, 33, 4, 7]), {square: true});
  shape('cutline', 'line', fg, at([4, 76, 92, 0.27], [4, 63, 42, 0.35]));
  receipt(a, [unit, old, price, base], fg, 'lilitaone');
}
const films = series(
  'matinee',
  'Filmwoche · Kinoprogramm',
  'Film Kultur Kino Programm Filmabend Veranstaltung Bühne Festival',
  [
    [marine, '#ffc980', 'nightcorn', 'Zwei im All', 'FR', '19:30', 'Ein Abend unter den Sternen.'],
    ['#6b1020', cream, 'poppyhead', 'Mohnrot', 'SA', '20:00', 'Ein Sommer in der Stadt.'],
    [citrus, cobalt, 'jumpzine', 'Freier Fall', 'SO', '17:00', 'Tanzfilm mit Publikumsgespräch.']
  ],
  film
);
const treats = series(
  'eis',
  'Eiszeit · Sommerkarte',
  'Eiscafé Eis Eiscreme Eisdiele Sommer Supermarkt Kaltgetränke Speisekarte',
  [
    [pink, marine, '#fff5b0', 'sorbet', 'Himbeere', 'pro Waffel', '3,50 €', '2,50 €'],
    ['#83ded5', jade, '#fff3b1', 'lemonade', 'Orangenlimo', 'Glas · 300 ml', '3,90 €', '2,70 €', '9,00 €/l'],
    [
      '#fff8c4',
      '#711339',
      '#f793b4',
      'smoothie',
      'Erdbeershake',
      'Becher · 400 ml',
      '4,90 €',
      '3,60 €',
      '9,00 €/l'
    ],
    ['#f96f54', '#351341', '#feeea2', 'melon', 'Melone', 'Schale · 400 g', '3,50 €', '2,00 €', '5,00 €/kg']
  ],
  cold,
  true
);
export const freeSeries = [
  freistil(
    'festa',
    'Kunst & Kram · Designmarkt',
    '#6a28ca',
    bazaar,
    'Flohmarkt Party Event Design Festival Plüsch Hund Kassette'
  ),
  freistil(
    'kiosk',
    'Frisch · Obstangebot',
    '#e4fb42',
    fruit,
    'Mango Obst Supermarkt Kiosk Wochenangebot',
    true
  ),
  films,
  treats
];
