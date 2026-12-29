import test from 'node:test';
import assert from 'node:assert/strict';
import {templateFields, asMaster, masterCopy} from '../../public/designer/masters.js';
import {templates, templateById, newDesign} from '../../public/designer/templates.js';
import {imageDirectory} from '../../public/designer/series-fields.js';
import {readProduct} from '../../public/designer/offers.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats, designSize} from '../../modules/workflows/design-formats.mjs';

const doc = id => newDesign(templateById(id));
const layer = (page, id) => page.layers.find(l => l.id === id);
const select = (data, ids) =>
  asMaster(
    data,
    data.name,
    templateFields(data).map(f => ({...f, selected: ids.includes(f.id)}))
  );
const edit = (data, replacements) =>
  new Map(
    templateFields(data)
      .filter(f => f.selected)
      .flatMap((f, i) => (Object.hasOwn(replacements, f.id) ? [[i, replacements[f.id]]] : []))
  );

test('every template can be saved as an independent master and reused losslessly', () => {
  for (const item of templates) {
    const source = newDesign(item);
    const original = structuredClone(source);
    const choices = templateFields(source);
    for (const field of choices.slice(0, 64)) field.selected = true;
    const master = asMaster(source, source.name, choices);
    const copy = masterCopy(master);
    assert.deepEqual(copy, source, item.id);
    copy.pages[0].layers.splice(0, 1);
    assert.deepEqual(master.pages, original.pages);
    assert.deepEqual(source, original);
    assert.deepEqual(asMaster(master, master.name, templateFields(master)), master);
  }
});
test('one shared header fills every slide, even if a subset is opened and resized to a Story', () => {
  const source = doc('weekend');
  const master = select(source, ['brand']);
  assert.equal(master.prompts.length, 1);
  assert.equal(master.prompts[0].targets.length, 4);
  const size = designSize(designFormats.find(s => s.id === 'instagram-story'));
  const values = new Map([[0, 'Im Süden']]);
  const filled = masterCopy(master, {name: 'Am Strand', size, values, selection: new Set([1, 3])});
  assert.equal(filled.name, 'Am Strand');
  assert.equal(filled.pages.length, 2);
  for (const [i, page] of filled.pages.entries()) {
    assert.equal(layer(page, 'brand').text, 'Im Süden');
    assert.equal(layer(page, 'folio').text, '0' + (i + 1) + '  /  02');
  }
  assert.deepEqual(filled.size, size);
  assert.deepEqual(inspectDesign(filled), []);
  assert.deepEqual(source.pages, master.pages);
  assert.throws(() => masterCopy(master, {selection: new Set()}), /Seite/);
});
test('matching product prices are separate inputs, recurring date fields stay linked across pages', () => {
  const source = doc('pick');
  source.pages.push(structuredClone(source.pages[0]));
  const master = select(source, ['week', 'item0-price']);
  assert.deepEqual(
    master.prompts.map(p => p.targets.length),
    [2, 1, 1]
  );
  const filled = masterCopy(master, {
    values: new Map([
      [0, '24.12.'],
      [1, '1,59']
    ])
  });
  assert.ok(filled.pages.every(page => layer(page, 'week').text === '24.12.'));
  assert.equal(readProduct(filled.pages[0], 'item0').price, '1,59 €');
  assert.equal(readProduct(filled.pages[0], 'item0').base, '6,36 €/kg');
  assert.equal(readProduct(filled.pages[1], 'item0').price, '2,49 €');
});
test('master copies use the same validated, recalculated prices and image choices as bulk creation', () => {
  const master = select(doc('blackfriday-offer'), [
    'item0-photo',
    'item0-name',
    'item0-unit',
    'item0-price',
    'item0-old'
  ]);
  const images = imageDirectory(master);
  const values = edit(master, {
    'item0-photo': 'art:earbuds',
    'item0-name': 'In-Ears',
    'item0-unit': 'Mit Ladebox',
    'item0-price': '44,90',
    'item0-old': '69,90'
  });
  const page = masterCopy(master, {values, images}).pages[0];
  assert.equal(layer(page, 'item0-saving').text, '−35 %');
  assert.equal(layer(page, 'item0-photo').source, 'art:earbuds');
  assert.equal(readProduct(page, 'item0').unit, 'Mit Ladebox');
  assert.equal(readProduct(page, 'item0').price, '44,90 €');
  assert.throws(
    () => masterCopy(master, {images, values: edit(master, {'item0-photo': 'media:unknown'})}),
    /Foto/
  );
  assert.throws(() => masterCopy(master, {images, values: edit(master, {'item0-price': '1,997'})}), /Preis/);
  assert.equal(readProduct(master.pages[0], 'item0').price, '89,00 €');
});
test('quick fields cannot address hidden, locked, unrelated, invalid or duplicate layers', () => {
  const original = doc('weekend');
  const master = select(original, ['brand']);
  for (const makeInvalid of [
    d => delete d.prompts,
    d => delete d.kind,
    d => (d.prompts[0].label = '  '),
    d => (d.prompts[0].label = 'x'.repeat(61)),
    d => d.prompts[0].targets.push([0, 'brand']),
    d => d.prompts[0].targets.push([1, 'image']),
    d => d.prompts[0].targets.push([0, '__proto__']),
    d => d.prompts[0].targets.push([1.5, 'brand']),
    d => (layer(d.pages[1], 'brand').locked = true),
    d => (layer(d.pages[1], 'brand').hidden = true),
    d => (layer(d.pages[1], 'brand').opacity = 0),
    d => (layer(d.pages[1], 'brand').text = 'Abweichend'),
    d => d.prompts.push({...d.prompts[0]}),
    d => (d.prompts[0].extra = 1),
    d => (d.kind = 'element')
  ]) {
    const data = structuredClone(master);
    makeInvalid(data);
    assert.throws(() => inspectDesign(data), TypeError);
  }
  layer(original.pages[0], 'brand').locked = true;
  assert.equal(templateFields(original).find(f => f.id === 'brand').targets.length, 3);
});
