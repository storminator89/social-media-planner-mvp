import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {safeDestination} from '../../modules/identity/routes.mjs';
import {outerBounds} from '../../public/designer/layers.js';
import {designFormats, designSize, defaultSize, safeArea} from '../../modules/workflows/design-formats.mjs';
import {stockPhotos, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {templateById, newDesign, resizeDesign, updatePageNumbers} from '../../public/designer/templates.js';
import {templatePreferences, searchTemplates} from '../../public/designer/template-search.js';
import {previewPhoto, previewPage, photoBar, trialStyles} from '../../public/designer/photo-preview.js';
import {originalLink} from '../../public/designer/print-link.js';
import {quickPanel} from '../../public/designer/quick-edit.js';
import {linkedPhoto} from '../../public/designer/gallery.js';
import {pictureUrl} from '../../public/designer/render.js';
import {layoutSource, switchPage} from '../../public/designer/switch-layout.js';
import {replaceSource, adjustProduct, readProduct} from '../../public/designer/offers.js';
import {
  applyMarket,
  allProducts,
  buildFlyer,
  copyWeek,
  shopInfo,
  weeklyPage
} from '../../public/designer/market.js';

const size = defaultSize('instagram');
const wide = designFormats.find((f) => f.id === 'facebook-link');
const story = designFormats.find((f) => f.id === 'instagram-story');
const catalog = (query = '', category = 'Fotografie') =>
  searchTemplates({size, category, query}, templatePreferences());
const photos = catalog();
const keys = Object.keys(stockPhotos);
const layer = (page, id) => page.layers.find((l) => l.id === id);
const ctx = {settings: {size}, library: {index: {}}};
const origin = 'https://takt.example';
const path = '/#designer?foto=';

test('stock photographs exist independently of the posters and stay searchable in the right collections', () => {
  assert.equal(keys.length, 12);
  assert.equal(photos.length, keys.length + 2);
  assert.equal(safeDestination('/#designer?collection=fotografie', {}), '/#designer?collection=fotografie');
  const featured = catalog('', 'Alle').slice(0, 12);
  assert.ok(featured.some((t) => photos.includes(t) && t.retail));
  assert.ok(featured.some((t) => photos.includes(t) && !t.retail));
  const contents = new Set();
  for (const key of keys) {
    const source = 'art:' + key;
    const url = pictureUrl(source);
    const bytes = readFileSync(new URL('../../public/' + url, import.meta.url));
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    contents.add(bytes.toString('base64'));
    const photo = linkedPhoto(ctx, key, 'bild');
    assert.equal(photo.version, null);
    assert.deepEqual(inspectDesign(photo.data), []);
    assert.deepEqual(photo.data.size, designSize(size));
    const {layers} = photo.data.pages[0];
    assert.equal(layers.length, 1);
    assert.equal(layers[0].source, source);
    assert.equal(layers[0].w, size.width);
    assert.equal(layers[0].h, size.height);
    assert.equal(safeDestination(path + key + '&format=bild', {}), path + key + '&format=bild');
    assert.ok(photos.includes(templateById('foto-' + key)));
  }
  assert.equal(contents.size, keys.length);
  assert.ok(catalog('menschen').length >= 8);
  assert.deepEqual(
    catalog('apfel äpfel')
      .map((t) => t.id)
      .sort(),
    ['foto-apfelkiste', 'foto-wochenblatt', 'foto-wochenkorb']
  );
  for (const category of ['Angebote', 'Karussell'])
    assert.ok(catalog('Wochenkorb', category).includes(templateById('foto-wochenkorb')));
});

test('photo links only ever reopen allowlisted originals in public placements', () => {
  const base = origin + '/draft?secret=private#custom';
  for (const [i, f] of designFormats.entries()) {
    const id = photos[i % photos.length].id.slice(5);
    const target = path + id + (f.id === size.id ? '' : '&format=' + f.id);
    assert.equal(safeDestination(target, {}), target);
    const {data, version} = linkedPhoto(ctx, id, f.id);
    assert.equal(version, null);
    assert.deepEqual(data.size, designSize(f));
    for (const page of data.pages) {
      page.alt = 'my notes';
      layer(page, 'title').text = 'my own title';
      page.layers.find((l) => l.type === 'photo').source = 'media:private';
      assert.equal(originalLink(page, base, data.size), origin + target);
    }
    assert.notEqual(layer(linkedPhoto(ctx, id).data.pages[0], 'title').text, 'my own title');
  }
  for (const key of [
    '__proto__',
    'kaffeezeit&post=abc',
    'wochenkorb-2',
    'constructor',
    '../path',
    'unknown',
    'kaffeezeit#draft'
  ]) {
    assert.equal(linkedPhoto(ctx, key), undefined);
    assert.equal(safeDestination(path + key, {}), '/');
    assert.equal(safeDestination(path + key + '&format=instagram-feed', {}), '/');
  }
  assert.equal(linkedPhoto(ctx, 'wochenblatt', 'bild'), undefined);
  assert.equal(safeDestination(path + 'wochenblatt&format=bild', {}), '/');
  assert.equal(linkedPhoto(ctx, 'wochenkorb', 'bild'), undefined);
  assert.equal(safeDestination(path + 'wochenkorb&format=bild', {}), '/');
  for (const format of [
    '',
    'bild&format=bild',
    'kulisse',
    'story-video',
    'instagram-feed#draft',
    'instagram-feed&post=secret',
    'custom',
    'toString'
  ]) {
    assert.equal(linkedPhoto(ctx, 'markttag', format), undefined);
    assert.equal(safeDestination(path + 'markttag&format=' + format, {}), '/');
  }
  assert.equal(originalLink({template: 'foto-private'}, base, size), undefined);
});

test('all photo pages reflow as editable layers, preserving rotated type, framing, discounts and page order', () => {
  for (const item of photos) {
    const doc = newDesign(item, size);
    for (const f of designFormats) {
      const resized = resizeDesign(doc, f);
      const fresh = newDesign(item, f);
      assert.deepEqual(inspectDesign(resized), []);
      assert.equal(resized.pages.length, fresh.pages.length);
      for (const [i, page] of resized.pages.entries()) {
        const layers = fresh.pages[i].layers;
        assert.deepEqual(
          page.layers.map((l) => l.id),
          layers.map((l) => l.id)
        );
        for (const [j, l] of page.layers.entries()) {
          const ref = layers[j];
          for (const key of ['x', 'y', 'w', 'h', 'angle', 'size', 'panX', 'panY']) {
            if (ref[key] !== undefined)
              assert.ok(Math.abs(l[key] - ref[key]) <= 0.02, [item.id, f.id, l.id, key].join(' / '));
          }
          if (l.type === 'text') assert.equal(l.text, ref.text);
          if (l.type === 'photo') assert.equal(l.source, ref.source);
        }
      }
    }
  }
});

test('a photo comparison shares copy and focal point while keeping products, other shelves and source documents separate', () => {
  const settings = {section: 'templates', category: 'Fotografie', topicView: 'design', size};
  const trial = {settings, host: {source: {id: 'example', alt: 'own description'}}};
  assert.equal(previewPhoto(trial).source, 'media:example');
  settings.tryPhoto = null;
  assert.equal(previewPhoto(trial), null);
  const variants = trialStyles(photos);
  assert.equal(variants.length, 9);
  assert.equal(new Set(variants.map((v) => v.name)).size, 9);
  assert.ok(variants.every((v) => !v.retail && !v.slides));
  settings.tryPhoto = {source: 'art:radmacher'};
  assert.equal(previewPhoto(trial).copy.title, 'RAD-CHECK');
  settings.tryCopy = {
    title: 'Unser Tag',
    brand: '<b>Eigene Marke</b>',
    sub: 'Am Markt',
    detail: 'Fr. 14 Uhr'
  };
  settings.tryWriting = true;
  settings.tryAnchor = {x: 0.31, y: 0.17};
  assert.doesNotMatch(photoBar(trial), /<b>Eigene Marke/);
  const selected = previewPhoto(trial);
  for (const t of variants) {
    const doc = newDesign(t, size);
    const page = previewPage(doc.pages[0], selected);
    assert.deepEqual(inspectDesign(doc), []);
    assert.equal(layer(page, 'title').text, 'Unser Tag');
    assert.equal(layer(page, 'brand').text, settings.tryCopy.brand);
    assert.ok(page.layers.some((l) => l.text?.includes('Fr. 14 Uhr')));
    const hero = layer(resizeDesign(doc, wide).pages[0], 'hero');
    assert.equal(hero.source, selected.source);
    assert.equal(hero.panX, 0.31);
    assert.equal(hero.panY, 0.17);
    assert.notEqual(layer(newDesign(t, size).pages[0], 'title').text, 'Unser Tag');
  }
  const offer = newDesign(templateById('foto-wochenkorb'), size).pages[0];
  const before = structuredClone(offer);
  assert.deepEqual(previewPage(offer, selected), before);
  settings.topicView = 'art';
  assert.equal(previewPhoto(trial), undefined);
  settings.topicView = 'design';
  settings.category = 'Favoriten';
  assert.equal(previewPhoto(trial), undefined);
});

test('changing formats and layouts follows an exchanged stock photo until the crop is edited', () => {
  const a = templateById('foto-radmacher');
  const doc = newDesign(a, size);
  const shot = layer(doc.pages[0], 'hero');
  replaceSource(shot, 'art:kaffeezeit');
  const expected = layer(newDesign(a, wide).pages[0], 'hero');
  replaceSource(expected, 'art:kaffeezeit');
  const changed = layer(resizeDesign(doc, wide).pages[0], 'hero');
  assert.equal(changed.panY, expected.panY);
  shot.zoom = 1.5;
  shot.panX = 0.83;
  shot.panY = 0.13;
  const src = layoutSource(doc, 0);
  assert.ok(src.choices.some((c) => c.id === 'foto-bauatelier'));
  const other = switchPage(src, 'foto-bauatelier').page;
  for (const p of [other, resizeDesign(doc, wide).pages[0]]) {
    const hero = layer(p, 'hero');
    assert.equal(hero.zoom, 1.5);
    assert.equal(hero.panX, 0.83);
    assert.equal(hero.panY, 0.13);
    assert.equal(hero.source, 'art:kaffeezeit');
    assert.equal(layer(p, 'title').text, 'RAD-CHECK');
  }
  const uploaded = layer(newDesign(a, wide, {id: 'my-photo'}).pages[0], 'hero');
  assert.equal(uploaded.panX, 0.5);
  assert.equal(uploaded.panY, 0.5);
});

test('a branded weekly carousel updates reference prices, quantities and product photos across all four pages', () => {
  const doc = newDesign(templateById('foto-wochenkorb'), size);
  assert.equal(doc.pages.length, 4);
  assert.ok(doc.pages.every(weeklyPage));
  assert.deepEqual(
    allProducts(doc).map((p) => p.base),
    ['2,98 €/kg', '1,75 €/kg', '15,96 €/kg', '4,80 €/kg']
  );
  assert.deepEqual(
    doc.pages.map((p) => layer(p, 'item0-saving').text),
    ['−25 %', '−30 %', '−27 %', '−20 %']
  );
  applyMarket(doc, {
    brand: 'Kleine Märkte',
    address: 'Am Markt 8',
    logo: 'media:shop',
    colors: ['#092518', '#fee182']
  });
  adjustProduct(doc.pages[0], 'item0', 'price', '1,20 €');
  adjustProduct(doc.pages[0], 'item0', 'reference', '1,50 €');
  assert.equal(layer(doc.pages[0], 'item0-saving').text, '−20 %');
  assert.equal(readProduct(doc.pages[0], 'item0').base, '2,40 €/kg');
  const rows = allProducts(doc);
  rows[1] = {...rows[1], name: 'Bio-Äpfel', source: 'media:myapple'};
  const flyer = buildFlyer(doc, 2, {style: 'original', capacity: 1}, rows);
  assert.deepEqual(allProducts(flyer), rows);
  const target = resizeDesign(copyWeek(flyer), story);
  inspectDesign(target);
  assert.notEqual(shopInfo(target.pages[0]).range, shopInfo(doc.pages[0]).range);
  for (const [i, p] of target.pages.entries()) {
    assert.equal(p.template, doc.pages[i].template);
    assert.equal(shopInfo(p).brand, 'Kleine Märkte');
    assert.equal(shopInfo(p).logo, 'media:shop');
    assert.equal(layer(p, 'number').text, i + 1 + ' / 4');
    assert.equal(layer(p, 'item0-photo').source, rows[i].source);
  }
  target.pages.splice(1, 1);
  updatePageNumbers(target.pages);
  assert.deepEqual(
    target.pages.map((p) => layer(p, 'number').text),
    ['1 / 3', '2 / 3', '3 / 3']
  );
});

test('the weekly sheet keeps all four offers, including a custom photo and a statutory reference', () => {
  const carousel = newDesign(templateById('foto-wochenkorb'), size);
  const original = newDesign(templateById('foto-wochenblatt'), size);
  assert.deepEqual(allProducts(original), allProducts(carousel));
  const rows = allProducts(carousel);
  rows[2].source = 'media:shop-cheese';
  rows[2].reference = '4,69 €';
  for (const doc of [carousel, original]) {
    const sheet = buildFlyer(doc, 0, {style: 'blatt', capacity: 4}, rows);
    assert.equal(sheet.pages.length, 1);
    assert.deepEqual(allProducts(sheet), rows);
    applyMarket(sheet, {brand: 'Markt', address: 'Am Hof', colors: ['#142c24', '#ffe8d2'], logo: 'media:logo'});
    const resized = resizeDesign(sheet, story);
    assert.deepEqual(inspectDesign(resized), ['shop-cheese', 'logo']);
    assert.deepEqual(allProducts(resized), rows);
    const page = resized.pages[0];
    assert.equal(shopInfo(page).logo, 'media:logo');
    const safe = safeArea(story);
    for (const l of page.layers.filter(item => item.type === 'text')) {
      assert.ok(l.y >= safe.y * story.height - 0.1, l.id);
      assert.ok(l.y + l.h <= (safe.y + safe.h) * story.height + 0.1, l.id);
    }
    assert.equal(layer(page, 'item0-photo').y, 0);
    const bread = layer(page, 'item3-photo');
    assert.ok(Math.abs(bread.y + bread.h - story.height) < 0.1);
  }
});

test('tilted shelf prices clear the unit and base price on every placement', () => {
  for (const f of designFormats) {
    for (const id of ['offers-ernte-4', 'offers-korn-3']) {
      const page = templateById(id).create(f);
      const tag = outerBounds(layer(page, 'item0-ticket'));
      const unit = layer(page, 'item0-unit');
      const base = layer(page, 'item0-base');
      assert.ok(tag.y > unit.y + unit.h, id + ' unit ' + f.id);
      assert.ok(tag.y + tag.h < base.y, id + ' base ' + f.id);
    }
  }
});

test('optional photo fields have editor hints without leaking example content into a design', () => {
  for (const [style, id, label] of [
    ['markttag', 'time', 'Termin'],
    ['pilzpasta', 'price', 'Preis']
  ]) {
    const doc = newDesign(templateById('foto-' + style), size);
    const page = previewPage(doc.pages[0], {
      source: 'art:kaffeezeit',
      copy: {title: 'Kaffee für zwei', sub: 'Sonntags', brand: 'CAFÉ NORA'}
    });
    const field = layer(page, id);
    assert.equal(field.text, '');
    const before = structuredClone(doc);
    const html = quickPanel({page, layers: page.layers, ids: []});
    assert.ok(html.includes('aria-label="' + label + '"'));
    assert.ok(html.includes('placeholder="' + label + '"></textarea>'));
    assert.ok(html.includes(label + ' im Motiv formatieren'));
    assert.deepEqual(doc, before);
    assert.deepEqual(inspectDesign(doc), []);
  }
});
