import test from 'node:test';
import assert from 'node:assert/strict';
import {sheetText, tableWithHeader, readTable, columnName} from '../../public/designer/sheet-table.js';
import {sheetParts} from '../../public/designer/archive.js';
import {sheetTemplate} from '../../public/designer/excel-template.js';
import {displayNumber} from '../../public/designer/excel-reader.js';
import {
  seriesFields,
  guessBindings,
  imageDirectory,
  templateTable
} from '../../public/designer/series-fields.js';
import {seriesRenderer, seriesDocument} from '../../public/designer/series-merge.js';
import {templates, templateById, newDesign, blankPage} from '../../public/designer/templates.js';
import {createLayer} from '../../public/designer/layers.js';
import {sampleList} from '../../public/designer/catalog.js';
import {readProduct} from '../../public/designer/offers.js';
import {seasons} from '../../public/designer/seasons.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';

const docFor = id => newDesign(templateById(id));
const box = {x: 100, y: 100, w: 400, h: 200, angle: 0};
const text = (value, props = {}) => createLayer('text', box, {text: value, ...props});
const custom = (...layers) => ({...docFor('team'), pages: [{...blankPage(), layers}]});
const make = (doc, input, saved = [], page = doc.pages[0]) => {
  const images = imageDirectory(doc, saved);
  const fields = seriesFields(page);
  const table = tableWithHeader(input || sheetText(templateTable(fields, images)));
  const links = guessBindings(fields, table.headers);
  return {render: seriesRenderer({page, fields, table, links, images}), fields, table, links};
};
test('plain text table parsing preserves quoted delimiters, newlines and empty trailing columns', () => {
  const rows = [
    ['Satz', 'Hinweis', 'Vermerk'],
    ['Text "A"', 'Mehr\nDetails', ''],
    ['Kirsche; Melone', 'Rot\tGrün', '<b>Hallo</b>']
  ];
  assert.deepEqual(readTable('\uFEFF' + sheetText(rows)), rows);
  assert.deepEqual(readTable('Produkt,Stück\r\n"Saft, klein","Text ""A"""'), [
    ['Produkt', 'Stück'],
    ['Saft, klein', 'Text "A"']
  ]);
  assert.deepEqual(tableWithHeader('Preis;Einheit\n3,99\n\n4,99;1 kg').rows, [
    ['3,99', ''],
    ['4,99', '1 kg']
  ]);
  assert.deepEqual(tableWithHeader('Titel\nEins, zwei; drei').rows, [['Eins, zwei; drei']]);
  assert.deepEqual([0, 25, 26, 51, 52, 79].map(columnName), ['A', 'Z', 'AA', 'AZ', 'BA', 'CB']);
  for (const value of [
    '',
    'Text',
    'A; \nA;B',
    'A;a\n1;2',
    'A;B\n1;2;3',
    'A\n"Text',
    'A\n"x"x',
    'A\n\u0001',
    'a\n' + 'b\n'.repeat(101),
    'x\n' + 'b'.repeat(64000)
  ])
    assert.throws(() => tableWithHeader(value));
});
test('standard spreadsheet values retain display semantics without changing precise prices', () => {
  assert.equal(displayNumber('69.90000000000001', 'number'), '69,9');
  assert.equal(displayNumber('10.125', 'number'), '10,125');
  assert.equal(displayNumber('409', '000000'), '000409');
  assert.equal(displayNumber('0.075', 'percent'), '7,5 %');
  assert.equal(displayNumber('0.5', 'time'), '12:00');
  assert.equal(displayNumber('1', 'date'), '01.01.1900');
  assert.equal(displayNumber('0', 'date', true), '01.01.1904');
  assert.equal(displayNumber('45292.75', 'both'), '01.01.2024 18:00');
  assert.throws(() => displayNumber('1e400', 'number'));
});
test('spreadsheet download contains only literal cells, including user-entered formulas and tags', async () => {
  const file = await sheetTemplate([
    ['Eingabe', 'Notiz'],
    ['=1+1', '<b>Müller & Sohn</b>']
  ]);
  const read = await sheetParts(file);
  const xml = await read('xl/worksheets/sheet1.xml');
  assert.match(xml, /t="inlineStr"/);
  assert.match(xml, /=1\+1/);
  assert.doesNotMatch(xml, /<f[ >]|<b>/);
  assert.match(xml, /&lt;b&gt;Müller &amp; Sohn&lt;\/b&gt;/);
  assert.equal(await read('xl/media/image.jpg', true), null);
  await assert.rejects(read('xl/no-sheet.xml'));
  await assert.rejects(sheetParts(new Blob(['bad'])));
  await assert.rejects(sheetParts(new Blob([new Uint8Array(4 * 1024 * 1024 + 1)])));
  // Verify integrity before parsing the XML.
  const broken = new Uint8Array(await file.arrayBuffer());
  broken[55] ^= 1;
  const invalid = await sheetParts(new Blob([broken]));
  await assert.rejects(invalid('[Content_Types].xml'));
});
test('all designer templates generate a usable table for the exact current page', () => {
  let count = 0;
  for (const t of templates) {
    const doc = newDesign(t);
    for (const page of doc.pages) {
      if (!seriesFields(page).length) continue;
      const before = structuredClone(doc);
      const {render} = make(doc, '', [], page);
      const result = seriesDocument(doc, [render(0)]);
      assert.equal(result.pages[0].template, page.template);
      assert.doesNotThrow(() => inspectDesign(result), t.id);
      assert.deepEqual(doc, before);
      count++;
    }
  }
  assert.ok(count >= 220);
});
test('all seasonal offer examples create four independent pages with the matching artwork and prices', () => {
  for (const season of seasons) {
    const doc = docFor(season.id + '-offer');
    const before = structuredClone(doc);
    const {render, table} = make(doc, sampleList(season.id, doc.size));
    const result = seriesDocument(
      doc,
      table.rows.map((_, i) => render(i))
    );
    assert.equal(result.pages.length, 4, season.id);
    const products = result.pages.map(page => readProduct(page, 'item0'));
    assert.equal(new Set(products.map(p => p.source)).size, 4, season.id);
    assert(products.every(p => p.source.startsWith('art:') && p.price.endsWith(' €')));
    result.pages[0].layers[0].x = 0;
    assert.deepEqual(doc, before);
  }
});
test('inline tokens inherit formatting, do not recursively expand and leave hidden or locked layers alone', () => {
  const words = text('Hallo {{Vorname}} in {{Ort}}!', {
    marks: [{from: 6, to: 17, style: {bold: true}}],
    autoHeight: true
  });
  const locked = text('{{Vorname}}', {locked: true}),
    hidden = text('{{Vorname}}', {hidden: true});
  const doc = custom(words, locked, hidden);
  doc.pages[0].alt = 'Karte für {{Vorname}}';
  const {render} = make(doc, 'Vorname;Ort\nSam;Köln\n{{Ort}};Berlin');
  const first = render(0);
  assert.equal(first.layers[0].text, 'Hallo Sam in Köln!');
  assert.deepEqual(first.layers[0].marks, [{from: 6, to: 9, style: {bold: true}}]);
  assert.equal(first.layers[0].autoHeight, undefined);
  assert.equal(first.alt, 'Karte für Sam');
  assert.equal(render(1).layers[0].text, 'Hallo {{Ort}} in Berlin!');
  assert.deepEqual(first.layers.slice(1), [locked, hidden]);
  assert.equal(words.autoHeight, true);
  assert.throws(() => make(doc, 'Vorname\nTina').render(0), /Ort/);
  assert.throws(() => make(doc, 'Vorname;Ort\nMila;' + 'x'.repeat(1200)).render(0));
});
test('exact layer names, alternate descriptions, custom artwork and media are independent for each row', () => {
  const doc = custom(
    text('Firma', {label: 'Filiale'}),
    createLayer('photo', box, {source: 'art:bloom', zoom: 1.75, panX: 0.3, label: 'Motiv'})
  );
  const id = crypto.randomUUID();
  const {render} = make(doc, 'Filiale;Motiv;Alt-Text\nBonn;bild.webp;Rhein\nKöln;headphones;Kopfhörer', [
    {id, name: 'Bild.webp'}
  ]);
  const first = render(0),
    second = render(1);
  assert.equal(first.layers[0].text, 'Bonn');
  assert.equal(first.layers[1].source, 'media:' + id);
  assert.equal(first.layers[1].zoom, 1);
  assert.equal(first.alt, 'Rhein');
  assert.equal(second.layers[1].source, 'art:headphones');
  assert.deepEqual(inspectDesign(seriesDocument(doc, [first, second])), [id]);
});
test('unmatched photos and ambiguous filenames need an explicit image from the current library', () => {
  const doc = custom(createLayer('photo', box, {source: 'art:headphones'}));
  const {render} = make(doc, 'Bild\nFoto.png\nhttps://example.org/a.png\nmedia:other', [
    {id: 'a', name: 'Foto.png'},
    {id: 'b', name: 'Foto.png'}
  ]);
  for (const index of [0, 1, 2]) assert.throws(() => render(index), /nicht eindeutig/);
  const id = doc.pages[0].layers[0].id;
  assert.throws(() => render(0, new Map([[id, 'media:other']])));
  assert.equal(render(0, new Map([[id, 'art:schoolbag']])).layers[0].source, 'art:schoolbag');
});
test('retail variants recalculate unit prices and legal discounts without reusing stale prices', () => {
  const doc = docFor('blackfriday-offer');
  const {render} = make(
    doc,
    'Produkt;Preis;Einheit;Alter Preis;Tiefstpreis\nSchokohase;2,99;150 g;4,99;3,99\nChriststollen;7,49;500 g;;'
  );
  const first = render(0),
    next = render(1);
  assert.equal(readProduct(first, 'item0').base, '19,93 €/kg');
  assert.equal(readProduct(first, 'item0').reference, '3,99 €');
  assert.equal(first.layers.find(l => l.id === 'item0-saving').text, '−25 %');
  assert.equal(readProduct(next, 'item0').old, '');
  assert.equal(next.layers.find(l => l.id === 'item0-saving').hidden, true);
  assert.throws(() => make(doc, 'Produkt\nSchokohase').render(0), /Preisspalte/);
  assert.throws(() => make(doc, 'Produkt;Preis\nSchokohase;1,217').render(0), /Preis/);
  doc.pages[0].layers.find(l => l.id === 'item0-saving').locked = true;
  assert.throws(() => render(0), /entsperren/);
});
test('series are bounded by design limits and never overwrite a document', () => {
  const doc = docFor('blackfriday-offer');
  const {render} = make(doc, 'Titel\nSchöne Woche');
  const page = render(0);
  assert.throws(() => seriesDocument(doc, []));
  assert.throws(() => seriesDocument(doc, Array(11).fill(page)));
  const copies = seriesDocument(doc, [page, page]);
  assert.notEqual(copies.pages[0], copies.pages[1]);
  assert.notEqual(copies.pages[0], page);
  assert.equal(doc.pages[0].layers.find(l => l.id === 'title').text, 'BLACK FRIDAY');
  assert.equal(copies.pages[0].layers.find(l => l.id === 'title').text, 'Schöne Woche');
});
