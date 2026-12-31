import test from 'node:test';
import assert from 'node:assert/strict';
import {templates, newDesign, resizeDesign} from '../../public/designer/templates.js';
import {
  marketExamples,
  catalogPages,
  readProducts,
  readProduct,
  productSlots,
  displayPrice,
  saleInfo,
  adjustProduct,
  replaceProductPhoto
} from '../../public/designer/offers.js';
import {designFormats, formatFor, safeArea, canvasAllowed} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {PLATFORMS} from '../../modules/data/domain.mjs';

test('named size, intended placement and dimensions are explicit across all planner networks', () => {
  assert.equal(new Set(templates.map(t => t.id)).size, templates.length);
  assert.equal(new Set(designFormats.map(s => s.id)).size, designFormats.length);
  assert.ok(templates.length >= 50 && designFormats.length >= 70);
  for (const name of PLATFORMS.filter(p => p !== 'other'))
    assert.ok(designFormats.filter(f => f.platform === name).length >= 4);
  for (const size of designFormats) {
    assert.ok(canvasAllowed(size.width, size.height), size.id);
    assert.deepEqual(formatFor(size), size);
    const area = safeArea(size);
    assert.ok(area.x >= 0 && area.y >= 0 && area.x + area.w <= 1 && area.y + area.h <= 1);
  }
  for (const [w, h] of [
    [0, 0],
    [159, 160],
    [720.1, 1000],
    [6000, 2000],
    [3000, 350],
    [4096, 4096]
  ])
    assert.ok(!canvasAllowed(w, h));
});

test('every template renders as validated layers in every size. Edited content and deleted layers survive reflow', () => {
  for (const template of templates) {
    const original = newDesign(template);
    const headline = original.pages[0].layers.find(l => l.type === 'text');
    assert.ok(headline);
    headline.text = 'Eine längere Überschrift für den Markt';
    original.pages[0].layers = original.pages[0].layers.filter(l => l.id !== 'logo');
    const order = original.pages[0].layers.map(l => l.id);
    for (const size of [...designFormats, {id: 'custom', width: 991, height: 1501}]) {
      const design = newDesign(template, size);
      inspectDesign(design);
      const resized = resizeDesign(original, size);
      inspectDesign(resized);
      // Illustrated posters have format-specific decoration. Compare those
      // layers with a fresh target and still require the deletion to stick.
      const expected = template.id.startsWith('motiv-')
        ? design.pages[0].layers.filter(l => l.id !== 'logo').map(l => l.id)
        : order;
      assert.deepEqual(
        resized.pages[0].layers.map(l => l.id),
        expected,
        template.id + ' / ' + size.id
      );
      assert.equal(resized.pages[0].layers.find(l => l.id === headline.id).text, headline.text);
      for (const layer of design.pages[0].layers.filter(l => l.type === 'text' && l.text && !l.hidden)) {
        assert.ok(
          layer.x + layer.w > 0 && layer.y + layer.h > 0 && layer.x < size.width && layer.y < size.height,
          template.id + ' / ' + size.id + ' / ' + layer.id
        );
      }
    }
  }
});
test('catalog import handles tables, decimal comma, escaped quotes, copied prices and optional 30-day price', () => {
  const text =
    'Produkt;Preis;Einheit;Alter Preis;Grundpreis;Tiefstpreis\r\n"Saft ""Süd""";1,79;500 ml;2,29;3,58 €/l;2,19\r\nBrot;4;1 kg';
  const products = readProducts(text);
  assert.deepEqual(products[0], {
    name: 'Saft "Süd"',
    price: '1,79 €',
    old: '2,29 €',
    unit: '500 ml',
    base: '3,58 €/l',
    reference: '2,19 €'
  });
  assert.equal(products[1].price, '4,00 €');
  assert.equal(readProducts('Käse\t1,50\t250 g')[0].price, '1,50 €');
  assert.equal(readProducts('"Nüsse, gemischt","1,69",200 g')[0].price, '1,69 €');
  assert.equal(displayPrice('2 für 3 €'), '2 für 3 €');
  // 1,79 vs 2,19 · the explicit 30-day low takes precedence over 2,29
  assert.deepEqual(saleInfo(products[0]), {saving: 18, base: '3,58 €/l'});
  assert.equal(saleInfo({...products[0], reference: ''}).saving, 21);
  for (const bad of ['', 'Ohne Preis', 'Apfel;', '"Brot;1', ';1', '1;2;3;4;5;6;7', 'Brot;2\n'.repeat(41)])
    assert.throws(() => readProducts(bad));
});
test('bulk catalog creates only actual items, retains ownership references and supports 10 pages', () => {
  const doc = newDesign(templates[0]);
  const products = Array.from({length: 60}, (_, i) => ({
    ...marketExamples[i % 6],
    name: 'Artikel ' + i,
    reference: '1,00 €'
  }));
  doc.pages = catalogPages(doc.size, {style: 'markt', capacity: 6, products});
  inspectDesign(doc);
  assert.equal(doc.pages.length, 10);
  assert.equal(readProduct(doc.pages.at(-1), 'item5').reference, '1,00 €');
  doc.pages = catalogPages(doc.size, {style: 'ernte', capacity: 4, products: products.slice(0, 9)});
  assert.deepEqual(
    doc.pages.map(p => productSlots(p).length),
    [4, 4, 1]
  );
  assert.equal(readProduct(doc.pages[2], 'item0').name, 'Artikel 8');
  assert.ok(replaceProductPhoto(doc.pages[0], 'item0', 'media:owned'));
  const wide = resizeDesign(
    doc,
    designFormats.find(s => s.id === 'linkedin-landscape')
  );
  assert.deepEqual(inspectDesign(wide), ['owned']);
  assert.throws(() => catalogPages(doc.size, {style: 'markt', capacity: 4, products}));
});
test('no discount is inferred from a missing, invalid, lower or equal prior price', () => {
  const data = newDesign(templates.find(t => t.id === 'pick')),
    page = data.pages[0];
  const saving = () => page.layers.find(l => l.id === 'item0-saving');
  adjustProduct(page, 'item0', 'price', '1,50 €');
  adjustProduct(page, 'item0', 'old', '2,00 €');
  assert.equal(saving().text, '−25 %');
  assert.equal(saving().hidden, false);
  for (const prior of ['', '1,49 €', '1,50 €', 'ab 3,99 €']) {
    adjustProduct(page, 'item0', 'old', prior);
    assert.equal(saving().hidden, true);
  }
  assert.equal(readProduct(page, 'item0').reference, '');
  adjustProduct(page, 'item0', 'reference', '2,39 €');
  assert.equal(readProduct(page, 'item0').reference, '2,39 €');
  inspectDesign(data);
});
