import test from 'node:test';
import assert from 'node:assert/strict';
import {newDesign, templateById, resizeDesign} from '../../public/designer/templates.js';
import {editorState} from '../../public/designer/state.js';
import {createLayer, copies, containsPoint, rotate, center} from '../../public/designer/layers.js';
import {
  gridBox,
  layouts,
  gridState,
  gridLayers,
  commitGrid,
  exchangePhotos
} from '../../public/designer/grids.js';
import {
  focalPoint,
  focusPhoto,
  photoPlacement,
  panPhoto,
  zoomPhoto,
  cropAspect
} from '../../public/designer/photo-geometry.js';
import {photoTone} from '../../public/designer/photo-paint.js';
import {autoTone} from '../../public/designer/photo-tools.js';
import {applyPhotoLook, layerStyle, applyStyle} from '../../public/designer/styling.js';
import {backgroundMask, visibleBox} from '../../public/designer/matte.js';
import {replaceProductPhoto} from '../../public/designer/offers.js';
import {
  inspectDesign,
  photoFilters,
  photoFrames,
  collageLayouts
} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.016, `${a} ≠ ${b}`);
const photo = (props = {}) =>
  createLayer('photo', {x: 0, y: 0, w: 240, h: 360}, {source: 'art:gelato', ...props});
function image(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set(pixel(i % width, Math.floor(i / width)), i * 4);
  return {data, width, height};
}
const dark = [20, 22, 25, 255],
  light = [245, 244, 240, 255],
  clear = [0, 0, 0, 0];

