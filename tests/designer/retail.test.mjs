import test from 'node:test';
import {readFileSync} from 'node:fs';
import {editorState} from '../../public/designer/state.js';
import assert from 'node:assert/strict';
import {newDesign, templateById, resizeDesign} from '../../public/designer/templates.js';
import {
  allProducts,
  applyMarket,
  buildFlyer,
  copyWeek,
  laterWeek,
  shopInfo,
  suggestedAlt,
  suggestedCaption,
  storeColors
} from '../../public/designer/market.js';
import {
  adjustProduct,
  marketExamples,
  readProduct,
  readProducts,
  replaceProductPhoto,
  saleInfo
} from '../../public/designer/offers.js';
import {matchProducts, assignFiles} from '../../public/designer/product-list.js';
import {inspectDesign, marketArtwork} from '../../modules/workflows/design-model.mjs';
import {designFormats, safeArea} from '../../modules/workflows/design-formats.mjs';
import {pictureUrl, sourceBox} from '../../public/designer/render.js';
import {contrastInk} from '../../public/brand-style.js';
import {marketFonts, setMarketFonts} from '../../public/designer/market.js';
import {logoColors} from '../../public/designer/palette.js';

const make = (id = 'pick') => newDesign(templateById(id));
const layer = (page, id) => page.layers.find(l => l.id === id);
test('example sheet reflows into two story pages with price references and counters inside the overlay guides', () => {
  const csv = readFileSync(new URL('../../docs/vorlagen/Takt-Wochenangebote.csv', import.meta.url), 'utf8');
  const rows = readProducts(csv, 4);
  assert.equal(rows.length, 8);
  const data = buildFlyer(make('offers-ernte-4'), 0, {style: 'ernte', capacity: 4}, rows);
  assert.equal(data.pages.length, 2);
  assert.equal(
    data.pages.flatMap(p => p.layers).filter(l => l.type === 'photo' && l.source?.startsWith('art:')).length,
    8
  );
  const story = designFormats.find(s => s.id === 'instagram-story'),
    safe = safeArea(story);
  const output = resizeDesign(data, story);
  inspectDesign(output);
  for (const p of output.pages) {
    for (const id of ['number', 'address', 'item0-reference', 'item3-reference', 'week', 'item0-price']) {
      const box = layer(p, id);
      assert.ok(box.y >= story.height * safe.y - 1, id + ' top');
      assert.ok(box.y + box.h <= story.height * (safe.y + safe.h) + 1, id + ' bottom');
    }
  }
  const s = editorState({data: output});
  s.pageAction('move', 0, 1);
  assert.equal(layer(s.page, 'number').text, '2 / 2');
  s.pageAction('duplicate');
  assert.equal(layer(s.page, 'number').text, '3 / 3');
  s.setText('number', 'Ende');
  s.pageAction('remove', 0);
  assert.equal(layer(s.data.pages[1], 'number').text, 'Ende');
});
test('standalone reference prices follow their text box across landscape and story formats', () => {
  const doc = make();
  adjustProduct(doc.pages[0], 'item0', 'reference', '2,79 €');
  for (const id of ['linkedin-landscape', 'instagram-story']) {
    const [page] = resizeDesign(
      doc,
      designFormats.find(s => s.id === id)
    ).pages;
    const base = layer(page, 'item0-base'),
      ref = layer(page, 'item0-reference');
    assert.ok(Math.abs(ref.y - base.y - base.h) < 1);
    assert.ok(Math.abs(ref.x - base.x) < 1);
    assert.match(ref.text, /2,79 €/);
  }
});
test('store typography and sampled logo colours apply to recurring offer sheets without overwriting locked elements', () => {
  const fonts = {title: 'lobster', name: 'inter', price: 'montserrat'};
  const colors = logoColors(['#115533', '#125734', '#f7f7f7', '#ee0830'], ['#ffffff', '#23232a']);
  assert.deepEqual(colors, ['#115533', '#ee0830']);
  assert.deepEqual(logoColors(['#115533'], colors), colors);
  assert.deepEqual(logoColors([], colors), []);
  const profile = {
    brand: 'Gemüsekiste',
    address: 'Am Markt 5',
    logo: 'media:market_logo',
    matte: 'light',
    colors,
    fonts
  };
  const doc = applyMarket(make(), profile);
  assert.deepEqual(marketFonts(doc.pages[0]), fonts);
  const flyer = buildFlyer(
    doc,
    0,
    {style: 'ernte', capacity: 4, keepColors: true, keepFonts: true},
    marketExamples.slice(0, 7)
  );
  inspectDesign(flyer);
  assert.equal(flyer.pages.length, 2);
  for (const p of flyer.pages) {
    assert.equal(p.background, colors[0]);
    assert.equal(layer(p, 'logo').matte, 'light');
    assert.equal(layer(p, 'item1-price').font, 'montserrat');
    assert.equal(layer(p, 'item1-name').font, 'inter');
    layer(p, 'item1-price').locked = true;
    setMarketFonts(p, {price: 'serif'});
    assert.equal(layer(p, 'item0-price').font, 'serif');
    assert.equal(layer(p, 'item1-price').font, 'montserrat');
    assert.equal(layer(p, 'title').font, 'lobster');
  }
});
const product = (page, key, value) => adjustProduct(page, 'item0', key, value);
const style = {capacity: 4, style: 'ernte'};
const media = 'media:' + crypto.randomUUID();

