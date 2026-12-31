import {left, right, white} from './artboard.js';
import {edition, tight, mono, edge} from './edition-shared.js';
import {header, discount} from './edition-offers.js';
import {refreshDiscount} from './offers.js';

const graphite = '#151419',
  lavender = '#d0baff',
  acid = '#e3ff31',
  burgundy = '#4a041f',
  blush = '#ffdcdc',
  tangerine = '#eb380d',
  ultra = '#1026c2';

export function receipt(a, product, fg, priceFont = 'spacegrotesk') {
  const {at, text, banner, wide} = a;
  const [unit, old, price, base = ''] = product;
  text('item0-unit', unit, at([4, 78, 50, 6], [4, 68, 42, 8]), banner ? 5.8 : 3.85, fg, 'sans', {
    ...left,
    weight: 580
  });
  text('item0-old', old, at([4, 84, 38, 7.5], [4, 77.5, 15, 12]), banner ? 8 : 6.5, fg, 'spacegrotesk', {
    strike: true,
    ...left,
    weight: 450
  });
  text(
    'item0-price',
    price,
    at([51, 77, 45, 15.2], [19, 75, 27, 15]),
    banner ? 15 : wide ? 14 : 13,
    fg,
    priceFont,
    {...right, ...tight, weight: 750}
  );
  text('item0-base', base, at([49, 92, 47, 7], [20, 90, 26, 8]), banner ? 5.5 : 3.5, fg, 'sans', right);
  text('address', '', at([4, 92, 44, 7], [4, 90, 15, 8]), banner ? 5 : 3.5, fg, 'sans', left);
  refreshDiscount(a.page);
}

function sole(a) {
  const {at, shape, text, photo, wide, banner} = a;
  header(a, 'KILOMETER   09', lavender);
  shape('track', 'line', lavender, at([4, 8, 92, 0.2], [3.5, 11, 93, 0.3]));
  shape('halo', 'ellipse', lavender, at([7, 24, 85, 32], [50, 32, 49, 32]), {
    angle: banner ? -7 : -25,
    outline: true,
    opacity: 0.6
  });
  text('title', 'DROP 03', at([3, 8.5, 94, 23], [3, 12, 46, 26]), wide ? 25 : 24, acid, 'poster', {
    tracking: -0.02,
    align: wide ? 'left' : 'center'
  });
  photo('item0-photo', 'violetsole', at([1, 15, 98, 53], [47, 11, 52, 84]), {fit: 'contain', angle: 7});
  shape('code', 'stripes', lavender, at([4.5, 58, 14, 4], [4, 41, 12, 5]), {angle: 0});
  text(
    'item0-name',
    'Cloudstep',
    at([4, 64, 92, 14], [3.5, 48, 44, 18]),
    wide ? 18 : 13.6,
    lavender,
    'racingsansone',
    {...tight, ...left}
  );
  discount(a, at([73, 44, 23, 20], [74, 62, 20, 29]), graphite, acid, 'burst', 13);
  receipt(a, ['Gr. 36–45   /   Paar', '149,00 €', '109,00 €'], lavender, 'barlowcondensed');
}

function rouge(a) {
  const {at, shape, text, photo, wide, banner} = a;
  header(a, 'MAISON  ODETTE', blush);
  text(
    'title',
    'ÉDITION  DE  NUIT',
    at([14, 9, 72, 5.5], [4, 17, 40, 7]),
    banner ? 6.6 : 3.45,
    blush,
    'cormorantgaramond',
    {tracking: 0.18, weight: 600, align: wide ? 'left' : 'center'}
  );
  text(
    'item0-name',
    'Cerise',
    at([2, 10.5, 96, 23], [2.5, 22, 44, 30]),
    banner ? 30 : wide ? 24 : 25,
    blush,
    'bodonimoda',
    {tracking: -0.073, weight: 500, align: wide ? 'left' : 'center'}
  );
  shape('aura', 'haze', '#f03239', at([-9, 19, 118, 62], [38, -14, 70, 128]), {
    opacity: 0.63,
    blend: 'screen'
  });
  const orbit = at([10, 32, 80, 31], [51, 21, 45, 63]);
  shape('ring', 'ellipse', '#e1b06d', orbit, {outline: true, angle: banner ? 5 : -14, opacity: 0.56});
  photo('item0-photo', 'balmglass', at([0, 25.9, 100, 48.5], [46, 8, 52, 89]), {fit: 'contain', angle: 1});
  shape('ray', 'spark', blush, at([19, 41, 8, 8], [54, 41, 6, 9]), {square: true});
  shape('ray2', 'spark', blush, at([25, 38, 3, 4], [57, 37, 2, 4]), {square: true});
  discount(a, at([71, 50, 23, 19], [76, 12, 20, 27]), burgundy, blush, 'ellipse', -8);
  shape('rule', 'line', blush, at([4, 76, 92, 0.19], [4, 64, 42, 0.28]));
  receipt(a, ['Eau de parfum · 50 ml', '89,00 €', '69,00 €', '1380,00 €/l'], blush, 'cormorantgaramond');
}

