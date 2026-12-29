import {seasons, seasonMeta} from './seasons.js';
import {seasonalProduct} from './season-stock.js';
import {createLayer} from './layers.js';
import {soft} from './season-ornaments.js';

// These are normal catalogue styles. The same layout is used for preview,
// CSV imports, reflow, price edits, short last pages and weekly copies.
const circulars = {
  christmas: {
    title: 'Adventszauber',
    brand: 'MARKTHALLE',
    range: '14.12. – 19.12.',
    items: ['stollen', 'cinnamonstars', 'gingerbread', 'orange'],
    layout: 'hero',
    bg: '#09382a',
    accent: '#f8d480',
    titleInk: '#fff2d6',
    hero: '#ffe6ad',
    card: '#fff9e6',
    ink: '#28251d',
    tag: '#ab1732',
    price: '#fffbdf',
    mark: 'spark',
    sticker: '#ab1732',
    stickerInk: '#fff3df',
    font: 'fraunces'
  },
  easter: {
    title: 'Fürs Osternest',
    brand: 'DORFMARKT',
    range: '22.03. – 27.03.',
    items: ['bunny', 'braid', 'eggs', 'chocoeggs'],
    layout: 'split',
    bg: '#f6dcea',
    accent: '#582b96',
    titleInk: '#482594',
    hero: '#fff1a1',
    card: '#fffaf6',
    ink: '#331b51',
    tag: '#522ca7',
    price: '#fffdee',
    mark: 'flower',
    sticker: '#f85589',
    stickerInk: '#311331',
    font: 'lilitaone'
  },
  carnival: {
    title: 'JECKE PREISE',
    brand: 'KONFETTI MARKT',
    range: '04.02. – 09.02.',
    items: ['krapfen', 'lemonade', 'pretzel', 'crisps'],
    layout: 'hero',
    bg: '#3527bd',
    accent: '#e9ff60',
    titleInk: '#f1ff8a',
    hero: '#feceda',
    card: '#fffcef',
    ink: '#261943',
    tag: '#c41266',
    price: '#fff9ed',
    mark: 'burst',
    sticker: '#3419ac',
    stickerInk: '#eeff48',
    font: 'bungee'
  },
  halloween: {
    title: 'Spukangebote',
    brand: 'NACHTMARKT',
    range: '25.10. – 31.10.',
    items: ['cupcake', 'pumpkin', 'sweets', 'crisps'],
    layout: 'split',
    bg: '#201136',
    accent: '#dccdff',
    titleInk: '#e1ff51',
    hero: '#ffb344',
    card: '#f3e7ff',
    ink: '#221235',
    tag: '#33105a',
    price: '#e0ff57',
    mark: 'spark',
    sticker: '#321453',
    stickerInk: '#eeff48',
    font: 'blackopsone'
  },
  summer: {
    title: 'Sommerfrische',
    brand: 'MARKT AM SEE',
    range: '12.07. – 18.07.',
    items: ['melon', 'sorbet', 'lemonade', 'peach'],
    layout: 'hero',
    bg: '#fff3c9',
    accent: '#084784',
    titleInk: '#b72917',
    hero: '#abddf9',
    card: '#ffffff',
    ink: '#0a3767',
    tag: '#c72712',
    price: '#fffde8',
    mark: 'sun',
    sticker: '#ffdf44',
    stickerInk: '#233875',
    font: 'lobster'
  },
  spring: {
    title: 'Frühlingsboten',
    brand: 'GRÜNMARKT',
    range: '19.04. – 24.04.',
    items: ['asparagus', 'tulips', 'berries', 'potato'],
    layout: 'split',
    bg: '#17502e',
    accent: '#fff7db',
    titleInk: '#ffd7e5',
    hero: '#ffe1e8',
    card: '#f6ffdf',
    ink: '#0a4223',
    tag: '#184827',
    price: '#fffbdb',
    mark: 'flower',
    sticker: '#b11448',
    stickerInk: '#ffeec5',
    font: 'fraunces'
  },
  autumn: {
    title: 'Goldene Ernte',
    brand: 'DER HOFLADEN',
    range: '04.10. – 09.10.',
    items: ['squash', 'apples', 'mushrooms', 'bread'],
    layout: 'hero',
    bg: '#75271d',
    accent: '#ffe1a3',
    titleInk: '#fff0cd',
    hero: '#ffd577',
    card: '#fffae8',
    ink: '#411c13',
    tag: '#165432',
    price: '#fffbd4',
    mark: 'checkers',
    sticker: '#652012',
    stickerInk: '#fff4c2',
    font: 'youngserif'
  }
};

