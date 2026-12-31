import {designArtwork, designLimits, fillField} from '../workflows/design-model.mjs';
import {sheetKey} from './sheet-table.js';
import {productLabels, productSlots, readProduct, marketExamples} from './offers.js';
import {seasonStock} from './season-stock.js';

const labels = {
  brand: ['Marke', 'Marktname', 'Firma', 'Unternehmen', 'Markt'],
  address: ['Adresse', 'Hinweis'],
  week: ['Zeitraum', 'Woche'],
  title: ['Titel', 'Überschrift', 'Headline'],
  sub: ['Untertitel', 'Subline', 'Kurztext', 'Produktbeschreibung'],
  subtitle: ['Untertitel', 'Subline'],
  body: ['Text', 'Beschreibung'],
  date: ['Datum', 'Termin'],
  place: ['Ort'],
  time: ['Uhrzeit', 'Zeit'],
  info: ['Info'],
  cta: ['Aufruf', 'Button'],
  name: ['Name'],
  quote: ['Zitat'],
  author: ['Autor']
};
const aliases = {
  name: ['Artikel', 'Produktname', 'Artikelname', 'Bezeichnung'],
  unit: ['Menge', 'Einheit', 'Gewicht', 'Packung', 'Inhalt'],
  old: ['Alt', 'Statt', 'Altpreis', 'Vorher', 'Preis alt', 'Normalpreis'],
  price: ['Preis', 'Neupreis', 'Neu', 'Preis neu', 'Angebotspreis', 'Aktionspreis', 'Sonderpreis'],
  base: ['Grundpreis', 'Zusatz', 'Basispreis'],
  reference: ['Tiefstpreis', 'Referenzpreis'],
  photo: ['Bild', 'Foto', 'Produktfoto', 'Produktbild', 'Dateiname']
};
export const altField = '@alt';
export const placeholders = text =>
  [...text.matchAll(/\{\{([^{}\r\n]{1,80})\}\}/g)]
    .map(m => ({from: m.index, to: m.index + m[0].length, name: m[1].trim()}))
    .filter(t => t.name);
const byPosition = (a, b) => a.y - b.y || a.x - b.x;
export function seriesFields(page) {
  const slots = productSlots(page);
  const available = page.layers
    .filter(
      l =>
        !l.hidden && !l.locked && l.opacity > 0 && (l.photoFill || ['text', 'photo', 'qr'].includes(l.type))
    )
    .sort(byPosition);
  const fields = [];
  let names = 0,
    photos = 0,
    codes = 0;
  const named = new Set();
  function add(field) {
    const first = field.label;
    let index = 1;
    while (named.has(sheetKey(field.label))) field.label = first + ' ' + ++index;
    named.add(sheetKey(field.label));
    fields.push(field);
  }
  for (const layer of available) {
    const {id} = layer,
      isPhoto = layer.type === 'photo';
    if (layer.type === 'qr') {
      const suffix = ++codes > 1 ? ' ' + codes : '';
      add({
        id,
        link: true,
        label: layer.label || 'QR-Link',
        terms: ['QR-Link', 'QR-Code', 'Link', 'URL', 'Webseite', 'Ziel'].map(term => term + suffix),
        value: layer.link,
        tokens: []
      });
      continue;
    }
    if (layer.photoFill) {
      const name =
        layer.label ||
        (layer.type === 'text' ? (labels[id]?.[0] || layer.text).slice(0, 22).trim().toWellFormed() : '');
      const terms = ++photos === 1 ? aliases.photo : ['Foto ' + photos, 'Bild ' + photos];
      add({
        id: fillField(id),
        label: name ? 'Füllung · ' + name : 'Fotofüllung',
        value: '',
        terms: ['Fotofüllung ' + photos, ...terms],
        tokens: [],
        photo: true,
        source: layer.photoFill.source
      });
      if (layer.type !== 'text') continue;
    }
    if ((id === 'number' || id === 'folio') && /^\d+ +\/ +\d+$/.test(layer.text)) continue;
    const match = /^(item[0-5])-(.+)$/.exec(id);
    const slot = match && slots.includes(match[1]) ? match[1] : null;
    const role = slot ? match[2] : null;
    if (slot && !Object.hasOwn(aliases, role)) continue;
    const suffix = slot && slots.length > 1 ? ' ' + (slots.indexOf(slot) + 1) : '';
    const base = role ? (role === 'photo' ? 'Foto' : productLabels[role]) : '';
    const terms =
      isPhoto && id === 'print-scene'
        ? ['Kulisse', 'Hintergrund', 'Hintergrundbild', 'Szene']
        : isPhoto && id === 'logo'
          ? ['Logo', 'Firmenlogo']
          : role
            ? [base, ...aliases[role]].map(v => v + suffix)
            : isPhoto
              ? ++photos === 1
                ? aliases.photo
                : ['Foto ' + photos, 'Bild ' + photos]
              : [...(Object.hasOwn(labels, id) ? labels[id] : []), 'Text ' + ++names];
    const value = role && role !== 'photo' ? readProduct(page, slot)[role] : layer.text || '';
    add({
      id,
      role,
      slot,
      label: layer.label || terms[0],
      value,
      terms: [...terms, id, value],
      tokens: role ? [] : placeholders(value),
      photo: isPhoto,
      source: layer.source
    });
    if (role === 'base' && !page.layers.some(l => l.id === slot + '-reference')) {
      add({
        id: slot + '-reference',
        label: productLabels.reference + suffix,
        value: '',
        tokens: [],
        terms: aliases.reference.map(v => v + suffix),
        slot,
        role: 'reference'
      });
    }
  }
  if (fields.length)
    add({
      id: altField,
      label: 'Alternativtext',
      terms: ['Alt-Text', 'Bildbeschreibung'],
      value: page.alt || '',
      tokens: placeholders(page.alt || '')
    });
  return fields;
}
function indexOfHeader(headers, names) {
  const keys = names.filter(Boolean).map(sheetKey);
  for (const key of keys) {
    const index = headers.indexOf(key);
    if (index !== -1) return String(index);
  }
  return '';
}
export function guessBindings(fields, headers) {
  const normalized = headers.map(sheetKey);
  const links = new Map();
  for (const field of fields) {
    const mapping = field.tokens.length ? 'tokens' : indexOfHeader(normalized, [field.label, ...field.terms]);
    links.set(field.id, mapping);
  }
  // Where the source list contains product names instead of file names,
  // explicitly show that column for both the title and the product photo.
  for (const field of fields) {
    if (field.role === 'photo' && !links.get(field.id))
      links.set(field.id, links.get(field.slot + '-name') || '');
  }
  return links;
}