function market(a) {
  const {at, banner, text, photo, shape, wide} = a;
  header(a, 'KAUFLADEN   05', graphite);
  text(
    'title',
    'Markttag',
    at([1.7, 6, 96.6, 21], [2.6, 10, 46, 29]),
    wide ? 23 : 20,
    tangerine,
    'lilitaone',
    {...tight, align: wide ? 'left' : 'center'}
  );
  shape('outline', 'flower', '#ffc929', at([9, 19, 77, 48], [49, 8, 49, 89]), {square: true, angle: 6});
  photo('item0-photo', 'tillbasket', at([6, 19.5, 88, 47], [48, 7, 51, 90]), {fit: 'contain', angle: -4});
  discount(a, at([72, 28, 25, 22], [74, 55, 23, 34]), white, ultra, 'ellipse', -11);
  shape('print', 'checkers', tangerine, at([4, 68, 6.8, 6], [4, 50, 6.5, 12]), {square: true});
  text(
    'item0-name',
    'Frischekorb',
    at([13, 65, 82, 12], [12, 45, 35, 20]),
    banner ? 17 : wide ? 15 : 11,
    graphite,
    'outfit',
    {weight: 800, ...left, ...tight}
  );
  receipt(a, ['Gemischter Korb · 1 Stück', '12,99 €', '9,99 €'], graphite, 'leaguespartan');
}

function glass(a) {
  const {at, shape, text, photo, wide, banner} = a;
  const paper = '#e5eefb';
  if (wide)
    edge(a, photo('hero', 'softgrid', at([], [49, 0, 51, 100], [54, 0, 46, 100]), {panY: 0.5}), 'rtb');
  else
    a.photo('hero', 'softgrid', a.inset ? [0, 11, 100, 89] : [0, 0, 100, 100], {
      bleed: true,
      panY: 0.24,
      zoom: 1.01
    });
  edge(
    a,
    shape('footplate', 'rect', ultra, at([0, 82.5, 100, 17.5], [0, 71, 49, 29], [0, 71, 54, 29])),
    wide ? 'lb' : 'lrb'
  );
  const top = at([4, 3.8, 5.8, 4.6], [4, 5, 4, 7]);
  shape('brand-icon', 'orbit', ultra, top, {square: true});
  text('brand', 'FORMWERK', at([11, 3.5, 41, 5], [9, 4, 29, 9]), banner ? 6 : 3.35, ultra, 'spacegrotesk', {
    weight: 700,
    tracking: 0.044,
    ...left
  });
  text(
    'sub',
    'DESIGNKONFERENZ',
    at([53, 3.5, 43, 5], [60, 4, 36, 9]),
    banner ? 5 : 3,
    ultra,
    'jetbrainsmono',
    {...right, ...mono}
  );
  text('title', 'Knotenpunkt', at([2.5, 8, 95, 16], [3, 20, 44, 27]), wide ? 21 : 15, graphite, 'manrope', {
    ...tight,
    weight: 750,
    align: wide ? 'left' : 'center'
  });
  shape('index', 'stripes', ultra, at([5, 67, 13, 4.5], [4, 53, 11, 6]));
  text(
    'date',
    '08.  /  09.  MAI',
    at([4, 84, 63, 8], [4, 73, 30, 13]),
    banner ? 10 : 6.3,
    white,
    'spacegrotesk',
    {weight: 650, tracking: -0.034, ...left}
  );
  text(
    'place',
    'HALLE 03   —   KÖLN',
    at([4, 92, 69, 5], [4, 86, 33, 9]),
    banner ? 5.7 : 3.3,
    paper,
    'jetbrainsmono',
    {...left, ...mono}
  );
  shape('open', 'arrow', paper, at([80, 88, 15, 6], [37, 80, 8, 10]), {angle: -36});
}

export const editionLaunches = [
  edition(
    'sole',
    'Drop 03 · Sneaker',
    graphite,
    sole,
    'Schuh Laufschuh Sneaker Fashion Streetwear Running Produkt Verkauf',
    true
  ),
  edition(
    'rouge',
    'Cerise · Duft',
    burgundy,
    rouge,
    'Beauty Kosmetik Parfum Parfümerie Pflege Flakon Kirsche Rabatt',
    true
  ),
  edition(
    'market',
    'Markttag · Frischekorb',
    '#fff4d1',
    market,
    'Markt Gemüsekiste Einkaufskorb Gemüse Obst Aktion Prospekt',
    true
  ),
  edition(
    'knot',
    'Knotenpunkt · Konferenz',
    '#e5eefb',
    glass,
    'Konferenz Design Vortrag KI Agentur Technologie Veranstaltung Business Glas'
  )
];
