import {left, right, white} from './artboard.js';
import {subject, linePair} from './themen-shared.js';
import {cream, mono, tight, edge} from './edition-shared.js';
import {sticker, strip, curved} from './freistil-shared.js';

const dark = '#121120',
  plum = '#4b0d46',
  lemon = '#eaff44',
  coral = '#fb411f',
  cobalt = '#1426b6',
  teal = '#00495a',
  pearl = '#edefff',
  mint = '#baf5e3';
function japan(a) {
  const {shape, photo, text, wide, banner, at} = a;
  linePair(a, 2, ['STUDIO REISEN', 'MAI · 12 TAGE'], dark, 'duration');
  shape('sun', 'ellipse', '#ff4c34', at([15, 24, 70, 50], [53, 15, 41, 71]), {square: true});
  text('title', 'Japan', at([4, 7, 92, 25], [3, 15, 42, 30]), wide ? 26 : 26, dark, 'bodonimoda', {
    ...tight,
    weight: 730,
    align: wide ? 'left' : 'center'
  });
  photo('hero', 'tinyjapan', at([-1, 22, 102, 60], [47, 11, 52, 84]), {fit: 'contain'});
  text(
    'sub',
    'Zur Kirschblüte',
    at([4, 78, 92, 10], [4, 47, 38, 18]),
    wide ? 14 : 9.5,
    plum,
    'sourceserif4',
    {tracking: -0.034, italic: true, align: wide ? 'left' : 'center'}
  );
  strip(a, 'KYOTO', 'TOKIO', dark);
  shape('route', 'arrow', dark, at([30, 92, 38, 3], [16, 84, 14, 4]));
}
function ball(a) {
  const {at, text, shape, photo, wide, banner} = a;
  for (let i = 0; i < 6; i++)
    shape('speed' + i, 'rect', '#065c42', at([-2 + i * 19, -15, 6, 130], [41 + i * 12, -20, 5, 140]), {
      angle: 18,
      group: 'field',
      bleed: true
    });
  linePair(a, 2, ['FC WEST', 'SPIELTAG 02'], white);
  text('title', 'HEIMSPIEL', at([4, 7, 92, 22], [3, 17, 46, 27]), wide ? 24 : 21, lemon, 'poster', {
    tracking: -0.028,
    angle: -5,
    align: wide ? 'left' : 'center'
  });
  photo('hero', 'orbitball', at([-4, 21, 108, 52], [43, 9, 58, 87]), {fit: 'contain', angle: 8});
  const vs = at([3, 73, 94, 12], [4, 44, 41, 18]);
  shape('pass', 'rect', lemon, vs, {group: 'sign', angle: -3});
  text(
    'sub',
    'WEST   ×   ADLER',
    at([5, 74, 90, 10], [6, 45, 37, 16]),
    wide ? 11 : 10,
    dark,
    'racingsansone',
    {angle: -3, group: 'sign', tracking: -0.04}
  );
  text(
    'place',
    'SONNTAG   /   15:30',
    at([4, 87, 92, 10], [4, 71, 41, 14]),
    banner ? 11 : 6.85,
    white,
    'spacegrotesk',
    {weight: 760, align: wide ? 'left' : 'center'}
  );
}
function cloud(a) {
  const {at, text, shape, photo, banner, wide} = a;
  text(
    'brand',
    'STACK   /   LAB',
    at([4, 2, 63, 8], [4, 3, 44, 10]),
    banner ? 7 : 4,
    cobalt,
    'spacegrotesk',
    {...left, weight: 730, tracking: 0.062}
  );
  shape('spark', 'spark', cobalt, at([87, 2, 9, 8], [89, 4, 7, 10]), {square: true});
  const grid = at([6, 30, 88, 36], [50, 15, 48, 70]);
  shape('matrix', 'dots', '#3743e1', grid, {opacity: 0.29});
  text('title', 'Cloud Lab', at([3, 9, 94, 18], [3, 19, 43, 23]), wide ? 19 : 17, dark, 'spacegrotesk', {
    ...tight,
    weight: 710,
    ...left
  });
  photo('hero', 'microcloud', at([2, 26, 96, 46], [45, 3, 54, 94]), {angle: -4, fit: 'contain'});
  sticker(a, 'admission', 'LIVE', at([70, 53, 24, 21], [70, 55, 23, 39]), white, cobalt, 10, 'ellipse');
  text(
    'sub',
    'KI für kleine Teams',
    at([4, 73, 93, 13], [4, 42, 41, 18]),
    banner ? 13 : 8.7,
    cobalt,
    'leaguespartan',
    {...left, ...tight, weight: 740}
  );
  strip(a, 'ONLINEKURS', 'DO  /  16:00', dark);
}
function bee(a) {
  const {at, shape, photo, text, wide, banner} = a;
  const window = at([6, 29, 88, 47], [46, 5, 54, 90]);
  shape('head', 'flower', cream, window, {square: true, angle: -4});
  text(
    'title',
    'Summ, summ!',
    at([3, 3, 94, 27], [2, 11, 42, 29]),
    wide ? 17 : 15,
    teal,
    'fraunces',
    curved('arch', {weight: 830, tracking: -0.055})
  );
  photo('hero', 'bloombee', at([0, 24, 100, 50], [49, 8, 48, 85]), {fit: 'contain', angle: -5});
  shape('petal', 'flower', coral, at([9, 29, 12, 10], [50, 15, 8, 13]), {square: true});
  shape('pollen', 'ellipse', lemon, at([12, 31.5, 6, 5], [52, 18.25, 4, 6.5]), {square: true});
  text('sub', 'Mein Blühbalkon', at([3, 71, 94, 13], [3, 40, 44, 17]), wide ? 13 : 9, teal, 'lilitaone', {
    tracking: -0.022,
    align: wide ? 'left' : 'center'
  });
  edge(a, shape('footer', 'rect', teal, at([0, 86, 100, 14], [0, 76, 45, 24])), wide ? 'lb' : 'lbr');
  text(
    'brand',
    'STADTGARTEN',
    at([4, 88, 54, 10], [4, 79, 22, 15]),
    banner ? 7 : 4.2,
    cream,
    'spacegrotesk',
    {...left, weight: 790}
  );
  text(
    'date',
    '4. MAI · 11H',
    at([58, 88, 38, 10], [27, 79, 15, 15]),
    banner ? 6.6 : 4,
    cream,
    'jetbrainsmono',
    {...right, ...mono}
  );
}
export const themeObjects = [
  subject(
    'tokyo',
    'Japan · Frühlingsreise',
    '#ffd5d1',
    japan,
    'Japan Reise Kyoto Tokio Fuji Urlaub Kirschblüte'
  ),
  subject(
    'ball',
    'Heimspiel · Anstoß',
    '#003e31',
    ball,
    'Fußball Verein Spieltag Mannschaft Turnier Fußballplatz Training'
  ),
  subject(
    'cloud',
    'Cloud Lab · KI-Workshop',
    pearl,
    cloud,
    'KI Software Coaching Schulung Technologie Workshop Training Computerkurs'
  ),
  subject(
    'bee',
    'Summ, summ! · Stadtgarten',
    mint,
    bee,
    'Biene Garten Natur Blumen Hummel Workshop Gärtnerei'
  )
];
