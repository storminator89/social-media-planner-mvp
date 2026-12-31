import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDesign, validCorners} from '../../modules/workflows/design-model.mjs';
import {designFormats, designSize} from '../../modules/workflows/design-formats.mjs';
import {adaptPage, newDesign, templateById} from '../../public/designer/templates.js';
import {editorState} from '../../public/designer/state.js';
import {photoPlacement} from '../../public/designer/photo-geometry.js';
import {
  smartFit,
  applyMockup,
  checkMockup,
  currentMockup,
  dragPrint,
  mockupPage,
  printSettings,
  readPrint,
  reviseMockup,
  scenes
} from '../../public/designer/mockup-model.js';
import {mockupSources, saveArtwork} from '../../public/designer/mockup-art.js';

const sample = () => newDesign(templateById('blackfriday-offer'));
const source = 'media:offer';
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.05, a + ' ≈ ' + b);
test('each physical printing area stays inside all channel formats and large custom banners', () => {
  const sizes = [
    ...designFormats,
    {id: 'custom', width: 4096, height: 700},
    {id: 'custom', width: 720, height: 4000}
  ].map(designSize);
  for (const size of sizes)
    for (const key of Object.keys(scenes)) {
      const page = mockupPage(size, key, source);
      assert.deepEqual(inspectDesign({schema: 1, name: 'Beispiel', size, pages: [page]}), ['offer']);
      const {print} = currentMockup(page);
      const scene = page.layers.at(-2);
      assert.equal(scene.locked, true);
      assert.equal(print.locked, false);
      assert.ok(validCorners(print.projection.corners));
      for (let i = 0; i < 8; i += 2) {
        const x = print.x + (print.w * print.projection.corners[i]) / 10000,
          y = print.y + (print.h * print.projection.corners[i + 1]) / 10000;
        assert.ok(x >= 0 && y >= 0 && x <= size.width && y <= size.height);
        assert.ok(Math.abs(x - scene.x - (scene.w * scenes[key].area[i]) / 1122) < 0.3);
        assert.ok(Math.abs(y - scene.y - (scene.h * scenes[key].area[i + 1]) / 1402) < 0.3);
      }
    }
});
test('fit, bleed and stretch use the printed aspect rather than the tilted photo bounds', () => {
  const size = sample().size,
    box = {w: 2700, h: 700};
  const get = mode =>
    currentMockup(mockupPage(size, 'paper', source, {...printSettings('paper'), mode})).print;
  const item = get('contain');
  const fit = photoPlacement(item, box);
  close(fit.w, item.w);
  assert.ok(fit.h < item.h);
  const fill = photoPlacement(get('cover'), box);
  close(fill.h, item.h);
  assert.ok(fill.w > item.w);
  const stretch = photoPlacement(get('stretch'), box);
  close(stretch.h, item.h);
  close(stretch.w, item.w);
  const moved = dragPrint(item, box, {x: 540, y: 550}, {x: 540, y: 590});
  assert.equal(moved.x, 0.5);
  assert.ok(moved.y > 0.5 && moved.y < 1);
  assert.deepEqual(readPrint(item), {...printSettings('paper'), mode: 'contain'});
});
test('replace an imprint, change scenes and undo while preserving unrelated layers and edits', () => {
  const s = editorState({data: sample()});
  const initial = structuredClone(s.data);
  const page = mockupPage(s.size, 'bag', source);
  const print = currentMockup(page).print;
  print.x = 22;
  print.filter = 'warm';
  page.layers.push({...initial.pages[0].layers.find(l => l.type === 'text'), id: 'title'});
  applyMockup(s, 1, page);
  assert.deepEqual(s.data.pages[0], initial.pages[0]);
  assert.equal(s.item.id, 'mockup-print');
  const a = reviseMockup(page, mockupPage(s.size, 'bag', 'media:next'), printSettings('bag'));
  assert.equal(currentMockup(a).print.source, 'media:next');
  assert.equal(a.layers[1].x, 22);
  assert.equal(a.layers[1].filter, 'warm');
  const b = reviseMockup(a, mockupPage(s.size, 'cup', 'art:bloom'), printSettings('cup'));
  assert.equal(b.layers.at(-1).id, 'title');
  applyMockup(s, 1, b, true);
  assert.equal(currentMockup(s.page).key, 'cup');
  s.travel('undo');
  assert.deepEqual(s.page, page);
  s.travel('undo');
  assert.deepEqual(s.data, initial);
  s.travel('redo');
  assert.equal(currentMockup(s.page).key, 'bag');
});
test('reject invalid print settings and an eleventh page before any media write', () => {
  const data = sample(),
    base = mockupPage(data.size, 'board', source);
  for (const patch of [
    {scale: 251},
    {scale: 19.2},
    {scale: 0},
    {aspect: 0},
    {stretch: 'true'},
    {url: 'not-an-asset'}
  ]) {
    const page = structuredClone(base);
    Object.assign(currentMockup(page).print.projection.imprint, patch);
    assert.throws(() => checkMockup(data, 1, page, false));
  }
  data.pages = Array(10).fill(base);
  assert.throws(() => checkMockup(data, 10, base, false), /zehn/);
  assert.doesNotThrow(() => checkMockup(data, 9, base, true));
});
test('avoid stretching a square in a phone and keep registration during channel resize', () => {
  const sizes = [
    {id: 'custom', width: 1080, height: 1350},
    {id: 'custom', width: 1920, height: 560},
    {id: 'custom', width: 1080, height: 1920}
  ];
  const settings = smartFit('phone', {display: '#4524af', box: {w: 1000, h: 1000}});
  assert.equal(settings.mode, 'contain');
  const page = mockupPage(sizes[0], 'phone', source, settings);
  const a = adaptPage(page, sizes[0], sizes[1]),
    b = adaptPage(a, sizes[1], sizes[2]);
  assert.deepEqual(a, mockupPage(sizes[1], 'phone', source, settings));
  assert.deepEqual(b, mockupPage(sizes[2], 'phone', source, settings));
  assert.equal(currentMockup(b).print.projection.imprint.display, '#4524af');
  currentMockup(b).print.projection.imprint.display = 'invalid';
  assert.throws(() => checkMockup(sample(), 0, b, true));
});
test('use selected artwork, deduplicate private logos and reuse snapshots within the same editor only', async () => {
  const s = editorState({data: sample()});
  s.select([s.page.layers[0].id]);
  const host = {
    images: () => [
      {name: 'Kaffee', type: 'image/png', alt: 'Kaffee', id: 'logo', url: '/api/planner/media/logo'}
    ]
  };
  let count = 0;
  const library = {
    index: {market: {kits: [{brand: 'Test', logo: 'media:logo', variants: ['media:brand2']}]}},
    upload: async () => ({id: 'm' + ++count})
  };
  const ctx = {s, library, host, pictures: {load: async () => true}};
  const items = mockupSources(ctx, 0);
  assert.equal(items[0].selection, true);
  assert.equal(items[0].page.background, 'transparent');
  assert.equal(items.filter(o => o.source === 'media:logo').length, 1);
  assert.ok(items.some(o => o.source === 'media:brand2'));
  const proof = {image: {toBlob: fn => fn(new Blob(['test']))}, fingerprint: 'picture', alt: 'Beispiel'};
  await assert.rejects(saveArtwork(ctx, proof, () => false));
  assert.equal(count, 0);
  assert.equal(await saveArtwork(ctx, proof, () => true), 'media:m1');
  assert.equal(await saveArtwork(ctx, proof, () => true), 'media:m1');
  assert.equal(await saveArtwork({...ctx, pictures: {...ctx.pictures}}, proof, () => true), 'media:m2');
});
