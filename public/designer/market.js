import {createLayer} from './layers.js';
import {
  catalogPages,
  displayPrice,
  marketStyles,
  nextWeek,
  offerStyle,
  productSlots,
  readProduct,
  showPrevious,
  updateField
} from './offers.js';
import {fillLayout, keepsLayout, matchProducts} from './product-list.js';
import {artboard} from './artboard.js';
import {contrastInk} from '../brand-style.js';

export const content = (page, key) => page.layers.find(l => l.id === key && l.type === 'text')?.text || '';
export const productPage = page => !!productSlots(page).length;
export const weeklyPage = page =>
  productPage(page) && page.layers.some(l => l.id === 'week') && page.layers.some(l => l.id === 'address');
export const marketType = {title: 'Überschrift', name: 'Produkt', price: 'Preis'};
export function marketFonts(page) {
  return Object.fromEntries(
    Object.keys(marketType).map(role => {
      const id = role === 'title' ? 'title' : 'item0-' + role;
      return [role, page.layers.find(l => l.type === 'text' && l.id === id)?.font || 'sans'];
    })
  );
}
export function setMarketFonts(page, fonts) {
  if (!fonts) return;
  for (const l of page.layers) {
    if (l.type !== 'text' || l.locked) continue;
    const role = l.id === 'title' ? 'title' : /^item\d-(name|price)$/.exec(l.id)?.[1];
    if (role && fonts[role] && l.font !== fonts[role]) {
      l.font = fonts[role];
      delete l.weight;
    }
  }
}
const priceTag = (page, slot) =>
  page.layers.find(l => l.type === 'shape' && (l.id === slot + '-ticket' || l.id === slot + '-tag'));
export function shopInfo(page) {
  const logo = page.layers.find(l => l.id === 'logo' && l.type === 'photo')?.source;
  return {
    brand: content(page, 'brand'),
    range: content(page, 'week'),
    address: content(page, 'address'),
    title: content(page, 'title'),
    logo: logo?.startsWith('media:') ? logo : '',
    colors: [
      page.layers.find(
        l =>
          ['print-stock', 'name-stock'].includes(l.id) &&
          l.type === 'shape' &&
          page.template?.startsWith('motiv-')
      )?.color ?? (page.background === 'transparent' ? '#ffffff' : page.background),
      priceTag(page, 'item0')?.color || page.layers.find(l => l.id === 'item0-seal')?.color || '#dc3e28'
    ]
  };
}
export function logoMatte(page) {
  return page.layers.find(l => l.id === 'logo' && l.type === 'photo')?.matte || '';
}
export function setLogoMatte(page, matte) {
  const logo = page.layers.find(l => l.id === 'logo' && l.type === 'photo');
  if (!logo || logo.locked) return;
  if (matte) logo.matte = matte;
  else delete logo.matte;
}

