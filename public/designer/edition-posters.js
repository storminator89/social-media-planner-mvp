import {left, right, white} from './artboard.js';
import {makeGradient} from './gradients.js';
import {edition, cream, tight, mono, imprint, darken, edge} from './edition-shared.js';

const night = '#040c34',
  signal = '#edff49',
  carbon = '#000000',
  silk = '#d6fe91',
  clay = '#ff4026',
  ink = '#141309';
function sprint(a) {
  const {at, text, shape, full, wide, banner, inset} = a;
  full('hero', 'tracklight', {panY: wide ? 0.385 : 0.075, panX: wide ? 0.77 : 0.51});
  darken(a, 'shadow', night, at([0, 47, 100, 53], [0, 0, 66, 100]), wide ? 'left' : 'bottom', 95);
  darken(a, 'sky', night, [0, 0, 100, wide ? 20 : inset ? 48 : 30], 'top', wide ? 85 : 55);
  imprint(a, 'WEST / RUN CLUB', '05 KM    +    OPEN', white);
  shape('line', 'line', white, at([4, 7.8, 92, 0.22], [4, 12, 92, 0.32]));
  text(
    'title',
    'NIGHTRUN',
    at([5.1, 8, 89.8, 19], [4.6, 15, 48, 31], [4.1, 14, 46, 31]),
    wide ? 31 : 21.5,
    signal,
    'racingsansone',
    {...tight, align: wide ? 'left' : 'center'}
  );
  for (let i = 0; i < 5; i++) {
    shape('lane' + i, 'rect', signal, at([5 + i * 2.7, 69, 1.65, 5], [4.5 + i * 1.6, 51, 1.05, 7]), {
      group: 'speed',
      angle: 27,
      opacity: 0.32 + i * 0.17
    });
  }
  text(
    'date',
    'DO   /   20:30',
    at([4, 75, 89, 13], [4, 59, 46, 16]),
    banner ? 17 : 12,
    white,
    'barlowcondensed',
    {...left, weight: 800, tracking: -0.025}
  );
  shape('foot', 'line', white, at([4, 89, 92, 0.22], [4, 79, 43, 0.38]));
  text(
    'place',
    'START AM HAFENBECKEN',
    at([4, 90, 75, 7], [4, 81, 39, 12]),
    banner ? 7 : 4,
    signal,
    'jetbrainsmono',
    {...left, ...mono}
  );
  shape('go', 'arrow', signal, at([85, 91.4, 11, 4.2], [42, 84, 5.5, 6]));
}
function lily(a) {
  const {at, text, wide, banner, photo, shape} = a;
  const silver = '#e6e1ff';
  const field = at([3, 18.5, 94, 64], [49, 8, 50, 91], [56, 7, 38, 92]);
  photo('hero', 'chromelily', field, {panY: 0.52, frame: 'oval', fit: banner ? 'contain' : 'cover'});
  shape('orbit', 'ellipse', silk, at([6, 36, 88, 21], [49, 32, 49, 31], [56, 28, 37, 42]), {
    outline: true,
    angle: banner ? -9 : -24,
    opacity: 0.76
  });
  text(
    'brand',
    'RAUM FÜR KLANG',
    at([5, 2, 50, 5], [4, 6, 40, 8]),
    banner ? 6 : 3.1,
    silver,
    'jetbrainsmono',
    {...mono, ...left}
  );
  text('sub', 'VOL.   08', at([59, 2, 36, 5], [74, 6, 22, 8]), banner ? 6 : 3.1, silver, 'jetbrainsmono', {
    ...right,
    ...mono
  });
  text('title', 'Nocturne', at([2.5, 5, 95, 21], [3, 16, 48, 29]), wide ? 26 : 21, silk, 'bodonimoda', {
    tracking: -0.072,
    weight: 500,
    align: wide ? 'left' : 'center'
  });
  shape('glint', 'spark', silk, at([83, 58, 8, 12], [82, 61, 9, 13]), {square: true});
  shape('glow', 'spark', silver, at([11, 35, 4, 8], [55, 38, 5, 9]), {square: true});
  text(
    'date',
    '14.06.     22:00',
    at([5, 80, 90, 10], [4, 58, 38, 13]),
    banner ? 15 : 9.6,
    silk,
    'spacegrotesk',
    {weight: 500, ...tight, align: wide ? 'left' : 'center'}
  );
  shape('hairline', 'line', silver, at([5, 90.4, 90, 0.16], [4, 76, 41, 0.26]));
  text(
    'place',
    'ELEKTRONIK  /  KESSELHAUS',
    at([5, 91, 90, 6.5], [4, 78, 43, 11]),
    banner ? 6 : 3.5,
    silver,
    'jetbrainsmono',
    {align: wide ? 'left' : 'center', ...mono}
  );
}
function architect(a) {
  const {at, text, shape, photo, wide, banner} = a;
  const card = '#f4f1e7';
  edge(
    a,
    photo('hero', 'fieldnotes', at([0, 0, 100, 71], [41, 0, 59, 100]), {panX: 0.5, panY: 0.34}),
    wide ? 'rtb' : 'ltr'
  );
  edge(a, shape('paper', 'rect', card, at([0, 70, 100, 30], [0, 0, 42, 100])), wide ? 'ltb' : 'lrb');
  const flag = at([4, 3, 33, 6.2], [3, 5, 27, 9]);
  shape('flag', 'rect', ink, flag, {group: 'sign'});
  text(
    'brand',
    'STUDIO   KERN',
    at([5, 3.3, 31, 5.6], [4, 5.5, 25, 8]),
    banner ? 6 : 3.35,
    card,
    'spacegrotesk',
    {weight: 700, tracking: 0.065, group: 'sign'}
  );
  shape('mark', 'flower', clay, at([72, 59, 22, 20], [36.3, 36, 12, 24]), {square: true, angle: -6});
  text(
    'title',
    'Im Atelier',
    at([3, 69.8, 93, 15.1], [2.5, 20, 37, 29]),
    banner ? 26 : wide ? 18 : 16,
    ink,
    'leaguespartan',
    {...left, ...tight, weight: 740}
  );
  text(
    'sub',
    'Zu Besuch bei Elif Aydin',
    at([4, 84, 89, 7], [3, 47, 32, 17]),
    banner ? 9 : 5.8,
    ink,
    'sourceserif4',
    {...left, tracking: -0.025, italic: true}
  );
  shape('line', 'line', ink, at([4, 91.7, 91, 0.18], [3, 75, 35, 0.28]));
  text(
    'date',
    'GESPRÄCH  03',
    at([4, 92.2, 45, 6], [3, 78, 18, 14]),
    banner ? 5.8 : 3.3,
    ink,
    'jetbrainsmono',
    {...left, ...mono}
  );
  text(
    'place',
    'ARCHITEKTUR',
    at([53, 92.2, 42, 6], [21, 78, 17, 14]),
    banner ? 5.8 : 3.3,
    ink,
    'jetbrainsmono',
    {...right, ...mono}
  );
}
function matcha(a) {
  const {text, at, photo, shape, banner, wide, inset} = a;
  const moss = '#103f1d',
    pink = '#f9b9ba';
  const scene = at(inset ? [0, 11.5, 100, 88.5] : [0, 0, 100, 100], [49, 0, 51, 100], [53, 0, 47, 100]);
  edge(a, photo('hero', 'teaclub', scene, {panY: wide ? 0.51 : 0.035, bleed: !wide}), wide ? 'trb' : 'lrb');
  const shade = shape('hue', 'rect', pink, at([0, 0, 100, 31], [0, 0, 49, 100], [0, 0, 53, 100]), {
    bleed: !wide
  });
  if (wide) edge(a, shade, 'ltb');
  shade.gradient = makeGradient([pink, pink], 'linear', [500, 0, 500, 1000], wide ? [100, 100] : [100, 0]);
  text('title', 'Matcha', at([4, 1.4, 92, 20], [3, 18, 44, 32]), wide ? 26 : 23, moss, 'youngserif', {
    ...tight,
    align: wide ? 'left' : 'center'
  });
  text(
    'sub',
    'Strawberry',
    at([13, 15.2, 73, 13.3], [8, 39, 36, 22], [3, 43, 33, 19]),
    wide ? 14 : 11.2,
    '#962040',
    'kaushanscript',
    {angle: -9, tracking: -0.038}
  );
  const tab = at([5, 50, 22, 18], [41, 64, 15, 25]);
  shape('dot', 'burst', moss, tab, {group: 'price', square: true, angle: 7});
  text('price', '5,50 €', at([7, 54, 18, 10], [42, 69, 13, 15]), banner ? 9 : 5.6, cream, 'barlowcondensed', {
    weight: 700,
    angle: -9,
    group: 'price'
  });
  edge(
    a,
    shape('bar', 'rect', moss, at([0, 89, 100, 11], [0, 86, 49, 14], [0, 86, 53, 14])),
    wide ? 'lb' : 'lrb'
  );
  text(
    'brand',
    'YUKI   KISSATEN',
    at([4, 90, 46, 8], [3, 87, 23, 11]),
    banner ? 6 : 3.6,
    pink,
    'spacegrotesk',
    {...left, tracking: 0.05, weight: 700}
  );
  text(
    'info',
    'NUR IM JUNI',
    at([52, 90, 44, 8], [26, 87, 20, 11]),
    banner ? 6 : 3.4,
    cream,
    'jetbrainsmono',
    {...right, ...mono}
  );
}
export const editionPosters = [
  edition(
    'run',
    'Nightrun · Lauftreff',
    night,
    sprint,
    'Sport Running Laufgruppe Training Joggen Nacht Event Neon'
  ),
  edition(
    'bloom',
    'Nocturne · Klangnacht',
    carbon,
    lily,
    'Kultur Konzert Club Musik Techno Festival Blume Chrom Party'
  ),
  edition(
    'notes',
    'Im Atelier · Porträt',
    '#f4f1e7',
    architect,
    'Business Interview Architektur Team Vorstellung Kreative Person Zitat'
  ),
  edition(
    'matcha',
    'Matcha · Monatsdrink',
    '#f4b4b1',
    matcha,
    'Getränk Kaffee Tee Café Drink Eis Erdbeere Menü'
  )
];
