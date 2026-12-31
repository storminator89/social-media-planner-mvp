import {left, right} from './artboard.js';
import {header, discount} from './edition-offers.js';
import {tight} from './edition-shared.js';
import {saleInfo, refreshDiscount} from './offers.js';
import {studioSet} from './atelier-scene.js';

// Packed quantity, normal shelf price, offer. The legal 30-day reference is
// intentionally absent until supplied by the retailer.
const shelf = {
  berrybasket: ['Schale · 500 g', '4,49 €', '2,99 €'],
  cherrypair: ['Schale · 500 g', '5,99 €', '3,99 €'],
  tomatovine: ['Schale · 400 g', '2,49 €', '1,79 €'],
  youngcheese: ['Stück · 300 g', '3,99 €', '2,79 €'],
  salmoncut: ['Portion · 250 g', '7,49 €', '5,49 €'],
  asparagus: ['Bund · 500 g', '6,99 €', '4,99 €'],
  pineland: ['Pro Stück', '2,99 €', '1,99 €'],
  grapeharvest: ['Schale · 500 g', '3,49 €', '2,49 €'],
  egghtile: ['Packung · 6 Stück', '3,19 €', '2,49 €'],
  orchardjuice: ['Flasche · 1 l', '2,99 €', '2,29 €'],
  oatpack: ['Packung · 1 l', '2,49 €', '1,79 €'],
  sparklewater: ['Kiste · 9 l', '6,49 €', '4,99 €'],
  peachtea: ['Dose · 330 ml', '1,69 €', '1,19 €']
};
export function examplePrice(art) {
  const offer = shelf[art.id];
  if (!Array.isArray(offer)) return;
  const [unit, old, price] = offer;
  return {unit, old, price};
}
const milk = '#fff9e6',
  midnight = '#171729',
  wine = '#6a1335';

