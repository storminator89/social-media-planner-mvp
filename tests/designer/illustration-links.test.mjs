import test from 'node:test';
import assert from 'node:assert/strict';
import {safeDestination} from '../../modules/identity/routes.mjs';
import {stockFormats} from '../../modules/identity/policy.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats, designSize, defaultSize} from '../../modules/workflows/design-formats.mjs';
import {linkedIllustration} from '../../public/designer/gallery.js';
import {illustrations} from '../../public/designer/illustration-index.js';
import {isolatedIllustration} from '../../public/designer/illustration-picker.js';
import {originalLink} from '../../public/designer/print-link.js';
import {stockInks} from '../../public/designer/vector-palette.js';
import {union} from '../../public/designer/layers.js';

const ctx = {settings: {size: defaultSize('facebook')}, library: {index: {}}};
const origin = 'https://takt.example';
const path = '/#designer?motiv=';
const privatePath = origin + '/draft?source=private#token';

test('a stock link carries only an existing illustration and public format across sign-in', () => {
  assert.deepEqual(stockFormats, [...designFormats.map(f => f.id), 'motiv', 'story-video', 'kulisse']);
  for (const [i, format] of designFormats.entries()) {
    const id = illustrations[i % illustrations.length].id;
    const target = path + id + (format.id === 'instagram-feed' ? '' : '&format=' + format.id);
    assert.equal(safeDestination(target, {}), target);
    const {version, data} = linkedIllustration(ctx, id, format.id);
    assert.equal(version, null);
    assert.deepEqual(data.size, designSize(format));
    assert.deepEqual(inspectDesign(data), []);
    assert.equal(data.pages[0].template, 'motiv-' + id);
    data.pages[0].alt = 'private';
    assert.equal(originalLink(data.pages[0], privatePath, data.size), origin + target);
  }
  const page = {template: 'motiv-sailday'};
  for (const size of [
    undefined,
    {id: 'custom', width: 320, height: 320},
    {id: 'instagram-story', width: 1200, height: 1200},
    {id: '&post=private'}
  ])
    assert.equal(originalLink(page, privatePath, size), origin + path + 'sailday');
});

test('unexpected formats, duplicate parameters and unknown drawings cannot open anything or cross login', () => {
  const base = path + 'sailday&format=';
  for (const id of ['sailday-frame', 'private', 'notacatalogueid', '__proto__', 'constructor']) {
    assert.equal(linkedIllustration(ctx, id, 'motiv'), undefined);
    assert.equal(safeDestination(path + id + '&format=motiv', {}), '/');
  }
  for (const key of [
    '',
    null,
    'custom',
    'story',
    'story-video&action=save',
    'story-video#draft',
    'instagram-story&format=motiv',
    'instagram-story&post=x',
    'instagram-story\n',
    'instagram-story#secret',
    '__proto__',
    '../designs',
    'https://bad.example'
  ]) {
    assert.equal(linkedIllustration(ctx, 'sailday', key), undefined);
    assert.equal(safeDestination(base + key, {}), '/');
  }
  assert.equal(safeDestination('/#home&format=motiv', {}), '/');
  assert.equal(safeDestination('/#designer?collection=illustrationen&format=motiv', {}), '/');
});

test('an Atelier scene link starts a fresh, full-resolution backdrop without carrying over text, brand or source media', () => {
  for (const art of illustrations) {
    const target = path + art.id + '&format=kulisse';
    const entry = linkedIllustration(ctx, art.id, 'kulisse');
    if (!art.scene) {
      assert.equal(entry, undefined);
      assert.equal(safeDestination(target, {}), '/');
      continue;
    }
    assert.equal(safeDestination(target, {}), target);
    assert.equal(safeDestination(target + '&format=motiv', {}), '/');
    assert.equal(safeDestination(target + '#extra', {}), '/');
    assert.equal(entry.version, null);
    const {size, pages} = entry.data;
    assert.deepEqual(inspectDesign(entry.data), []);
    assert.deepEqual([size.width, size.height], [1080, 1350]);
    assert.equal(pages.length, 1);
    assert.equal(pages[0].layers.length, 1);
    const scene = pages[0].layers[0];
    assert.deepEqual(
      [scene.type, scene.source, scene.x, scene.y, scene.w, scene.h],
      ['photo', 'art:' + art.scene, 0, 0, 1080, 1350]
    );
    scene.source = 'media:private';
    const again = linkedIllustration(ctx, art.id, 'kulisse');
    assert.notEqual(again.id, entry.id);
    assert.equal(again.data.pages[0].layers[0].source, 'art:' + art.scene);
  }
  assert.equal(linkedIllustration(ctx, 'constructor', 'kulisse'), undefined);
});

