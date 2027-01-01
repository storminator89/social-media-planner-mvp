import {layoutSession, layoutSource, switchPage} from '../../public/designer/switch-layout.js';
import {setShopLogo} from '../../public/designer/market.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSize} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {newDesign, resizeDesign, templateById} from '../../public/designer/templates.js';
import {elementRecipes} from '../../public/designer/element-recipes.js';
import {searchTemplates, templatePreferences} from '../../public/designer/template-search.js';
import {topics} from '../../public/designer/topics.js';
import {vectorDocument} from '../../public/designer/vector-assembly.js';
import {adjustProduct, readProduct, saleInfo} from '../../public/designer/offers.js';
import {illustrations} from '../../public/designer/illustration-index.js';

const size = defaultSize('instagram');
const gallery = (topic = '', query = '') =>
  searchTemplates({category: 'Illustrationen', topic, query, size}, templatePreferences());

test('Each original illustration is an editable poster and an independent vector element', () => {
  const list = gallery();
  assert.equal(list.length, 200);
  const illustratedTopics = topics.filter(topic => illustrations.some(item => item.topic === topic.id));
  assert.equal(illustratedTopics.length, 24);
  for (const topic of illustratedTopics) {
    const count = gallery(topic.id).length;
    assert.ok(count === 8 || count === 9, topic.id);
  }
  assert.equal(illustrations.length, list.length);
  assert.equal(new Set(illustrations.map(m => m.id)).size, list.length);
  const drawings = new Set();
  const subjects = new Set();
  for (const art of illustrations) {
    const poster = templateById('motiv-' + art.id);
    const piece = elementRecipes.find(item => item.id === 'figure-' + art.id);
    assert.ok(list.includes(poster) && piece?.category === 'Illustrationen');
    assert.ok(topics.some(t => t.id === art.topic && t.designs.includes(poster.id)));
    assert.equal(piece.topic, art.topic);
    subjects.add(art.label);
    const layers = piece.create();
    assert.ok(layers.length >= 6);
    assert.deepEqual(
      layers.map(l => l.label),
      art.labels,
      art.id
    );
    assert.equal(new Set(art.labels).size, layers.length, art.id);
    assert.ok(layers.every(l => l.shape === 'vector' && !l.locked && !l.hidden && l.label.length > 0));
    const result = vectorDocument(layers);
    assert.ok(result.includes('<path') && !result.includes('<image'));
    drawings.add(result);
    const page = poster.create(size);
    const graphic = page.layers.filter(l => l.shape === 'vector');
    assert.equal(new Set(graphic.map(l => l.group)).size, 1);
    assert.equal(layers.length, graphic.length);
    assert.deepEqual(
      graphic.map(l => l.vector),
      layers.map(l => l.vector)
    );
    assert.ok(page.layers.some(l => l.id === 'title' && l.text && l.type === 'text'));
    layers[0].vector.paths[0].knots[0] = -42;
    assert.notEqual(graphic[0].vector.paths[0].knots[0], -42);
    assert.deepEqual(poster.create(size), page);
  }
  assert.equal(drawings.size, list.length);
  assert.equal(subjects.size, list.length);
});

test('Topic and motif filters intersect. A change to one vector survives resizing and does not change stock', () => {
  assert.equal(gallery('travel', 'Segelboot')[0].id, 'motiv-sailday');
  assert.equal(gallery('market', 'Segelboot').length, 0);
  assert.equal(gallery('sound', 'Plattenspieler')[0].id, 'motiv-mixplate');
  const original = newDesign(templateById('motiv-sailday'), size);
  const solar = original.pages[0].layers.find(l => l.label === 'Sonne');
  solar.color = '#0575ff';
  const wide = resizeDesign(original, defaultSize('linkedin'));
  inspectDesign(wide);
  assert.equal(wide.pages[0].layers.find(l => l.id === solar.id).color, solar.color);
  assert.notEqual(
    templateById('motiv-sailday')
      .create(size)
      .layers.find(l => l.id === solar.id).color,
    solar.color
  );
});
test('Illustrated deals recalculate unit prices without flattening the drawing', () => {
  const specials = gallery('market').filter(t => t.retail);
  assert.ok(specials.length >= 6);
  for (const item of specials) {
    const d = newDesign(item, size);
    const page = d.pages[0],
      art = page.layers.filter(l => l.shape === 'vector');
    const product = readProduct(page, 'item0');
    assert.equal(product.base, saleInfo(product).base || '');
    adjustProduct(page, 'item0', 'old', '4,00 €');
    adjustProduct(page, 'item0', 'price', '2,00 €');
    assert.match(page.layers.find(l => l.id === 'item0-saving').text, /50/);
    assert.deepEqual(
      page.layers.filter(l => l.shape === 'vector'),
      art
    );
    inspectDesign(d);
  }
});

test('Print layouts move edited artwork as one subject and never recreate deleted parts or copy example text', () => {
  const d = newDesign(templateById('motiv-sailday'), size);
  const page = d.pages[0];
  const sun = page.layers.find(l => l.label === 'Sonne');
  sun.color = '#266723';
  sun.vector.paths[0].knots[0] += 1;
  page.layers = page.layers.filter(l => !['Möwe links'].includes(l.label) && l.id !== 'sub');
  page.layers.find(l => l.id === 'title').text = 'Mein Segelkurs';
  const snapshot = structuredClone(d);
  const workspace = layoutSession(d, 0);
  assert.ok(workspace.active.choices.length >= 22);
  for (const choice of workspace.active.choices) {
    const next = workspace.render(choice.id, false, {}).data;
    assert.ok(templateById(next.pages[0].template));
    const formatted = resizeDesign(next, defaultSize('linkedin'));
    inspectDesign(formatted);
    const items = formatted.pages[0].layers;
    assert.equal(items.find(l => l.id === 'title').text, 'Mein Segelkurs');
    assert.ok(!items.some(l => l.id === 'sub' || l.label === 'Möwe links'));
    assert.equal(items.find(l => l.label === 'Sonne').color, sun.color);
    assert.deepEqual(items.find(l => l.label === 'Sonne').vector, sun.vector);
  }
  assert.deepEqual(d, snapshot);
  assert.equal(templateById('motiv-sailday-label'), undefined);
  assert.equal(templateById('motiv-studio-frame'), undefined);
  assert.equal(templateById('motiv-sailday-constructor'), undefined);
});

test('Moving an illustrated offer keeps its logo, text, reference price and hand-edited details', () => {
  const d = newDesign(templateById('motiv-greenshop'), size);
  const page = d.pages[0];
  adjustProduct(page, 'item0', 'price', '7,95 €');
  adjustProduct(page, 'item0', 'reference', '15,90 €');
  setShopLogo(page, size, 'art:berries');
  const art = page.layers.find(l => l.shape === 'vector');
  art.hidden = true;
  const source = layoutSource(d, 0);
  assert.equal(source.choices.length, 3);
  for (const option of source.choices) {
    const result = switchPage(source, option.id);
    const out = result.page;
    assert.equal(result.additional, 0);
    assert.equal(out.layers.find(l => l.id === 'logo').source, 'art:berries');
    assert.deepEqual(readProduct(out, 'item0'), readProduct(page, 'item0'));
    assert.equal(out.layers.find(l => l.id === art.id).hidden, true);
    inspectDesign(resizeDesign({...d, pages: [out]}, defaultSize('linkedin')));
  }
});
