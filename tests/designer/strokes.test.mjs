import {reshapeStroke, controlPoints, moveControl} from '../../public/designer/stroke-nodes.js';
import {recognizeStroke, curvePreset} from '../../public/designer/stroke-curves.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {designBrushes, strokePoints, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {
  createLayer,
  center,
  containsPoint,
  hits,
  rotate,
  rotateItems,
  scaleItems,
  copies
} from '../../public/designer/layers.js';
import {newDesign, resizeDesign} from '../../public/designer/templates.js';
import {defaultSize} from '../../modules/workflows/design-formats.mjs';
import {
  strokeGeometry,
  strokeWidth,
  cleanStroke,
  localPath,
  restroke,
  tracePath
} from '../../public/designer/stroke-geometry.js';
import {startStroke} from '../../public/designer/stroke-input.js';
import {drawStroke} from '../../public/designer/stroke-paint.js';
import {editorState} from '../../public/designer/state.js';
import {layerTitle} from '../../public/designer/layer-panel.js';
import {styledPage} from '../../public/designer/style-engine.js';
import {styleCatalog} from '../../public/designer/style-catalog.js';

const path = [
  {x: 100, y: 100},
  {x: 120, y: 300},
  {x: 460, y: 450}
];
const stroke = (brush = 'pen', width = 12, points = path) =>
  createLayer('shape', strokeGeometry(points, brush, width, true), {shape: 'ink', color: '#abcdef'});
const abs = item => localPath(item).map(({x, y}) => ({x: x + item.x, y: y + item.y}));
const near = (x, y) => assert.ok(Math.abs(x - y) < 0.1, x + ' does not match ' + y);
function samePath(layer, expected) {
  const actual = abs(layer);
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++) {
    near(actual[i].x, expected[i].x);
    near(actual[i].y, expected[i].y);
  }
}
test('all brushes are bounded, reversible editable layers, including single dots and straight lines', () => {
  const doc = newDesign();
  for (const brush of Object.keys(designBrushes))
    for (const points of [path, [path[0]], [path[0], {x: 510, y: 100}], [path[0], {x: 100, y: 490}]]) {
      const item = stroke(brush, 18, points);
      doc.pages[0].layers.push(item);
      samePath(item, points);
      assert.match(layerTitle(item), /Zeichnung/);
      near(strokeWidth(item), 18);
      assert.ok(containsPoint(item, points[0]), brush);
      const other = {...item, ...restroke(item, {brush: 'arrow', width: 25, smooth: false})};
      samePath(other, points);
      near(strokeWidth(other), 25);
      const [copy] = copies([item], 15);
      assert.notEqual(copy.id, item.id);
      assert.deepEqual(copy.stroke, item.stroke);
      samePath(
        copy,
        points.map(p => ({x: p.x + 15, y: p.y + 15}))
      );
    }
  inspectDesign(doc);
  const roundTrip = JSON.parse(JSON.stringify(doc));
  inspectDesign(roundTrip);
  assert.deepEqual(roundTrip, doc);
  const page = styledPage(doc.pages[0], styleCatalog[0]);
  assert.deepEqual(
    page.layers.map(l => l.stroke),
    doc.pages[0].layers.map(l => l.stroke)
  );
  inspectDesign(resizeDesign(doc, defaultSize('youtube')));
});
test('hit tests follow the curve and leave empty areas available for selecting an underlying photo', () => {
  const item = stroke('brush'),
    photo = createLayer('photo', {x: 0, y: 0, w: 600, h: 600});
  const empty = {x: 390, y: 110};
  assert.deepEqual(hits([photo, item], empty), [photo]);
  const curve = tracePath(path, true);
  const middle = curve[Math.floor(curve.length / 2)];
  assert.equal(hits([photo, item], middle)[0], item);
  const [turned] = rotateItems([item], center(item), 35);
  assert.ok(containsPoint(turned, rotate(middle, center(item), 35)));
  assert.ok(!containsPoint(turned, rotate(empty, center(item), 35)));
  const bigger = scaleItems([item], item, {...item, w: item.w * 2, h: item.h * 2})[0];
  near(strokeWidth(bigger), 24);
  assert.deepEqual(bigger.stroke, item.stroke);
});
test('sampling long or noisy input retains endpoints, corners and a hard ceiling on coordinates', () => {
  const raw = Array.from({length: 35000}, (_, i) => ({x: i / 35, y: 400 + 100 * Math.sin(i / 23)}));
  const clean = cleanStroke(raw, 8);
  assert.deepEqual(clean[0], raw[0]);
  assert.deepEqual(clean.at(-1), raw.at(-1));
  assert.ok(clean.length <= strokePoints && clean.length > 20);
  const line = raw.map(p => ({...p, y: 200}));
  assert.deepEqual(cleanStroke(line, 4), [line[0], line.at(-1)]);
  assert.deepEqual(cleanStroke(path, 25), path);
});
test('the eraser only removes visible, unlocked strokes and undoes an entire swipe in one step', () => {
  const data = newDesign(),
    photo = createLayer('photo', {x: 0, y: 0, w: 400, h: 400});
  const a = stroke(),
    b = stroke('neon', 26, [{x: 210, y: 85}]),
    hidden = stroke(),
    locked = stroke();
  hidden.hidden = true;
  locked.locked = true;
  const items = [photo, a, b, hidden, locked];
  data.pages[0].layers = items;
  const s = editorState({data});
  const erase = () => startStroke(s, {x: 40, y: 100}, {brush: 'erase'}, 0.8, null, () => {});
  const gesture = erase();
  gesture.move({x: 280, y: 100});
  assert.equal(gesture.removed.size, 2);
  gesture.clear();
  assert.deepEqual(s.layers, items);
  assert.equal(s.history.canUndo, false);
  gesture.finish();
  assert.deepEqual(s.layers, [photo, hidden, locked]);
  s.travel('undo');
  assert.deepEqual(s.layers, items);
  assert.equal(s.history.canUndo, false);
  s.travel('redo');
  assert.deepEqual(s.layers, [photo, hidden, locked]);
});
test('rendering uses numeric canvas operations with scale-safe positive widths', () => {
  for (const brush of Object.keys(designBrushes))
    for (const points of [path, [path[0]], [path[0], path[0]]]) {
      const calls = [];
      const ctx = new Proxy(
        {globalAlpha: 1},
        {
          get(target, key) {
            return (
              target[key] ??
              ((...args) => {
                calls.push(key);
                assert.ok(args.flat().every(Number.isFinite));
              })
            );
          }
        }
      );
      drawStroke(ctx, stroke(brush, 10, points));
      assert.ok(calls.includes('fill') || calls.includes('stroke'));
      assert.ok(ctx.lineWidth > 0);
    }
});
test('the shared validator requires a supported brush and a compact normalized point list', () => {
  const doc = newDesign(),
    item = stroke();
  const validate = layer => {
    doc.pages[0].layers = [layer];
    inspectDesign(doc);
  };
  validate(item);
  const changed = overrides => ({...item, stroke: {...item.stroke, ...overrides}});
  for (const brush of ['constructor', '__proto__', 'url(x)', '', null, {}])
    assert.throws(() => validate(changed({brush})));
  for (const points of [
    null,
    'path',
    [],
    [4],
    [1, 2, 3],
    [-1, 0],
    [1.3, 1],
    [10001, 0],
    [Infinity, 0],
    Array(strokePoints * 2 + 2).fill(1)
  ])
    assert.throws(() => validate(changed({points})));
  for (const width of [-1, 0, 0.4, 100001, NaN]) assert.throws(() => validate(changed({width})));
  assert.throws(() => validate(changed({smooth: 'true'})));
  assert.throws(() => validate(changed({url: 'x'})));
  const {stroke: omitted, ...missing} = item;
  assert.throws(() => validate(missing));
  assert.throws(() => validate({...item, shape: 'rect'}));
  assert.throws(() => validate({...item, stroke: null}));
});

