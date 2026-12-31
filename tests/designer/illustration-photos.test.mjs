import {guessBindings, imageDirectory, seriesFields} from '../../public/designer/series-fields.js';
import {seriesRenderer, seriesDocument} from '../../public/designer/series-merge.js';
import {readFileSync} from 'node:fs';
import {tableWithHeader} from '../../public/designer/sheet-table.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {photoFrames, inspectDesign, designLimits} from '../../modules/workflows/design-model.mjs';
import {templateById, newDesign, resizeDesign} from '../../public/designer/templates.js';
import {illustrations} from '../../public/designer/illustration-index.js';
import {printPhoto, printVariant, printChoices} from '../../public/designer/illustration-templates.js';
import {originalLink} from '../../public/designer/print-link.js';
import {layoutSession, canSwitchLayout} from '../../public/designer/switch-layout.js';
import {outerBounds, createLayer} from '../../public/designer/layers.js';
import {readProduct, replaceProductPhoto, setReference} from '../../public/designer/offers.js';
const fresh = id => newDesign(templateById('motiv-' + id));
const media = 'media:private_image_123';
const put = (doc, source = media, options = {}, all = false) =>
  layoutSession(doc, 0, true, source).render('subject-photo', all, options).data;
const restore = (doc, id) => layoutSession(doc, 0, true).render('subject-' + id, false).data;
const fields = p => p.layers.filter(l => l.shape !== 'vector' && l !== printPhoto(p));

test('every one of the 200 templates takes a real photo layer without putting private media in links or stock', () => {
  const frames = ['contain', ...Object.keys(photoFrames)];
  for (const [i, art] of illustrations.entries()) {
    const doc = fresh(art.id),
      page = doc.pages[0];
    const frame = frames[i % frames.length];
    const snapshot = structuredClone(doc);
    const chosen = put(doc, media, {frame});
    const result = chosen.pages[0],
      shot = printPhoto(result);
    assert.deepEqual(inspectDesign(chosen), [media.slice(6)]);
    assert.equal(shot.source, media);
    assert.equal(shot.frame, frame === 'contain' ? 'rect' : frame);
    assert.equal(shot.fit, frame === 'contain' ? 'contain' : 'cover');
    assert.deepEqual(fields(result), fields(page));
    assert.equal(result.template, page.template);
    assert.equal(
      originalLink(result, 'https://takt.example/draft?a=private'),
      'https://takt.example/#designer?motiv=' + art.id
    );
    assert.equal(printPhoto(templateById(result.template).create(doc.size)), undefined);
    assert.deepEqual(restore(chosen, art.id), doc, art.id);
    assert.deepEqual(doc, snapshot);
  }
});

test('photo frames leave lettering clear in each combination of 44 stock layouts and 77 named formats', () => {
  const choices = ['sailday', 'citrusbox'].flatMap(id => printChoices(printVariant('motiv-' + id), media));
  assert.equal(choices.length, 44);
  for (const choice of choices)
    for (const size of designFormats) {
      const p = choice.template.create(size),
        shot = printPhoto(p),
        a = outerBounds(shot);
      const label = choice.id + ' in ' + size.id;
      assert.ok(
        a.w > 0 &&
          a.h > 0 &&
          a.x >= 0 &&
          a.y >= 0 &&
          a.x + a.w <= size.width + 0.1 &&
          a.y + a.h <= size.height + 0.1,
        label
      );
      for (const l of p.layers) {
        if (l.type !== 'text' || ['race', 'note', 'saving'].includes(l.group)) continue;
        const b = outerBounds(l);
        assert.ok(
          a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h,
          label + ' ' + l.id
        );
      }
    }
});

test('an offer keeps its real product photo, reference price, crop and filter across layout and size changes', () => {
  const doc = fresh('citrusbox');
  setReference(doc.pages[0], 'item0', '4,50 €');
  const chosen = put(doc, media, {frame: 'arch'});
  const layer = printPhoto(chosen.pages[0]);
  Object.assign(layer, {zoom: 1.55, panX: 0.65, filter: 'warm'});
  const expected = readProduct(chosen.pages[0], 'item0');
  assert.equal(expected.source, media);
  assert.equal(expected.reference, '4,50 €');
  const session = layoutSession(chosen, 0);
  for (const choice of session.active.choices) {
    const next = session.render(choice.id, false).data;
    for (const size of designFormats) {
      const resized = resizeDesign(next, size);
      inspectDesign(resized);
      const page = resized.pages[0],
        shot = printPhoto(page);
      assert.deepEqual(readProduct(page, 'item0'), expected);
      assert.equal(shot.frame, 'arch');
      assert.equal(shot.filter, 'warm');
      assert.equal(shot.zoom, 1.55);
      assert.equal(shot.panX, 0.65);
      assert.equal(replaceProductPhoto(page, 'item0', 'art:orange'), true);
      assert.equal(shot.source, 'art:orange');
      assert.equal(shot.zoom, 1);
      assert.equal(shot.frame, 'arch');
    }
  }
});

