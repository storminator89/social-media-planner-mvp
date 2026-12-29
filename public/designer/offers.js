import {storeHeader, arrangeProducts} from './market-layout.js';
import {seasonalStyles, seasonTrim, finishCircular, circularTemplates} from './season-market.js';
import {designLimits} from '../workflows/design-model.mjs';
import {artboard, left, right} from './artboard.js';
import {changeText} from './text.js';
import {createLayer} from './layers.js';

export const productLabels = Object.freeze({
  name: 'Produkt',
  price: 'Neuer Preis',
  unit: 'Menge / Einheit',
  old: 'Alter Preis',
  base: 'Grundpreis / Zusatz',
  reference: '30-Tage-Tiefstpreis'
});
export const marketStyles = Object.freeze({
  ...seasonalStyles,
  markt: {
    name: 'Wochenmarkt',
    bg: '#005a3a',
    card: '#fffdf4',
    title: '#ffffee',
    color: '#073d2e',
    tag: '#ffe658',
    price: '#0a3427',
    accent: '#f6ff92',
    head: 'black'
  },
  frisch: {
    name: 'Frischetheke',
    bg: '#fff2d6',
    card: '#ffffff',
    title: '#50140f',
    color: '#521812',
    tag: '#d92928',
    price: '#ffffff',
    accent: '#c52821',
    head: 'poster'
  },
  fein: {
    name: 'Feinkost',
    bg: '#352541',
    card: '#f3e9db',
    title: '#f5e594',
    color: '#352541',
    tag: '#352541',
    price: '#ffe9ca',
    accent: '#ffcfab',
    head: 'serif'
  },
  ernte: {
    name: 'Erntefrisch',
    bg: '#113f2f',
    card: '#fffbed',
    title: '#ffffdc',
    color: '#153e2c',
    tag: '#dc3e28',
    price: '#ffffff',
    accent: '#eaff78',
    hero: '#ebf287',
    head: 'black',
    layout: 'hero'
  },
  korn: {
    name: 'Backstube',
    bg: '#f3d9b0',
    card: '#fff7ed',
    title: '#431c14',
    color: '#441c12',
    tag: '#792a16',
    price: '#fff6d8',
    accent: '#682612',
    hero: '#fff1d2',
    head: 'serif',
    layout: 'hero'
  },
  knall: {
    name: 'Preisknaller',
    bg: '#223797',
    card: '#ffffff',
    title: '#fffb67',
    color: '#0d2872',
    tag: '#f53438',
    price: '#ffffff',
    accent: '#fff7c0',
    hero: '#ffe75d',
    head: 'poster',
    layout: 'hero'
  },
  lokal: {
    name: 'Hofladen',
    bg: '#f6f1dc',
    card: '#fffefa',
    title: '#254738',
    color: '#14392f',
    tag: '#185838',
    price: '#ffffd6',
    accent: '#1e5849',
    hero: '#d5e7c2',
    head: 'serif',
    layout: 'split'
  },
  zitrus: {
    name: 'Vitaminwoche',
    bg: '#faede7',
    card: '#fffcf2',
    title: '#5b1039',
    color: '#5b1039',
    tag: '#702149',
    price: '#fffcf2',
    accent: '#5c1a34',
    hero: '#ffbc31',
    head: 'black',
    layout: 'split'
  },
  ocean: {
    name: 'Feierabend',
    bg: '#042e41',
    card: '#fffffb',
    title: '#fff4df',
    color: '#042e41',
    tag: '#065c61',
    price: '#ffffff',
    accent: '#b1efe1',
    hero: '#b1efe1',
    head: 'poster',
    layout: 'split'
  }
});
export const marketExamples = [
  ['Rispentomaten', '1,49 €', '500 g', '1,99 €', '2,98 €/kg', 'tomato'],
  ['Avocado', '0,99 €', 'pro Stück', '1,49 €', '', 'avocado'],
  ['Erdbeeren', '2,49 €', '250 g', '2,99 €', '9,96 €/kg', 'berries'],
  ['Bauernbrot', '3,29 €', '750 g', '3,99 €', '4,39 €/kg', 'bread'],
  ['Bananen', '1,29 €', 'pro kg', '1,79 €', '', 'banana'],
  ['Emmentaler', '2,79 €', '250 g', '3,49 €', '11,16 €/kg', 'cheese'],
  ['Äpfel Gala', '1,99 €', 'pro kg', '2,49 €', '', 'apple'],
  ['Orangen', '2,49 €', '1,5 kg', '3,29 €', '1,66 €/kg', 'orange'],
  ['Paprika-Mix', '1,79 €', '500 g', '2,49 €', '3,58 €/kg', 'peppers'],
  ['Salatgurke', '0,69 €', 'pro Stück', '0,99 €', '', 'cucumber'],
  ['Vollmilch', '1,29 €', '1 Liter', '1,49 €', '', 'milk'],
  ['Croissant', '0,89 €', 'pro Stück', '1,19 €', '', 'pastry'],
  ['Weintrauben', '2,49 €', '500 g', '2,99 €', '4,98 €/kg', 'grapes'],
  ['Pfirsiche', '1,99 €', 'pro kg', '2,99 €', '', 'peach'],
  ['Brokkoli', '1,49 €', '500 g', '1,89 €', '2,98 €/kg', 'broccoli'],
  ['Karotten', '1,59 €', '1 kg', '1,99 €', '', 'carrot'],
  ['Zitronen', '1,79 €', '500 g', '2,29 €', '3,58 €/kg', 'lemon'],
  ['Kartoffeln', '2,99 €', '2,5 kg', '3,99 €', '1,20 €/kg', 'potato'],
  ['Kaiserbrötchen', '0,39 €', 'pro Stück', '0,49 €', '', 'rolls'],
  ['Brezel', '0,69 €', 'pro Stück', '0,89 €', '', 'pretzel'],
  ['Butter', '1,99 €', '250 g', '2,49 €', '7,96 €/kg', 'butter'],
  ['Eier', '2,49 €', '6 Stück', '2,99 €', '', 'eggs'],
  ['Blütenhonig', '3,99 €', '500 g', '4,99 €', '7,98 €/kg', 'honey'],
  ['Kaffeebohnen', '9,99 €', '1 kg', '12,99 €', '', 'beans']
].map(([name, price, unit, old, base, asset]) => ({name, price, unit, old, base, source: 'art:' + asset}));
export function nextWeek(today = new Date()) {
  const start = new Date(today);
  start.setDate(start.getDate() + 7 - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(end.getDate() + 5);
  const date = d => d.toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit'});
  return date(start) + ' – ' + date(end);
}
export function displayPrice(input) {
  const value = input.trim();
  const match = /^(\d{1,6})(?:[,.](\d{1,2}))?\s*€?$/.exec(value);
  return match ? Number(match[1]) + ',' + (match[2] || '').padEnd(2, '0') + ' €' : value;
}
function cents(raw) {
  const m = /^(\d{1,6})(?:[,.](\d{1,2}))?\s*€?$/.exec(raw?.trim() || '');
  return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) : null;
}
export function showPrevious(offer) {
  const old = cents(offer.old),
    price = cents(offer.price);
  return !!offer.old?.trim() && !!offer.price?.trim() && (old === null || price === null || old > price);
}
// A label can describe the product on either side of one exact quantity.
// Don't infer a weight from multipacks, ranges or competing measurements.
function packSize(unit) {
  const parts = (unit || '')
    .trim()
    .split(/[·/]/)
    .map(s => s.trim());
  if (parts.length > 2) return null;
  const words = s =>
    /^[\p{L}][\p{L} -]+$/u.test(s) && !/^(?:ab|bis|ca|statt|etwa|circa|oder|je|kg|ml|liter)$/i.test(s);
  let amount = parts[0];
  if (parts.length === 2) {
    if (words(parts[0])) amount = parts[1];
    else if (!words(parts[1])) return null;
  } else {
    const [size, detail, ...rest] = amount.split(/\bmit\b/i);
    if (detail !== undefined && !rest.length && words(detail.trim())) amount = size.trim();
  }
  return /^(\d{1,6})(?:[.,](\d{1,3}))?\s*(kg|g|l|ml|liter)$/i.exec(amount);
}
export function saleInfo(offer) {
  const n = cents(offer.price),
    was = cents(offer.reference?.trim() || offer.old);
  if (!n) return {};
  const quantity = packSize(offer.unit);
  let base;
  const count = quantity && Number(quantity[1]) * 1000 + Number((quantity[2] || '').padEnd(3, '0'));
  if (count) {
    const unit = quantity[3].toLowerCase();
    const scale = unit === 'ml' || unit === 'g' ? 1000 : 1;
    const per = unit.endsWith('g') ? 'kg' : 'l';
    // Keep the numerator in cents so e.g. 2,01 € / 2 kg rounds up to 1,01.
    const value = (Math.round((n * scale * 1000) / count) / 100).toFixed(2);
    base = value.replace('.', ',') + ' €/' + per;
  }
  return {base, saving: was > n ? Math.floor(((was - n) * 100) / was) : null};
}

