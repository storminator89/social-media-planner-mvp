import {designArtwork} from '../workflows/design-model.mjs';
import {examplePrice} from './atelier-offers.js';
import {seriesFields} from './series-fields.js';
import {sheetText, sheetKey} from './sheet-table.js';
import {subjectSource, replaceSubject} from './switch-subject.js';
import {printPhoto, printVariant} from './illustration-templates.js';
import {union} from './layers.js';
import {printParts} from './vector-palette.js';

const subjectKey = '@picture';
const motiveNames = ['Motiv', 'Illustration', 'Zeichnung', 'Hauptmotiv'];
const photoNames = ['Foto', 'Bild', 'Produktfoto', 'Produktbild', 'Dateiname'];

// In the table dialog only, expose the whole illustration as one image
// field. The part names, imported SVGs and unrelated layers stay private
// to the design. Saved template prompts still refer to real layers.
export function tableFields(doc, index) {
  const page = doc.pages[index];
  const fields = seriesFields(page);
  const source = subjectSource(doc, index);
  if (!source) return fields;
  const {photo, retail, variant} = source;
  const field = photo && fields.find(f => f.id === photo.id);
  if (photo && !field) return fields;
  const names = new Set(
    fields
      .filter(f => f !== field)
      .flatMap(f => [f.label, ...f.terms])
      .filter(Boolean)
      .map(sheetKey)
  );
  const free = name => !names.has(sheetKey(name));
  const terms = motiveNames.filter(free);
  if (field) {
    field.terms.push(...terms);
    field.subject = source;
    return fields;
  }
  if (!terms.length) return fields;
  const label = terms[0];
  const picture = {
    id: subjectKey,
    label,
    subject: source,
    photo: true,
    value: variant.subject.label,
    tokens: [],
    terms: [...terms, ...photoNames.filter(free)],
    ...(retail ? {role: 'photo', slot: 'item0'} : {})
  };
  const at = fields.findIndex(f => f.id === (retail ? 'item0-name' : 'title'));
  fields.splice(at + 1, 0, picture);
  return fields;
}

export function subjectLabel(page, images) {
  if (!page) return '';
  const photo = printPhoto(page);
  return photo ? images.name(photo.source) : printVariant(page.template)?.subject.label || '';
}

export function subjectToken(page) {
  if (!page) return '';
  const art = printVariant(page.template)?.subject;
  return printPhoto(page)?.source || (art ? 'subject-' + art.id : '');
}

export function subjectRegion(page) {
  const photo = printPhoto(page);
  if (photo) return {items: [photo], bounds: photo};
  const items = printParts(page);
  if (items.length) return {items, bounds: union(items)};
}

// Keep "Foto" unambiguous when a drawing and a photo have the same
// name. A "Motiv" column can mix drawings and media. Picker overrides
// are resolved only against this document's permitted choices.
export function subjectPage(field, {value, header, custom, byProduct, images}) {
  const source = field.subject;
  const key = sheetKey(value);
  const isPhoto = photoNames.some(name => sheetKey(name) === header);
  const drawingOnly = header === 'illustration' || header === 'zeichnung';
  if (!custom && byProduct && !source.photo) {
    const product = source.page.layers.find(l => l.id === field.slot + '-name');
    if (product && key === sheetKey(product.text)) return structuredClone(source.page);
  }
  if ((typeof custom === 'string' && custom.startsWith('subject-')) || (!custom && !isPhoto && !byProduct)) {
    const drawing = source.choices.find(c =>
      custom ? c.id === custom : sheetKey(c.art.label) === key || c.art.id === key
    );
    if (drawing) return replaceSubject(source, drawing);
  }
  const photo = custom
    ? images.entries.find(row => row.source === custom)?.source
    : drawingOnly
      ? null
      : images.lookup(value, {byProduct});
  if (photo) return replaceSubject(source, {photo});
  const err = Error(
    value ? 'Motiv „' + value.slice(0, 55) + '“ fehlt oder ist nicht eindeutig.' : 'Bitte ein Motiv wählen.'
  );
  err.photo = field.id;
  err.subject = true;
  throw err;
}

export function subjectSets(field) {
  const groups = new Map();
  for (const {art} of field.subject.choices) {
    if (!groups.has(art.topic)) groups.set(art.topic, []);
    groups.get(art.topic).push(art);
  }
  return groups;
}

export function atelierShelf(field) {
  const {variant, retail, choices} = field.subject;
  if (!retail || !variant.entry.scene) return [];
  return choices.map(c => c.art).filter(art => art?.topic === variant.entry.topic && examplePrice(art));
}

export function illustrationExample(field, topic = field.subject.variant.subject.topic) {
  const {retail, page, variant} = field.subject;
  const shelf = atelierShelf(field);
  if (shelf.length) {
    // A selected shop photo is a brand decision. Replace only the original set.
    const showStock = page.layers.some(
      l => l.id === 'print-scene' && !l.hidden && !l.locked && l.source === 'art:' + variant.entry.scene
    );
    return sheetText([
      [
        'Artikel',
        'Kurztext',
        'Menge',
        'Preis',
        'Statt',
        'Tiefstpreis',
        'Motiv',
        'Titel',
        ...(showStock ? ['Kulisse'] : [])
      ],
      ...shelf.map(art => {
        const {price, old, unit} = examplePrice(art);
        return [
          art.title,
          art.sub,
          unit,
          price,
          old,
          '',
          art.label,
          art.hint,
          ...(showStock ? [designArtwork[art.scene]] : [])
        ];
      })
    ]);
  }
  if (retail)
    return sheetText([
      ['Artikel', 'Kurztext', 'Menge', 'Preis', 'Statt', 'Tiefstpreis', 'Motiv'],
      ['Bio-Orangen', 'Süß und saftig · Aus Spanien', 'Netz · 2 kg', '2,99', '3,99', '3,99', 'Orangenkiste'],
      ['Avocado', 'Cremig und reif · Sorte Hass', 'Pro Stück', '1,29', '1,79', '1,69', 'Avocado mit Kern'],
      ['Bauernbrot', 'Goldene Kruste · Aus Sauerteig', 'Laib · 750 g', '3,75', '4,90', '4,70', 'Brot'],
      [
        'Vollmilch',
        'Frisch aus der Region · 3,5 % Fett',
        'Packung · 1 l',
        '1,39',
        '1,69',
        '1,59',
        'Milchtüte'
      ]
    ]);
  const examples = subjectSets(field).get(topic);
  if (!examples?.length) throw Error('Dieses Thema passt nicht auf die Seite.');
  return sheetText([
    ['Titel', 'Motiv', 'Kurztext', 'Datum'],
    ...examples.map(art => [art.title, art.label, art.sub, art.hint])
  ]);
}