export function setShopLogo(page, size, source) {
  const brand = page.layers.find(l => l.id === 'brand' && l.type === 'text');
  if (!brand) return;
  const old = page.layers.findIndex(l => l.id === 'logo');
  const current = page.layers[old];
  if (source && current?.type === 'photo') {
    current.source = source;
    return;
  }
  if (old >= 0) page.layers.splice(old, 1);
  const a = artboard(page.template, size, page.background);
  if (!source) {
    const brandBox = a.box([4, 2, 52, 7]);
    brand.x = brandBox.x;
    brand.w = brandBox.w;
    return;
  }
  const rect = a.box([3.5, 1, 15, 8]);
  const logo = createLayer(
    'photo',
    {...rect, y: brand.y + brand.h / 2 - rect.h / 2},
    {id: 'logo', source, fit: 'contain'}
  );
  const name = a.box([20, 2, 35, 7]);
  brand.x = name.x;
  brand.w = name.w;
  page.layers.push(logo);
}
// The studio offers have separate paper and photographic areas. Keep
// light lettering on the darkened photograph as the retailer tints the paper.
function tintStock(page, bg) {
  const plates = new Set([
    'name-stock',
    'shop-strip',
    'front-ticket',
    'date-strip',
    'print-stock',
    'title-stock',
    'scallops'
  ]);
  const ink = contrastInk(bg);
  const allCopy = page.layers.some(l =>
    ['front-ticket', 'title-stock', 'date-strip', 'name-stock'].includes(l.id)
  );
  const onTable = new Set([
    'item0-price',
    'item0-old',
    'item0-unit',
    'item0-base',
    'item0-reference',
    'address',
    'counter-rule'
  ]);
  if (page.layers.some(l => l.id === 'counter-rule')) onTable.add('sub');
  if (page.layers.some(l => l.id === 'shop-strip')) {
    onTable.add('brand');
    onTable.add('week');
  }
  for (const l of page.layers) {
    if (l.type === 'shape' && plates.has(l.id)) l.color = bg;
    else if (
      onTable.has(l.id) ||
      (allCopy && ((l.type === 'text' && l.id !== 'item0-saving') || l.id === 'index' || l.id === 'star'))
    )
      l.color = ink;
  }
}
export function storeColors(page, colors) {
  const [bg, tag] = colors;
  const set =
    page.template?.startsWith('motiv-') &&
    page.layers.some(l => l.id === 'print-stock' || l.id === 'name-stock');
  if (bg && set) {
    page.background = bg;
    tintStock(page, bg);
  } else if (bg) {
    page.background = bg;
    const color = contrastInk(bg);
    const standalone = !page.layers.some(l => l.id === 'item0-card');
    for (const l of page.layers) {
      if (l.id === 'title-paper' && l.type === 'shape') l.color = bg;
      const onBackground =
        ['title', 'week', 'brand', 'address', 'number'].includes(l.id) ||
        (standalone && /^item\d-(?:name|unit|base|reference|old|was)$/.test(l.id));
      if (l.type === 'text' && onBackground) l.color = color;
      if (l.type === 'shape' && ['pattern', 'halo', 'star'].includes(l.id)) l.color = color;
    }
  }
  // Only a price printed on a ticket should inherit the ticket's ink.
  // On stand-alone specials the accent is on the discount seal instead.
  for (const slot of productSlots(page)) {
    const ticket = priceTag(page, slot);
    const plate = ticket || page.layers.find(l => l.type === 'shape' && l.id === slot + '-seal');
    if (tag && plate) plate.color = tag;
    for (const layer of page.layers) {
      if (layer.type !== 'text') continue;
      if (layer.id === slot + '-price' || layer.id === slot + '-now') {
        const surface = ticket ? tag : bg;
        if (surface) layer.color = contrastInk(surface);
      }
      if (!ticket && tag && plate && layer.id === slot + '-saving') layer.color = contrastInk(tag);
    }
  }
}

export function applyMarket(doc, profile) {
  if (!profile) return doc;
  for (const page of doc.pages.filter(weeklyPage)) {
    updateField(page, 'brand', profile.brand);
    updateField(page, 'address', profile.address);
    if (profile.logo) setShopLogo(page, doc.size, profile.logo);
    if (profile.matte) setLogoMatte(page, profile.matte);
    if (profile.colors.length) storeColors(page, profile.colors);
    setMarketFonts(page, profile.fonts);
  }
  return doc;
}

