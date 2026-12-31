import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newDesign, templateById, resizeDesign} from '../../public/designer/templates.js';
import {templatePreferences, searchTemplates} from '../../public/designer/template-search.js';
import {applyMarket, weeklyPage, shopInfo} from '../../public/designer/market.js';
import {adjustProduct, readProduct} from '../../public/designer/offers.js';
import {pictureUrl} from '../../public/designer/render.js';
import {layoutSource, switchPage} from '../../public/designer/switch-layout.js';
import {defaultSize, designFormats} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';

const size = defaultSize('instagram');
const edition = searchTemplates({size, category: 'Edition'}, templatePreferences());
const specials = edition.filter(t => t.retail);
const find = (page, id) => page.layers.find(l => l.id === id);
const wide = designFormats.find(f => f.id === 'facebook-link');

test('Studio edition includes eight original downloadable assets and usable, editable fields', () => {
  const images = new Set();
  for (const item of edition) {
    const example = newDesign(item, size);
    for (const page of example.pages) {
      assert.ok(find(page, 'title')?.text);
      assert.ok(page.layers.filter(l => l.type === 'text' && !l.locked).length >= 4);
      for (const photo of page.layers.filter(l => l.type === 'photo')) {
        const url = pictureUrl(photo.source);
        const file = readFileSync(new URL('../../public/' + url, import.meta.url));
        assert.equal(file.subarray(8, 12).toString('ascii'), 'WEBP');
        images.add(photo.source);
      }
    }
    inspectDesign(example);
    assert.deepEqual(newDesign(item, size), example);
  }
  assert.ok(images.size >= 8);
  assert.equal(edition[0].id, 'edition-run');
  const shelf = searchTemplates({size, category: 'Angebote'}, templatePreferences());
  assert.ok(specials.length >= 4 && specials.every(t => shelf.includes(t)));
  assert.ok(
    searchTemplates({size, query: 'Chrom Konzert'}, templatePreferences()).includes(
      templateById('edition-bloom')
    )
  );
});
test('retail layouts keep price, floor price, changed photo and store branding across switches', () => {
  const profile = {
    brand: 'Am Dorfplatz',
    address: 'Am Markt 8',
    logo: 'media:store-logo',
    colors: ['#081334', '#bafa44']
  };
  for (const item of specials) {
    const doc = applyMarket(newDesign(item), profile);
    const p = doc.pages[0];
    assert.ok(weeklyPage(p));
    assert.equal(shopInfo(p).brand, profile.brand);
    assert.equal(find(p, 'logo').source, profile.logo);
    const paper = find(p, 'title-paper');
    if (paper) assert.equal(paper.color, profile.colors[0]);
    find(p, 'item0-photo').source = 'media:store-product';
    adjustProduct(p, 'item0', 'price', '1,50 €');
    adjustProduct(p, 'item0', 'old', '3,00 €');
    assert.equal(find(p, 'item0-saving').text, '−50 %');
    adjustProduct(p, 'item0', 'reference', '2,00 €');
    assert.equal(find(p, 'item0-saving').text, '−25 %');
    const source = layoutSource(doc, 0);
    for (const to of specials.filter(t => t !== item)) {
      const changed = switchPage(source, to.id).page;
      assert.deepEqual(readProduct(changed, 'item0'), readProduct(p, 'item0'));
      assert.equal(find(changed, 'logo').source, profile.logo);
      assert.equal(find(changed, 'item0-saving').text, '−25 %');
    }
    for (const to of designFormats) {
      const next = resizeDesign(doc, to);
      inspectDesign(next);
      assert.deepEqual(readProduct(next.pages[0], 'item0'), readProduct(p, 'item0'));
      assert.equal(find(next.pages[0], 'logo').source, profile.logo);
    }
  }
});
test('format changes use native art direction for untouched shots but preserve a custom crop and personal image', () => {
  const t = templateById('edition-run');
  const photo = d => find(d.pages[0], 'hero');
  const fresh = newDesign(t);
  const target = photo(newDesign(t, wide));
  assert.notEqual(photo(fresh).panY, target.panY);
  const adapted = resizeDesign(fresh, wide);
  assert.equal(photo(adapted).panY, target.panY);
  assert.deepEqual(
    find(adapted.pages[0], 'shadow').gradient,
    find(newDesign(t, wide).pages[0], 'shadow').gradient
  );
  const custom = newDesign(t);
  photo(custom).zoom = 1.5;
  assert.equal(photo(resizeDesign(custom, wide)).panY, photo(custom).panY);
  const privatePhoto = newDesign(t, size, {id: 'me'});
  assert.equal(photo(resizeDesign(privatePhoto, wide)).panY, photo(privatePhoto).panY);
});
