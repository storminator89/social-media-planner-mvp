import {left, white} from './artboard.js';
import {freistil, strip} from './freistil-shared.js';
import {cream, mono, tight, darken, edge} from './edition-shared.js';
import {header, discount} from './edition-offers.js';
import {receipt} from './edition-launch.js';

const sky = '#057db2',
  poppy = '#dd2c0f',
  ink = '#101021',
  gold = '#ffd783',
  iris = '#0c11bf',
  flash = '#faff00',
  ivory = '#ffefd2',
  tomato = '#c9250b',
  leaf = '#12382c';

// The same poster becomes a diptych on horizontal canvases. Keep the
// photograph right of the lettering on covers, even at extreme aspect ratios.
function scene(a, source, back, focus, horizon, layer = 'hero') {
  const {at, photo, wide, shape} = a;
  const window = at([0, 0, 100, 100], [47, 0, 53, 100]);
  edge(a, photo(layer, source, window, {panY: wide ? horizon : focus, bleed: !wide}), wide ? 'rtb' : 'lrtb');
  const field = at([0, 0, 100, 100], [0, 0, 47, 100]);
  edge(a, shape('field', 'rect', back, field, {opacity: wide ? 1 : 0}), wide ? 'ltb' : 'lt');
}

function marble(a) {
  const {at, text, shape, banner, wide} = a;
  scene(a, 'poppyhead', sky, 0, 0.49);
  darken(a, 'sky', '#00558c', [0, 0, 100, a.inset ? 48 : 32], 'top', wide ? 0 : 42);
  text('title', 'Flora', at([3, 1, 93, 26], [2, 11, 43, 33]), wide ? 32 : 29, cream, 'bodonimoda', {
    tracking: -0.077,
    weight: 580,
    align: wide ? 'left' : 'center'
  });
  text(
    'sub',
    'Mohn & Marmor',
    at([5, 25, 57, 7], [4, 43, 40, 12]),
    banner ? 12 : 5.7,
    cream,
    'sourceserif4',
    {...left, italic: true, tracking: -0.04}
  );
  shape('spark', 'spark', cream, at([6, 36, 8, 7], [32, 12, 10, 9]), {square: true});
  const ticket = at([5, 75, 47, 21], [4, 62, 38, 28]);
  shape('pass', 'ticket', cream, ticket, {group: 'ticket'});
  text('brand', 'GALERIE NORD', at([10, 77, 39, 6], [6, 64, 34, 8]), banner ? 6.6 : 4, ink, 'jetbrainsmono', {
    ...left,
    ...mono,
    group: 'ticket'
  });
  text(
    'date',
    '08.05. – 22.06.',
    at([10, 83, 39, 10], [6, 73, 34, 14]),
    banner ? 13 : 7.3,
    poppy,
    'barlowcondensed',
    {...left, tracking: -0.03, weight: 800, group: 'ticket'}
  );
}
function cinema(a) {
  const {at, text, shape, banner, wide} = a;
  scene(a, 'nightcorn', ink, 0.34, 0.45);
  darken(a, 'low', '#0d0a21', [0, a.inset ? 50 : 66, 100, a.inset ? 50 : 34], 'bottom', wide ? 0 : 88);
  darken(a, 'top', '#141027', [0, 0, 100, a.inset ? 44 : 32], 'top', wide ? 0 : 82);
  text('title', 'HOFKINO', at([5, 4, 90, 17], [3, 12, 41, 27]), wide ? 26 : 19, cream, 'bebasneue', {
    tracking: 0.005,
    align: wide ? 'left' : 'center'
  });
  text('sub', 'unter Sternen', at([10, 14, 80, 11], [4, 32, 40, 17]), wide ? 15 : 11.5, gold, 'parisienne', {
    angle: -5,
    tracking: -0.045
  });
  for (const [i, box] of [
    at([8, 18, 4, 5], [35, 45, 5, 6]),
    at([85, 17, 7, 8], [39, 40, 4, 7]),
    at([81, 20, 3, 4], [32, 43, 2, 4])
  ].entries())
    shape('star' + i, 'spark', gold, box, {square: true});
  text(
    'brand',
    'FILMHAUS   OST',
    at([5, 78, 90, 8], [4, 60, 40, 12]),
    banner ? 10 : 5.4,
    cream,
    'spacegrotesk',
    {...left, weight: 750, tracking: 0.046}
  );
  strip(a, 'FR  /  21:30', 'EINTRITT FREI', gold);
}
function jump(a) {
  const {at, text, shape, wide, banner} = a;
  scene(a, 'jumpzine', iris, 0.38, 0.48);
  darken(a, 'banner', iris, [0, 0, 100, a.inset ? 44 : 26], 'top', wide ? 0 : 98);
  darken(a, 'floor', iris, [0, a.inset ? 54 : 69, 100, a.inset ? 46 : 31], 'bottom', wide ? 0 : 98);
  text('title', 'ABHEBEN', at([3.5, 2, 93, 19], [3, 10, 41, 30]), wide ? 27 : 23, flash, 'poster', {
    tracking: -0.044,
    angle: -5
  });
  const bar = at([5, 19, 46, 7.3], [6, 40, 32, 11]);
  shape('bar', 'rect', '#ff4e10', bar, {angle: -5, group: 'cut'});
  text(
    'sub',
    'OPEN DANCE CLASS',
    at([6, 19.5, 44, 6], [7, 40.5, 30, 10]),
    banner ? 8 : 4.7,
    ink,
    'barlowcondensed',
    {group: 'cut', weight: 900, angle: -5}
  );
  text(
    'brand',
    'HALLE 03',
    at([4, 80, 52, 15], [4, 61, 40, 15]),
    banner ? 17 : 11.5,
    white,
    'racingsansone',
    {...tight, ...left}
  );
  text(
    'date',
    'SA 14.06.\n14 – 17 UHR',
    at([54, 80, 42, 15], [4, 77, 41, 17]),
    banner ? 8 : 5.35,
    flash,
    'spacegrotesk',
    {align: wide ? 'left' : 'right', weight: 720, leading: 0.98}
  );
}
function tomatoDay(a) {
  const {at, shape, text, wide, banner} = a;
  scene(a, 'tomatoprint', ivory, 0, 0.56, 'item0-photo');
  edge(
    a,
    shape('letterhead', 'rect', ivory, at([0, 0, 100, 27], [0, 0, 47, 12]), {opacity: a.inset ? 1 : 0}),
    'ltr'
  );
  header(a, 'ORTO  /  MARKT', leaf);
  if (wide) {
    const week = a.page.layers.find(l => l.id === 'week');
    Object.assign(week, a.box([24, 2.4, 20, 7.3]));
  }
  text('title', 'FESTA DEL', at([3, 7, 76, 5], [4, 16, 39, 9]), banner ? 7 : 3.7, leaf, 'leaguespartan', {
    weight: 800,
    tracking: 0.14,
    align: wide ? 'left' : 'center'
  });
  text('item0-name', 'Pomodoro', at([3, 10, 80, 15], [3, 23, 40, 25]), wide ? 21 : 17.1, tomato, 'fraunces', {
    ...tight,
    weight: 900,
    angle: -3,
    align: wide ? 'left' : 'center'
  });
  edge(a, shape('paper', 'rect', ivory, at([0, 74.9, 100, 25.1], [0, 60, 46, 40])), wide ? 'bl' : 'blr');
  const band = at([0, 74.6, 100, 1.45], [0, 57, 47, 2]);
  edge(a, shape('stitch', 'rect', leaf, band), wide ? 'l' : 'lr');
  shape('dot', 'spark', ivory, at([66, 55, 5, 4], [73, 69, 6, 9]), {square: true});
  discount(a, at([70, 52, 25, 21], [49, 59, 20, 36]), ivory, leaf, 'seal', -7);
  receipt(a, ['Fleischtomaten · 500 g', '3,49 €', '2,49 €', '4,98 €/kg'], leaf, 'fraunces');
}
export const freePosters = [
  freistil(
    'flora',
    'Flora · Ausstellung',
    sky,
    marble,
    'Galerie Ausstellung Museum Vernissage Statue Blumen Kunst Mohn'
  ),
  freistil('kino', 'Hofkino · Filmabend', ink, cinema, 'Open Air Film Sommerkino Veranstaltung Mond Popcorn'),
  freistil(
    'sprung',
    'Abheben · Tanzkurs',
    iris,
    jump,
    'Breakdance Tanzkurs Konzert Urban Sport Hip Hop Training Jugend'
  ),
  freistil(
    'pomodoro',
    'Pomodoro · Tomatenfest',
    ivory,
    tomatoDay,
    'Italien Tomaten regional Gemüse Supermarkt Markt Risodruck',
    true
  )
];
