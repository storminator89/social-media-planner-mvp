import {left, right, white} from './artboard.js';
import {subject, fade, splitPhoto, linePair} from './themen-shared.js';
import {cream, mono, tight, edge} from './edition-shared.js';
import {sticker, strip} from './freistil-shared.js';

const navy = '#061555',
  acid = '#ecff5d',
  blood = '#8b160d',
  ivory = '#fff4db',
  coral = '#ff5526',
  night = '#0a1112',
  sand = '#f0daae';

function eyewear(a) {
  const {at, text, shape, banner, wide} = a;
  splitPhoto(a, 'citruslook', '#ffb347', 0.12, 0.44, 42);
  fade(a, 'masthead', '#ffb347', 0, a.inset ? 46 : 32, a.inset ? 100 : 38, 0);
  text(
    'title',
    'Soleil',
    at([3, 0, 94, 20], [2, 17, 38, 34]),
    wide ? 26 : a.inset ? 22 : 24,
    blood,
    'bodonimoda',
    {tracking: -0.072, weight: 580, align: wide ? 'left' : 'center'}
  );
  text('brand', 'MAISON LÉA', at([4, 20, 38, 6], [4, 6, 36, 9]), banner ? 7 : 4, navy, 'spacegrotesk', {
    ...left,
    weight: 680,
    tracking: 0.08
  });
  const band = at([5, 77, 52, 19], [4, 64, 34, 25]);
  shape('pass', 'rect', ivory, band, {group: 'ticket'});
  shape('dot', 'spark', blood, at([47, 79, 7, 5], [31, 65, 6, 8]), {group: 'ticket', square: true});
  text(
    'sub',
    'BRILLEN  /  04',
    at([8, 78.5, 36, 5], [6, 66, 23, 7]),
    banner ? 5.4 : 3.3,
    navy,
    'jetbrainsmono',
    {...mono, ...left, group: 'ticket'}
  );
  text('date', 'Ab 2. Mai', at([8, 84, 46, 10], [6, 74, 30, 13]), banner ? 14 : 8.6, blood, 'fraunces', {
    ...tight,
    ...left,
    weight: 670,
    group: 'ticket'
  });
}
function camping(a) {
  const {at, text, shape, full, wide, banner} = a;
  full('hero', 'campvista', {panY: wide ? 0.61 : 0.52});
  fade(a, 'blue', navy, 0, a.inset ? 56 : 42, wide ? 72 : 62, 0);
  fade(a, 'dark', night, a.inset ? 55 : 74, 100, 0, 91);
  text(
    'brand',
    'ALPENVEREIN',
    at([5, 2, 70, 6], [4, 3, 44, 10]),
    banner ? 6.6 : 3.75,
    white,
    'jetbrainsmono',
    {...left, ...mono}
  );
  shape('logo', 'triangle', acid, at([87, 2.4, 8, 5], [88, 3, 7, 8]));
  shape('summit', 'triangle', white, at([81, 3.8, 5, 3.6], [83, 5, 5, 6]));
  text('title', 'DRAUSSEN', at([4, 8, 92, 18], [3.5, 13, 48, 30]), wide ? 28 : 20, white, 'poster', {
    tracking: -0.023,
    ...left
  });
  text('sub', 'über Nacht', at([10, 22, 82, 12], [10, 37, 42, 18]), wide ? 18 : 12.3, acid, 'kaushanscript', {
    angle: -6,
    ...tight,
    align: wide ? 'left' : 'center'
  });
  text(
    'place',
    'DOLOMITEN',
    at([5, 86, 56, 11], [4, 81, 52, 12]),
    banner ? 9.5 : 5.7,
    white,
    'spacegrotesk',
    {...left, weight: 740, tracking: 0.03}
  );
  text(
    'date',
    '16.–18.08.',
    at([58, 86, 37, 11], [62, 81, 33, 12]),
    banner ? 8 : 4.7,
    white,
    'jetbrainsmono',
    {...right, ...mono}
  );
}
function music(a) {
  const {at, text, shape, photo, banner, wide} = a;
  edge(
    a,
    photo('hero', 'nightmix', at([0, 0, 100, 77], [41, 0, 59, 100]), {panY: 0.39}),
    wide ? 'rtb' : 'ltr'
  );
  edge(a, shape('floor', 'rect', night, at([0, 76, 100, 24], [0, 0, 42, 100])), wide ? 'ltb' : 'lrb');
  const tag = at([5, 4, 36, 7], [4, 6, 32, 8]);
  shape('pass', 'rect', acid, tag, {group: 'tag'});
  text('brand', 'KLUB   204', tag, banner ? 7 : 4.5, night, 'spacegrotesk', {
    weight: 800,
    group: 'tag',
    tracking: 0.06
  });
  text('title', 'FREQUENZ', at([3, 63, 94, 20], [3, 18, 37, 22]), wide ? 21 : 23, white, 'poster', {
    ...tight,
    ...left
  });
  text(
    'sub',
    'LINA RO / B2B / ATLAS',
    at([4, 82, 92, 8], [4, 44, 35, 13]),
    wide ? 9 : 6.5,
    coral,
    'barlowcondensed',
    {...left, weight: 820, tracking: 0.03}
  );
  text(
    'date',
    '12.07.  /  23 UHR',
    at([4, 91, 62, 6], [4, 76, 34, 12]),
    banner ? 7.4 : 4,
    acid,
    'jetbrainsmono',
    {...mono, ...left}
  );
  shape('pulse', 'stripes', acid, at([72, 91, 24, 6], [4, 62, 32, 7]));
}
function clay(a) {
  const {at, text, photo, wide, banner, shape} = a;
  const window = at([4, 22, 92, 53], [51, 5, 45, 90]);
  photo('hero', 'workclay', window, {frame: 'arch', panY: 0.5});
  text(
    'title',
    'Ton & Form',
    at([4, 3, 92, 17], [3, 18, 45, 27]),
    wide ? 24 : 17,
    night,
    'cormorantgaramond',
    {...tight, weight: 640, align: wide ? 'left' : 'center'}
  );
  text('brand', 'ATELIER  SÜD', at([24, 17, 52, 6], [4, 6, 37, 9]), banner ? 6 : 3.2, night, 'spacegrotesk', {
    weight: 670,
    tracking: 0.16,
    align: wide ? 'left' : 'center'
  });
  sticker(a, 'spots', '6\nPLÄTZE', at([70, 58, 22, 18], [43, 54, 17, 26]), cream, blood, 9);
  shape('line', 'line', night, at([4, 80, 92, 0.18], [4, 52, 36, 0.26]));
  text(
    'sub',
    'An der Drehscheibe',
    at([4, 81, 92, 9], [4, 54, 37, 14]),
    banner ? 13 : 7.6,
    blood,
    'sourceserif4',
    {...left, italic: true, tracking: -0.037}
  );
  text(
    'date',
    '18.05.    /    14 – 17 UHR',
    at([4, 91, 90, 6], [4, 76, 40, 12]),
    banner ? 6.4 : 3.85,
    night,
    'jetbrainsmono',
    {...left, ...mono}
  );
}
function tennis(a) {
  const {at, shape, text, wide, banner} = a;
  splitPhoto(a, 'forehand', '#a83813', 0.41, 0.4, 43);
  text('title', 'Matchball', at([4, 3, 92, 18], [3, 18, 37, 22]), wide ? 20 : 17.1, cream, 'racingsansone', {
    ...tight,
    angle: -5,
    align: wide ? 'left' : 'center'
  });
  const bar = at([48, 18, 46, 6.6], [7, 40, 31, 11]);
  shape('bar', 'rect', acid, bar, {angle: -5, group: 'time'});
  text('date', '17.05. · 10:00', bar, banner ? 6.7 : 4, night, 'jetbrainsmono', {
    ...mono,
    angle: -5,
    group: 'time'
  });
  shape('ball', 'ellipse', acid, at([5, 69, 11, 10], [4, 60, 8, 12]), {square: true});
  text(
    'sub',
    'SUMMER OPEN',
    at([4, 80, 92, 10], [4, 73, 36, 12]),
    banner ? 13 : 8.3,
    white,
    'leaguespartan',
    {...left, weight: 800, tracking: -0.04}
  );
  text(
    'brand',
    'TC ROTWEISS    /    COURT   01',
    at([4, 90, 92, 7], [4, 85, 35, 10]),
    banner ? 6 : 3.7,
    white,
    'jetbrainsmono',
    {...left, ...mono}
  );
}
function dog(a) {
  const {at, text, wide, banner} = a;
  splitPhoto(a, 'sundog', '#047ba4', 0.43, 0.44, 46);
  fade(a, 'shade', navy, a.inset ? 55 : 67, 100, 0, wide ? 31 : 87);
  text('title', 'Fahrtwind', at([3, 3, 94, 20], [3, 18, 40, 27]), wide ? 22 : 18.5, cream, 'lobster', {
    angle: -5,
    tracking: -0.04,
    align: wide ? 'left' : 'center'
  });
  text(
    'sub',
    'Urlaub mit Hund',
    at([5, 76, 92, 10], [4, 48, 40, 17]),
    wide ? 11 : 8,
    white,
    'leaguespartan',
    {...tight, ...left, weight: 770}
  );
  strip(a, 'KÜSTENHOTEL', 'AB JUNI', cream);
}
export const themeStories = [
  subject(
    'look',
    'Soleil · Brillenkollektion',
    '#ffb347',
    eyewear,
    'Brille Mode Accessoires Kleidung Boutique Fashion Optiker Sommer'
  ),
  subject(
    'camp',
    'Draußen · Zeltwochenende',
    navy,
    camping,
    'Alpen Wandern Reise Dolomiten Zelt Camping Urlaub'
  ),
  subject('club', 'Frequenz · DJ-Set', night, music, 'DJ Techno Veranstaltung Club Party Musik'),
  subject(
    'clay',
    'Ton & Form · Töpferkurs',
    sand,
    clay,
    'Töpfern Workshop Handwerk Werkstatt Keramik Ton Basteln Kurs'
  ),
  subject(
    'tennis',
    'Matchball · Tennisturnier',
    '#a83813',
    tennis,
    'Tennis Sport Einladung Open Turnier Wettkampf'
  ),
  subject(
    'wind',
    'Fahrtwind · Hundeurlaub',
    '#047ba4',
    dog,
    'Reise Zimmer Pension Übernachtung Tiere Hund Cabrio'
  )
];
