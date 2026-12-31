import {
  marketStyles,
  productSlots,
  productLabels,
  readProduct,
  makeCatalog,
  setReference,
  refreshDiscount,
  updateField,
  offerStyle
} from './offers.js';
import {
  shopInfo,
  marketFonts,
  setMarketFonts,
  storeColors,
  setShopLogo,
  setLogoMatte,
  logoMatte,
  weeklyPage
} from './market.js';
import {templates} from './templates.js';
import {seasons} from './seasons.js';

const itemsOf = page => productSlots(page).map(slot => readProduct(page, slot));
const header = ['brand', 'title', 'week', 'address'];
const content = item =>
  header.includes(item.id) ||
  item.id === 'logo' ||
  item.id === 'number' ||
  /^item[0-5]-(?:photo|name|price|base|unit|reference|old|seal|saving|was|now)$/.test(item.id);

// Only purpose-made product templates are allowed to display price data.
// A newly added template cannot silently introduce a person, a product,
// a second photo or its sample terms to an existing offer.
function singleTarget(t, size) {
  if (t.slides || offerStyle(t.id)) return false;
  const page = t.create(size);
  return (
    weeklyPage(page) &&
    productSlots(page).length === 1 &&
    page.layers.every(item => (item.type === 'shape' && !item.photoFill) || content(item)) &&
    page.layers.some(item => item.id === 'item0-photo' && item.type === 'photo') &&
    [
      'title',
      'brand',
      'week',
      'address',
      'item0-name',
      'item0-price',
      'item0-base',
      'item0-unit',
      'item0-old'
    ].every(id => page.layers.some(item => item.id === id && item.type === 'text'))
  );
}
let individual;
export function marketChoices(size) {
  individual ??= templates.filter(t => singleTarget(t, size));
  const singles = individual.map(template => ({
    id: template.id,
    name: template.name,
    group: template.season
      ? 'Saison'
      : template.category === 'Vorher & jetzt'
        ? 'Preisaktion'
        : 'Einzelmotiv',
    template,
    label: template.season
      ? seasons.find(s => s.id === template.season)?.name || template.name
      : template.name
  }));
  const grid = Object.entries(marketStyles).map(([style, theme]) => ({
    id: 'catalog-' + style,
    name: theme.name,
    group: theme.season ? 'Saison' : 'Prospekt',
    style,
    label: seasons.find(s => s.id === style)?.name || theme.name
  }));
  return {singles, grid};
}
export function retailerFields(page) {
  const slots = productSlots(page);
  if (!slots.length || slots.some((slot, i) => slot !== 'item' + i)) return;
  const members = page.layers.filter(content);
  const photos = page.layers.filter(
    item => item.id.endsWith('-photo') && item.type === 'photo' && content(item)
  );
  const fields = members.filter(l => l.type === 'text' || l.type === 'photo');
  if (fields.some(l => l.locked)) return;
  const entries = itemsOf(page);
  return {entries, slots, photos, fields, shop: {...shopInfo(page), logo: actualLogo(page)}, members};
}
const actualLogo = page => page.layers.find(l => l.id === 'logo' && l.type === 'photo')?.source || '';
function standalone(size, template, {entries, shop}) {
  const result = template.create(size);
  const item = entries[0];
  for (const [id, value] of Object.entries({
    title: shop.title,
    brand: shop.brand,
    week: shop.range,
    address: shop.address
  }))
    updateField(result, id, value);
  for (const key of Object.keys(productLabels)) {
    if (key !== 'reference') updateField(result, 'item0-' + key, item[key]);
  }
  const photo = result.layers.find(l => l.id === 'item0-photo');
  if (!item.source || !photo) throw Error('Für dieses Layout wird ein Produktfoto benötigt.');
  photo.source = item.source;
  setReference(result, 'item0', item.reference);
  if (shop.logo) setShopLogo(result, size, shop.logo);
  return result;
}
export function marketReflow(source, layout, {fonts, colors}) {
  const {size, page, index, count, sales} = source;
  const {slots, entries, shop, fields} = sales;
  const result = layout.style
    ? makeCatalog(size, {
        ...shop,
        products: entries,
        capacity: entries.length,
        style: layout.style,
        total: count,
        page: index + 1
      })
    : standalone(size, layout.template, sales);
  if (shop.logo) setLogoMatte(result, logoMatte(page));
  if (fonts) setMarketFonts(result, marketFonts(page));
  if (colors) storeColors(result, shop.colors);
  const pairs = [];
  for (const from of fields) {
    const to = result.layers.find(l => l.id === from.id && l.type === from.type);
    if (!to) continue;
    if (from.type === 'text' && !['number'].includes(from.id) && !/-saving$/.test(from.id))
      updateField(result, from.id, from.text);
    pairs.push([from, to]);
  }
  for (const slot of slots) refreshDiscount(result, slot);
  // A reference price must never be reconstructed from a shelf price.
  // Enforce a lossless round trip through the destination's editable fields.
  const products = itemsOf(result);
  if (
    slots.length !== products.length ||
    entries.some((record, i) =>
      [...Object.keys(productLabels), 'source'].some(k => record[k] !== products[i][k])
    )
  )
    throw Error('Die Preisfelder passen nicht in diese Vorlage.');
  const current = {...shopInfo(result), logo: actualLogo(result)};
  if (['brand', 'range', 'title', 'address', 'logo'].some(id => current[id] !== shop[id]))
    throw Error('Die Marktdaten passen nicht in diese Vorlage.');
  return {page: result, pairs};
}
