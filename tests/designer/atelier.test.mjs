import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {safeDestination} from '../../modules/identity/routes.mjs';
import {inspectDesign, designArtwork} from '../../modules/workflows/design-model.mjs';
import {defaultSize, designFormats} from '../../modules/workflows/design-formats.mjs';
import {sceneKeys, sceneTerms, sceneChoices, isScene} from '../../public/designer/atelier-library.js';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {templatePreferences, searchTemplates} from '../../public/designer/template-search.js';
import {illustrations} from '../../public/designer/illustration-index.js';
import {printVariant, printPhoto} from '../../public/designer/illustration-templates.js';
import {pictureDesign} from '../../public/designer/topic-gallery.js';
import {pictureUrl} from '../../public/designer/render.js';
import {photosPanel} from '../../public/designer/photos.js';
import {quickPanel} from '../../public/designer/quick-edit.js';
import {layoutSession, sceneSession} from '../../public/designer/switch-layout.js';
import {replaceSource, readProduct} from '../../public/designer/offers.js';
import {applyMarket} from '../../public/designer/market.js';
import {guessBindings, imageDirectory, seriesFields} from '../../public/designer/series-fields.js';
import {seriesRenderer} from '../../public/designer/series-merge.js';
import {tableWithHeader} from '../../public/designer/sheet-table.js';

const entries = illustrations.filter(l => l.scene);
const size = defaultSize('instagram');
const book = (id, format = size) => newDesign(templateById('motiv-' + id), format);
const background = p => p.layers.find(l => l.id === 'print-scene');
const menu = topic => searchTemplates({size, category: 'Illustrationen', topic}, templatePreferences());

