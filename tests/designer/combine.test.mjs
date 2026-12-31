import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {newDesign} from '../../public/designer/templates.js';
import {createLayer} from '../../public/designer/layers.js';
import {canCombine, combineSession} from '../../public/designer/combine-shapes.js';
import {shapeRegions, combineContours} from '../../public/designer/combine-contours.js';
import {penCount, penFromLayer, segment} from '../../public/designer/pen-geometry.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';

const rect = (x, y, w, h, props = {}) => createLayer('shape', {x, y, w, h}, {shape: 'rect', ...props});
function scene(items) {
  const s = editorState({data: newDesign()});
  s.add(items);
  return s;
}
const circle = (x, y, d) => rect(x, y, d, d, {shape: 'ellipse'});
function area(paths, samples = 20) {
  let value = 0;
  for (const {knots: k, closed} of paths) {
    assert.ok(closed);
    let a = {x: k[0], y: k[1]};
    for (let i = 0; i < k.length; i += 6)
      for (let j = 1; j <= samples; j++) {
        const p = segment(k, i, j / samples).point;
        value += a.x * p.y - a.y * p.x;
        a = p;
      }
  }
  return Math.abs(value * 0.5);
}
function shapes(...layers) {
  const regions = shapeRegions(layers.map(l => penFromLayer(l)));
  return (op, base) => combineContours(regions, op, base);
}
test('rectangles share sides and corners, touching edges never create a filled sliver', () => {
  const box = rect(0, 0, 100, 100);
  for (const [x, y, w, h, overlap] of [
    [35, 30, 100, 100, 4550],
    [30, 0, 100, 100, 7000],
    [100, 0, 100, 100, 0],
    [100, 100, 100, 100, 0],
    [0, 0, 100, 100, 10000],
    [0, 0, 30, 60, 1800],
    [15, 15, 20, 20, 400]
  ]) {
    const f = shapes(box, rect(x, y, w, h));
    const sums = {
      merge: 10000 + w * h - overlap,
      intersect: overlap,
      minus: 10000 - overlap,
      xor: 10000 + w * h - 2 * overlap
    };
    for (const [op, a] of Object.entries(sums)) assert.ok(Math.abs(area(f(op)) - a) < 1e-6);
    assert.ok(Math.abs(area(f('minus', 1)) - (w * h - overlap)) < 1e-6);
  }
});
test('curves survive crossings, tangent contact and cuts, including holes and reversed subtraction', () => {
  const cut = shapes(rect(40, 0, 160, 100), circle(20, 30, 40), circle(180, 30, 40), circle(87, 42, 16));
  const coupon = cut('minus');
  assert.equal(coupon.length, 2);
  assert.ok(penCount(coupon) < 20);
  assert.ok(Math.abs(area(coupon, 90) - (16000 - Math.PI * (400 + 64))) < 0.7);
  assert.deepEqual(cut('intersect'), []);
  const cross = shapes(circle(0, 0, 100), circle(50, 0, 100));
  assert.equal(penCount(cross('intersect')), 4);
  assert.ok(Math.abs(area(cross('xor')) - 2 * area(cross('minus'))) < 0.1);
  assert.equal(shapes(circle(0, 0, 100), circle(100, 0, 100))('merge').length, 2);
  const hole = shapes(rect(0, 0, 100, 100, {shape: 'ring'}), circle(25, 25, 50));
  assert.equal(hole('merge').length, 3);
  assert.deepEqual(hole('intersect'), []);
});
test('each layer uses its own fill rule and multiple overlapping shapes combine predictably', () => {
  const asPath = (...a) => penFromLayer(rect(...a)).paths[0];
  for (const rule of ['evenodd', 'nonzero']) {
    const regions = shapeRegions([
      {rule, paths: [asPath(0, 0, 100, 100), asPath(20, 20, 60, 60)]},
      {rule: 'evenodd', paths: [asPath(25, 25, 50, 50)]}
    ]);
    assert.equal(Math.round(area(combineContours(regions, 'intersect'))), rule === 'evenodd' ? 0 : 2500);
  }
  const boxes = shapes(rect(0, 0, 10, 10), rect(2, 0, 10, 10), rect(4, 0, 10, 10));
  for (const [op, n] of Object.entries({merge: 140, xor: 100, intersect: 60, minus: 20}))
    assert.equal(Math.round(area(boxes(op))), n);
});
test('rotation, fill and stack survive a compound edit, page variants keep originals, undo restores selection', () => {
  const base = rect(60, 40, 210, 120, {angle: 23, color: '#179355', group: 'ticket'});
  const cut = circle(161, 60, 88);
  cut.color = '#981515';
  cut.group = 'ticket';
  const label = createLayer('text', {x: 10, y: 15, w: 240, h: 30});
  const s = scene([base, label, cut]);
  s.select([cut.id, base.id]);
  const before = structuredClone(s.data);
  const session = combineSession(s);
  const preview = session.result('minus');
  assert.deepEqual(s.data, before);
  assert.equal(preview.layer.shape, 'vector');
  assert.equal(preview.layer.angle, 0);
  assert.equal(preview.layer.color, base.color);
  assert.equal(preview.layer.group, undefined);
  assert.ok(penCount(preview.layer.vector.paths) < 25);
  assert.equal(session.result('merge', 1).page.layers[0].id, label.id);
  session.commit('minus', 0, true);
  assert.equal(s.index, 1);
  assert.deepEqual(s.data.pages[0], before.pages[0]);
  assert.deepEqual(s.page, preview.page);
  inspectDesign(s.data);
  assert.throws(() => session.commit('merge'), /geändert/);
  s.travel('undo');
  assert.deepEqual(s.data, before);
  assert.equal(s.index, 0);
  assert.deepEqual(s.ids, [cut.id, base.id]);
  session.commit('merge', 1);
  assert.equal(s.item.id, cut.id);
  assert.equal(s.item.color, cut.color);
  assert.equal(s.layers.length, 2);
  s.travel('undo');
  assert.deepEqual(s.data, before);
});
test('locked, hidden, line-art, empty and oversized operations leave their source untouched', () => {
  const a = rect(0, 0, 100, 100),
    b = rect(150, 0, 20, 20);
  for (const fix of [
    {outline: true},
    {locked: true},
    {hidden: true},
    {opacity: 0},
    {shape: 'ink'},
    {type: 'photo'}
  ]) {
    assert.equal(canCombine([a, {...b, ...fix}]), false);
  }
  assert.equal(canCombine(Array(17).fill(a)), false);
  const s = scene([a, b]);
  const data = structuredClone(s.data);
  const session = combineSession(s);
  assert.equal(session.result('intersect'), null);
  assert.throws(() => session.commit('intersect'), /Fläche/);
  assert.throws(() => session.result('minus', 2), /Grundform/);
  assert.deepEqual(data, s.data);
});