test('only matching editable subjects change, including on mixed photo and illustration carousels', () => {
  const d = fresh('sailday');
  const existing = put(fresh('citrusbox'), 'art:orange');
  const locked = put(fresh('mountainhut'));
  printPhoto(locked.pages[0]).locked = true;
  const hidden = fresh('catvinyl');
  hidden.pages[0].layers.find(l => l.shape === 'vector').hidden = true;
  d.pages.push(existing.pages[0], locked.pages[0], hidden.pages[0], newDesign().pages[0]);
  const snapshot = structuredClone(d);
  const fn = layoutSession(d, 0, true, 'art:mango');
  assert.deepEqual(fn.matching('subject-photo'), [0, 1]);
  const {data} = fn.render('subject-photo', true, {frame: 'postage'});
  for (const p of data.pages.slice(0, 2)) {
    assert.equal(printPhoto(p).source, 'art:mango');
    assert.equal(printPhoto(p).frame, 'postage');
  }
  assert.deepEqual(data.pages.slice(2), d.pages.slice(2));
  assert.deepEqual(d, snapshot);
  assert.equal(canSwitchLayout(locked.pages[0]), false);
  assert.equal(layoutSession(locked, 0, true), undefined);
  assert.throws(() => put(d, 'https://not-an-asset.example'));
  assert.throws(() => put(d, media, {frame: 'constructor'}));
});

test('a photo near the layer limit remains replaceable without duplicating unrelated items', () => {
  const d = put(fresh('sailday'));
  const p = d.pages[0];
  while (p.layers.length < designLimits.layers)
    p.layers.push(createLayer('shape', {x: 1, y: 1, w: 55, h: 55}));
  inspectDesign(d);
  const session = layoutSession(d, 0, true, 'art:avocado');
  assert.equal(session.active.choices.length, 1);
  assert.throws(() => restore(d, 'sailday'));
  const changed = session.render('subject-photo', false).data;
  assert.equal(printPhoto(changed.pages[0]).source, 'art:avocado');
  assert.deepEqual(fields(changed.pages[0]), fields(p));
});
test('spreadsheet rows change product, price, short copy and the photo as one offer', () => {
  const doc = put(fresh('citrusbox'), 'art:orange', {frame: 'oval'});
  const page = doc.pages[0];
  const fields = seriesFields(page);
  const table = {
    headers: ['Artikel', 'Preis', 'Statt', 'Foto', 'Kurztext'],
    rows: [
      ['Hofapfel', '1,99 €', '2,49 €', 'apple', 'Direkt vom Hof'],
      ['Vollmilch', '1,59 €', '1,79 €', 'milk', '3,5 % Fett']
    ]
  };
  const links = guessBindings(fields, table.headers);
  const render = seriesRenderer({page, fields, table, links, images: imageDirectory(doc)});
  const pages = table.rows.map(([name, price, old, key, sub], i) => {
    const row = render(i);
    const product = readProduct(row, 'item0');
    assert.equal(product.name, name);
    assert.equal(product.price, price);
    assert.equal(product.old, old);
    assert.equal(row.layers.find(l => l.id === 'sub').text, sub);
    assert.equal(printPhoto(row).source, 'art:' + key);
    assert.equal(printPhoto(row).frame, 'oval');
    return row;
  });
  assert.equal(printPhoto(page).source, 'art:orange');
  inspectDesign({...doc, pages});
});
test('an explicit photo name wins over a prior product association and exact private filenames stay authoritative', () => {
  const doc = put(fresh('avocadopair'), 'art:orange');
  const page = doc.pages[0];
  const fields = seriesFields(page);
  function source(text, media = []) {
    const table = tableWithHeader(text);
    const images = imageDirectory(doc, media);
    const links = guessBindings(fields, table.headers);
    const render = seriesRenderer({page, fields, table, links, images});
    return printPhoto(render(0)).source;
  }
  assert.equal(source('Artikel\nAvocado'), 'art:orange');
  assert.equal(source('Foto\nAvocado'), 'art:avocado');
  assert.equal(source('Artikel;Foto\nAvocado;AVOCADO'), 'art:avocado');
  const own = [{id: 'my_avocado_01', name: 'Avocado'}];
  assert.equal(source('Foto\nAvocado', own), 'media:my_avocado_01');
  assert.throws(
    () => source('Foto\nAvocado', [...own, {id: 'my_avocado_02', name: 'AVOCADO'}]),
    /nicht eindeutig/
  );
  assert.equal(printPhoto(page).source, 'art:orange');
});

test('the market sample generates eight priced photo offers from all nineteen designs and both families of layouts', () => {
  const text = readFileSync(new URL('../../docs/vorlagen/Takt-Marktserie.csv', import.meta.url), 'utf8');
  const table = tableWithHeader(text);
  const photos = ['orange', 'apple', 'tomato', 'bread', 'milk', 'avocado', 'peppers', 'honey'];
  assert.equal(table.rows.length, photos.length);
  const retail = illustrations.filter(item => printVariant('motiv-' + item.id).retail);
  assert.equal(retail.length, 19);
  for (const item of retail) {
    const src = put(fresh(item.id), 'art:orange', {frame: 'contain'});
    const session = layoutSession(src, 0);
    for (const choice of session.active.choices) {
      const doc = session.render(choice.id, false).data;
      const page = doc.pages[0],
        fields = seriesFields(page),
        links = guessBindings(fields, table.headers);
      const render = seriesRenderer({page, fields, table, links, images: imageDirectory(doc)});
      const pages = table.rows.map((row, i) => {
        const result = render(i);
        const a = readProduct(result, 'item0');
        const text = id => result.layers.find(l => l.id === id).text;
        const [name, sub, unit, price, old, reference, , week, brand] = row;
        assert.deepEqual(
          [a.name, text('sub'), a.unit, a.price, a.old, a.reference, text('week'), text('brand')],
          [name, sub, unit, price, old, reference, week, brand]
        );
        assert.equal(a.source, 'art:' + photos[i]);
        return result;
      });
      assert.equal(seriesDocument(doc, pages).pages.length, 8);
      assert.equal(printPhoto(page).source, 'art:orange');
    }
  }
});