export function laterWeek(range, today = new Date()) {
  const m = /^(\d\d?)\.(\d\d?)\.(?:(\d{4}))?\s*[–-]\s*(\d\d?)\.(\d\d?)\.(?:(\d{4}))?$/.exec(range.trim());
  if (!m) return nextWeek(today);
  const year = today.getFullYear();
  function detect(y, month, day) {
    return new Date(y, Number(month) - 1, Number(day), 12);
  }
  const start = [year - 1, year, year + 1]
    .map(y => detect(m[3] || y, m[2], m[1]))
    .sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0];
  const end = detect(m[6] || start.getFullYear() + (Number(m[5]) < Number(m[2]) ? 1 : 0), m[5], m[4]);
  if (
    end < start ||
    end - start > 32 * 86400000 ||
    end.getDate() !== Number(m[4]) ||
    start.getDate() !== Number(m[1])
  )
    return nextWeek(today);
  start.setDate(start.getDate() + 7);
  end.setDate(end.getDate() + 7);
  if (end < today) return nextWeek(today);
  const date = d =>
    d.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', ...(m[3] ? {year: 'numeric'} : {})});
  return date(start) + ' – ' + date(end);
}
export function copyWeek(data, today = new Date()) {
  const copy = structuredClone(data);
  const page = copy.pages.find(weeklyPage);
  if (!page) return copy;
  const range = laterWeek(content(page, 'week'), today);
  copy.name = `${content(page, 'brand') || 'Angebote'} · ${range}`.slice(0, 90).toWellFormed();
  for (const item of copy.pages.filter(weeklyPage)) {
    updateField(item, 'week', range);
    item.alt = '';
  }
  return copy;
}
export function allProducts(doc) {
  return doc.pages.flatMap(page => productSlots(page).map(id => readProduct(page, id)));
}
export function buildFlyer(doc, index, settings, rows, keepPictures = true, recent = []) {
  const current = doc.pages[index],
    info = shopInfo(current);
  if (rows.length < 1 || rows.length > settings.capacity * 10) throw Error('Bitte die Artikelzahl prüfen.');
  const products = matchProducts(doc, rows, recent, keepPictures);
  if (keepsLayout(doc, index, settings, rows.length))
    return {...doc, pages: fillLayout(doc, index, settings, products)};
  const title = settings.title || info.title || 'Wochenangebote';
  const options = {
    ...info,
    title,
    range: info.range || nextWeek(),
    brand: info.brand || 'Mein Markt',
    ...settings,
    products
  };
  const pages = catalogPages(doc.size, options);
  if (info.logo) for (const page of pages) setLogoMatte(page, logoMatte(current));
  const old = marketStyles[offerStyle(current.template)?.style];
  if (settings.keepFonts) {
    const fonts = marketFonts(current);
    for (const page of pages) setMarketFonts(page, fonts);
  }
  if (
    settings.keepColors ||
    (old && old === marketStyles[options.style] && (info.colors[0] !== old.bg || info.colors[1] !== old.tag))
  ) {
    for (const page of pages) storeColors(page, info.colors);
  }
  return {...doc, pages};
}
export function offerSummary(page) {
  const details = productSlots(page).map(id => {
    const p = readProduct(page, id);
    return [
      p.name,
      p.unit,
      p.price,
      showPrevious(p) ? 'statt ' + p.old : '',
      p.base,
      p.reference ? '30-Tage-Tiefstpreis ' + p.reference : ''
    ]
      .filter(Boolean)
      .join(' · ');
  });
  return [
    content(page, 'title'),
    content(page, 'week'),
    ...details,
    content(page, 'brand'),
    content(page, 'address')
  ]
    .filter(Boolean)
    .join('\n');
}

export function suggestedAlt(page, name) {
  const text = productPage(page)
    ? offerSummary(page)
    : page.layers
        .filter(l => l.type === 'text' && !l.hidden && l.opacity > 0)
        .map(l => l.text.trim())
        .filter(Boolean)
        .join('. ');
  return (text || name).replace(/\s+/g, ' ').trim().slice(0, 500).toWellFormed();
}
// Preview and handoff must agree on whether a previously generated caption
// still belongs to this design. A user edit always wins.
export function captionOffer({host, initialCaption}, doc) {
  const initial = suggestedCaption(doc);
  const changed = !!(host.replacing && initialCaption && initialCaption !== initial);
  const matching = changed && doc.pages.length === 1 && host.linkedCaption === initialCaption;
  return {changed, matching, proposed: host.hasText && !matching ? '' : initial};
}
export function suggestedCaption(doc) {
  const page = doc.pages[0];
  if (!page || !weeklyPage(page)) return '';
  const {brand, title, range, address} = shopInfo(page);
  const products = allProducts(doc).map(p =>
    [p.name, p.unit, displayPrice(p.price)].filter(Boolean).join(' · ')
  );
  return [[title, brand, range].filter(Boolean).join(' · '), products.join('\n'), address]
    .filter(Boolean)
    .join('\n\n');
}
