import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSize, designFormats} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign, designArtwork} from '../../modules/workflows/design-model.mjs';
import {templates, newDesign, resizeDesign} from '../../public/designer/templates.js';
import {templatePreferences, searchTemplates} from '../../public/designer/template-search.js';
import {topics, topicById, pictureTopics} from '../../public/designer/topics.js';
import {pictureDesign} from '../../public/designer/topic-gallery.js';
import {saleInfo, readProduct} from '../../public/designer/offers.js';
const size = defaultSize('instagram');
const shelf = (topic, query = '') =>
  searchTemplates({size, category: 'Themen', topic, query}, templatePreferences());

test('The topic browser indexes the local gallery and artwork without duplicating assets', () => {
  assert.equal(topics.length, 24);
  assert.equal(new Set(topics.map(t => t.id)).size, topics.length);
  const ids = new Set(templates.map(t => t.id));
  const links = new Set();
  for (const t of topics) {
    assert.equal(topicById(t.id), t);
    assert.equal(new Set(t.designs).size, t.designs.length);
    assert.equal(new Set(t.pictures).size, t.pictures.length);
    assert.deepEqual(
      shelf(t.id).map(a => a.id),
      t.designs
    );
    for (const id of t.designs) {
      assert.ok(ids.has(id), id);
      links.add(id);
    }
    for (const id of t.pictures) assert.ok(Object.hasOwn(designArtwork, id), id);
  }
  assert.deepEqual(
    [...ids].filter(id => !links.has(id)),
    []
  );
  assert.ok(shelf('food', 'Ramen').some(t => t.id === 'thema-ramen'));
  assert.deepEqual(shelf('travel', 'Ramen'), []);
  assert.ok(shelf('market', 'Erdbeeren').some(t => t.id === 'thema-berry'));
});
test('Cutouts start as movable objects and scene files as full photos, with no arbitrary source access', () => {
  for (const id of Object.keys(designArtwork)) {
    assert.ok(pictureTopics(id).length > 0, id);
    const design = pictureDesign(id, size);
    inspectDesign(design);
    assert.equal(design.pages[0].layers[0].source, 'art:' + id);
  }
  assert.equal(pictureDesign('ramenrush', size).pages[0].layers[0].fit, 'contain');
  assert.equal(pictureDesign('campvista', size).pages[0].layers[0].fit, 'cover');
  for (const id of ['toString', '__proto__', 'https://invalid.example/'])
    assert.equal(pictureDesign(id, size), undefined);
});
test('Editorial photo stories and product posters preserve their layers in every size', () => {
  const list = shelf();
  assert.ok(list.length >= 16);
  assert.ok(list.filter(t => t.retail).length >= 6);
  for (const t of list) {
    const original = newDesign(t);
    const page = original.pages[0];
    const ids = p => p.layers.map(l => l.id);
    if (t.retail) {
      const product = readProduct(page, 'item0');
      assert.ok(product.name && product.old && product.price);
      assert.equal(saleInfo(product).base || '', product.base);
    }
    for (const s of designFormats) {
      const d = newDesign(t, s);
      inspectDesign(d);
      inspectDesign(resizeDesign(original, s));
      assert.deepEqual(ids(d.pages[0]), ids(page));
    }
  }
});
