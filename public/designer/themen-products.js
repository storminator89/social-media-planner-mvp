import {left, white} from './artboard.js';
import {subject, splitPhoto, fade} from './themen-shared.js';
import {cream, edge, tight} from './edition-shared.js';
import {header, discount} from './edition-offers.js';
import {receipt} from './edition-launch.js';
import {curved} from './freistil-shared.js';

const red = '#e32610',
  ink = '#1c1219',
  pearl = '#f4ecff',
  purple = '#451ac4',
  lemon = '#fafa48',
  forest = '#032e24',
  apple = '#dbff57',
  berry = '#9d0b28',
  rose = '#ffe0e4',
  olive = '#394d17';

function ramen(a) {
  const {at, shape, photo, text, wide, banner} = a;
  header(a, 'KITSUNE   /   NOODLE BAR', ink);
  shape('border', 'line', ink, at([4, 8, 92, 0.25], [4, 10, 92, 0.3]));
  shape('sun', 'ellipse', red, at([21, 25, 58, 43], [49, 16, 42, 70]), {square: true});
  text('title', 'RAMEN', at([3, 8.5, 94, 20], [3, 15, 44, 28]), wide ? 25 : 22, ink, 'poster', {
    tracking: -0.02,
    align: wide ? 'left' : 'center'
  });
  photo('item0-photo', 'ramenrush', at([2, 21, 96, 44], [44, 12, 55, 83]), {fit: 'contain'});
  text(
    'item0-name',
    'Tonkotsu Special',
    at([4, 65, 92, 11], [4, 43, 41, 20]),
    wide ? 11 : 10,
    ink,
    'racingsansone',
    {...left, tracking: -0.02}
  );
  discount(a, at([69, 43, 24, 20], [77, 54, 18, 33]), ink, lemon, 'burst', 9);
  receipt(a, ['Pro Schale', '14,50 €', '11,60 €'], ink, 'poster');
}
function beat(a) {
  const {at, shape, text, photo, wide, banner} = a;
  for (let i = 0; i < 4; i++)
    shape(
      'sound' + i,
      'ellipse',
      purple,
      at([4 + i * 5, 25 + i * 2, 92 - i * 10, 33 - i * 4], [45 + i * 3, 25 + i * 3, 53 - i * 6, 48 - i * 6]),
      {outline: true, group: 'signal', angle: wide ? -24 : -13, opacity: 0.8}
    );
  header(a, 'FREQUENZ   /   01', pearl);
  text('title', 'BASS UP', at([3, 7, 94, 22], [3, 14, 45, 28]), wide ? 26 : 21, lemon, 'barlowcondensed', {
    ...tight,
    weight: 860,
    italic: true,
    align: wide ? 'left' : 'center'
  });
  photo('item0-photo', 'orbitbeat', at([1, 23, 98, 43], [44, 11, 53, 84]), {fit: 'contain', angle: 8});
  discount(a, at([67, 42, 25, 21], [70, 55, 21, 34]), ink, lemon, 'ellipse', -13);
  text(
    'item0-name',
    'Stereo 88',
    at([4, 66, 92, 11], [4, 43, 40, 17]),
    wide ? 15 : 10,
    pearl,
    'spacegrotesk',
    {...tight, ...left, weight: 700}
  );
  receipt(a, ['Kabellose Kopfhörer', '99,00 €', '69,00 €'], pearl, 'leaguespartan');
}
function cart(a) {
  const {at, shape, photo, text, wide, banner} = a;
  const ground = at([0, 62, 100, 38], [0, 62, 48, 38]);
  edge(a, shape('counter', 'rect', forest, ground), wide ? 'lb' : 'lbr');
  header(a, 'STADTMARKT', forest);
  text(
    'title',
    'VOLLER KORB',
    at([3, 7, 94, 19], [3, 15, 43, 29]),
    wide ? 20 : 17,
    forest,
    'barlowcondensed',
    {...tight, weight: 860, align: wide ? 'left' : 'center'}
  );
  for (let i = 0; i < 3; i++)
    shape(
      'motion' + i,
      'line',
      forest,
      at([4 + i, 38 + i * 4, 24 - i * 4, 0.85], [46 + i, 43 + i * 7, 11 - i, 1.3]),
      {angle: -8, group: 'roll'}
    );
  photo('item0-photo', 'marketrush', at([4, 22, 92, 43], [45, 10, 55, 85]), {fit: 'contain', angle: -6});
  text(
    'item0-name',
    'Marktbox',
    at([4, 66, 92, 10], [4, 42, 38, 16]),
    wide ? 14 : 10,
    wide ? forest : apple,
    'leaguespartan',
    {...left, ...tight, weight: 820}
  );
  discount(a, at([66, 42, 28, 21], [72, 56, 22, 36]), white, red, 'burst', 8);
  receipt(a, ['Pro Einkaufskorb', '25,00 €', '19,99 €'], white, 'leaguespartan');
}
function berries(a) {
  const {at, text, shape, photo, wide} = a;
  header(a, 'BEERENHOF   /   NORD', berry);
  shape('disc', 'flower', '#ffb8cb', at([7, 20, 86, 52], [46, 12, 53, 82]), {square: true});
  text(
    'title',
    'Beerenzeit',
    at([3, 7, 94, 24], [4, 16, 41, 25]),
    wide ? 19 : 17,
    berry,
    'fraunces',
    curved('arch', {weight: 820, tracking: -0.058})
  );
  photo('item0-photo', 'berrywave', at([-1, 24, 100, 43], [43, 15, 56, 82]), {fit: 'contain', angle: -7});
  text('item0-name', 'Erdbeeren', at([4, 65, 92, 12], [4, 43, 40, 16]), wide ? 13 : 10, berry, 'lilitaone', {
    ...left,
    tracking: -0.018
  });
  discount(a, at([69, 44, 24, 21], [71, 57, 21, 32]), white, berry, 'ellipse');
  receipt(a, ['Schale · 500 g', '3,49 €', '2,49 €', '4,98 €/kg'], berry, 'leaguespartan');
}
function dew(a) {
  const {at, shape, photo, text, wide, banner} = a;
  header(a, 'NATÜRLICH   /   N° 3', olive);
  shape('window', 'arch', '#e1e9b9', at([19, 26, 62, 38], [51, 15, 42, 82]));
  text('title', 'Botanica', at([3, 7, 94, 19], [3, 14, 44, 24]), wide ? 19 : 18, olive, 'bodonimoda', {
    ...tight,
    weight: 560,
    align: wide ? 'left' : 'center'
  });
  shape('ring', 'ellipse', olive, at([5, 29, 90, 35], [46, 24, 52, 54]), {
    outline: true,
    angle: -18,
    opacity: 0.46
  });
  photo('item0-photo', 'dewglass', at([6, 24, 88, 41], [45, 11, 55, 86]), {fit: 'contain'});
  discount(a, at([66, 44, 25, 20], [73, 53, 19, 30]), cream, olive, 'ellipse', 0);
  text(
    'item0-name',
    'Hydra Serum',
    at([4, 65, 92, 12], [4, 39, 41, 17]),
    wide ? 14 : 9,
    olive,
    'sourceserif4',
    {...left, tracking: -0.025, italic: true}
  );
  shape('hairline', 'line', olive, at([4, 77, 92, 0.2], [4, 61, 42, 0.3]));
  receipt(a, ['Flakon · 30 ml', '32,00 €', '24,00 €', '800,00 €/l'], olive, 'bodonimoda');
}
function smash(a) {
  const {at, text, shape, wide, banner} = a;
  splitPhoto(a, 'smokybit', '#0a0708', 0.52, 0.46, 45, 'item0-photo');
  fade(a, 'head', '#070304', 0, 37, 93, 0);
  fade(a, 'foot', '#070304', a.inset ? 45 : 50, 100, 0, 100);
  header(a, 'BRISKET   /   BBQ', cream);
  text('title', 'SMASH!', at([3, 7.5, 94, 22], [3, 14, 43, 27]), wide ? 27 : 23, '#ffb840', 'poster', {
    tracking: -0.01,
    angle: -3,
    align: wide ? 'left' : 'center'
  });
  text(
    'item0-name',
    'Double Cheese',
    at([4, 64, 92, 13], [4, 43, 40, 19]),
    wide ? 11 : 10,
    white,
    'racingsansone',
    {...tight, ...left}
  );
  discount(a, at([69, 44, 24, 21], [73, 58, 20, 32]), white, red, 'burst', 7);
  receipt(a, ['Mit Pommes', '15,90 €', '12,90 €'], cream, 'poster');
}
export const themeProducts = [
  subject(
    'ramen',
    'Tonkotsu · Nudelbar',
    '#ffedc4',
    ramen,
    'Ramen Suppe japanische Küche Schale Nudeln Imbiss Menü Rabatt',
    true
  ),
  subject(
    'beat',
    'Bass Up · Kopfhörer',
    '#14112b',
    beat,
    'Kopfhörer Technik Musik Lautsprecher Sale Bass Stereo Audio Rabatt',
    true
  ),
  subject(
    'cart',
    'Voller Korb · Wochenaktion',
    apple,
    cart,
    'Einkaufswagen Obst Gemüse Marktbox Wocheneinkauf Rabatt',
    true
  ),
  subject(
    'berry',
    'Beerenzeit · Hofladen',
    rose,
    berries,
    'Erdbeeren Beeren Obst Milchspritzer Früchte Rabatt',
    true
  ),
  subject(
    'skin',
    'Botanica · Hautpflege',
    '#fbf7eb',
    dew,
    'Kosmetik Naturkosmetik Gesicht Creme Hautpflege Serum Flakon Rabatt',
    true
  ),
  subject(
    'smash',
    'Smash! · Burgernacht',
    '#0a0708',
    smash,
    'Burger Cheeseburger Grill Nacht Gastro Imbiss Rabatt',
    true
  )
];
