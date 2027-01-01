import {left, right} from './artboard.js';
import {edge} from './edition-shared.js';
import {frameStockPhoto} from './photo-focus.js';
import {stockPhotos} from '../workflows/design-model.mjs';

// A flat sheet of photographs. All the usual shop, logo, price and reference
// slots are retained, so imports, brand colours and reflow work on the page.
export const photoMarket = {
  name: 'Wochenblatt',
  bg: '#f7f4e9',
  accent: '#173e30',
  tag: '#8a3023',
  price: '#fffaf0',
  head: 'sourceserif4'
};

function boxIn([x, y, w, h]) {
  return (l, t, a, b) => [x + w * l / 100, y + h * t / 100, w * a / 100, h * b / 100];
}

function productLayout(area, frame) {
  const box = boxIn(frame);
  const rect = area.box(frame);
  const ratio = rect.w / rect.h;
  const scale = Math.min(rect.w, rect.h) / area.scaled(100);
  if (ratio >= 0.96)
    return {
      picture: box(0, 0, 44, 100),
      name: box(48, 0, 52, 24),
      unit: box(48, 25, 52, 14),
      old: box(48, 49, 16, 20),
      ticket: box(66, 43, 34, 33),
      base: box(48, 79, 52, 20),
      sizes: [18, 11, 14, 22, 10.4].map(n => n * scale)
    };
  const height = ratio < 0.58 ? 70 : 58;
  const below = boxIn(box(0, height, 100, 100 - height));
  return {
    picture: box(0, 0, 100, height),
    name: below(0, 4, 64, 36),
    unit: below(0, 42, 61, 26),
    old: below(66, 6, 34, 29),
    ticket: below(64, 47, 36, 44),
    base: below(0, 70, 61, 29),
    oldAlign: right,
    sizes: [12.5, 8, 7.8, 14, 7.3].map(n => n * scale)
  };
}

// A story has controls above and below the copy. Keep all prices in
// the safe frame but run the photos out to the edges of the screen.
function storyLayout(index) {
  if (!index)
    return {
      picture: [58, 0, 42, 56.5],
      bleed: 'tr',
      name: [4, 29, 51, 8],
      unit: [4, 37, 51, 5],
      old: [4, 44, 19, 7],
      ticket: [25, 43, 30, 9.5],
      base: [4, 52.8, 51, 5.2],
      sizes: [8, 4.1, 5, 8.5, 3.9]
    };
  const x = (index - 1) * 34;
  return {
    picture: [x, 95, 32, 5],
    bleed: ['lb', 'b', 'rb'][index - 1],
    name: [x, 59, 32, 7],
    unit: [x, 66, 32, 5],
    old: [x, 72.5, 10, 7],
    ticket: [x + 11.5, 72, 20.5, 8],
    base: [x, 80.8, 32, 7.3],
    sizes: [5.7, 3.8, 3.5, 6.2, 3.6]
  };
}

function product(area, frame, entry, index) {
  const {text, shape, photo} = area;
  const {picture, bleed, name, unit, old, oldAlign, ticket, base, sizes} = frame;
  const [nameSize, unitSize, oldSize, priceSize, baseSize] = sizes;
  const group = 'item' + index;
  const ink = photoMarket.accent;
  const source = entry.source;
  // Transparent pack shots must still fit in full.
  const cover = source?.startsWith('media:') || (source && Object.hasOwn(stockPhotos, source.slice(4)));
  const image = source
    ? photo(group + '-photo', source, picture, {group, fit: cover ? 'cover' : 'contain'})
    : shape(group + '-photo', 'rect', ink, picture, {group, opacity: 0.08});
  if (bleed) edge(area, image, bleed);
  if (source) frameStockPhoto(image);
  text(group + '-name', entry.name, name, nameSize, ink, photoMarket.head, {
    ...left, group, weight: 640, tracking: -0.05, leading: 1
  });
  text(group + '-unit', entry.unit, unit, unitSize, ink, 'manrope', {...left, group, weight: 550});
  text(group + '-old', entry.old, old, oldSize, ink, 'manrope', {
    ...(oldAlign || left), group, strike: true, weight: 480
  });
  shape(group + '-ticket', 'rect', photoMarket.tag, ticket, {group});
  text(
    group + '-price',
    entry.price,
    boxIn(ticket)(6, 8, 88, 84),
    priceSize,
    photoMarket.price,
    'manrope',
    {group, weight: 780, tracking: -0.06}
  );
  text(group + '-base', entry.base || '', base, baseSize, ink, 'manrope', {...left, group, weight: 490});
}

function grid(area, products) {
  const {wide, banner} = area;
  const n = products.length;
  // Keep the entire first portrait in view on a square or vertical post.
  const feature = n === 4 && !wide;
  if (feature) product(area, productLayout(area, [4, 21, 41, 74]), products[0], 0);
  const start = feature ? 1 : 0;
  let cols = wide ? 2 : 1;
  if (banner) cols = n;
  else if (n >= 5 || (wide && n === 3)) cols++;
  const rows = Math.ceil((n - start) / cols);
  const gap = banner ? 1.5 : 3;
  const h = (74 - (rows - 1) * gap) / rows;
  for (let i = 0; i < n - start; i++) {
    const row = Math.floor(i / cols);
    const count = Math.min(cols, n - start - row * cols);
    const w = ((feature ? 48 : 92) - (count - 1) * gap) / count;
    const x = (feature ? 48 : 4) + (i % cols) * (w + gap);
    const layout = productLayout(area, [x, 21 + row * (h + gap), w, h]);
    product(area, layout, products[start + i], start + i);
  }
}

export function printMarket(area, products, {brand, range, title, logo, address, total, page}) {
  const {text, photo, shape, wide, banner} = area;
  const story = area.inset && products.length === 4;
  const ink = photoMarket.accent;
  const small = banner ? 5.6 : wide ? 4.1 : 3.35;
  if (logo) photo('logo', logo, [3.5, 0.7, 15, 7.2], {fit: 'contain'});
  text('brand', brand, logo ? [20, 1, 35, 7] : [4, 1, 52, 7], small, ink, 'manrope', {
    ...left, weight: 680, tracking: 0.075
  });
  text('week', range, story ? [4, 8, 51, 5] : [58, 1, 38, 7], small, ink, 'manrope', {
    ...(story ? left : right), weight: 580
  });
  shape('pattern', 'rect', ink, story ? [4, 13.5, 51, 0.2] : [4, 8.15, 92, 0.2]);
  const heading = story ? [3.5, 14.8, 52, 13.6] : [3.5, 8.9, 93, 10.7];
  text('title', title, heading, wide ? 10 : 9.2, ink, photoMarket.head, {
    ...left, weight: 630, leading: 1, tracking: -0.06
  });
  if (story) products.forEach((entry, i) => product(area, storyLayout(i), entry, i));
  else grid(area, products);
  const y = story ? 89.4 : 95.4;
  text('address', address, [4, y, 76, 4], small * 0.78, ink, 'manrope', left);
  if (total > 1) text('number', `${page} / ${total}`, [81, y, 15, 4], small * 0.78, ink, 'manrope', right);
}