test('Atelier has one canonical collection, 12 themed shelves and 100 locally hosted, full-size backdrops', () => {
  const path = '/#designer?collection=atelier';
  assert.equal(safeDestination(path, {}), path);
  assert.notEqual(safeDestination(path + '&alt=private', {}), path + '&alt=private');
  assert.equal(menu('atelier').length, 100);
  assert.equal(menu('').length, 200);
  assert.equal(new Set(entries.map(l => l.topic)).size, 12);
  assert.equal(new Set(entries.map(l => l.layout)).size, 56);
  assert.equal(
    entries.reduce((sum, l) => sum + l.labels.length, 0),
    3043
  );
  const all = new Set(sceneKeys());
  assert.equal(all.size, 100);
  assert.deepEqual(new Set(menu('atelier').map(t => t.scene)), all);
  const hashes = new Set();
  for (const entry of entries) {
    const key = entry.scene;
    assert.ok(isScene(key));
    assert.ok(sceneTerms(key).includes(entry.title));
    assert.ok(sceneKeys(entry.topic).includes(key));
    assert.match(designArtwork[key], / · Kulisse$/);
    const original = pictureDesign(key, size);
    assert.deepEqual(inspectDesign(original), []);
    assert.equal(original.pages[0].layers.length, 1);
    const file = pictureUrl('art:' + key);
    assert.equal(file, './designer/assets/art/' + key + '.webp');
    const bytes = readFileSync(new URL('../../public/' + file, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8 ');
    assert.equal(bytes.readUInt16LE(26) & 16383, 1080);
    assert.equal(bytes.readUInt16LE(28) & 16383, 1350);
    hashes.add(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(hashes.size, 100);
  assert.equal(isScene('toString'), false);
  assert.deepEqual(sceneKeys('unknown'), []);
  assert.deepEqual(sceneChoices({template: 'motiv-__proto__'}), []);
});

test('each picker offers five different backgrounds alongside the original with no duplicates or underlying mutations', () => {
  for (const item of entries) {
    const doc = book(item.id),
      page = doc.pages[0];
    const scene = background(page);
    assert.equal(scene, page.layers[0]);
    assert.equal(scene.source, 'art:' + item.scene);
    assert.equal(scene.label, 'Kulisse');
    const options = sceneChoices(page);
    assert.equal(options[0], item.scene);
    assert.equal(new Set(options).size, 6);
    assert.ok(options.every(isScene));
    const saved = structuredClone(doc);
    const s = {page, layers: page.layers, ids: [], size: doc.size};
    const text = quickPanel(s);
    assert.match(text, /data-gd="change-scene"/);
    assert.doesNotMatch(text, /data-gd="quick-photo" data-value="print-scene"/);
    if (item.id === 'berrybasket' || item.id === 'bowlroll') {
      const html = photosPanel({host: {images: () => []}, s, photoTarget: {id: 'print-scene'}});
      assert.equal(html.match(/data-scene-preview/g)?.length, 6);
      assert.equal(html.match(/data-value="art:bg[a-z]+"/g)?.length, 100);
      assert.match(html, /value="atelier" selected/);
      assert.match(html, /data-gd="switch-scene"/);
      assert.doesNotMatch(
        photosPanel({host: {images: () => []}, s, photoTarget: {slot: 'item0'}}),
        /data-gd="switch-scene"/
      );
    }
    assert.deepEqual(doc, saved);
    replaceSource(scene, 'art:' + options[4]);
    assert.equal(sceneChoices(page)[0], options[4]);
    assert.ok(sceneChoices(page).includes(item.scene));
    scene.locked = true;
    assert.doesNotMatch(quickPanel(s), /data-gd="change-scene"/);
  }
});

test('backdrop, subject and layout are independent, including private uploads, deleted scenery and repeated edits', () => {
  for (const name of ['berrybasket', 'snowbird', 'puzzleparty', 'egghtile', 'boxreturn']) {
    const doc = book(name),
      page = doc.pages[0];
    replaceSource(background(page), 'media:wall');
    background(page).panX = 0.66;
    background(page).zoom = 1.8;
    const photo = layoutSession(doc, 0, true, 'media:product').render('subject-photo', false).data;
    assert.equal(printPhoto(photo.pages[0]).source, 'media:product');
    assert.deepEqual(background(photo.pages[0]), background(page));
    const chooser = layoutSession(photo, 0);
    const id = chooser.active.choices.find(c => c.id !== 'print-' + printVariant(page.template).layout).id;
    const changed = chooser.render(id, false).data;
    assert.equal(changed.pages[0].layers.filter(l => l.id === 'print-scene').length, 1);
    assert.deepEqual(background(changed.pages[0]), background(page));
    assert.deepEqual(inspectDesign(changed).sort(), ['product', 'wall']);
    if (printVariant(page.template).retail)
      assert.equal(readProduct(changed.pages[0], 'item0').price, readProduct(page, 'item0').price);
    const again = layoutSession(changed, 0, true).render('subject-' + name, false).data;
    assert.equal(printPhoto(again.pages[0]), undefined);
    assert.deepEqual(inspectDesign(again), ['wall']);
    assert.deepEqual(background(again.pages[0]), background(page));
    page.layers.splice(0, 1);
    const swapped = layoutSession(doc, 0, true, 'media:product').render('subject-photo', false).data;
    assert.equal(background(swapped.pages[0]), undefined);
  }
});

test('background suggestions and search compare all 100 backdrops, keeping edits and crops on the original', () => {
  for (const id of ['berrybasket', 'bowlroll', 'forestfox']) {
    const doc = book(id);
    const page = doc.pages[0];
    const scene = background(page);
    Object.assign(scene, {zoom: 1.55, panX: 0.65, panY: 0.2, tilt: 5});
    const original = structuredClone(doc);
    const session = sceneSession(doc, 0);
    const {choices, current} = session.active;
    assert.equal(current, 'bg' + id);
    assert.deepEqual(
      choices.filter(c => c.recommended).map(c => c.id),
      sceneChoices(page)
    );
    assert.equal(choices.length, 100);
    assert.deepEqual(new Set(choices.map(c => c.id)), new Set(sceneKeys()));
    assert.deepEqual(session.render(current, false).data, original);
    assert.throws(() => session.render('media:wall', false));
    assert.throws(() => session.render('constructor', true));
    for (const choice of choices) {
      const expected = structuredClone(doc);
      replaceSource(background(expected.pages[0]), 'art:' + choice.id);
      assert.deepEqual(session.render(choice.id, false).data, expected);
    }
    assert.deepEqual(doc, original);
  }
});

test('bulk scene comparison changes only available backgrounds and leaves product photos, prices, logo and hidden pages alone', () => {
  const doc = layoutSession(book('berrybasket'), 0, true, 'media:fruit').render('subject-photo', false).data;
  applyMarket(doc, {
    brand: 'Landmarkt',
    address: 'Kirchplatz 2',
    logo: 'media:logo',
    colors: ['#122466', '#ffffff']
  });
  replaceSource(background(doc.pages[0]), 'media:mywall');
  doc.pages.push(
    ...['bowlroll', 'skyroof', 'cherrypair', 'bookforest', 'sailday'].map(id => book(id).pages[0])
  );
  background(doc.pages[2]).locked = true;
  background(doc.pages[3]).hidden = true;
  background(doc.pages[4]).opacity = 0;
  const original = structuredClone(doc);
  const target = 'bgcherrypair';
  const session = sceneSession(doc, 0);
  assert.equal(session.active.current, '');
  assert.equal(session.active.retail, true);
  assert.deepEqual(session.matching(target), [0, 1]);
  for (let i = 2; i < doc.pages.length; i++) assert.equal(sceneSession(doc, i), undefined);
  for (const all of [true, false]) {
    const {selected, checks, data} = session.render(target, all);
    assert.deepEqual(selected, all ? [0, 1] : [0]);
    assert.deepEqual(
      checks.map(f => f.index),
      selected
    );
    const expected = structuredClone(doc);
    for (const i of selected) replaceSource(background(expected.pages[i]), 'art:' + target);
    assert.deepEqual(inspectDesign(data).sort(), ['fruit', 'logo']);
    assert.deepEqual(data, expected);
    assert.deepEqual(doc, original);
  }
});

test('spreadsheet imports do not map the product into the background or turn the latter into a product', () => {
  for (const name of ['berrybasket', 'bowlroll']) {
    const doc = layoutSession(book(name), 0, true, 'art:orange').render('subject-photo', false).data;
    const page = doc.pages[0];
    for (const label of ['Kulisse', 'Hintergrund', 'Hintergrundbild', 'Szene']) {
      const fields = seriesFields(page),
        table = tableWithHeader('Foto;' + label + '\napple;bgtrailfinder');
      const links = guessBindings(fields, table.headers);
      const render = seriesRenderer({page, fields, table, links, images: imageDirectory(doc)});
      const changed = render(0);
      assert.equal(printPhoto(changed).source, 'art:apple');
      assert.equal(background(changed).source, 'art:bgtrailfinder');
      assert.equal(printPhoto(page).source, 'art:orange');
      assert.equal(background(page).source, 'art:bg' + name);
    }
  }
});

test('shop palettes retain price contrast and logo across illustrated offers in portrait, square and landscape', () => {
  const offers = entries.filter(item => printVariant('motiv-' + item.id).retail);
  assert.equal(offers.length, 13);
  for (const entry of offers)
    for (const id of ['instagram-feed', 'instagram-square', 'facebook-landscape']) {
      for (const colors of [
        ['#ffffff', '#111111'],
        ['#050505', '#fafafa']
      ]) {
        const doc = book(
            entry.id,
            designFormats.find(f => f.id === id)
          ),
          page = doc.pages[0];
        applyMarket(doc, {brand: 'Kiezmarkt', address: 'Am Markt 1', logo: 'media:mark', colors});
        assert.equal(background(page).source, 'art:' + entry.scene);
        for (const key of ['item0-price', 'item0-old', 'item0-unit', 'item0-saving']) {
          const layer = page.layers.find(l => l.id === key);
          const dark = layer.color.toLowerCase() < '#888888';
          assert.equal(
            dark,
            colors[key === 'item0-saving' ? 1 : 0] > '#888888',
            entry.id + ' ' + key + ' ' + layer.color
          );
        }
        assert.deepEqual(inspectDesign(doc), ['mark']);
      }
    }
});

import {tableFields, illustrationExample} from '../../public/designer/series-subject.js';

test('a supermarket offer can start a complete shelf without silently replacing an edited set or branding', () => {
  for (const [id, n] of [
    ['berrybasket', 9],
    ['oatpack', 4]
  ]) {
    for (const custom of [false, true]) {
      const doc = book(id),
        page = doc.pages[0];
      page.layers.find(l => l.id === 'brand').text = 'MEIN LADEN';
      if (custom) replaceSource(background(page), 'media:shopwall');
      const fields = tableFields(doc, 0);
      const table = tableWithHeader(illustrationExample(fields.find(f => f.subject)));
      assert.equal(table.rows.length, n);
      const render = seriesRenderer({
        page,
        fields,
        table,
        links: guessBindings(fields, table.headers),
        images: imageDirectory(doc)
      });
      const pages = table.rows.map((r, i) => render(i));
      assert.deepEqual(inspectDesign({...doc, pages}), custom ? ['shopwall'] : []);
      assert.equal(new Set(pages.map(p => readProduct(p, 'item0').name)).size, n);
      assert.equal(new Set(pages.map(p => background(p).source)).size, custom ? 1 : n);
      for (const p of pages) {
        assert.equal(p.layers.find(l => l.id === 'brand').text, 'MEIN LADEN');
        const src = printVariant(p.template).subject;
        assert.equal(readProduct(p, 'item0').name, src.title);
        assert.equal(background(p).source, custom ? 'media:shopwall' : 'art:' + src.scene);
        assert.equal(readProduct(p, 'item0').reference, '');
      }
    }
  }
});
