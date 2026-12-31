import {inspectDesign, designLimits, fieldLayer, qrLink} from '../workflows/design-model.mjs';
import {sheetKey} from './sheet-table.js';
import {altField} from './series-fields.js';
import {subjectPage} from './series-subject.js';
import {rewrite} from './text-tools.js';
import {
  displayPrice,
  readProduct,
  refreshDiscount,
  saleInfo,
  setReference,
  replaceSource,
  updateField
} from './offers.js';
import {updatePageNumbers} from './templates.js';

const fail = message => {
  throw Error(message);
};
function tokenValues(field, headers, row) {
  return field.tokens.map(({from, to, name}) => {
    const column = headers.indexOf(sheetKey(name));
    if (column < 0) fail('Spalte „' + name + '“ fehlt.');
    return {from, to, value: row[column]};
  });
}
function applyProduct(page, slot, fields) {
  const before = readProduct(page, slot);
  const own = key => Object.hasOwn(fields, key);
  const changed = own('name') && sheetKey(before.name) !== sheetKey(fields.name);
  const exists = key => page.layers.some(l => l.id === slot + '-' + key);
  const locks = page.layers
    .filter(l => l.locked && l.id.startsWith(slot + '-'))
    .map(l => [l, JSON.stringify(l)]);
  if (own('name') && !fields.name) fail('Der Produktname fehlt.');
  if (changed && !own('price') && exists('price')) fail('Bitte dem neuen Produkt eine Preisspalte zuweisen.');
  if (own('price') && !fields.price) fail('Der neue Preis fehlt.');
  // An old discount, unit, reference or base price belongs to the old
  // product. Never transfer it implicitly to a different article.
  if (changed) {
    for (const key of ['old', 'reference', 'unit', 'base']) if (!own(key)) fields[key] = '';
  }
  for (const [key, value] of Object.entries(fields)) {
    if (value.length > 100 || /[\r\n]/.test(value)) fail('Bitte kurze, einzeilige Produktdaten verwenden.');
    if (['price', 'old', 'reference'].includes(key)) {
      if (value && !/^\d{1,6}(?:[,.]\d{1,2})?\s*€?$/.test(value))
        fail('Bitte einen Preis wie 2,99 € eingeben.');
      const price = displayPrice(value);
      if (key === 'reference') setReference(page, slot, price);
      else updateField(page, slot + '-' + key, price);
    } else updateField(page, slot + '-' + key, value);
  }
  const after = readProduct(page, slot);
  const calc = own('base') ? !fields.base : !before.base || before.base === saleInfo(before).base;
  if (calc && (changed || own('unit') || own('price')))
    updateField(page, slot + '-base', saleInfo(after).base || '');
  if (changed || own('old') || own('reference') || own('price')) refreshDiscount(page, slot);
  for (const [layer, snapshot] of locks) {
    if (!page.layers.includes(layer) || JSON.stringify(layer) !== snapshot)
      fail('Bitte die abhängigen Preisfelder zuerst entsperren.');
  }
}

// Compile the table-to-layer mapping once, then work on a fresh page for
// each preview. Nothing is written to the source document or the clipboard.
export function seriesRenderer({page, fields, table, links, images}) {
  const headers = table.headers.map(sheetKey);
  return (index, overrides = new Map()) => {
    const bound = fields.filter(field => links.get(field.id) || (field.photo && overrides.has(field.id)));
    const row = table.rows[index];
    if (!row || !bound.length) fail('Bitte mindestens eine Spalte zuordnen.');
    const subject = bound.find(field => field.subject);
    let result;
    if (subject) {
      const col = links.get(subject.id);
      result = subjectPage(subject, {
        value: col ? (row[Number(col)] ?? '') : '',
        header: headers[Number(col)] || '',
        custom: overrides.get(subject.id),
        byProduct: !!subject.slot && !!col && col === links.get(subject.slot + '-name'),
        images
      });
    } else result = structuredClone(page);
    const items = new Map(result.layers.map(item => [item.id, item]));
    const products = new Map();
    for (const field of bound) {
      if (field === subject) continue;
      const {id, photo, role, slot} = field,
        choice = links.get(id);
      const item = items.get(fieldLayer(id));
      if (item && (item.locked || item.hidden || !item.opacity))
        fail('Diese Ebene kann nicht verändert werden.');
      const tokens = choice === 'tokens';
      const value = tokens ? null : photo && !choice ? '' : row[Number(choice)];
      if (!tokens && typeof value !== 'string') fail('Bitte die Spaltenzuordnung prüfen.');
      const edits = () =>
        tokens ? tokenValues(field, headers, row) : [{from: 0, to: field.value.length, value}];
      if (field.link) {
        try {
          item.link = value.trim() ? qrLink(value) : '';
        } catch {
          fail('Bitte die HTTPS-Adresse für „' + field.label + '“ prüfen.');
        }
      } else if (photo) {
        const custom = overrides.get(id);
        const source = custom
          ? images.entries.find(entry => entry.source === custom)?.source
          : images.lookup(value, {byProduct: !!slot && choice === links.get(slot + '-name')});
        if (!source) {
          const error = Error(
            value
              ? 'Foto „' + value.slice(0, 55) + '“ fehlt oder ist nicht eindeutig.'
              : 'Die Fotozelle ist leer.'
          );
          error.photo = id;
          throw error;
        }
        if (item.photoFill && id !== item.id) item.photoFill.source = source;
        else replaceSource(item, source);
      } else if (role) {
        if (!products.has(slot)) products.set(slot, {});
        products.get(slot)[role] = value;
      } else if (id === altField) {
        const alt = {text: result.alt, marks: []};
        rewrite(alt, edits());
        if (alt.text.length > 500) fail('Der Alternativtext ist länger als 500 Zeichen.');
        result.alt = alt.text;
      } else {
        rewrite(item, edits());
        // The series should retain the original layout even for longer text.
        // The text renderer fits text to this box instead of growing it.
        delete item.autoHeight;
      }
    }
    for (const [slot, values] of products) applyProduct(result, slot, values);
    if (!links.get(altField)) result.alt = '';
    return result;
  };
}
export function seriesDocument(data, pages) {
  if (!pages.length || pages.length > designLimits.pages) fail('Bitte eine bis zehn Zeilen wählen.');
  if (pages.reduce((n, page) => n + page.layers.length, 0) > designLimits.total)
    fail('Zu viele Ebenen. Bitte weniger Zeilen auswählen.');
  const previous = / · Serie(?: (\d{1,3}))?$/.exec(data.name);
  const name = previous
    ? data.name.slice(0, previous.index).slice(0, 76).toWellFormed() +
      ' · Serie ' +
      (Number(previous[1] || 1) + 1)
    : data.name.slice(0, 80).trimEnd().toWellFormed() + ' · Serie';
  const doc = {
    schema: data.schema,
    name,
    size: {...data.size},
    pages: pages.map(page => structuredClone(page))
  };
  updatePageNumbers(doc.pages);
  inspectDesign(doc);
  return doc;
}