// Paste from a spreadsheet, or read a UTF-8 CSV. Whitespace, quoted cells,
// escaped quotes and decimal commas work without evaluating cell formulas.
export function readProducts(source, capacity = 4) {
  const error = message => {
    throw Error(message);
  };
  const text = source.replace(/^\uFEFF/, '').trim();
  if (!text || text.length > 64000) error('Bitte eine Produktliste bis 64.000 Zeichen einfügen.');
  const first = text.split(/\r?\n/)[0];
  const delimiter = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
  const lines = [];
  let row = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && (quoted || !cell)) {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (!quoted && (c === '\n' || c === '\r')) {
      row.push(cell.trim());
      cell = '';
      if (row.some(Boolean)) lines.push(row);
      row = [];
      if (text[i + 1] === '\n') i++;
    } else cell += c;
  }
  if (quoted) error('Eine Zelle hat ein offenes Anführungszeichen.');
  row.push(cell.trim());
  if (row.some(Boolean)) lines.push(row);
  const keys = ['name', 'price', 'unit', 'old', 'base', 'reference'];
  const aliases = [
    /^(?:produkt|artikel|name|produktname|artikelname|bezeichnung)$/,
    /^(?:preis|preisneu|neu|neuerpreis|angebotspreis|aktionspreis|sonderpreis|neupreis)$/,
    /^(?:menge|einheit|mengeeinheit|füllmenge|inhalt|gewicht|packung)$/,
    /^(?:alterpreis|altpreis|statt|vorher|alt|preisalt|normalpreis|bisherigerpreis)$/,
    /^(?:grundpreis|grundpreiszusatz|zusatz|basispreis)$/,
    /^(?:30tagetiefstpreis|tiefstpreis|referenzpreis|30tage)$/
  ];
  const columns =
    lines[0]?.map(value =>
      aliases.findIndex(re => re.test(value.toLocaleLowerCase('de-DE').replace(/[\s/_()€-]/g, '')))
    ) ?? [];
  if (columns.includes(0) && columns.includes(1)) {
    if (columns.includes(-1) || new Set(columns).size !== columns.length)
      error('Spaltennamen prüfen. Bitte nur die sechs angebotenen Felder verwenden.');
    lines.shift();
    for (let i = 0; i < lines.length; i++) {
      const source = lines[i];
      if (source.length > columns.length) error('Zu viele Spalten in Artikel ' + (i + 1) + '.');
      lines[i] = keys.map((key, j) => source[columns.indexOf(j)] || '');
    }
  }
  if (![1, 2, 3, 4, 5, 6].includes(capacity) || !lines.length || lines.length > capacity * designLimits.pages)
    error(`Bitte 1 bis ${capacity * designLimits.pages} Produkte für dieses Raster einfügen.`);
  return lines.map((cells, i) => {
    if (!cells[0] || !cells[1] || cells.length > 6 || cells.some(c => c.length > 100 || /[\r\n]/.test(c))) {
      error(`Artikel ${i + 1} prüfen. Produkt und Preis sowie bis zu vier weitere Spalten sind möglich.`);
    }
    const product = Object.fromEntries(keys.map((k, j) => [k, cells[j] || '']));
    product.price = displayPrice(product.price);
    product.old = displayPrice(product.old);
    product.reference = displayPrice(product.reference);
    return product;
  });
}
export function offerStyle(template) {
  const m = /^offers-([a-z]+)-([123456])$/.exec(template);
  return m && Object.hasOwn(marketStyles, m[1]) ? {style: m[1], capacity: Number(m[2])} : null;
}
export function productSlots(page) {
  return page.layers
    .filter(item => item.type === 'text' && /^item[0-5]-name$/.test(item.id))
    .map(item => item.id.split('-')[0])
    .sort();
}
export function readProduct(page, slot) {
  const result = {};
  for (const name of Object.keys(productLabels)) {
    result[name] = page.layers.find(l => l.id === slot + '-' + name)?.text || '';
  }
  result.source = page.layers.find(l => l.id === slot + '-photo')?.source;
  result.reference = result.reference.replace(/^30-Tage-Tiefstpreis\s*/i, '');
  return result;
}
export function updateField(page, id, value) {
  const layer = page.layers.find(l => l.id === id && l.type === 'text');
  if (layer) changeText(layer, value);
  return !!layer;
}