export const seasonalStyles = Object.fromEntries(
  seasons.map(t => {
    const c = circulars[t.id];
    return [
      t.id,
      {
        name: t.name,
        season: t.id,
        layout: c.layout,
        bg: c.bg,
        card: c.card,
        title: c.titleInk,
        color: c.ink,
        tag: c.tag,
        price: c.price,
        accent: c.accent,
        hero: c.hero,
        head: c.font
      }
    ];
  })
);

export function circularTemplates(makeCatalog, stock) {
  return seasons.map(t => {
    const c = circulars[t.id];
    const products = c.items.map(key => seasonalProduct(key) || stock.find(p => p.source === 'art:' + key));
    const capacity = products.length;
    return {
      id: `offers-${t.id}-${capacity}`,
      name: c.title,
      category: 'Angebote',
      ...seasonMeta(t, 'Prospekt', 'Wochenangebote Wochenprospekt Aktionswoche Supermarkt Mehrere Artikel'),
      create: (size, items) =>
        makeCatalog(size, {
          style: t.id,
          capacity,
          title: c.title,
          brand: c.brand,
          range: c.range,
          products: items ?? products
        })
    };
  });
}
function frame(page, id) {
  return page.layers.find(l => l.id === id);
}
export function seasonTrim(a, style) {
  const c = circulars[style],
    {shape, wide, inset} = a;
  // Limit the number of decorations. Six products may each need a separate
  // price reference in addition to the product fields.
  const decor = {square: true, group: 'ornaments'};
  const y = wide ? 10 : 11;
  shape('ornament-a', c.mark, c.accent, [3, y, 8, 10], {...decor, angle: -12});
  shape('ornament-b', c.mark, c.accent, [89, y, 8, 10], {...decor, angle: 14});
  for (const [i, x] of [-7, 75].entries()) {
    const top = i === 0;
    shape('corner-' + i, c.mark, c.accent, [x, top ? -8 : inset ? 83 : 92, 36, 23], {
      ...decor,
      bleed: true,
      angle: top ? 17 : -15,
      opacity: inset ? 0.56 : 0.13
    });
  }
}
export function finishCircular({page, wide, banner}, style) {
  const c = circulars[style];
  const title = frame(page, 'title');
  title.x += title.w * 0.095;
  title.w *= 0.81;
  Object.assign(title, {align: 'center', weight: 820, tracking: c.font === 'bungee' ? -0.025 : -0.045});
  const logo = frame(page, 'logo');
  if (logo?.type === 'shape') logo.shape = c.mark;
  // Banners use a single row of equal cells. Keep the IDs of the lead
  // product so switching formats can position its glow and savings badge
  // relative to the image instead of the full width of the banner.
  let hero = frame(page, 'item0-glow');
  if (banner && !hero && !frame(page, 'item4-card')) {
    const photo = frame(page, 'item0-photo');
    if (photo) {
      const side = Math.min(photo.w, photo.h) * 0.9;
      hero = createLayer(
        'shape',
        {
          x: photo.x + (photo.w - side) / 2,
          y: photo.y + (photo.h - side) / 2,
          w: side,
          h: side
        },
        {id: 'item0-glow', group: 'item0', color: c.card}
      );
      page.layers.splice(page.layers.indexOf(photo), 0, hero);
    }
  }
  if (hero) {
    hero.shape = c.mark;
    hero.opacity = 0.85;
    hero.angle = -10;
  }
  for (const l of page.layers) {
    if (l.type === 'photo' && l.id === 'item0-photo') {
      Object.assign(l, soft, {shadowOpacity: 0.29, shadowColor: '#2b1019', shadowDistance: 0.13});
    }
    if (l.id === 'item0-name' && l.type === 'text') Object.assign(l, {font: 'spacegrotesk', weight: 790});
  }
  // Only a feature card has room for a seal. With six products and
  // references on every page this also keeps the design below 650 layers.
  if (!hero) return;
  const card = frame(page, 'item0-card');
  if (!card) return;
  const side = Math.min(card.h, card.w) * (banner ? 0.255 : wide ? 0.32 : 0.315);
  const x = card.x + card.w * 0.022,
    y = card.y + card.h * 0.023;
  const shared = {angle: -9, group: 'item0'};
  page.layers.push(
    createLayer(
      'shape',
      {x, y, w: side, h: side},
      {
        ...shared,
        id: 'item0-seal',
        shape: ['flower', 'burst', 'sun'].includes(c.mark) ? 'burst' : 'ellipse',
        color: c.sticker
      }
    ),
    createLayer(
      'text',
      {x: x + side * 0.12, y: y + side * 0.32, w: side * 0.76, h: side * 0.36},
      {
        ...shared,
        id: 'item0-saving',
        text: '',
        color: c.stickerInk,
        font: 'black',
        size: side * 0.24,
        tracking: -0.05
      }
    )
  );
}
