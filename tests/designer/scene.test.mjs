import test from 'node:test';
import assert from 'node:assert/strict';
import {findPanel} from '../../public/designer/scene-detect.js';
import {
  asScene,
  sceneSize,
  centeredSurface,
  panelAspect,
  sceneData,
  scenePlate,
  planeLayer
} from '../../public/designer/scene-model.js';
import {
  sameScene,
  currentMockup,
  smartFit,
  mockupPage,
  reviseMockup
} from '../../public/designer/mockup-model.js';
import {adaptPage} from '../../public/designer/templates.js';
import {designFormats, designSize} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign, validCorners} from '../../modules/workflows/design-model.mjs';
const source = 'media:shop',
  image = 'media:logo';
const geometry = {
  width: 1440,
  height: 1800,
  corners: [2400, 1600, 7700, 1640, 7460, 7690, 1890, 7540],
  aspect: 8200,
  curve: 0,
  wrap: 0,
  shade: 0,
  radius: 2,
  ink: true
};
const kit = () => asScene(sceneData('Tafel', source, geometry));
const photo = (w, h, bright) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = bright(x, y);
      data.set([c, c, c, 255], (y * w + x) * 4);
    }
  return {data, width: w, height: h};
};
test('neutral-panel detection ignores flat and fragmented images, and recovers four corners with a shadow', () => {
  assert.equal(findPanel(photo(164, 196, () => 240)), null);
  assert.equal(findPanel(photo(200, 254, (x, y) => (x % 12 < 8 && y % 12 < 8 ? 235 : 5))), null);
  const corners = findPanel(
    photo(240, 320, (x, y) => {
      if (y >= 50 && y < 265 && x >= Math.round(52 - y * 0.06) && x < 199) return x + y > 330 ? 181 : 236;
      return 40;
    })
  );
  assert.ok(validCorners(corners));
  const points = [49, 50, 199, 50, 199, 265, 36, 265];
  for (let i = 0; i < 8; i++) assert.ok(Math.abs(((i % 2 ? 320 : 240) * corners[i]) / 10000 - points[i]) < 3);
  assert.equal(findPanel({data: [], width: 1000, height: 1000}), null);
});
test('convert a local image to bounded dimensions and keep manual aspect control independent of the points', () => {
  const size = sceneSize({naturalWidth: 3600, naturalHeight: 4500});
  assert.deepEqual(size, {id: 'custom', width: 1440, height: 1800});
  assert.throws(() => sceneSize({naturalWidth: 10000, naturalHeight: 600}));
  for (const ratio of [0.2, 1.8, 0.7, 1, 1.2]) {
    const f = {...size, corners: centeredSurface(size, ratio)};
    assert.ok(validCorners(f.corners));
    assert.ok(Math.abs(panelAspect(f) / 10000 - ratio) < 0.001);
    assert.equal(scenePlate(f, 'art', {w: 900, h: 1600}).aspect, 5625);
    assert.equal(scenePlate(f, '10000').aspect, 10000);
    assert.equal(scenePlate(f, 'auto').aspect, panelAspect(f));
  }
});
test('a scene stores the private photo alone, never the temporary artwork or an origin', () => {
  const key = kit(),
    art = {box: {w: 800, h: 1000}, source: image};
  const page = mockupPage(designSize(designFormats[0]), key, image, smartFit(key, art));
  const print = planeLayer(key, art);
  assert.equal(print.source, image);
  assert.equal(print.blend, 'multiply');
  const current = currentMockup(page);
  assert.ok(sameScene(key, current.key));
  assert.ok(!sameScene(key, 'phone'));
  assert.ok(!sameScene(key, {...key, source: 'media:other'}));
  const saved = sceneData(key.name, key.source, key.surface);
  assert.deepEqual(inspectDesign(saved), ['shop']);
  assert.throws(() => sceneData('Fehler', 'art:mockboard', geometry));
  assert.throws(() => sceneData('   ', source, geometry));
  assert.throws(() => sceneData('X', source, {...geometry, width: 42000}));
  const duplicate = structuredClone(saved);
  duplicate.pages.push(saved.pages[0]);
  assert.throws(() => asScene(duplicate));
  const invalid = structuredClone(saved);
  invalid.pages[0].layers.push(print);
  assert.throws(() => asScene(invalid));
});
test('an independent print stays registered across every channel after the source scene changes', () => {
  const key = kit(),
    size = designSize(designFormats[0]);
  const page = mockupPage(size, key, image);
  key.surface.corners[0] = 3400;
  assert.equal(currentMockup(page).key.surface.corners[0], 2400);
  const moved = reviseMockup(page, mockupPage(size, key, image), smartFit(key));
  assert.equal(currentMockup(moved).key.surface.corners[0], 3400);
  for (const format of designFormats) {
    const dest = designSize(format),
      updated = adaptPage(page, size, dest);
    const ref = mockupPage(dest, kit(), image);
    assert.deepEqual(updated, ref);
    assert.deepEqual(inspectDesign({schema: 1, name: 'Tafel', size: dest, pages: [updated]}).sort(), [
      'logo',
      'shop'
    ]);
  }
});