function productCard(board, frame, product, index, theme, hero) {
  const {text, shape, photo} = board;
  const [x, y, w, h] = frame;
  const group = 'item' + index,
    id = name => group + '-' + name;
  const box = (a, b, c, d) => [x + (w * a) / 100, y + (h * b) / 100, (w * c) / 100, (h * d) / 100];
  const {w: cw, h: ch} = board.box(frame);
  const horizontal = cw / ch > 1.28;
  const figure = product.source;
  const k = Math.min(cw, ch) / board.scaled(100);
  const big = theme.head === 'poster';
  const productBox = horizontal ? box(2, 7, 43, 86) : box(9, 1, 82, 42);
  const labelBox = horizontal ? box(45, 5, 51, 19) : box(5, 44, 90, 13);
  const tag = horizontal ? box(46, 47, 48, 29) : box(32, 68, 64, 21);
  const old = horizontal ? box(47, 33, 45, 12) : box(3.5, 73, 25, 12);
  const strong = {group, bold: true, tracking: -0.02};
  shape(id('card'), 'rect', theme.card, frame, {group, radius: 5});
  if (figure) photo(id('photo'), figure, productBox, {group, fit: 'contain'});
  else shape(id('photo'), 'orbit', theme.tag, productBox, {group, opacity: 0.38, square: true});
  text(
    id('name'),
    product.name,
    labelBox,
    16 * k,
    theme.color,
    theme.head === 'serif' ? 'serif' : 'sans',
    strong
  );
  text(
    id('unit'),
    product.unit,
    horizontal ? box(47, 23, 47, 10) : box(6, 56, 88, 10),
    10 * k,
    theme.color,
    'sans',
    {group}
  );
  text(id('old'), product.old, old, 10 * k, theme.color, 'sans', {group, strike: true});
  shape(id('ticket'), 'rect', theme.tag, tag, {group, radius: big ? 6 : 18});
  text(id('price'), product.price, tag, hero ? 21 * k : 19 * k, theme.price, big ? 'poster' : 'black', {
    group,
    tracking: -0.03
  });
  text(
    id('base'),
    product.base || '',
    horizontal ? box(44, 79, 52, 13) : box(5, 90, 90, 8),
    8 * k,
    theme.color,
    'sans',
    {group}
  );
}
export function makeCatalog(
  size,
  {
    style = 'markt',
    capacity = 4,
    products = marketExamples.slice(0, capacity),
    title = 'Wochenangebote',
    range = nextWeek(),
    brand = 'GRÜNMARKT',
    page = 1,
    total = 1,
    logo = '',
    address = ''
  } = {}
) {
  const theme = marketStyles[style];
  const area = artboard(`offers-${style}-${capacity}`, size, theme.bg);
  if (theme.season) seasonTrim(area, theme.season);
  storeHeader(area, {brand, range, title, logo, address, page, total}, theme);
  arrangeProducts(area, products, theme, productCard);
  if (theme.season) finishCircular(area, theme.season);
  for (const [index, product] of products.entries()) {
    const slot = 'item' + index;
    if (product.reference) setReference(area.page, slot, product.reference);
    refreshDiscount(area.page, slot);
  }
  return area.page;
}

