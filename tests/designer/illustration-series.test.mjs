import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectDesign, designLimits} from '../../modules/workflows/design-model.mjs';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {
  tableFields,
  subjectSets,
  illustrationExample,
  subjectLabel,
  subjectRegion,
  subjectToken
} from '../../public/designer/series-subject.js';
import {
  imageDirectory,
  guessBindings,
  templateTable,
  seriesFields
} from '../../public/designer/series-fields.js';
import {printPhoto, printVariant} from '../../public/designer/illustration-templates.js';
import {seriesRenderer, seriesDocument} from '../../public/designer/series-merge.js';
import {sheetText, tableWithHeader} from '../../public/designer/sheet-table.js';
import {illustrations} from '../../public/designer/illustration-index.js';
import {createLayer} from '../../public/designer/layers.js';
import {layoutSession} from '../../public/designer/switch-layout.js';
import {readProduct} from '../../public/designer/offers.js';

const fresh = id => newDesign(templateById('motiv-' + id));
const withPhoto = (doc, photo = 'art:orange') =>
  layoutSession(doc, 0, true, photo).render('subject-photo', false, {frame: 'oval'}).data;
function series(doc, input, saved = [], index = 0) {
  const page = doc.pages[index],
    fields = tableFields(doc, index),
    images = imageDirectory(doc, saved);
  const subject = fields.find(f => f.subject);
  const table = tableWithHeader(input ?? sheetText(templateTable(fields, images)));
  const links = guessBindings(fields, table.headers);
  const render = seriesRenderer({page, fields, table, links, images});
  const result = () =>
    seriesDocument(
      doc,
      table.rows.map((_, i) => render(i))
    );
  return {render, fields, subject, links, result, images, table};
}
const id = page => printVariant(page.template).subject.id;
const text = (page, code) => page.layers.find(l => l.id === code).text;

test('all 100 drawings round-trip as one named column without changing individual ink colors or master prompts', () => {
  const keys = new Set();
  for (const art of illustrations) {
    const doc = fresh(art.id);
    const page = doc.pages[0];
    const parts = subjectRegion(page).items;
    parts[0].color = '#bb3311';
    const snapshot = structuredClone(doc);
    assert.ok(!seriesFields(page).some(f => f.subject));
    const {render, subject, images} = series(doc);
    const copy = render(0);
    assert.equal(subject.value, art.label);
    assert.equal(subjectLabel(copy, images), art.label);
    assert.equal(subjectToken(copy), 'subject-' + art.id);
    assert.deepEqual(subjectRegion(copy).items, parts);
    assert.deepEqual(doc, snapshot);
    keys.add(art.label);
  }
  assert.equal(keys.size, 100);
});

test('each of the 100 catalogue names can insert a different, editable group on a new page', () => {
  const doc = fresh('sailday');
  for (let offset = 0; offset < illustrations.length; offset += designLimits.pages) {
    const entries = illustrations.slice(offset, offset + designLimits.pages);
    const input = sheetText([
      ['Titel', 'Motiv', 'Kurztext', 'Datum', 'Marke'],
      ...entries.map(a => [a.title, a.label, a.sub, a.hint, a.brand])
    ]);
    const data = series(doc, input).result();
    assert.deepEqual(inspectDesign(data), []);
    for (const [i, page] of data.pages.entries()) {
      const a = entries[i];
      assert.equal(id(page), a.id);
      assert.equal(subjectRegion(page).items.length, a.labels.length);
      assert.deepEqual(
        ['title', 'sub', 'date', 'brand'].map(code => text(page, code)),
        [a.title, a.sub, a.hint, a.brand]
      );
    }
  }
});

test('the eight offer rows need no placeholder photo and leave the original illustration intact', () => {
  const table = readFileSync(new URL('../../docs/vorlagen/Takt-Marktserie.csv', import.meta.url), 'utf8');
  for (const item of illustrations.filter(a => printVariant('motiv-' + a.id).retail)) {
    const doc = fresh(item.id),
      before = structuredClone(doc);
    const {pages} = series(doc, table).result();
    assert.deepEqual(
      pages.map(page => readProduct(page, 'item0').source.slice(4)),
      ['orange', 'apple', 'tomato', 'bread', 'milk', 'avocado', 'peppers', 'honey']
    );
    assert.equal(text(pages[4], 'sub'), 'Frisch aus der Region · 3,5 % Fett');
    assert.equal(readProduct(pages[2], 'item0').base, '2,98 €/kg');
    assert.equal(readProduct(pages[5], 'item0').reference, '1,69 €');
    assert.equal(text(pages[5], 'item0-saving'), '−23 %');
    assert.deepEqual(doc, before);
  }
});