export function imageDirectory(doc, images = []) {
  const names = new Map(),
    catalog = new Map(),
    own = new Map();
  function add(source, label) {
    if (!label) return;
    names.set(source, label);
    const key = sheetKey(label);
    if (source.startsWith('media:')) {
      // Duplicate filenames must be resolved by a user, never by list order.
      own.set(key, own.has(key) && own.get(key) !== source ? null : source);
    } else catalog.set(key, source);
  }
  for (const [key, name] of Object.entries(designArtwork)) {
    add('art:' + key, name);
    if (!catalog.has(sheetKey(key))) catalog.set(sheetKey(key), 'art:' + key);
  }
  // Keep the catalogue names separate from product associations. An
  // explicit photo column must still resolve "Avocado" to that image even
  // when this page currently pairs the product with a different photo.
  const artwork = new Map(catalog);
  for (const {name, id} of images) add('media:' + id, name);
  for (const {name, source} of [...marketExamples, ...seasonStock]) catalog.set(sheetKey(name), source);
  const explicit = new Set();
  for (const page of doc.pages) {
    for (const slot of productSlots(page)) {
      const {name, source} = readProduct(page, slot);
      if (
        name &&
        source &&
        (!catalog.get(sheetKey(name))?.startsWith('media:') || source.startsWith('media:'))
      ) {
        catalog.set(sheetKey(name), source);
        if (source.startsWith('media:')) explicit.add(sheetKey(name));
      }
    }
  }
  const entries = [...names].map(([source, label]) => ({source, label}));
  return {
    entries,
    recent(rows) {
      for (const {name, mediaId} of rows.toReversed()) {
        const key = sheetKey(name),
          source = 'media:' + mediaId;
        if (!explicit.has(key) && names.has(source)) catalog.set(key, source);
      }
    },
    remember(source, label) {
      add(source, label);
      entries.unshift({source, label});
    },
    name: source => names.get(source) || '',
    lookup(value, {byProduct = false} = {}) {
      const key = sheetKey(value);
      if (own.has(key)) return own.get(key) || '';
      if (!byProduct && artwork.has(key)) return artwork.get(key);
      return catalog.get(key) || '';
    }
  };
}
export function templateTable(fields, images) {
  const values = new Map();
  const insert = (key, value) => {
    if (!values.has(sheetKey(key))) values.set(sheetKey(key), [key, value]);
  };
  for (const field of fields) {
    if (field.tokens.length) {
      for (const {name} of field.tokens) insert(name, '');
    } else if (field.id !== altField || field.value) {
      insert(field.label, field.photo && field.source ? images.name(field.source) : field.value);
    }
  }
  if (!values.size || values.size > designLimits.layers)
    throw Error('Bitte eine Seite mit bis zu 80 Spalten verwenden.');
  return [[...values.values()].map(pair => pair[0]), [...values.values()].map(pair => pair[1])];
}