export function catalogPages(size, options) {
  const {capacity, products} = options;
  if (
    ![1, 2, 3, 4, 5, 6].includes(capacity) ||
    products.length < 1 ||
    products.length > capacity * designLimits.pages
  )
    throw Error('Zu viele Produkte für zehn Seiten.');
  const total = Math.ceil(products.length / capacity);
  return Array.from({length: total}, (_, i) =>
    makeCatalog(size, {
      ...options,
      page: i + 1,
      total,
      products: products.slice(i * capacity, (i + 1) * capacity)
    })
  );
}

export function replaceProductPhoto(page, slot, source) {
  const index = page.layers.findIndex(l => l.id === slot + '-photo');
  if (index < 0) return false;
  const layer = page.layers[index];
  if (layer.locked) throw Error('Bitte das Produktfoto zuerst entsperren.');
  if (layer.type === 'photo') {
    replaceSource(layer, source);
    return true;
  }
  const {id, group, x, y, w, h} = page.layers[index];
  page.layers[index] = createLayer(
    'photo',
    {x, y, w, h},
    {id, ...(group ? {group} : {}), source, fit: 'contain'}
  );
  return true;
}
export function replaceSource(layer, source) {
  // Keep the frame and look. Reusing the previous crop can put a different
  // product out of view, so start every new picture at its fitted size.
  if (layer.source !== source) {
    Object.assign(layer, {source, zoom: 1, panX: 0.5, panY: 0.5});
    delete layer.tilt;
  }
}
export const seasonalCirculars = circularTemplates(makeCatalog, marketExamples);
export const marketTemplates = [
  ['ernte', 4, 'Frische der Woche', 'Frische der Woche', 'GRÜNMARKT', [0, 1, 7, 8]],
  ['knall', 4, 'Preisknaller', 'ANGEBOTE DER WOCHE', 'MARKTHALLE', [2, 10, 4, 6]],
  ['lokal', 3, 'Hofladen', 'Vom Hof auf den Tisch', 'LANDPARTIE', [6, 0, 9]],
  ['korn', 3, 'Backstube', 'Frisch aus der Backstube', 'KORN & KRUSTE', [3, 11, 10]],
  ['zitrus', 4, 'Vitaminwoche', 'Vitaminwoche', 'MARKT AM PARK', [7, 2, 4, 6]],
  ['ocean', 4, 'Feierabend', 'FEIERABEND-PREISE', 'MEIN MARKT', [5, 3, 0, 8]],
  ['knall', 1, 'Kracher des Tages', 'HEUTE SPAREN', 'MARKTHALLE', [8]],
  ['ernte', 2, 'Frische-Duo', 'Nur diese Woche', 'GRÜNMARKT', [2, 6]],
  ['markt', 4, 'Wochenangebote', 'Wochenangebote', 'GRÜNMARKT'],
  ['frisch', 6, 'Supermarkt-Prospekt', 'FRISCH & GÜNSTIG', 'MARKTHALLE'],
  ['fein', 2, 'Aus der Region', 'Aus der Region', 'GUTSHOF'],
  ['frisch', 1, 'Preis der Woche', 'ANGEBOT DER WOCHE', 'MARKTHALLE'],
  ['markt', 6, 'Obst & mehr', 'Heute im Korb', 'STADTMARKT'],
  ['fein', 4, 'Feinkost', 'Frisch eingetroffen', 'FEINKOST AM PARK'],
  ['markt', 2, 'Marktduo', 'Unser Marktduo', 'GRÜNMARKT'],
  ['frisch', 4, 'Wochenende', 'WOCHENEND-DEALS', 'MARKTHALLE'],
  ['korn', 4, 'Bäckerei & Frühstück', 'Ein guter Morgen', 'KORN & KRUSTE', [19, 18, 22, 20]],
  ['lokal', 4, 'Vom Wochenmarkt', 'Aus der Nachbarschaft', 'LANDPARTIE', [17, 15, 14, 21]],
  ['zitrus', 3, 'Obst der Saison', 'Süße Sommerpreise', 'AM MARKT', [12, 13, 16]],
  ['knall', 6, 'Vorratswoche', '6 PREIS-HITS', 'MARKTHALLE', [23, 3, 20, 22, 10, 21]],
  ['ernte', 6, 'Gemüsekiste', 'Die grüne Kiste', 'GRÜNMARKT', [14, 9, 15, 17, 0, 8]],
  ['fein', 3, 'Kaffeestunde', 'Kleine Kaffeepause', 'KAFFEEHAUS', [23, 11, 22]]
].map(([style, capacity, name, title, brand, examples]) => ({
  id: `offers-${style}-${capacity}`,
  name,
  category: 'Angebote',
  create: (size, items) =>
    makeCatalog(size, {
      style,
      capacity,
      title,
      brand,
      products: items ?? examples?.map(i => marketExamples[i])
    })
}));

