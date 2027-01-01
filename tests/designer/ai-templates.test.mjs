import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {aiMarks, aiPhotos, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats, defaultSize} from '../../modules/workflows/design-formats.mjs';
import {safeDestination} from '../../modules/identity/routes.mjs';
import {aiCategory, aiFamilies, aiTemplates} from '../../public/designer/ai-templates.js';
import {searchTemplates, templatePreferences} from '../../public/designer/template-search.js';
import {newDesign, resizeDesign} from '../../public/designer/templates.js';

test('KI-Redaktion offers 100 templates in 10 independently searchable groups with local logos and photos', () => {
  const size = defaultSize('instagram');
  const list = (query, aiFamily) =>
    searchTemplates({size, category: aiCategory, query, aiFamily}, templatePreferences());
  assert.equal(list().length, 106);
  assert.equal(new Set(aiTemplates.map(t => t.id)).size, 100);
  for (const [family] of aiFamilies) assert.equal(list('', family).length, 10);
  assert.equal(list('Mistral', 'compare').length, 1);
  assert.equal(list('Midjourney', 'visual').length, 1);
  assert.equal(safeDestination('/#designer?collection=ki', {}), '/#designer?collection=ki');
  assert.equal(safeDestination('/#designer?collection=ki&external=1', {}), '/');
  const assets = {...aiMarks, ...aiPhotos};
  for (const key of Object.keys(assets))
    assert.ok(existsSync(new URL('../../public/designer/assets/art/' + key + '.webp', import.meta.url)), key);
  for (const item of aiTemplates) {
    const page = item.create(size);
    const images = page.layers.filter(layer => layer.type === 'photo');
    const logos = images.filter(layer => layer.id.startsWith('ai-logo'));
    assert.ok(images.every(layer => Object.hasOwn(assets, layer.source.slice(4))), item.id);
    assert.ok(logos.every(layer => layer.fit === 'contain' && !layer.locked), item.id);
    if (item.aiFamily === 'compare') assert.equal(logos.length, 2, item.id);
  }
});

test('KI-Redaktion keeps editable fields and source images through reflow in all 77 formats', () => {
  for (const item of aiTemplates) {
    const original = newDesign(item);
    const title = original.pages[0].layers.find(layer => layer.id === 'title');
    title.text = 'Meine Meldung zur künstlichen Intelligenz';
    const ids = original.pages[0].layers.map(layer => layer.id);
    for (const size of designFormats) {
      const fresh = newDesign(item, size);
      const resized = resizeDesign(original, size);
      const page = resized.pages[0];
      assert.deepEqual(inspectDesign(fresh), []);
      assert.deepEqual(inspectDesign(resized), []);
      assert.deepEqual(page.layers.map(layer => layer.id), ids);
      assert.equal(page.layers.find(layer => layer.id === 'title').text, title.text);
      for (const layer of fresh.pages[0].layers) {
        assert.ok(layer.x >= -0.02 && layer.y >= -0.02, item.id + ' ' + layer.id);
        assert.ok(layer.x + layer.w <= size.width + 0.02, item.id + ' ' + layer.id);
        assert.ok(layer.y + layer.h <= size.height + 0.02, item.id + ' ' + layer.id);
      }
    }
  }
});

test('existing KI layouts and new covers resize with their own reference geometry', async () => {
  const {legacyAiLayout} = await import('../../public/designer/ai-templates.js');
  const cover = aiTemplates.find(item => item.id === 'ki-dispatch-5');
  const old = legacyAiLayout(cover.id);
  const wide = designFormats.find(format => format.id === 'linkedin-landscape');
  const original = newDesign(old);
  const latest = newDesign(cover);
  assert.notEqual(latest.pages[0].template, original.pages[0].template);
  assert.equal(latest.pages[0].layers.find(layer => layer.id === 'hero').source, 'art:ai-news-dispatch-5');
  const previous = legacyAiLayout(cover.id + '-cover');
  const secondEdition = newDesign(previous);
  assert.equal(secondEdition.pages[0].layers.find(layer => layer.id === 'hero').source, 'art:ai-workdesk');
  for (const [doc, item] of [[original, old], [secondEdition, previous], [latest, cover]]) {
    const [page] = resizeDesign(doc, wide).pages;
    const expected = item.create(wide);
    for (const layer of page.layers) {
      const match = expected.layers.find(candidate => candidate.id === layer.id);
      for (const axis of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(match[axis] - layer[axis]) < 0.02);
    }
  }
});

test('every story has its own image and ten different compositions within its topic', () => {
  const size = defaultSize('instagram');
  const motifs = new Set();
  for (const [family] of aiFamilies) {
    const layouts = new Set();
    for (const item of aiTemplates.filter(item => item.aiFamily === family)) {
      const layers = item.create(size).layers;
      const image = layers.find(layer => layer.id === 'hero');
      assert.ok(image.source.startsWith('art:ai-news-' + family + '-'), item.id);
      motifs.add(image.source);
      const positions = layers.filter(layer => ['hero', 'title', 'sub', 'kicker'].includes(layer.id))
        .map(layer => [layer.id, layer.x, layer.y, layer.w, layer.h]);
      layouts.add(JSON.stringify(positions));
    }
    assert.equal(layouts.size, 10, family);
  }
  assert.equal(motifs.size, 100);
});