test('animated story links always open a new editable 9:16 stock poster without copying private edits', () => {
  for (const art of illustrations) {
    const target = path + art.id + '&format=story-video';
    assert.equal(safeDestination(target, {}), target);
    const entry = linkedIllustration(ctx, art.id, 'story-video');
    const {size, pages} = entry.data;
    const page = pages[0];
    assert.equal(entry.version, null);
    assert.deepEqual(inspectDesign(entry.data), []);
    assert.equal(size.id, 'instagram-story');
    assert.equal(size.width, 1080);
    assert.equal(size.height, 1920);
    assert.deepEqual(page.motion, {look: 'illustration', overlay: 'none', frames: 100, transition: 'cut'});
    page.alt = 'private';
    page.motion.frames = 75;
    assert.equal(originalLink(page, privatePath, size), origin + target);
    const again = linkedIllustration(ctx, art.id, 'story-video');
    assert.notEqual(again.id, entry.id);
    assert.equal(again.data.pages[0].motion.frames, 100);
    assert.notEqual(again.data.pages[0].alt, 'private');
    const still = linkedIllustration(ctx, art.id, 'instagram-story');
    assert.equal(still.data.pages[0].motion, undefined);
    assert.deepEqual(still.data.pages[0].layers, page.layers);
  }
});

test('all 200 standalone drawings are editable, transparent and isolated from one another', () => {
  let count = 0;
  for (const art of illustrations) {
    const target = path + art.id + '&format=motiv';
    assert.equal(safeDestination(target, {}), target);
    const entry = linkedIllustration(ctx, art.id, 'motiv');
    assert.equal(entry.version, null);
    assert.equal(entry.selectDrawing, true);
    const data = entry.data;
    const page = data.pages[0];
    assert.deepEqual(inspectDesign(data), []);
    assert.deepEqual(data.size, {id: 'custom', width: 1600, height: 1600});
    assert.equal(page.background, 'transparent');
    assert.equal(page.template, 'blank');
    assert.equal(page.alt, art.label);
    assert.equal(originalLink(page, privatePath, data.size), undefined);
    assert.deepEqual(
      page.layers.map(l => l.label),
      art.labels
    );
    assert.equal(new Set(page.layers.map(l => l.group)).size, 1);
    assert.ok(page.layers.every(l => l.shape === 'vector'));
    const original = stockInks(page.layers);
    assert.deepEqual(
      page.layers.map(l => l.color),
      original
    );
    count += page.layers.length;
    page.layers[0].color = original[0] === '#000000' ? '#ff0000' : '#000000';
    const copy = isolatedIllustration(art.id);
    assert.notEqual(copy.id, entry.id);
    assert.equal(copy.data.pages[0].layers[0].color, original[0]);
  }
  assert.equal(count, 5616);
});
test('standalone artwork stays centered on the selected canvas and retains all native layers', () => {
  for (const [index, size] of designFormats.entries()) {
    const art = illustrations[index % illustrations.length];
    const drawing = isolatedIllustration(art.id, size).data;
    assert.deepEqual(drawing.size, designSize(size));
    assert.deepEqual(inspectDesign(drawing), []);
    const layers = drawing.pages[0].layers;
    assert.equal(layers.length, art.labels.length);
    const {x, y, w, h} = union(layers);
    assert.ok(x >= 0 && y >= 0 && x + w <= size.width && y + h <= size.height);
    assert.ok(
      Math.abs(2 * x + w - size.width) < 1.01 && Math.abs(2 * y + h - size.height) < 1.01,
      art.id + ' / ' + size.id
    );
  }
});
