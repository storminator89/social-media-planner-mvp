import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {defaultSize, designFormats, safeArea} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {seasons} from '../../public/designer/seasons.js';
import {storySize, seasonPicker} from '../../public/designer/season-picker.js';
import {newDesign, resizeDesign, templateById, templates} from '../../public/designer/templates.js';
import {searchTemplates, templatePreferences} from '../../public/designer/template-search.js';
import {applyMarket, shopInfo, storeColors} from '../../public/designer/market.js';
import {
  adjustProduct,
  catalogPages,
  productSlots,
  readProduct,
  readProducts,
  saleInfo,
  updateField,
  replaceProductPhoto
} from '../../public/designer/offers.js';
import {matchProducts} from '../../public/designer/product-list.js';
import {promotionSet} from '../../public/designer/season-campaign.js';
import {seasonStock} from '../../public/designer/season-stock.js';
import {sampleList} from '../../public/designer/catalog.js';
import {pictureUrl} from '../../public/designer/render.js';
const size = defaultSize();
const prefs = templatePreferences('');
const browse = (season = '', query = '') => searchTemplates({size, category: 'Saison', season, query}, prefs);
const field = (p, name) => p.layers.find(l => l.id === name);

test('all template unit prices follow price changes, including descriptive units, without guessing multipacks', () => {
  let checked = 0;
  for (const t of templates) {
    for (const p of newDesign(t).pages) {
      for (const id of productSlots(p)) {
        const prior = readProduct(p, id);
        if (!prior.base) continue;
        checked++;
        assert.equal(saleInfo(prior).base, prior.base, t.id + ' ' + prior.unit);
        adjustProduct(p, id, 'price', '1,00 €');
        assert.equal(readProduct(p, id).base, saleInfo({...prior, price: '1,00 €'}).base);
        adjustProduct(p, id, 'base', 'eigener Hinweis');
        adjustProduct(p, id, 'price', '1,09 €');
        assert.equal(readProduct(p, id).base, 'eigener Hinweis');
      }
    }
  }
  assert.ok(checked > 20);
  for (const [unit, expected] of [
    ['250 g Schale', '4,00 €/kg'],
    ['250-g-Beutel', '4,00 €/kg'],
    ['0,5 l-Flasche', '2,00 €/l'],
    ['500 g mit Marzipan', '2,00 €/kg'],
    ['Vollmilch · 150 g', '6,67 €/kg'],
    ['2 kg · aus der Region', '0,50 €/kg'],
    ['GESICHTSÖL / 30 ML', '33,33 €/l']
  ]) {
    assert.equal(saleInfo({unit, price: '1'}).base, expected);
  }
  for (const unit of [
    '2 × 500 g Schale',
    'ab 2 kg Netz',
    '500 g Packung mit 150 g extra',
    '2 × 500 g',
    '1,5 – 2 l',
    '500 g mit 20 g extra',
    '300 g / 150 g',
    '2 Stück · 200 g',
    'ab · 100 g',
    'ca. 1 kg',
    '500 g · je 1 Packung',
    '250 g / kg'
  ]) {
    assert.equal(saleInfo({unit, price: '1,04'}).base, undefined, unit);
  }
});

test('example price lists reflect the chosen seasonal theme and import with prices and photos intact', () => {
  for (const t of seasons) {
    const data = newDesign(templateById('offers-' + t.id + '-4'), size);
    const [page] = data.pages;
    const expected = productSlots(page).map(id => readProduct(page, id));
    const actual = matchProducts({pages: []}, readProducts(sampleList(t.id, size)));
    assert.deepEqual(actual, expected);
  }
});