test('a mixed series supports single row overrides, normal photos, local media and independent drawings', () => {
  const doc = fresh('sailday');
  const media = [{name: 'Gipfel.png', id: 'mountain_media_1'}];
  const {render, subject, images, result} = series(
    doc,
    'Titel;Motiv\nAn Bord;Segelboot\nIm Laden;Avocado\nMusik;Katze mit Schallplatte\nAm Berg;Gipfel.png',
    media
  );
  const pages = result().pages;
  assert.equal(id(pages[0]), 'sailday');
  assert.equal(subjectToken(pages[1]), 'art:avocado');
  assert.equal(subjectLabel(pages[2], images), 'Katze mit Schallplatte');
  assert.equal(subjectToken(pages[3]), 'media:mountain_media_1');
  const change = source => render(1, new Map([[subject.id, source]]));
  assert.equal(id(change('subject-citrusbox')), 'citrusbox');
  assert.equal(subjectToken(change('media:mountain_media_1')), 'media:mountain_media_1');
  assert.throws(() => change('media:other_user'));
  assert.throws(() => change('subject-constructor'));
  assert.equal(subjectToken(render(1)), 'art:avocado');
  assert.equal(text(pages[1], 'title'), 'Im Laden');
});

test('explicit column headings disambiguate photos and illustrations and never fetch remote images', () => {
  const doc = fresh('catvinyl');
  const drawing = illustrations.find(a => a.label === 'Cheeseburger');
  assert.equal(subjectToken(series(doc, 'Motiv\nCheeseburger').render(0)), 'subject-' + drawing.id);
  assert.equal(subjectToken(series(doc, 'Foto\nCheeseburger').render(0)), 'art:burger');
  assert.equal(id(series(doc, 'Illustration\nCHEESEBURGER').render(0)), drawing.id);
  assert.throws(() => series(doc, 'Illustration\nBrot').render(0), /Motiv/);
  const {render, subject} = series(doc, 'Motiv\nhttps://example.org/1.jpg\nmedia:someone_else\n__proto__');
  for (const i of [0, 1, 2])
    assert.throws(
      () => render(i),
      e => e.subject && e.photo === subject.id
    );
  assert.equal(id(render(0, new Map([[subject.id, 'subject-sailday']]))), 'sailday');
});

test('the mixed retail example works on both the original and a framed photo, and prices can change without touching the picture', () => {
  const doc = fresh('citrusbox');
  for (const d of [doc, withPhoto(doc)]) {
    const field = tableFields(d, 0).find(f => f.subject);
    const sample = illustrationExample(field);
    const {pages} = series(d, sample).result();
    assert.deepEqual(pages.map(subjectToken), [
      'subject-citrusbox',
      'subject-avocadopair',
      'art:bread',
      'subject-milklove'
    ]);
    if (d !== doc) assert.equal(printPhoto(pages[2]).frame, 'oval');
    assert.equal(subjectToken(series(d, 'Artikel;Preis\nOrangen;2,39').render(0)), subjectToken(d.pages[0]));
    assert.equal(subjectToken(series(d, 'Preis\n1,89').render(0)), subjectToken(d.pages[0]));
  }
});

test('a locked part, hidden plate, layer cap, or additional photo must not redirect a subject replacement', () => {
  const doc = fresh('sailday');
  const page = doc.pages[0],
    parts = subjectRegion(page).items;
  for (const flag of ['locked', 'hidden']) {
    parts[0][flag] = true;
    assert.equal(
      tableFields(doc, 0).some(f => f.subject),
      false
    );
    const changed = series(doc, 'Titel;Motiv\nIm Club;Katze mit Schallplatte').render(0);
    assert.equal(id(changed), 'sailday');
    parts[0][flag] = false;
  }
  const extra = createLayer('photo', {x: 0, y: 0, w: 60, h: 60}, {source: 'art:orange'});
  page.layers.push(extra);
  const changed = series(doc, 'Foto;Motiv\nBrot;Katze mit Schallplatte').render(0);
  assert.equal(id(changed), 'catvinyl');
  assert.equal(changed.layers.find(l => l.id === extra.id).source, 'art:bread');
  while (page.layers.length < designLimits.layers)
    page.layers.push(createLayer('shape', {x: 0, y: 0, w: 60, h: 60}));
  const largest = illustrations.toSorted((a, b) => b.labels.length - a.labels.length)[0];
  assert.throws(() => series(doc, 'Motiv\n' + largest.label).render(0), /Motiv/);
  assert.equal(page.layers.length, designLimits.layers);
});
test('the twelve built-in series use all 100 originals exactly once and keep the shop name', () => {
  const doc = fresh('sailday');
  const page = doc.pages[0];
  page.layers.find(l => l.id === 'brand').text = 'MEIN LADEN';
  const picture = tableFields(doc, 0).find(f => f.subject);
  const groups = subjectSets(picture);
  assert.equal(groups.size, 12);
  assert.equal([...groups.keys()][0], 'travel');
  const ids = new Set();
  for (const [key, arts] of groups) {
    const sample = illustrationExample(picture, key);
    const {pages} = series(doc, sample).result();
    assert.equal(pages.length, arts.length);
    assert.ok(pages.length >= 8 && pages.length <= 9);
    for (const [i, p] of pages.entries()) {
      assert.equal(text(p, 'brand'), 'MEIN LADEN');
      assert.equal(text(p, 'title'), arts[i].title);
      assert.equal(text(p, 'date'), arts[i].hint);
      assert.equal(id(p), arts[i].id);
      ids.add(id(p));
    }
  }
  assert.equal(ids.size, 100);
  assert.throws(() => illustrationExample(picture, 'unknown'));
});