function counter(b) {
  const {entry, bg, fg, accent, onAccent, at, text, shape, wide, banner, stock, table, light, figure} = b;
  const {layout, brand, title, hint, sub} = entry;
  const serif = layout === 'deli',
    bill = layout === 'bill',
    pop = layout === 'sticker';
  const lift = layout === 'pedestal',
    noir = layout === 'ledger',
    sun = layout === 'skyline';
  const ticket = serif || bill;
  const card = serif ? milk : pop ? fg : noir ? midnight : sun ? milk : bg;
  const face = serif ? (entry.style === 'plum' ? wine : '#112976') : pop ? bg : noir ? milk : sun ? wine : fg;
  const badge = pop ? bg : serif ? '#c01832' : bill ? fg : lift ? '#d5142b' : noir ? '#ffcd72' : accent;
  const saving = pop ? fg : serif || lift ? milk : bill ? bg : noir ? midnight : onAccent;
  const head = lift || noir ? milk : sun ? '#281333' : face;
  const flush = noir || wide || pop;
  const leftPrice = pop || sun;

  if (wide) {
    table(card, 70, 49.5);
    stock('date-strip', card, [49, 0, 51, 12], 'tr');
  } else if (serif) {
    // A market card slipped under the masthead.
    stock('name-stock', card, [6, 13, 88, 84], '', {radius: 3});
    stock('shop-strip', card, [0, 0, 100, 8.5], 'ltr');
    stock('tape', badge, [37, 10, 26, 6], '', {angle: -3, opacity: 0.94});
  } else if (bill) {
    stock('shop-strip', card, [0, 0, 100, 9.3], 'ltr');
    stock('name-stock', card, [0, 54, 100, 46], 'lrb');
    shape('scallops', 'scallop', card, [0, 50.4, 100, 18]);
    stock('title-stock', card, [4, 13, 53, 8.2], '', {angle: -4});
  } else {
    if (pop) stock('front-ticket', card, [0, 0, 100, 30.5], 'ltr');
    if (noir || lift) light('header-shadow', '#05122c', 'top', 99, 57);
    if (sun) light('sunlight', milk, 'top', 99, 56);
    if (sun) stock('shop-strip', card, [0, 0, 100, 9.3], 'ltr');
    table(card, noir ? 69 : lift ? 73.5 : 68.9);
  }
  if (lift && wide) shape('shadow', 'ellipse', midnight, [56, 80, 36, 6], {opacity: 0.48});
  if (noir) shape('index', 'stripes', face, at([77, 10, 19, 4.4], [32, 15.4, 13, 6]), {opacity: 0.9});
  if (pop) shape('star', 'spark', face, at([85, 9, 10, 8], [37, 13, 7, 9]), {square: true});
  if (serif && !wide) {
    for (const [id, x] of [
      ['left', 16],
      ['right', 79]
    ])
      shape('glint-' + id, 'spark', badge, [x, 17.1, 5, 4], {square: true});
  }
  header(b, brand, wide || sun ? face : head);
  text(
    'title',
    hint,
    at(
      serif
        ? [23, 16.3, 54, 5.1]
        : bill
          ? [6, 13, 49, 8.2]
          : noir || pop
            ? [4, 9, 64, 6.1]
            : [9, 9.4, 82, 6.2],
      [4, 13, 27, 9]
    ),
    banner ? 6.6 : 3.72,
    wide ? face : head,
    'jetbrainsmono',
    {weight: 700, tracking: 0.055, align: flush ? 'left' : 'center', angle: !wide && bill ? -4 : 0}
  );
  const titleFont = serif
    ? 'fraunces'
    : bill
      ? 'lilitaone'
      : pop
        ? 'poster'
        : noir
          ? 'leaguespartan'
          : sun
            ? 'youngserif'
            : 'leaguespartan';
  text(
    'item0-name',
    title,
    at(serif ? [8.5, 21.5, 83, 12.5] : bill ? [4, 54.8, 92, 12.6] : [3.8, 14.9, 92.4, 14], [3.6, 22, 42, 23]),
    banner ? 24 : wide ? 18 : 16.5,
    wide ? face : head,
    titleFont,
    {...tight, weight: 780, align: flush ? 'left' : 'center', tracking: pop ? -0.023 : -0.049}
  );
  if (pop) shape('coin', 'flower', bg, at([11, 30.9, 61, 37.8], [52, 17, 43, 76]), {square: true});
  const frame = at(
    serif
      ? [7, 35, 69, 29]
      : bill
        ? [9, 22.9, 74, 30.3]
        : lift
          ? [6, 38.5, 76, 33.6]
          : pop
            ? [6, 31.7, 70, 35.8]
            : [5, 30.4, 76, 37.1],
    [50.5, 16, 43, 69]
  );
  figure(frame);
  discount(
    b,
    at(bill ? [67, 19, 27, 22] : serif ? [62, 41.5, 28, 21] : [69, 45, 27, 21], [76, 62, 22.5, 34]),
    saving,
    badge,
    serif ? 'ellipse' : pop ? 'seal' : noir ? 'hex' : bill ? 'burst' : 'ellipse',
    serif ? 9 : -9
  );
  // Keep the percentage on one line even when a square crop limits the seal's width.
  const label = b.page.layers.find(l => l.id === 'item0-saving');
  Object.assign(label, {
    font: 'leaguespartan',
    weight: 820,
    size: Math.min(label.size, Math.floor(label.w * 0.378))
  });
  const serifBox = [9, 65, 82, 8.6];
  text(
    'sub',
    sub,
    at(
      serif ? serifBox : lift ? [5, 29.3, 90, 8.8] : bill ? [6, 67.1, 88, 7.3] : [4, 69.4, 92, 7.3],
      [4, 46, 42, 16]
    ),
    banner ? 9.8 : wide ? 6.1 : 5.35,
    lift && !wide ? milk : face,
    serif ? 'lora' : 'spacegrotesk',
    {
      align: ticket || lift ? (!wide ? 'center' : 'left') : 'left',
      weight: serif ? 530 : 680,
      tracking: -0.025
    }
  );
  if (!lift || wide)
    shape(
      'counter-rule',
      'line',
      face,
      at(serif ? [10, 74.9, 80, 0.22] : [4, bill ? 75 : 77, 92, 0.23], [4, 64.4, 42, 0.34]),
      {opacity: 0.65}
    );
  const [unit, old, price] = shelf[entry.id];
  const small = serif ? 9 : 4;
  const tax = 100 - small;
  const L = leftPrice && !wide;

  const x = L ? 52 : small,
    y = serif || bill ? 75.5 : lift ? 74.5 : 77.2;
  const rightCol = [x, y + 0.9, 44 - (small - 4), 5.9];
  text('item0-unit', unit, at(rightCol, [4, 67.2, 42, 8]), banner ? 5.8 : 4.15, face, 'spacegrotesk', {
    weight: 570,
    align: L ? 'right' : 'left'
  });
  text(
    'item0-old',
    old,
    at([x, y + 6.6, 44 - (small - 4), 7.4], [4, 75.2, 15, 12]),
    banner ? 8 : 6.25,
    face,
    'sans',
    {strike: true, weight: 520, align: L ? 'right' : 'left'}
  );
  text(
    'item0-price',
    price,
    at([L ? small : 48, y, tax - 48, 14.6], [19, 73, 27, 15]),
    banner ? 17.5 : wide ? 16.8 : 17.2,
    face,
    noir ? 'unbounded' : pop ? 'poster' : bill ? 'black' : 'leaguespartan',
    {...tight, align: L ? 'left' : 'right', weight: 820, tracking: pop ? -0.018 : -0.05}
  );
  text(
    'item0-base',
    saleInfo({unit, price, old}).base || '',
    at([L ? small : 48, y + 14.7, tax - 48, serif ? 5.6 : 7.6], [20, 88, 26, 10]),
    banner ? 5.7 : 3.75,
    face,
    'sans',
    L ? left : right
  );
  text(
    'address',
    '',
    at([x, y + 14.7, 44 - (small - 4), serif ? 5.6 : 7.6], [4, 88, 15, 10]),
    banner ? 5 : 3.55,
    face,
    'sans',
    L ? right : left
  );
  refreshDiscount(b.page);
}
export const counterNames = {
  deli: 'Feinkost',
  bill: 'Papierschild',
  sticker: 'Pop',
  pedestal: 'Bühne',
  ledger: 'Schiefertafel',
  skyline: 'Panorama'
};
export function counterPrint(board) {
  counter(studioSet(board));
}