test('price and quantity changes update only the generated base and never invent a reference price', () => {
  const doc = make();
  const [p] = doc.pages;
  const base = () => layer(p, 'item0-base').text;
  product(p, 'price', '');
  assert.equal(base(), '');
  product(p, 'price', '1,60');
  assert.equal(base(), '6,40 €/kg');
  product(p, 'unit', '');
  product(p, 'unit', '0,75 l');
  assert.equal(base(), '2,13 €/l');
  product(p, 'base', 'Preis je Flasche');
  product(p, 'price', '1,80 €');
  assert.equal(base(), 'Preis je Flasche');
  product(p, 'old', '1,80 €');
  assert.ok(layer(p, 'item0-old').hidden && layer(p, 'item0-was').hidden);
  assert.doesNotMatch(suggestedAlt(p, doc.name), /statt|Tiefstpreis/);
  product(p, 'old', '2,40 €');
  assert.equal(layer(p, 'item0-saving').text, '−25 %');
  const h = layer(p, 'item0-base').h;
  product(p, 'reference', '2,00 €');
  assert.equal(layer(p, 'item0-saving').text, '−10 %');
  assert.match(suggestedAlt(p, doc.name), /30-Tage-Tiefstpreis 2,00 €/);
  product(p, 'reference', '1,60 €');
  assert.ok(layer(p, 'item0-seal').hidden);
  product(p, 'reference', '');
  assert.equal(layer(p, 'item0-saving').text, '−25 %');
  assert.equal(layer(p, 'item0-reference'), undefined);
  assert.ok(Math.abs(layer(p, 'item0-base').h - h) < 0.001);
  assert.equal(saleInfo({price: '2,01', unit: '2 kg'}).base, '1,01 €/kg');
  assert.equal(saleInfo({price: '1,5', unit: '150 ml'}).base, '10,00 €/l');
  assert.equal(saleInfo({price: '1,5', unit: '0 g'}).base, undefined);
  inspectDesign(doc);
});

