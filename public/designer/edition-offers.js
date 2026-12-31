import {left, right} from './artboard.js';
import {nextWeek, refreshDiscount} from './offers.js';
import {edition, cream, tight, mono, edge} from './edition-shared.js';

const pigment = '#3018bd',
  lemon = '#eaff64',
  pine = '#142f20',
  petal = '#ffd0d8',
  wine = '#480605',
  butter = '#ffeeab',
  poppy = '#c3220b';

export function header(a, brand, color) {
  const {at, banner, text} = a;
  text(
    'brand',
    brand,
    at([4, 1.8, 51, 5.5], [3.5, 2.4, 51, 7.3]),
    banner ? 5.4 : 3.3,
    color,
    'spacegrotesk',
    {...left, weight: 700, tracking: 0.046}
  );
  text(
    'week',
    nextWeek(),
    at([57, 1.8, 39, 5.5], [57, 2.4, 39, 7.3]),
    banner ? 5.6 : 3.25,
    color,
    'jetbrainsmono',
    {...right, ...mono}
  );
}
// Prices remain the same linked fields as the offer editor uses. The
// empty address and the optional legal reference have their own space.
function footer(a, fg, unit, old, price, base, face = 'leaguespartan') {
  const {at, banner, wide, text, shape} = a;
  shape('ledger', 'line', fg, at([4, 76, 92, 0.19], [3.5, 67, 45, 0.27]), {opacity: 0.64});
  text(
    'item0-unit',
    unit,
    at([4, 77.4, 43, 6.6], [3.5, 69, 18, 8]),
    banner ? 5.8 : 4.05,
    fg,
    'spacegrotesk',
    {weight: 600, ...left}
  );
  text('item0-old', old, at([4, 83.5, 38, 8], [3.5, 77, 18, 10]), banner ? 9.5 : 6.1, fg, 'spacegrotesk', {
    strike: true,
    ...left,
    weight: 500
  });
  text(
    'item0-price',
    price,
    at([45, 76, 51, 17], [21.5, 67, 27, 21]),
    banner ? 22 : wide ? 18 : 16,
    fg,
    face,
    {...tight, ...right, weight: 740}
  );
  text('item0-base', base, at([49, 92, 47, 7], [23, 88, 25, 10]), banner ? 6.1 : 3.65, fg, 'sans', right);
  text('address', '', at([4, 92, 44, 7], [3.5, 88, 19, 10]), banner ? 5.7 : 3.5, fg, 'sans', left);
  refreshDiscount(a.page);
}
export function discount(a, pos, fg, bg, cut, angle = -9) {
  const opts = {square: true, group: 'saving', angle};
  a.shape('item0-seal', cut, bg, pos, opts);
  const [x, y, w, h] = pos;
  a.text(
    'item0-saving',
    '',
    [x + w * 0.1, y + h * 0.1, w * 0.8, h * 0.8],
    a.banner ? 10.3 : 7.3,
    fg,
    'barlowcondensed',
    {...opts, weight: 800, tracking: -0.034}
  );
}
function peaches(a) {
  const {at, shape, text, wide, banner, photo} = a;
  header(a, 'FRUTTA  /  MERCATO', pigment);
  shape('sunshine', 'ellipse', '#fff7ad', at([3, 24, 94, 43], [46, 24, 54, 51]), {angle: banner ? -4 : -14});
  text(
    'item0-name',
    'Pfirsiche',
    at([2, 5.7, 96, 24], [3, 15, 51, 28]),
    banner ? 28 : wide ? 22 : 21.8,
    pigment,
    'fraunces',
    {...tight, weight: 800, align: wide ? 'left' : 'center'}
  );
  photo('item0-photo', 'peachfloat', at([8, 17, 87, 51], [49, 8, 50, 91]), {fit: 'contain', angle: -6});
  text(
    'title',
    'Sonnenreif',
    at([4, 62.2, 59, 12], [4, 41, 38, 19], [4, 39, 29, 18]),
    banner ? 17 : 11.5,
    pigment,
    'kaushanscript',
    {...left, tracking: -0.045, angle: -5}
  );
  shape('spark', 'spark', pigment, at([9, 37, 8, 8], [40, 48, 5, 11]), {square: true});
  discount(a, at([72, 52, 24, 21], [74, 59, 25, 33]), cream, pigment, 'ellipse', 11);
  footer(a, pigment, '500 g · Italien', '3,49 €', '2,49 €', '4,98 €/kg');
}
function figs(a) {
  const {at, shape, text, photo, wide, banner} = a;
  header(a, 'FELD & FLUR', petal);
  const image = at([0, 8.5, 100, 44], [51, 12, 49, 88]);
  edge(a, photo('item0-photo', 'figseason', image, {panY: 0.5}), wide ? 'rb' : 'lr');
  shape('key', 'spark', petal, at([5, 55, 5, 6], [4, 17, 5, 8]), {square: true});
  text(
    'title',
    'ERNTE DER WOCHE',
    at([12, 55, 64, 6], [10, 17, 35, 8]),
    banner ? 6.6 : 3.5,
    petal,
    'jetbrainsmono',
    {...left, weight: 500, tracking: 0.045}
  );
  text(
    'item0-name',
    'Feigen',
    at([3, 59, 94, 16], [3, 25, 45, 38]),
    banner ? 32 : wide ? 25 : 17,
    petal,
    'bodonimoda',
    {weight: 600, ...tight, ...left}
  );
  discount(a, at([71, 39, 25, 23], [70, 16, 24, 29]), pine, lemon, 'burst');
  footer(a, petal, '250 g · Türkei', '2,99 €', '1,99 €', '7,96 €/kg', 'manrope');
}
function bakery(a) {
  const {at, text, shape, photo, banner, wide} = a;
  header(a, 'BÄCKEREI   NO. 7', butter);
  shape('keyline', 'line', butter, at([4, 8, 92, 0.17], [3.5, 11, 93, 0.26]));
  photo('item0-photo', 'paperhands', at([5, 10, 90, 50], [51, 14, 46, 83]), {frame: 'arch', panY: 0.48});
  text(
    'title',
    'Morgengold',
    at([4, 49, 92, 15], [3, 17, 44, 17]),
    banner ? 17 : wide ? 14 : 13.6,
    butter,
    'parisienne',
    {angle: -6, tracking: -0.033}
  );
  text(
    'item0-name',
    'Buttercroissant',
    at([4, 65, 92, 9], [3.5, 39, 44, 22]),
    banner ? 18 : wide ? 13 : 8.1,
    butter,
    'fraunces',
    {...tight, weight: 600, align: wide ? 'left' : 'center'}
  );
  discount(a, at([72, 12, 24, 20], [72, 65, 23, 29]), wine, butter, 'scallop', 8);
  footer(a, butter, 'pro Stück', '1,80 €', '1,20 €', '', 'sourceserif4');
}
function pasta(a) {
  const {shape, photo, at, text, banner, wide} = a;
  header(a, 'TRATTORIA  NEUN', poppy);
  const frame = at([0, 9, 100, 55], [51, 12, 49, 88]);
  edge(a, photo('item0-photo', 'pastabloom', frame, {panY: 0.32}), wide ? 'rb' : 'lr');
  const ticket = {angle: wide ? -5 : -4, group: 'pranzo'};
  shape('title-paper', 'rect', '#fff6ce', at([-3, 11, 62, 14], [2, 13, 46, 29]), ticket);
  text(
    'title',
    'Pranzo!',
    at([4, 11.7, 51.5, 12], [3.5, 13, 44, 29]),
    banner ? 27 : 18.3,
    poppy,
    'lilitaone',
    {...tight, ...ticket, align: wide ? 'left' : 'center'}
  );
  shape('stripe', 'checkers', poppy, at([4, 65.8, 7.7, 7], [3.5, 47, 6.5, 11]), {square: true});
  text(
    'item0-name',
    'Spaghetti al sugo',
    at([14, 64, 82, 11], [11, 43, 37, 19]),
    banner ? 17 : wide ? 12 : 8.3,
    poppy,
    'outfit',
    {weight: 800, ...tight, ...left}
  );
  discount(a, at([70, 41, 25, 21], [74, 17, 21, 30]), cream, poppy, 'ellipse', 9);
  footer(a, poppy, 'Mittagstisch', '12,00 €', '9,00 €', '');
}

export const editionOffers = [
  edition(
    'peach',
    'Sonnenreif · Pfirsiche',
    '#ffcfde',
    peaches,
    'Obst Sommer Früchte Pfirsich Wochenmarkt Frische',
    true
  ),
  edition('fig', 'Ernte der Woche · Feigen', pine, figs, 'Gemüse Hofladen Obst Herbst Regional Fige', true),
  edition(
    'bake',
    'Morgengold · Croissant',
    wine,
    bakery,
    'Gebäck Backwaren Frühstück Café Konditorei Bäcker',
    true
  ),
  edition(
    'pasta',
    'Pranzo · Mittagstisch',
    '#fff6ce',
    pasta,
    'Italien Restaurant Gastronomie Menü Tagesgericht Pasta Nudeln',
    true
  )
];