// The legal reference is always a separate, user-supplied value. Never
// infer the historical low from the previous shelf price.
export function setReference(page, slot, value) {
  const key = slot + '-reference',
    base = page.layers.find(l => l.id === slot + '-base');
  const current = page.layers.find(l => l.id === key);
  const label = value.trim() ? '30-Tage-Tiefstpreis ' + value.trim() : '';
  if (current) {
    if (label) changeText(current, label);
    else {
      page.layers.splice(page.layers.indexOf(current), 1);
      if (base) base.h = base.h / 0.53;
    }
    return;
  }
  if (!base || !label) return;
  base.h = Math.max(2, base.h * 0.53);
  const copy = {
    ...structuredClone(base),
    id: key,
    text: label,
    marks: [],
    y: base.y + base.h,
    h: Math.max(1, base.h * 0.86)
  };
  page.layers.push(copy);
}

export function refreshDiscount(page, slot = 'item0') {
  const offer = readProduct(page, slot);
  const {saving} = saleInfo(offer);
  const tag = page.layers.find(l => l.id === slot + '-saving');
  if (tag) {
    changeText(tag, saving > 0 ? '−' + saving + ' %' : '');
    for (const id of ['saving', 'seal']) {
      const item = page.layers.find(l => l.id === slot + '-' + id);
      if (item) item.hidden = !(saving > 0);
    }
  }
  for (const name of ['was', 'old']) {
    const old = page.layers.find(l => l.id === slot + '-' + name);
    if (old) old.hidden = !showPrevious(offer);
  }
}

export function adjustProduct(page, slot, field, value) {
  if (field === 'reference') {
    setReference(page, slot, value);
    refreshDiscount(page, slot);
    return;
  }
  const prior = readProduct(page, slot);
  updateField(page, slot + '-' + field, value);
  if ((field === 'price' || field === 'unit') && (!prior.base || prior.base === saleInfo(prior).base)) {
    const fresh = saleInfo(readProduct(page, slot)).base;
    updateField(page, slot + '-base', fresh || '');
  }
  if (field === 'old' || field === 'price') refreshDiscount(page, slot);
}
