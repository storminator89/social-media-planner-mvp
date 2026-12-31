import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDesign, validCorners} from '../../modules/workflows/design-model.mjs';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {editorState} from '../../public/designer/state.js';
import {
  flatProjection,
  projectionStyles,
  planeProjection,
  projectPoint,
  inverseProjection,
  changeCorner,
  moveSurface,
  surfacePoint,
  surfaceOutline
} from '../../public/designer/projection.js';
import {localPoint, localOffset} from '../../public/designer/projection-stage.js';
import {bendPixels} from '../../public/designer/project-raster.js';
import {setProjection} from '../../public/designer/projection-dialog.js';
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.00001, a + ' / ' + b);
const values = Object.values(projectionStyles).map(v => v[1]);
const sample = () => newDesign(templateById('blackfriday-offer'));
const photo = doc => doc.pages[0].layers.find(l => l.id === 'item0-photo');
const rgba = (width, height) => ({width, height, data: new Uint8ClampedArray(width * height * 4)});

test('projective mapping reaches the four corners and reverses across the whole plane', () => {
  for (const value of values) {
    const f = planeProjection(value.corners),
      inv = inverseProjection(f);
    for (const [i, [u, v]] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ].entries()) {
      const p = projectPoint(f, u, v);
      close(p.x, value.corners[i * 2] / 10000);
      close(p.y, value.corners[i * 2 + 1] / 10000);
    }
    for (let i = 0; i < 24; i++)
      for (let j = 0; j < 24; j++) {
        const x = i / 23,
          y = j / 23;
        const p = projectPoint(f, x, y),
          q = projectPoint(inv, p.x, p.y);
        close(q.x, x);
        close(q.y, y);
        const s = surfacePoint(f, value, x, y);
        assert.ok(Number.isFinite(s.x + s.y));
      }
    for (const p of surfaceOutline(value))
      assert.ok(p.x >= -1e-8 && p.x <= 1.00001 && p.y >= -1e-8 && p.y <= 1.00001);
  }
  const box = {x: 76, y: -49, w: 820, h: 104, angle: 31};
  const one = localPoint(box, 0.03, 0.18),
    two = localPoint(box, 0.91, 0.46);
  const v = localOffset(box, two.x - one.x, two.y - one.y);
  close(v.x, 8800);
  close(v.y, 2800);
});
test('a corner cannot cross a neighbour even during a drag beyond the canvas', () => {
  for (const p of values) {
    for (let j = 0; j < 4; j++)
      for (const x of [-5000, 0, 5000, 10000, 15000])
        for (const y of [-5000, 0, 5000, 10000, 15000])
          assert.ok(validCorners(changeCorner(p.corners, j, x, y)));
    assert.ok(validCorners(moveSurface(p.corners, -50000, 5000)));
  }
  assert.ok(!validCorners([0, 0, 10000, 10000, 10000, 0, 0, 10000]));
  assert.ok(!validCorners([0, 0, 50, 0, 10000, 10000, 0, 10000]));
});
test('identity preserves pixels, transparent ink stays clean and curved edges have no gaps inside the print', () => {
  const raw = rgba(96, 64);
  for (let i = 0; i < raw.data.length; i += 4) raw.data.set([i % 255, (i >> 2) % 255, 188, 255], i);
  assert.deepEqual(bendPixels(raw, rgba(96, 64), flatProjection).data, raw.data);
  const split = rgba(2, 1);
  split.data.set([255, 28, 12, 255, 0, 0, 255, 0]);
  const result = bendPixels(split, rgba(301, 32), flatProjection);
  const midpoint = result.data.slice(150 * 4, 150 * 4 + 4);
  assert.deepEqual([...midpoint.slice(0, 3)], [255, 28, 12]);
  assert.ok(Math.abs(midpoint[3] - 128) <= 1);
  for (const p of values) {
    const target = bendPixels(raw, rgba(137, 214), p);
    const plane = planeProjection(p.corners);
    for (let i = 1; i < 30; i++)
      for (let j = 1; j < 30; j++) {
        const {x, y} = surfacePoint(plane, p, i / 30, j / 30);
        const alpha = target.data[4 * (Math.floor(y * 214) * 137 + Math.floor(x * 137)) + 3];
        assert.equal(alpha, 255);
      }
  }
});
test('only photo layers accept strictly bounded projection settings', () => {
  const doc = sample(),
    item = photo(doc);
  for (const value of values) {
    item.projection = structuredClone(value);
    inspectDesign(doc);
  }
  for (const bad of [
    {shade: 101},
    {wrap: 96},
    {curve: -46},
    {curve: NaN},
    {other: 'x'},
    {corners: [0, 0, 0, 0, 0, 0, 0, 0]},
    {corners: [0, 0, 10000, 0, 10000, 10000, 0, 10101]}
  ]) {
    item.projection = {...flatProjection, ...bad};
    assert.throws(() => inspectDesign(doc), TypeError);
  }
  delete item.projection;
  doc.pages[0].layers.find(l => l.type === 'text').projection = flatProjection;
  assert.throws(() => inspectDesign(doc), TypeError);
});
test('non-destructive application, copy, reset and undo preserve the exact source crop', () => {
  const doc = sample(),
    original = structuredClone(doc),
    s = editorState({data: doc});
  s.select(['item0-photo']);
  setProjection(s, projectionStyles.mug[1]);
  assert.equal(s.item.projection.curve, 12);
  setProjection(s, flatProjection, true);
  assert.equal(s.index, 1);
  assert.deepEqual(s.page, original.pages[0]);
  assert.equal(s.data.pages.length, 2);
  s.travel('undo');
  s.travel('undo');
  assert.deepEqual(s.data, original);
});
