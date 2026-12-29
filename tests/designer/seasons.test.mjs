import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {defaultSize, designFormats, safeArea} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {seasons} from '../../public/designer/seasons.js';
import {storySize, seasonPicker} from '../../public/designer/season-picker.js';
import {newDesign, resizeDesign, templateById} from '../../public/designer/templates.js';
import {searchTemplates, templatePreferences} from '../../public/designer/template-search.js';
import {applyMarket, shopInfo, storeColors} from '../../public/designer/market.js';
import {adjustProduct, replaceProductPhoto} from '../../public/designer/offers.js';
import {pictureUrl} from '../../public/designer/render.js';
const size = defaultSize();
const prefs = templatePreferences('');
const browse = (season = '', query = '') => searchTemplates({size, category: 'Saison', season, query}, prefs);
const field = (p, name) => p.layers.find(l => l.id === name);

test('the gallery and insert filter expose the same themed assets, text search and four editable page types', () => {
  assert.deepEqual(
    seasons.map(s => s.name),
    ['Weihnachten', 'Ostern', 'Karneval', 'Halloween', 'Sommer', 'Frühling', 'Herbst']
  );
  assert.equal(browse().length, 28);
  assert.equal(browse('unknown').length, 0);
  assert.equal(browse('', 'Fasching').length, 4);
  assert.equal(browse('spring', 'fruehling tulpen').length, 3);
  assert.equal(browse('autumn', 'Haferflocken')[0].id, 'autumn-series');
  assert.equal(browse('summer', 'Haferflocken').length, 0);
  const pictures = new Set();
  for (const t of seasons) {
    const choices = browse(t.id);
    assert.deepEqual(
      choices.map(c => c.kind),
      ['Angebot', 'Plakat', 'Story', 'Karussell']
    );
    assert.ok(seasonPicker(t.id).includes('data-value="' + t.id + '"'));
    const pages = choices.flatMap(c => newDesign(c).pages);
    assert.equal(pages.length, 7);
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
  assert.ok(pictures.size >= 24);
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
