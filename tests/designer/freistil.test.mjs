import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultSize, designFormats} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign, designArtwork} from '../../modules/workflows/design-model.mjs';
import {newDesign, templateById, resizeDesign, updatePageNumbers} from '../../public/designer/templates.js';
import {templatePreferences, searchTemplates} from '../../public/designer/template-search.js';
import {elementRecipes} from '../../public/designer/element-recipes.js';
import {pictureUrl} from '../../public/designer/render.js';
import {allProducts, buildFlyer} from '../../public/designer/market.js';
import {adjustProduct, readProduct} from '../../public/designer/offers.js';
const size = defaultSize('instagram');
const shelf = category => searchTemplates({size, category}, templatePreferences());
const free = shelf('Freistil');
const layer = (page, id) => page.layers.find(l => l.id === id);
test('The default gallery features editable art and reuses the same work in the element shelf', () => {
  const images = new Set();
  assert.ok(free.length >= 12);
  const all = shelf('Alle'),
    deals = shelf('Angebote'),
    slides = shelf('Karussell');
  assert.ok(all.slice(0, 12).some(t => free.includes(t)));
  assert.ok(free.filter(t => t.slides).length >= 2);
  for (const item of free) {
    assert.ok(all.includes(item));
    if (item.retail) assert.ok(deals.includes(item));
    if (item.slides) assert.ok(slides.includes(item));
    for (const page of newDesign(item).pages) {
      assert.ok(layer(page, 'title')?.text.trim());
      assert.ok(page.layers.filter(l => l.type === 'text' && !l.locked).length >= 4);
      for (const photo of page.layers.filter(l => l.type === 'photo')) {
        const source = photo.source;
        assert.ok(Object.hasOwn(designArtwork, source.slice(4)));
        const file = readFileSync(new URL('../../public/' + pictureUrl(source), import.meta.url));
        assert.equal(file.subarray(8, 12).toString('ascii'), 'WEBP');
        images.add(source);
      }
    }
  }
  const pieces = elementRecipes.filter(r => r.category === 'Freistil');
  assert.ok(pieces.length >= 12);
  for (const recipe of pieces) {
    const parts = recipe.create();
    assert.ok(parts.some(l => l.type === 'photo'));
    assert.ok(parts.some(l => l.type === 'text' && !l.locked));
  }
  for (const source of [
    'palmdog',
    'citronpool',
    'popflower',
    'tapespin',
    'poppyhead',
    'nightcorn',
    'jumpzine',
    'tomatoprint'
  ]) {
    assert.ok(images.has('art:' + source));
    assert.ok(pieces.some(r => r.create().some(l => l.source === 'art:' + source)));
  }
});
test('Freistil posters and all slides can be created or resized to every placement', () => {
  for (const t of free) {
    const original = newDesign(t, size);
    for (const format of designFormats) {
      const expected = newDesign(t, format);
      inspectDesign(expected);
      const resized = resizeDesign(original, format);
      inspectDesign(resized);
      assert.deepEqual(
        resized.pages.map(p => p.layers.map(l => l.id)),
        expected.pages.map(p => p.layers.map(l => l.id))
      );
    }
    assert.deepEqual(newDesign(t, size), original);
  }
});
test('The menu keeps its individual products, photos, unit prices and page order during changes', () => {
  const menu = newDesign(templateById('freistil-eis'));
  assert.equal(menu.pages.length, 4);
  const p = menu.pages[1];
  adjustProduct(p, 'item0', 'price', '1,50 €');
  assert.equal(readProduct(p, 'item0').base, '5,00 €/l');
  layer(p, 'item0-photo').source = 'media:special';
  const edited = allProducts(menu);
  edited[0] = {...edited[0], name: 'Himbeertraum'};
  const changed = buildFlyer(menu, 2, {style: 'original', capacity: 1}, edited);
  assert.deepEqual(inspectDesign(changed), ['special']);
  assert.deepEqual(allProducts(changed), edited);
  assert.deepEqual(
    changed.pages.map(p => p.template),
    menu.pages.map(p => p.template)
  );
  changed.pages.reverse();
  updatePageNumbers(changed.pages);
  assert.equal(layer(changed.pages[0], 'number').text, '1 / 4');
  assert.equal(layer(changed.pages[3], 'number').text, '4 / 4');
});
