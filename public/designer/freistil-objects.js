import {left, right} from './artboard.js';
import {freistil, sticker, strip, curved} from './freistil-shared.js';
import {cream, mono, tight, edge} from './edition-shared.js';

const blue = '#0d1598',
  coral = '#ff602d',
  blush = '#ffcbea',
  aqua = '#8fe4e2',
  berry = '#bc102a',
  pink = '#ff80c3',
  plum = '#4a0643',
  yellow = '#faff61',
  ink = '#161418',
  melon = '#ff5220';
function dog(a) {
  const {text, photo, shape, at, banner, wide} = a;
  text('brand', 'VIER PFOTEN', at([4, 1, 39, 7], [4, 4, 36, 9]), banner ? 6.6 : 4, blue, 'spacegrotesk', {
    ...left,
    weight: 760
  });
  text('sub', 'SOMMERFEST', at([60, 1, 36, 7], [62, 4, 34, 9]), banner ? 6.6 : 4, blue, 'spacegrotesk', {
    ...right,
    weight: 760
  });
  text('title', 'Wau!', at([3, 5, 94, 34], [2, 11, 45, 42]), 39, cream, 'lilitaone', {
    tracking: -0.06,
    angle: wide ? -3 : -5
  });
  const disc = at([11, 36, 78, 39], [50, 29, 45, 46]);
  shape('floor', 'ellipse', blush, disc, {angle: banner ? -2 : -9});
  photo('hero', 'palmdog', at([-1, 21, 102, 64], [46, 3, 54, 94]), {fit: 'contain', angle: -7});
  for (const [i, pos] of [
    at([85, 30, 9, 10], [86, 18, 8, 12]),
    at([8, 59, 6, 7], [50, 28, 5, 8]),
    at([81, 38, 5, 5], [91, 14, 3, 5])
  ].entries())
    shape('star' + i, 'spark', cream, pos, {square: true, angle: 6});
  sticker(
    a,
    'admission',
    'FREIER\nEINTRITT',
    at([6, 34, 25, 22], [70, 62, 20, 29]),
    cream,
    blue,
    -12,
    'seal'
  );
  text(
    'lineup',
    'Hund & Mensch',
    at([5, 75, 90, 12], [4, 51, 43, 20]),
    wide ? 16 : 10.1,
    blue,
    'leaguespartan',
    {...tight, weight: 790, align: wide ? 'left' : 'center'}
  );
  strip(a, 'IM STADTPARK', 'SO  /  11 UHR', blue);
}
function lemons(a) {
  const {at, shape, photo, text, wide, banner} = a;
  const sun = at([11, 24, 77, 53], [51, 9, 46, 84]);
  shape('sun', 'ellipse', '#ffef91', sun, {square: true});
  // Deckchair stripes can be recolored together, independently from the fruit.
  const floor = at([0, 72, 100, 28], [45, 78, 55, 22]);
  edge(a, shape('sand', 'rect', cream, floor), 'lrb');
  for (let i = 0; i < 9; i++) {
    shape('tile' + i, 'rect', '#ffc0a6', [i * 12 - 1, wide ? 81 : a.inset ? 68 : 74, 6, 45], {
      angle: 12,
      group: 'tiles',
      bleed: true
    });
  }
  text(
    'brand',
    'LIDO   /   07',
    at([12, 1.3, 76, 6.6], [4, 5, 38, 9]),
    banner ? 7 : 3.85,
    berry,
    'jetbrainsmono',
    {...mono, align: wide ? 'left' : 'center'}
  );
  text('title', 'Dolce Vita', at([4, 5, 92, 23], [3, 15, 41, 29]), wide ? 25 : 20, berry, 'lobster', {
    tracking: -0.04,
    angle: -5
  });
  photo('hero', 'citronpool', at([3, 22, 94, 57], [45, 3, 54, 90]), {fit: 'contain', angle: 3});
  sticker(a, 'entry', '16:00', at([68, 55, 24, 20], [78, 57, 18, 32]), cream, berry, 9, 'scallop');
  text('sub', 'Poolparty', at([8, 78, 84, 11], [4, 45, 39, 18]), wide ? 17 : 11, blue, 'fraunces', {
    ...tight,
    weight: 800,
    align: wide ? 'left' : 'center'
  });
  text(
    'place',
    '23. JULI   ·   STADTBAD',
    at([5, 89, 90, 7], [4, 63, 38, 10]),
    banner ? 6.8 : 4.1,
    blue,
    'spacegrotesk',
    {weight: 700, tracking: 0.044, align: wide ? 'left' : 'center'}
  );
}
function flower(a) {
  const {at, shape, photo, text, wide, banner} = a;
  const mark = at([6, 4, 88, 24], [4, 12, 43, 24]);
  text('title', 'Mach mal', mark, wide ? 21 : 17.2, plum, 'paytoneone', curved('arch', {tracking: -0.055}));
  const rings = at([10, 20, 80, 60], [49, 8, 48, 84]);
  shape('halo', 'sun', '#ff478c', rings, {square: true});
  photo('hero', 'popflower', at([5, 21, 90, 56], [50, 7, 48, 86]), {fit: 'contain', angle: 4});
  sticker(a, 'age', '5+', at([74, 57, 22, 18], [77, 60, 18, 28]), plum, yellow, 9, 'burst');
  text('sub', 'bunt!', at([3, 69, 94, 21], [4, 33, 42, 25]), wide ? 25 : 23, plum, 'paytoneone', {
    ...tight,
    angle: -4
  });
  text(
    'brand',
    'WERKRAUM  /  KIDS',
    at([5, 90, 56, 7], [4, 64, 41, 11]),
    banner ? 7 : 4.1,
    plum,
    'spacegrotesk',
    {...left, weight: 800}
  );
  text('date', 'SA  10 – 14', at([61, 90, 34, 7], [4, 77, 42, 11]), banner ? 6.6 : 4, plum, 'jetbrainsmono', {
    ...mono,
    align: wide ? 'left' : 'right'
  });
}
function tape(a) {
  const {at, text, shape, photo, wide, banner} = a;
  text('brand', 'KASSETTENKLUB', at([4, 2, 58, 6], [4, 5, 37, 8]), banner ? 6 : 3.4, ink, 'jetbrainsmono', {
    ...left,
    ...mono
  });
  shape('code', 'stripes', ink, at([76, 2, 20, 4.5], [77, 4, 19, 7]));
  text('title', 'B–SEITE', at([3, 7, 94, 22], [3, 17, 43, 33]), wide ? 31 : 27.5, ink, 'poster', {
    tracking: -0.032,
    align: wide ? 'left' : 'center'
  });
  photo('hero', 'tapespin', at([5, 25, 90, 52.4], [47, 11, 50, 82]), {fit: 'contain', angle: 10});
  const band = at([8, 62, 54, 10], [50, 60, 28, 14]);
  shape('paper', 'rect', ink, band, {angle: -8, group: 'sign'});
  text('sub', 'Alles auf Anfang.', at([9, 63, 52, 8], [51, 61, 26, 12]), banner ? 10 : 6.7, cream, 'kalam', {
    angle: -8,
    group: 'sign',
    weight: 700,
    tracking: -0.05
  });
  shape('mark', 'spark', melon, at([79, 68, 14, 11], [87, 58, 9, 17]), {square: true});
  text(
    'lineup',
    'MIRA  +  LOU  +  ROMY',
    at([4, 78, 92, 10], [4, 51, 41, 19]),
    wide ? 11 : 8,
    ink,
    'barlowcondensed',
    {...left, weight: 840, tracking: -0.02}
  );
  strip(a, 'STUDIO WEST', 'FR   22:00', ink);
}
export const freeObjects = [
  freistil(
    'wau',
    'Wau! · Sommerfest',
    coral,
    dog,
    'Hund Haustiere Ballon Tierschutz Tierheim Park Familie Party Hunde'
  ),
  freistil(
    'pool',
    'Dolce Vita · Poolparty',
    aqua,
    lemons,
    'Sommer Urlaub Zitrone Freibad Ferien Italien Reise Hotel Pool'
  ),
  freistil(
    'bunt',
    'Mach mal bunt! · Kinderatelier',
    pink,
    flower,
    'Kreativkurs Kinder Kids Werkstatt Basteln Workshop Smiley Plüsch Blume'
  ),
  freistil(
    'tape',
    'B-Seite · Klubnacht',
    '#e6e3d8',
    tape,
    'Kassette Retro Konzert Musik Event DJ Tape Club Nacht'
  )
];
