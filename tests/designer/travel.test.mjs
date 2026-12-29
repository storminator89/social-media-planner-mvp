import test from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {newDesign, templateById, resizeDesign} from '../../public/designer/templates.js';
import {
  travelTable,
  travelOptions,
  alongPath,
  atDistance,
  pathPoints,
  relativePoint,
  centerOf,
  cleanPoints,
  simplifyPath
} from '../../public/designer/travel.js';
import {travelPreset, recipes} from '../../public/designer/travel-presets.js';
import {controlAt, lineAt} from '../../public/designer/travel-board.js';
import {motionPlan, pose, sceneHit} from '../../public/designer/motion.js';
import {commitMotion} from '../../public/designer/motion-dialog.js';
import {union} from '../../public/designer/layers.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';

const sample = () => newDesign(templateById('smash'));
const size = {width: 1000, height: 500};
const route = (data = {}) => ({
  ...travelOptions,
  points: [0, 0, 500, 0, 500, 5000],
  pace: 'even',
  smooth: false,
  ...data
});
const action = options => ({effect: 'auto', start: 0, end: 1000, exit: 'none', path: route(options)});
const near = (x, y, tolerance = 1e-7) => assert.ok(Math.abs(x - y) < tolerance, x + ' does not match ' + y);

test('constant speed is based on actual travel distance and supports unequal legs', () => {
  const table = travelTable(route(), size);
  assert.equal(table.length, 300);
  const q = atDistance(table, 1 / 6);
  assert.equal(q.x, 50);
  assert.equal(q.y, 0);
  const m = alongPath(table, 0.5);
  assert.equal(m.x, 50);
  assert.equal(m.y, 100);
  assert.deepEqual(lineAt(table, {x: 52, y: 85}, 8), {x: 50, y: 85, index: 2});
  assert.equal(lineAt(table, {x: 100, y: 80}, 10), null);
  assert.equal(
    controlAt(
      [
        {x: 1, y: 2},
        {x: 9, y: 2}
      ],
      {x: 6, y: 2},
      8
    ),
    1
  );
  assert.equal(controlAt([{x: 1, y: 2}], {x: 6, y: 2}, 4), -1);
  assert.equal(travelTable(route({points: [0, 0]}), size), null);
});
test('motion interpolates position, angle and size and supports returning to the starting point', () => {
  const travel = cfg => travelTable(route(cfg), size);
  const t = travel({trip: 'back', zoom: 150, spin: 270});
  assert.deepEqual(alongPath(t, 1), alongPath(t, 0));
  assert.deepEqual(alongPath(t, 0.25), alongPath(t, 0.75));
  const middle = alongPath(t, 0.5);
  near(middle.turn, 1.5 * Math.PI);
  near(middle.y, 250);
  near(middle.scale, 1.5);
  const loop = travel({trip: 'loop', zoom: 125, spin: 180});
  near(alongPath(loop, 1).scale, 1);
  near(alongPath(loop, 1).turn, 0);
  near(alongPath(loop, 1).x, 0);
  near(alongPath(travel({orient: true}), 0.88).turn, Math.PI / 2);
  assert.ok(alongPath(travel({pace: 'in'}), 0.25).x < alongPath(travel({pace: 'out'}), 0.25).x);
  assert.equal(alongPath(travel({pace: 'out'}), 0.25).x, 50);
});
test('a gesture simplifies to bounded editable control points without losing turns or endpoints', () => {
  const path = Array.from({length: 2000}, (_, i) => ({x: i / 3, y: 102 * Math.sin(i / 23)}));
  const small = simplifyPath(path, 2);
  assert.ok(small.length <= 48 && small.length > 15);
  assert.deepEqual(small[0], path[0]);
  assert.deepEqual(small.at(-1), path.at(-1));
  const flat = cleanPoints(small.flatMap(p => relativePoint(p, size)));
  assert.ok(flat.length <= 96);
  assert.deepEqual(cleanPoints([32, 19, 32, 19, 40, 82, 32, 19]), [32, 19, 40, 82, 32, 19]);
  assert.deepEqual(relativePoint({x: -2100, y: 5000}, size), [-15000, 15000]);
  const table = travelTable(route({smooth: true, points: flat}), size);
  assert.ok(table.samples.every((v, i) => !i || table.samples[i - 1].s < v.s));
  for (const pt of pathPoints(flat, size)) assert.ok(table.samples.some(p => pt.x === p.x && pt.y === p.y));
});
test('every preset produces a safe motion path across all design formats and every frame', () => {
  const d = sample(),
    item = d.pages[0].layers.find(l => l.type === 'photo');
  const box = union([item]);
  for (const preset of Object.keys(recipes)) {
    const path = travelPreset(preset, box, d.size);
    item.motion = {...action(), path};
    inspectDesign(d);
    for (const format of designFormats) {
      const resized = resizeDesign(d, format);
      const layer = resized.pages[0].layers.find(l => l.id === item.id);
      assert.deepEqual(layer.motion.path, path);
      const table = travelTable(path, resized.size);
      for (let i = 0; i < 100; i++) {
        const p = alongPath(table, i / 99);
        assert.ok(Object.values(p).every(Number.isFinite));
        assert.ok(p.scale > 0);
      }
      if (['back', 'loop'].includes(path.trip)) {
        near(alongPath(table, 1).x, alongPath(table, 0).x);
        near(alongPath(table, 1).y, alongPath(table, 0).y);
      }
    }
  }
});
test('a grouped discount follows one pivot. A travel path disables automatic offsets but honours timing and undo', () => {
  const s = editorState({data: sample()});
  const p = structuredClone(s.page);
  p.motion = {look: 'launch', frames: 100, transition: 'cut', overlay: 'none'};
  const pair = p.layers.filter(l => l.group === 'saving');
  const box = union(pair);
  for (const l of pair) l.motion = {...action({spin: 90, group: true}), start: 250, end: 750};
  commitMotion(s, [p], [0]);
  pair[0].motion.path.spin = -45;
  const plans = motionPlan(s.page, s.size).filter(l => l.layer.group === 'saving');
  assert.equal(plans.length, 2);
  for (const plan of plans) {
    assert.deepEqual(plan.box, box);
    assert.equal(plan.effect, 'still');
    assert.equal(plan.begin, 25);
  }
  assert.equal(pose(plans[0], 24), null);
  assert.equal(pose(plans[1], 75), null);
  for (let i = 25; i < 75; i++) assert.deepEqual(pose(plans[0], i), pose(plans[1], i));
  near(pose(plans[0], 74).turn, Math.PI / 2);
  s.travel('undo');
  assert.ok(s.page.layers.every(l => !l.motion));
  s.travel('redo');
  inspectDesign(s.data);
});
test('the preview picks the transformed layer under the pointer including rotation, scale and visibility', () => {
  const layer = {
    type: 'shape',
    shape: 'rect',
    id: 's',
    x: 100,
    y: 200,
    w: 100,
    h: 60,
    angle: 15,
    opacity: 1,
    motion: action({spin: 75, zoom: 200, points: [0, 0, 5000, 0]})
  };
  const page = {layers: [layer]};
  const center = centerOf(union([layer]));
  assert.equal(sceneHit(page, size, 0, center), layer);
  assert.equal(sceneHit(page, size, 99, center), undefined);
  assert.equal(sceneHit(page, size, 99, {x: center.x + 500, y: center.y + 85}), layer);
  assert.equal(sceneHit(page, size, 99, {x: center.x + 580, y: center.y}), undefined);
  layer.locked = true;
  assert.equal(sceneHit(page, size, 0, center), undefined);
  layer.locked = false;
  layer.motion.start = 700;
  assert.equal(sceneHit(page, size, 0, center), undefined);
});
test('bounded motion settings reject invalid numbers, unsupported keys and collapsed paths', () => {
  const d = sample();
  const layer = d.pages[0].layers.find(l => l.type === 'photo');
  const invalid = [
    {pace: 'fast'},
    {trip: 'random'},
    {spin: 721},
    {spin: 1.75},
    {zoom: 0},
    {zoom: 301},
    {smooth: 0},
    {orient: 'yes'},
    {group: 1},
    {start: 0},
    ...[
      [0, 0],
      [0, 0, 8],
      [0, 0, 0, 0],
      [0, 0, 1.9, 0],
      [0, 0, -15001, 2],
      [0, 0, '10', 1],
      Array.from({length: 130}, (_, i) => i)
    ].map(points => ({points}))
  ];
  for (const a of invalid) {
    layer.motion = action(a);
    assert.throws(() => inspectDesign(d), TypeError);
  }
  layer.motion = action({points: [0, 0, ...Array.from({length: 126}, (_, i) => i + 1)]});
  inspectDesign(d);
});
