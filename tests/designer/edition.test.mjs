import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newDesign, templateById, resizeDesign, updatePageNumbers} from '../../public/designer/templates.js';
import {templatePreferences, searchTemplates} from '../../public/designer/template-search.js';
import {
  applyMarket,
  weeklyPage,
  shopInfo,
  buildFlyer,
  allProducts,
  copyWeek
} from '../../public/designer/market.js';
import {adjustProduct, readProduct} from '../../public/designer/offers.js';
import {pictureUrl} from '../../public/designer/render.js';
import {layoutSource, switchPage} from '../../public/designer/switch-layout.js';
import {defaultSize, designFormats} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';

const size = defaultSize('instagram');
const edition = searchTemplates({size, category: 'Edition'}, templatePreferences());
const specials = edition.filter(t => t.retail && !t.slides);
const find = (page, id) => page.layers.find(l => l.id === id);
const wide = designFormats.find(f => f.id === 'facebook-link');

test('Studio edition includes twelve original campaign images and usable, editable fields', () => {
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
  assert.ok(images.size >= 12);
  assert.equal(edition[0].id, 'edition-run');
  const shelf = searchTemplates({size, category: 'Angebote'}, templatePreferences());
  assert.ok(specials.length >= 7 && specials.every(t => shelf.includes(t)));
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
test('Edition series are selectable in the carousel shelf and reflow all slides at all 77 sizes', () => {
  const shelves = searchTemplates({size, category: 'Karussell'}, templatePreferences());
  const sets = edition.filter(t => t.slides);
  assert.ok(sets.length >= 4);
  for (const t of sets) {
    assert.ok(shelves.includes(t));
    const example = newDesign(t);
    for (const s of designFormats) {
      inspectDesign(newDesign(t, s));
      const resized = resizeDesign(example, s);
      inspectDesign(resized);
      assert.deepEqual(
        resized.pages.map(p => p.template),
        example.pages.map(p => p.template)
      );
    }
    example.pages.splice(0, 1);
    updatePageNumbers(example.pages);
    assert.equal(
      find(example.pages[0], t.retail ? 'number' : 'folio').text,
      t.retail ? '1 / ' + example.pages.length : '01  /  0' + example.pages.length
    );
  }
});
test('editing a grocery or menu table keeps personal layout and photo per slide with weekly rollover', () => {
  for (const id of ['edition-week', 'edition-deli']) {
    const t = templateById(id);
    const doc = newDesign(t);
    const second = doc.pages[1];
    const photo = find(second, 'item0-photo');
    Object.assign(photo, {source: 'media:orchard', zoom: 1.55, panY: 0.22});
    find(second, 'item0-name').angle = -4;
    second.alt = 'Alte Preise';
    const list = allProducts(doc);
    list[1] = {...list[1], old: '3,90 €', price: '1,95 €'};
    const settings = {style: 'original', capacity: 1};
    const flyer = buildFlyer(doc, 0, settings, list);
    inspectDesign(flyer);
    assert.deepEqual(
      flyer.pages.map(p => p.background),
      doc.pages.map(p => p.background)
    );
    assert.deepEqual(allProducts(flyer), list);
    assert.deepEqual(find(flyer.pages[1], 'item0-photo'), photo);
    assert.equal(find(flyer.pages[1], 'item0-name').angle, -4);
    assert.equal(find(flyer.pages[1], 'item0-saving').text, '−50 %');
    assert.equal(flyer.pages[1].alt, '');
    assert.equal(second.alt, 'Alte Preise');
    const week = copyWeek(flyer);
    assert.notEqual(shopInfo(week.pages[0]).range, shopInfo(flyer.pages[0]).range);
    assert.ok(week.pages.every(p => shopInfo(p).range === shopInfo(week.pages[0]).range));
    assert.deepEqual(allProducts(week), list);
    const reduced = buildFlyer(doc, 1, settings, list.slice(0, 2));
    assert.deepEqual(
      reduced.pages.map(p => find(p, 'number').text),
      ['1 / 2', '2 / 2']
    );
    const extra = buildFlyer(doc, 1, settings, [...list, {name: 'Weinbergpfirsich rot', price: '2,19 €'}]);
    assert.equal(find(extra.pages.at(-1), 'item0-photo').source, undefined);
    assert.equal(find(extra.pages.at(-1), 'number').text, extra.pages.length + ' / ' + extra.pages.length);
    inspectDesign(extra);
  }
});
