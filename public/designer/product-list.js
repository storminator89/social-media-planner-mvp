import {seasonStock} from './season-stock.js';
import {createLayer} from './layers.js';
import {
  marketExamples,
  productSlots,
  productLabels,
  replaceSource,
  readProduct,
  refreshDiscount,
  setReference,
  updateField,
  offerStyle
} from './offers.js';

export function productKey(name) {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');
}

// A product has to match exactly. Guessing by partial name ("Milch" vs
// "Hafermilch") can advertise the wrong item. The open design takes priority.
export function matchProducts(doc, rows, recent = [], match = true) {
  const known = new Map([...marketExamples, ...seasonStock].map(p => [productKey(p.name), p.source]));
  for (let i = recent.length - 1; i >= 0; i--) {
    const {name, mediaId} = recent[i];
    known.set(productKey(name), 'media:' + mediaId);
  }
  for (const page of doc.pages) {
    for (const slot of productSlots(page)) {
      const {name, source} = readProduct(page, slot);
      const key = productKey(name);
      if (source && (!known.get(key)?.startsWith('media:') || source.startsWith('media:')))
        known.set(key, source);
    }
  }
  return rows.map(p => ({...p, source: p.source || (match && known.get(productKey(p.name))) || undefined}));
}

export function assignFiles(rows, files) {
  const names = new Map();
  for (const file of files) {
    const key = productKey(file.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' '));
    if (names.has(key))
      throw Error('Mehrere Dateien für „' + key + '“. Bitte nur ein Foto je Artikel wählen.');
    if (key) names.set(key, file);
  }
  const matches = new Map();
  rows.forEach((row, index) => {
    const file = names.get(productKey(row.name));
    if (file) matches.set(index, file);
  });
  return matches;
}

export function keepsLayout(doc, index, {capacity, style}, length) {
  if (style === 'original') return capacity === 1 && productSlots(doc.pages[index]).length === 1;
  const pages = doc.pages;
  if (pages.length !== Math.ceil(length / capacity)) return false;
  return pages.every((p, i) => {
    const layout = offerStyle(p.template);
    return (
      layout?.capacity === capacity &&
      layout.style === style &&
      productSlots(p).length === Math.min(capacity, length - i * capacity)
    );
  });
}
function changePicture(page, slot, source) {
  const index = page.layers.findIndex(l => l.id === slot + '-photo');
  const current = page.layers[index];
  if (!current || current.source === source) return;
  if (current.type === 'photo' && source) {
    replaceSource(current, source);
    return;
  }
  // Preserve the frame, custom rotation and the group. A changed product
  // should not inherit the previous crop or the placeholder opacity.
  const {id, x, y, w, h, angle, group, locked} = current;
  const options = {id, angle, locked, ...(group ? {group} : {})};
  page.layers[index] = source
    ? createLayer('photo', {x, y, w, h}, {...options, source, fit: 'contain'})
    : createLayer('shape', {x, y, w, h}, {...options, shape: 'orbit', color: '#828494', opacity: 0.36});
}
export function fillLayout(doc, index, settings, products) {
  const pages =
    settings.style === 'original'
      ? products.map((_, i) =>
          structuredClone(
            doc.pages[i]?.template === doc.pages[index].template ? doc.pages[i] : doc.pages[index]
          )
        )
      : structuredClone(doc.pages);
  let row = 0;
  for (const page of pages) {
    let changed = false;
    for (const slot of productSlots(page)) {
      const product = products[row++];
      const before = readProduct(page, slot);
      for (const field of Object.keys(productLabels)) {
        const value = product[field] || '';
        if (value === before[field]) continue;
        changed = true;
        if (field === 'reference') setReference(page, slot, value);
        else updateField(page, slot + '-' + field, value);
      }
      if (before.source !== product.source) {
        changePicture(page, slot, product.source);
        changed = true;
      }
      if (
        before.price !== product.price ||
        before.old !== product.old ||
        before.reference !== product.reference
      )
        refreshDiscount(page, slot);
    }
    if (changed) page.alt = '';
  }
  return pages;
}
