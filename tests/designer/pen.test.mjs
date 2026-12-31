import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {newDesign} from '../../public/designer/templates.js';
import {createLayer} from '../../public/designer/layers.js';
import {inspectDesign, designShapes} from '../../modules/workflows/design-model.mjs';
import {
  canTrace,
  penFromLayer,
  penLayer,
  penPoint,
  penCount,
  segment,
  splitPen,
  moveNode,
  dragControl,
  nodeCurve,
  distance
} from '../../public/designer/pen-geometry.js';
import {penSession} from '../../public/designer/pen-session.js';
import {readPath} from '../../public/designer/vector-curves.js';
import {penOverlay} from '../../public/designer/pen-view.js';

const box = {x: 150, y: 270, w: 310, h: 195};
const close = (v, n, t = 0.015) => assert.ok(Math.abs(v - n) < t, v + ' ≈ ' + n);
test('subdivision at an arbitrary point preserves every location on the original cubic and closing edge', () => {
  for (const t of [0.125, 0.5, 0.75]) {
    const src = readPath('M-3.1 0C0 20 80 20 100 0C80 -50 30 -28 -3.1 0Z')[0];
    for (const at of [0, 6]) {
      const target = structuredClone(src);
      assert.equal(splitPen(target, at, t), at + 6);
      for (let i = 0; i <= 200; i++) {
        const u = i / 200,
          original = segment(src.knots, at, u).point;
        const next =
          u < t ? segment(target.knots, at, u / t) : segment(target.knots, at + 6, (u - t) / (1 - t));
        close(distance(original, next.point), 0, 1e-8);
      }
    }
  }
  const line = readPath('M2 5 L8 17')[0];
  splitPen(line, 0);
  assert.deepEqual(line.knots.slice(6, 12), [5, 11, 5, 11, 5, 11]);
  assert.equal(splitPen(line, 12), null);
});
test('handles can move together and independently, corners collapse at the anchor', () => {
  const path = readPath('M0 0L45 18 L90 0')[0],
    k = path.knots;
  nodeCurve(path, 6, true);
  const left = penPoint(k, 8),
    p = penPoint(k, 6);
  assert.ok(left.x < 45 && left.y === 18);
  dragControl(k, 6, 4, {x: 45, y: 50});
  assert.equal(k[8], 45);
  close(distance(p, penPoint(k, 8)), distance(p, left));
  const saved = penPoint(k, 8);
  dragControl(k, 6, 4, {x: 15, y: 25}, true);
  assert.deepEqual(penPoint(k, 8), saved);
  moveNode(k, 6, {x: 75, y: 16});
  assert.deepEqual(penPoint(k, 10), {x: 45, y: 23});
  nodeCurve(path, 6, false);
  assert.deepEqual(k.slice(6, 12), [75, 16, 75, 16, 75, 16]);
});
test('existing editable shapes keep their origin, rotation and identity after converting to a path', () => {
  const doc = newDesign();
  let count = 0;
  for (const shape of Object.keys(designShapes)) {
    const item = createLayer('shape', box, {shape, angle: 37, opacity: 0.73, label: 'Signet'});
    if (!canTrace(item)) continue;
    const before = penFromLayer(item, doc.size);
    const target = penLayer(before, item, item.id);
    doc.pages[0].layers = [target];
    inspectDesign(doc);
    assert.equal(target.id, item.id);
    assert.equal(target.angle, 37);
    assert.equal(target.opacity, item.opacity);
    const after = penFromLayer(target, doc.size);
    assert.equal(penCount(before.paths), penCount(after.paths));
    for (let i = 0; i < before.paths.length; i++)
      for (const [j, n] of before.paths[i].knots.entries()) close(n, after.paths[i].knots[j], 0.1);
    count++;
  }
  assert.ok(count >= 23);
});
test('pen gestures are cancellable, subpaths stay independent and the whole object is one editor undo', () => {
  const s = editorState({data: newDesign()});
  const edit = penSession(s);
  assert.throws(() => edit.commit(), /zwei Punkte/);
  const triangle = offset => {
    for (const [x, y] of [
      [15, 15],
      [100, 15],
      [45, 80]
    ])
      edit.change(() => edit.add({x: x + offset, y}));
    edit.change(edit.toggleClosed);
  };
  triangle(0);
  edit.select(-1);
  triangle(60);
  assert.deepEqual(
    edit.data.paths.map(p => p.closed),
    [true, true]
  );
  edit.begin();
  edit.split(1, 0);
  assert.equal(penCount(edit.data.paths), 7);
  edit.cancel();
  assert.equal(penCount(edit.data.paths), 6);
  edit.change(() => edit.split(0, 6));
  edit.nudge(10, 0);
  edit.curve(true);
  const after = structuredClone(edit.data);
  assert.ok(penOverlay(edit, p => p).some(hit => hit.kind === 'control'));
  edit.change(edit.remove);
  edit.undo();
  assert.deepEqual(edit.data, after);
  assert.equal(s.layers.length, 0);
  edit.commit();
  inspectDesign(s.data);
  assert.equal(s.layers[0].vector.paths.length, 2);
  const id = s.layers[0].id;
  s.travel('undo');
  assert.equal(s.layers.length, 0);
  s.travel('redo');
  assert.equal(s.layers[0].id, id);
  const open = penSession(s, s.item);
  assert.equal(open.commit(), false);
  s.rename(s.item, 'Eigene Form');
  assert.throws(() => open.commit(), /geändert/);
});