test('the gallery and insert filter expose the same themed assets, text search and five editable page types', () => {
  assert.deepEqual(
    seasons.map(s => s.name),
    [
      'Black Friday',
      'Silvester',
      'Valentinstag',
      'Muttertag',
      'Vatertag',
      'Schulanfang',
      'Grillsaison',
      'Oktoberfest',
      'Weihnachten',
      'Ostern',
      'Karneval',
      'Halloween',
      'Sommer',
      'Frühling',
      'Herbst'
    ]
  );
  assert.equal(browse().length, 75);
  for (const [phrase, id] of [
    ['Black Week', 'blackfriday'],
    ['Cyber Monday', 'blackfriday'],
    ['Jahreswechsel', 'newyear'],
    ['Valentinstag', 'valentine'],
    ['Muttertag', 'mothersday'],
    ['Herrentag', 'fathersday'],
    ['Back to School', 'school'],
    ['Einschulung', 'school'],
    ['BBQ', 'grill'],
    ['Wiesn', 'oktoberfest']
  ]) {
    const matches = browse('', phrase);
    // Other collections can also contain relevant material (e.g. spring flowers for Mother's Day).
    assert.deepEqual(
      matches.filter(t => t.season === id).map(t => t.id),
      browse(id).map(t => t.id),
      phrase
    );
  }
  assert.equal(browse('unknown').length, 0);
  assert.equal(browse('', 'Fasching').length, 5);
  assert.equal(browse('spring', 'fruehling tulpen').length, 4);
  assert.equal(browse('autumn', 'Haferflocken')[0].id, 'autumn-series');
  assert.equal(browse('summer', 'Haferflocken').length, 0);
  const pictures = new Set();
  for (const t of seasons) {
    const choices = browse(t.id);
    assert.deepEqual(
      choices.map(c => c.kind),
      ['Angebot', 'Prospekt', 'Plakat', 'Story', 'Karussell']
    );
    assert.ok(seasonPicker(t.id).includes('data-value="' + t.id + '"'));
    const pages = choices.flatMap(c => newDesign(c).pages);
    assert.equal(pages.length, 8);
    for (const page of pages) {
      assert.ok(templateById(page.template));
      assert.ok(field(page, 'title'));
      assert.ok(page.layers.some(l => l.type === 'photo'));
      for (const img of page.layers.filter(l => l.type === 'photo')) {
        assert.match(img.source, /^art:/);
        const path = pictureUrl(img.source);
        assert.ok(existsSync(new URL('../../public/' + path, import.meta.url)), path);
        pictures.add(path);
      }
    }
  }
  assert.ok(pictures.size >= 76);
});
test('story shortcut keeps the current network and content fits the safe text area for tall formats', () => {
  for (const p of ['instagram', 'facebook']) {
    const story = storySize(defaultSize(p));
    assert.deepEqual(story, {id: p + '-story', width: 1080, height: 1920});
    assert.equal(storySize(story), undefined);
  }
  assert.equal(storySize(defaultSize('linkedin')), undefined);
  assert.equal(storySize({id: 'custom', width: 810, height: 1280}), undefined);
  for (const size of designFormats.filter(
    s => s.height > s.width * 1.48 && (['story', 'cover'].includes(s.usage) || s.platform === 'tiktok')
  )) {
    const safe = safeArea(size);
    for (const template of browse()) {
      for (const page of newDesign(template, size).pages) {
        for (const l of page.layers.filter(l => l.type === 'text' && l.text)) {
          const id = page.template + '/' + l.id + '/' + size.id;
          assert.ok(l.x >= safe.x * size.width - 1 && l.x + l.w <= (safe.x + safe.w) * size.width + 1, id);
          assert.ok(l.y >= safe.y * size.height - 1 && l.y + l.h <= (safe.y + safe.h) * size.height + 1, id);
        }
      }
    }
  }
});
test('seasonal discounts, shop identity, price contrast and owned images survive edits and format changes', () => {
  const profile = {
    brand: 'Mein Markt',
    address: 'Am Markt 5',
    logo: 'media:logo',
    colors: ['#ffffff', '#151617']
  };
  for (const theme of seasons) {
    const data = applyMarket(newDesign(templateById(theme.id + '-offer')), profile);
    const page = data.pages[0];
    assert.equal(shopInfo(page).brand, profile.brand);
    assert.deepEqual(shopInfo(page).colors, profile.colors);
    assert.equal(field(page, 'item0-price').color, '#000000');
    assert.equal(field(page, 'item0-saving').color, '#ffffff');
    assert.equal(field(page, 'item0-seal').color, '#151617');
    storeColors(page, ['#000000', '#ffeedc']);
    assert.equal(field(page, 'item0-price').color, '#ffffff');
    assert.equal(field(page, 'item0-saving').color, '#000000');
    assert.ok(replaceProductPhoto(page, 'item0', 'media:fresh'));
    for (const [fieldName, value] of [
      ['old', '10,00 €'],
      ['price', '6,00 €'],
      ['reference', '8,00 €']
    ])
      adjustProduct(page, 'item0', fieldName, value);
    assert.equal(field(page, 'item0-saving').text, '−25 %');
    const changed = resizeDesign(data, storySize(size));
    const [post] = changed.pages;
    assert.equal(field(post, 'item0-saving').text, '−25 %');
    assert.equal(field(post, 'item0-photo').source, 'media:fresh');
    assert.equal(shopInfo(post).logo, profile.logo);
    assert.deepEqual(new Set(inspectDesign(changed)), new Set(['logo', 'fresh']));
    adjustProduct(post, 'item0', 'price', '11,00 €');
    assert.ok(field(post, 'item0-seal').hidden);
    assert.ok(field(post, 'item0-old').hidden);
  }
});