test('holding a recognizable outline produces a clean shape without inventing closed loops', () => {
  const box = [
    {x: 16, y: 20},
    {x: 280, y: 200}
  ];
  for (const kind of ['rect', 'triangle', 'oval']) {
    const expected = curvePreset(box, kind);
    const assisted = recognizeStroke(
      expected.points.flatMap((p, i, all) =>
        i ? [{x: (p.x + all[i - 1].x) / 2 + 1, y: (p.y + all[i - 1].y) / 2 - 1}, p] : p
      ),
      1
    );
    assert.ok(assisted, kind);
    assert.equal(assisted.points.length, expected.points.length, kind);
    assert.deepEqual(assisted.points[0], assisted.points.at(-1), kind);
  }
  assert.equal(
    recognizeStroke(
      [
        {x: 0, y: 0},
        {x: 20, y: 12},
        {x: 100, y: 48}
      ],
      1
    ).points.length,
    2
  );
  assert.equal(
    recognizeStroke(
      [
        {x: 1, y: 2},
        {x: 5, y: 2}
      ],
      0.5
    ),
    null
  );
  assert.equal(
    recognizeStroke(
      [
        {x: 1, y: 30},
        {x: 8, y: 4},
        {x: 24, y: 72},
        {x: 35, y: 12},
        {x: 54, y: 68}
      ],
      1
    ),
    null
  );
});
test('editing a rotated endpoint keeps the opposite endpoint fixed and closed curves stay joined', () => {
  const line = stroke('arrow', 15, [
    {x: 90, y: 100},
    {x: 410, y: 100}
  ]);
  line.angle = 42;
  const old = controlPoints(line, 0.8);
  assert.deepEqual(
    old.map(p => p.index),
    [0, 1, -1]
  );
  const moved = moveControl(line, 1, 100, -45);
  const nodes = controlPoints(moved, 0.8);
  near(nodes[1].x, old[1].x + 100);
  near(nodes[1].y, old[1].y - 45);
  near(nodes[0].x, old[0].x);
  near(nodes[0].y, old[0].y);
  const bent = moveControl(line, -1, -50, 60);
  assert.equal(bent.stroke.points.length, 6);
  assert.equal(bent.stroke.smooth, true);
  const oval = reshapeStroke(stroke(), 'oval');
  const loop = localPath(moveControl(oval, 0, 45, 20));
  assert.deepEqual(loop[0], loop.at(-1));
  assert.equal(reshapeStroke(stroke(), 'rect').stroke.points.length, 10);
  assert.equal(reshapeStroke(stroke(), 'triangle').stroke.points.length, 8);
});