test('photo shelf matches whole product names, handles Unicode and custom photos, ignores disconnected matches', () => {
  const doc = make('offers-ernte-4');
  const product = readProducts(
    'Erdbeeren;1,20\nRispentomaten;1,30\nBio   Käse;2,50\nHafermilch;1,50\nWeintrauben;1,79'
  );
  const previous = [
    {name: 'BIO KA\u0308SE', mediaId: 'cheese-A'},
    {name: 'Milch', mediaId: 'milk'},
    {name: 'Bio Käse', mediaId: 'cheese-B'},
    {name: 'Rispentomaten', mediaId: 'other'}
  ];
  replaceProductPhoto(doc.pages[0], 'item0', media);
  const recent = matchProducts(doc, product, previous);
  assert.deepEqual(
    recent.map(p => p.source),
    ['art:berries', media, 'media:cheese-A', undefined, 'art:grapes']
  );
  assert.ok(matchProducts(doc, product, previous, false).every(p => !p.source));
  const files = [{name: 'Bio_Käse.png'}, {name: 'ERDBEEREN.JPEG'}, {name: 'Milch.jpg'}];
  assert.deepEqual([...assignFiles(product, files).values()], [files[1], files[0]]);
  assert.throws(() => assignFiles(product, [files[1], {name: 'Erdbeeren.png'}]));
});
test('all transparent product sprites occupy one unique cell in an embedded sheet', () => {
  const cells = new Set(
    marketArtwork.map(id => {
      const ref = 'art:' + id;
      const rect = sourceBox({width: 1536, height: 1024}, ref);
      assert.deepEqual([rect.w, rect.h], [510, 510]);
      return [pictureUrl(ref), rect.x, rect.y].join(':');
    })
  );
  assert.equal(cells.size, marketExamples.length);
  assert.equal(cells.size, 24);
});
test('editing matching rows retains layered type, geometry, logos, price tags and brand contrast across sizes', () => {
  const profile = {brand: 'Mitte', address: 'Bahnhof 5', logo: media, colors: ['#ffffff', '#151617']};
  const doc = applyMarket(make('offers-ernte-4'), profile);
  const [p] = doc.pages;
  layer(p, 'title').font = 'lobster';
  const edits = allProducts(doc);
  edits[0].price = '0,88 €';
  const next = buildFlyer(doc, 0, style, edits);
  assert.equal(layer(next.pages[0], 'title').font, 'lobster');
  assert.equal(layer(next.pages[0], 'item0-price').text, '0,88 €');
  assert.equal(layer(next.pages[0], 'item0-price').color, contrastInk('#151617'));
  assert.notEqual(layer(p, 'item0-price').text, '0,88 €');
  for (const key of ['offers-ernte-4', 'pick']) {
    const example = applyMarket(make(key), profile);
    const wide = resizeDesign(
      example,
      designFormats.find(f => f.id === 'linkedin-landscape')
    );
    const [page] = wide.pages;
    assert.equal(shopInfo(page).logo, media);
    assert.equal(shopInfo(page).brand, 'Mitte');
    assert.equal(layer(page, 'brand').color, contrastInk(profile.colors[0]));
    assert.ok(layer(page, 'logo').x + layer(page, 'logo').w <= layer(page, 'brand').x + 1);
    storeColors(page, ['#000000', '#ffefee']);
    if (key === 'pick') assert.equal(layer(page, 'item0-old').color, contrastInk('#000000'));
    inspectDesign(wide);
  }
  inspectDesign(next);
});
test('a pasted price list can become multiple independently editable before/after pages', () => {
  const doc = make();
  const rows = readProducts('Artikel;Alter Preis;Preis;Einheit\nBrezel;1;0,79;Stück\nBio-Pasta;3;2;500 g');
  const next = buildFlyer(doc, 0, {capacity: 1, style: 'original'}, rows);
  assert.equal(next.pages.length, 2);
  assert.equal(layer(next.pages[0], 'item0-photo').source, 'art:pretzel');
  assert.equal(layer(next.pages[1], 'item0-photo').type, 'shape');
  assert.equal(layer(next.pages[0], 'item0-saving').text, '−21 %');
  assert.equal(layer(next.pages[1], 'item0-saving').text, '−33 %');
  assert.match(suggestedCaption(next), /Brezel.*0,79 €\nBio-Pasta.*2,00 €/);
  assert.notEqual(layer(next.pages[1], 'title'), layer(next.pages[0], 'title'));
  inspectDesign(next);
});
test('copying weekly offers crosses the year boundary without touching last week or reusing its alt text', () => {
  const doc = make();
  const [p] = doc.pages;
  const today = new Date(2026, 11, 30, 12);
  layer(p, 'week').text = '28.12. – 02.01.';
  p.alt = 'Text von letzter Woche';
  const fresh = copyWeek(doc, today);
  assert.equal(shopInfo(fresh.pages[0]).range, '04.01. – 09.01.');
  assert.equal(laterWeek('28.12.2026 – 02.01.2027', today), '04.01.2027 – 09.01.2027');
  assert.equal(fresh.pages[0].alt, '');
  assert.equal(p.alt, 'Text von letzter Woche');
  assert.equal(shopInfo(p).range, '28.12. – 02.01.');
  assert.deepEqual(readProduct(fresh.pages[0], 'item0'), readProduct(p, 'item0'));
  inspectDesign(fresh);
});