test('each flyer becomes individual, independent promotional slides using the actual shop, product and valid reference', () => {
  for (const theme of seasons) {
    const data = applyMarket(newDesign(templateById('offers-' + theme.id + '-4')), {
      brand: 'Wochenmarkt',
      address: 'Unter den Linden 11',
      logo: 'media:logo',
      matte: 'light',
      colors: ['#ffffff', '#151617']
    });
    const [page] = data.pages;
    updateField(page, 'title', 'Diese Woche im Angebot');
    updateField(page, 'week', '5.10. – 10.10.');
    adjustProduct(page, 'item2', 'name', 'Aus dem Garten');
    adjustProduct(page, 'item2', 'old', '10,00 €');
    adjustProduct(page, 'item2', 'price', '6,00 €');
    adjustProduct(page, 'item2', 'reference', '8,00 €');
    replaceProductPhoto(page, 'item2', 'media:custom');
    const before = structuredClone(page);
    const set = promotionSet(page, data.size);
    assert.deepEqual(new Set(inspectDesign(set)), new Set(['logo', 'custom']));
    assert.equal(set.pages.length, 4);
    for (const [i, p] of set.pages.entries()) {
      assert.equal(p.template, theme.id + '-offer');
      assert.deepEqual(shopInfo(p), shopInfo(page));
      assert.equal(field(p, 'logo').matte, 'light');
      assert.deepEqual(readProduct(p, 'item0'), readProduct(page, 'item' + i));
      assert.equal(field(p, 'item0-price').color, '#000000');
    }
    assert.equal(field(set.pages[2], 'item0-saving').text, '−25 %');
    assert.equal(
      field(set.pages[2], 'item0-photo').shadowOpacity,
      field(set.pages[0], 'item0-photo').shadowOpacity
    );
    const story = resizeDesign(set, storySize(size));
    inspectDesign(story);
    assert.equal(field(story.pages[2], 'item0-photo').source, 'media:custom');
    adjustProduct(set.pages[0], 'item0', 'price', '0,99 €');
    assert.deepEqual(page, before);
  }
  assert.throws(
    () => promotionSet(newDesign(templateById('summer-event')).pages[0], size),
    /Saisonangeboten/
  );
});

test('each seasonal catalogue can hold sixty offers with real price references and abbreviated final pages', () => {
  const products = Array.from({length: 60}, (_, i) => ({
    ...seasonStock[i % seasonStock.length],
    reference: '4,00 €'
  }));
  for (const {id: style} of seasons) {
    for (const capacity of [1, 2, 3, 4, 5, 6]) {
      const pages = catalogPages(size, {capacity, style, products: products.slice(0, capacity * 2 + 1)});
      assert.deepEqual(
        pages.map(page => productSlots(page).length),
        [capacity, capacity, 1]
      );
      const data = {schema: 1, name: 'Woche', pages, size};
      inspectDesign(data);
      inspectDesign(resizeDesign(data, storySize(size)));
      assert.equal(promotionSet(pages[1], size).pages.length, capacity);
      assert.equal(promotionSet(pages[2], size).pages.length, 1);
    }
    const pages = catalogPages(size, {capacity: 6, style, products});
    assert.equal(pages.length, 10);
    inspectDesign({schema: 1, name: 'Voller Prospekt', pages, size});
    assert.equal(readProduct(pages[9], 'item5').reference, '4,00 €');
  }
});

test('exact product photos prefer existing uploads and never inject examples into blank flyer frames', () => {
  const data = newDesign(templateById('offers-christmas-4'));
  const products = [
    {name: 'Zimtsterne'},
    {name: 'Lebkuchen'},
    {name: ' Schokoeier '},
    {name: 'Bio Schokoeier'}
  ];
  const recent = [
    {name: 'Zimtsterne', mediaId: 'recent'},
    {name: 'Lebkuchen', mediaId: 'other'}
  ];
  replaceProductPhoto(data.pages[0], 'item2', 'media:fresh');
  assert.deepEqual(
    matchProducts(data, products, recent).map(p => p.source),
    ['media:recent', 'media:fresh', 'art:chocoeggs', undefined]
  );
  const pages = catalogPages(size, {
    style: 'christmas',
    capacity: 4,
    products: matchProducts(data, products, [], false)
  });
  const slides = promotionSet(pages[0], size);
  assert.ok(slides.pages.every(p => field(p, 'item0-photo').type === 'shape'));
  inspectDesign(slides);
});

test('changing formats keeps the discount anchored to the hero image on narrow and wide banners', () => {
  const rect = l => [l.x, l.y, l.w, l.h];
  for (const {id} of seasons) {
    const item = templateById('offers-' + id + '-4');
    const original = newDesign(item);
    for (const format of designFormats.filter(f => f.width > f.height * 2)) {
      const banner = resizeDesign(original, format);
      const back = resizeDesign(banner, original.size);
      const direct = newDesign(item, format);
      for (const [result, reference] of [
        [banner, direct],
        [back, original]
      ]) {
        inspectDesign(result);
        for (const key of ['item0-glow', 'item0-seal', 'item0-saving']) {
          const a = rect(field(result.pages[0], key));
          const b = rect(field(reference.pages[0], key));
          assert.ok(
            a.every((value, i) => Math.abs(value - b[i]) < 0.2),
            id + '/' + format.id + '/' + key
          );
        }
      }
    }
  }
});
