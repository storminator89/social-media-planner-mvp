import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {aiMarks, aiPhotos, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {defaultSize, designFormats} from '../../modules/workflows/design-formats.mjs';
import {aiCarouselFamily, aiCarousels} from '../../public/designer/ai-carousels.js';
import {aiCategory} from '../../public/designer/ai-templates.js';
import {searchTemplates, templatePreferences} from '../../public/designer/template-search.js';
import {newDesign, resizeDesign, templateById, updatePageNumbers} from '../../public/designer/templates.js';

const size = defaultSize('instagram');
const layer = (page, id) => page.layers.find(item => item.id === id);

test('the AI shelf exposes six curated carousels with named sections and 30 local images', () => {
  const catalogue = (category, aiFamily) =>
    searchTemplates({size, category, query: '', aiFamily}, templatePreferences());
  assert.equal(aiCarousels.length, 6);
  assert.deepEqual(catalogue(aiCategory, aiCarouselFamily).map(item => item.id), aiCarousels.map(item => item.id));
  const images = new Set();
  for (const item of aiCarousels) {
    assert.ok(catalogue('Karussell').includes(item));
    assert.equal(item.slideLabels.length, 5);
    assert.equal(new Set(item.slideLabels).size, 5);
    const doc = newDesign(item, size);
    assert.equal(doc.pages.length, 5);
    for (const [i, page] of doc.pages.entries()) {
      assert.equal(templateById(page.template).name, item.name);
      const key = layer(page, 'hero').source.slice(4);
      assert.ok(Object.hasOwn(aiPhotos, key));
      assert.ok(existsSync(new URL('../../public/designer/assets/art/' + key + '.webp', import.meta.url)));
      assert.equal(layer(page, 'number').text, (i + 1) + ' / 5');
      assert.ok(page.layers.filter(layer => layer.id.startsWith('ai-logo') && layer.type === 'photo')
        .every(layer => Object.hasOwn(aiMarks, layer.source.slice(4)) && !layer.locked));
      images.add(key);
    }
    doc.pages = [doc.pages[3], doc.pages[0]];
    updatePageNumbers(doc.pages);
    assert.deepEqual(doc.pages.map(p => layer(p, 'number').text), ['1 / 2', '2 / 2']);
  }
  assert.equal(images.size, 30);
});

test('each slide preserves independent edits when resized in any Designer format', () => {
  for (const item of aiCarousels) {
    const doc = newDesign(item, size);
    doc.pages.forEach((page, i) => layer(page, 'title').text = 'Eigene Meldung ' + (i + 1));
    for (const format of designFormats) {
      const fresh = newDesign(item, format);
      const resized = resizeDesign(doc, format);
      assert.deepEqual(inspectDesign(fresh), []);
      assert.deepEqual(inspectDesign(resized), []);
      for (const [i, page] of resized.pages.entries()) {
        assert.equal(layer(page, 'title').text, 'Eigene Meldung ' + (i + 1));
        assert.equal(layer(page, 'hero').source, layer(fresh.pages[i], 'hero').source);
        for (const item of page.layers) {
          assert.ok(item.x >= -0.02 && item.y >= -0.02, page.template + ' ' + item.id);
          assert.ok(item.x + item.w <= format.width + 0.02, page.template + ' ' + item.id);
          assert.ok(item.y + item.h <= format.height + 0.02, page.template + ' ' + item.id);
        }
      }
    }
  }
});