test('the automatic background mask follows connected pixels, manual selection reaches enclosed regions', () => {
  const img = image(15, 15, (x, y) =>
    x < 2 || x > 12 || y < 2 || y > 12 || (x === 7 && y === 7) ? light : dark
  );
  const old = img.data.slice(),
    inner = 7 * 15 + 7;
  const auto = backgroundMask(img, 18);
  assert.equal(auto[0], 0);
  assert.equal(auto[inner], 255);
  assert.equal(auto[inner + 1], 255);
  const manual = backgroundMask(img, 18, {x: 0.5, y: 0.5});
  assert.equal(manual[inner], 0);
  assert.equal(manual[0], 255);
  assert.deepEqual(img.data, old);
  const alpha = image(30, 40, (x, y) => (x >= 4 && x <= 10 && y >= 23 && y <= 25 ? dark : clear));
  assert.deepEqual(visibleBox(alpha), {x: 4, y: 23, w: 7, h: 3});
  assert.equal(visibleBox(image(5, 5, () => clear)), null);
  assert.ok(backgroundMask(alpha, 100).every(m => m === 255));
  assert.ok(backgroundMask(alpha, 100, {x: 0, y: 0}).every(m => m === 255));
});
test('tone and locally computed focus ignore transparent padding and retain manual adjustments', () => {
  const padding = image(22, 20, () => clear);
  assert.deepEqual(autoTone(padding.data), {brightness: 1, saturation: 1, contrast: 1});
  assert.ok(autoTone(image(10, 10, () => dark).data).brightness > 1);
  assert.ok(autoTone(image(10, 10, () => light).data).brightness < 1);
  for (const background of [light, clear]) {
    const img = image(100, 50, (x, y) => (x > 71 && x < 87 && y > 10 && y < 39 ? dark : background));
    const focus = focalPoint(img);
    assert.ok(focus.x > 0.73 && focus.x < 0.88);
    near(focus.y, 0.5);
    const proposal = focusPhoto(photo(), {w: 100, h: 50}, focus);
    assert.ok(proposal.panX > 0.8 && proposal.panX <= 1);
  }
  for (const filter of Object.keys(photoFilters)) {
    const item = photo({
      filter,
      brightness: 0.8,
      saturation: 1.6,
      contrast: 0.7,
      temperature: 0.1,
      intensity: 0
    });
    assert.deepEqual(photoTone(item), {
      brightness: 0.8,
      contrast: 0.7,
      saturation: 1.6,
      temperature: 0.1,
      hue: 0
    });
    item.intensity = 1;
    assert.ok(Object.values(photoTone(item)).every(Number.isFinite));
  }
  assert.equal(photoTone(photo({filter: 'noir'})).saturation, 0);
});
test('cover crops cover every corner at any rotation, including extreme pans and mirrored zoom', () => {
  const src = {w: 900, h: 600};
  for (let tilt = -180; tilt <= 180; tilt += 5)
    for (const panX of [0, 0.5, 1])
      for (const panY of [0, 1]) {
        const item = photo({tilt, panX, panY});
        const p = photoPlacement(item, src);
        for (const x of [0, item.w])
          for (const y of [0, item.h]) {
            const corner = rotate({x, y}, center(item), -tilt);
            assert.ok(corner.x >= p.x - 0.001 && corner.x <= p.x + p.w + 0.001);
            assert.ok(corner.y >= p.y - 0.001 && corner.y <= p.y + p.h + 0.001);
          }
      }
  const item = photo({angle: 45, tilt: 30, zoom: 2, flip: true, flipY: true});
  const c = center(item);
  const moved = panPhoto(item, src, c, rotate({x: c.x + 14, y: c.y}, c, 75));
  assert.ok(moved.panX > 0.5);
  near(moved.panY, 0.5);
  const zoom = zoomPhoto(moved, src, 3, c);
  const before = photoPlacement(moved, src),
    after = photoPlacement(zoom, src);
  near((c.x - before.x) / before.w, (c.x - after.x) / after.w);
  near(zoomPhoto(item, src, 10).zoom, 5);
  const square = cropAspect(item, 1);
  near(square.w, square.h);
  assert.deepEqual(center(square), center(item));
});
test('selection respects visible masks and style copy preserves source, crop and linked price frames', () => {
  for (const frame of Object.keys(photoFrames)) {
    const l = photo({frame, angle: 15});
    assert.equal(containsPoint(l, center(l)), true, frame);
    if (!['rect', 'ticket', 'postage'].includes(frame))
      assert.equal(containsPoint(l, rotate({x: 1, y: 1}, center(l), 15)), false, frame);
  }
  const doc = newDesign(templateById('sonic')),
    p = doc.pages[0];
  const target = p.layers.find(l => l.id === 'item0-photo');
  const source = photo({
    filter: 'paper',
    temperature: 0.7,
    border: 0.05,
    frame: 'petals',
    edgeColor: '#eeff66'
  });
  Object.assign(target, {angle: 37, zoom: 3, panX: 0.9, frame: 'heart', flipY: true});
  const id = target.source;
  applyPhotoLook(target, source);
  assert.equal(target.frame, 'heart');
  applyStyle(target, layerStyle(source));
  assert.equal(target.frame, 'petals');
  assert.equal(target.source, id);
  assert.equal(target.zoom, 3);
  assert.equal(target.flipY, true);
  replaceProductPhoto(p, 'item0', 'media:changed');
  assert.equal(target.angle, 37);
  assert.equal(target.zoom, 1);
  assert.equal(target.frame, 'petals');
  assert.equal(target.filter, 'paper');
  target.locked = true;
  assert.throws(() => replaceProductPhoto(p, 'item0', 'media:other'), /entsperren/);
  assert.deepEqual(inspectDesign(doc), ['changed']);
});
test('every grid is disjoint and stays in bounds across all presets, even with thick gutters', () => {
  assert.deepEqual(Object.keys(layouts), Object.keys(collageLayouts));
  for (const [layout, [, cells]] of Object.entries(layouts)) {
    assert.equal(cells.length, collageLayouts[layout]);
    for (const size of designFormats)
      for (const gap of [0, 5]) {
        const boxes = cells.map((_, slot) => gridBox({layout, slot, gap, inset: gap ? 12 : 0}, size));
        for (const [i, p] of boxes.entries()) {
          assert.ok(p.x >= 0 && p.y >= 0 && p.w > 0 && p.h > 0);
          assert.ok(p.x + p.w <= size.width + 0.001 && p.y + p.h <= size.height + 0.001);
          for (const q of boxes.slice(i + 1)) {
            assert.ok(
              p.x + p.w <= q.x + 0.001 ||
                p.y + p.h <= q.y + 0.001 ||
                q.x + q.w <= p.x + 0.001 ||
                q.y + q.h <= p.y + 0.001
            );
          }
        }
      }
  }
});
test('collage edits are reversible, respect locks and can be adapted to a new format', () => {
  const data = newDesign(templateById('weekend'));
  const s = editorState({data});
  const draft = gridState(s);
  draft.options.layout = 'wall';
  commitGrid(s, draft, true);
  assert.equal(s.index, 1);
  assert.equal(s.layers.length, 6);
  const id = s.item.grid.id;
  const copied = copies(s.layers, 20);
  assert.notEqual(copied[0].grid.id, id);
  assert.ok(copied.every(l => l.grid.id === copied[0].grid.id));
  assert.equal(copies([s.item], 20)[0].grid, undefined);
  const earlier = structuredClone(s.layers);
  const edit = gridState(s, s.item.grid);
  edit.options.layout = 'quad';
  exchangePhotos(edit.cells[0], edit.cells[1]);
  assert.deepEqual(s.layers, earlier);
  assert.equal(gridLayers(edit, s.size)[0].source, earlier[1].source);
  commitGrid(s, edit, false);
  assert.equal(s.layers.length, 4);
  s.travel('undo');
  assert.deepEqual(s.layers, earlier);
  const target = designFormats.find(f => f.id === 'instagram-story');
  const next = resizeDesign(s.data, target);
  for (const cell of next.pages[1].layers) {
    const base = gridBox(cell.grid, target);
    for (const key of ['x', 'y', 'w', 'h']) near(cell[key], base[key]);
  }
  inspectDesign(next);
  s.layers[1].locked = true;
  assert.throws(() => gridState(s, s.item.grid), /entsperren/);
});
