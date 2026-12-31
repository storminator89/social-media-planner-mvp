import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {illustrations} from '../../public/designer/illustration-index.js';
import {drawingCues} from '../../public/designer/drawing-cues.js';
import {drawingTracks, animatedIllustrations, canMoveDrawing} from '../../public/designer/motion-drawings.js';
import {motionPlan, pose, spreadMotion} from '../../public/designer/motion.js';
import {pageForm} from '../../public/designer/motion-ui.js';
import {copies} from '../../public/designer/layers.js';
import {isolatedIllustration} from '../../public/designer/illustration-picker.js';
import {newDesign, templateById} from '../../public/designer/templates.js';

const motion = {look: 'illustration', overlay: 'none', frames: 100, transition: 'cut'};
function animated(id, size) {
  const data = newDesign(templateById('motiv-' + id), size);
  data.pages[0].motion = {...motion};
  return data;
}
const draw = id => isolatedIllustration(id).data.pages[0];
const rest = {x: 0, y: 0, turn: 0, scale: 1, alpha: 1, portion: 1};
const playing = plan =>
  [15, 28, 47, 63, 78, 87].some(frame => {
    const state = pose(plan, frame);
    return Object.keys(rest).some(k => Math.abs(state[k] - rest[k]) > 1e-4);
  });
test('all 100 stock illustrations have specific tracks and a seamless loop, with static labels and prices', () => {
  assert.deepEqual(Object.keys(drawingCues).sort(), illustrations.map(art => art.id).sort());
  for (const art of illustrations) {
    const data = animated(art.id);
    const p = data.pages[0];
    const snapshot = structuredClone(data);
    const active = new Set();
    for (const cue of drawingCues[art.id]) {
      assert.ok(cue.start <= cue.end && cue.start >= 0 && cue.end < art.labels.length, art.id);
      for (let i = cue.start; i <= cue.end; i++) {
        assert.ok(!active.has(i), art.id + ' / ' + art.labels[i]);
        active.add(i);
      }
    }
    const plans = motionPlan(p, data.size);
    assert.equal(plans.filter(pl => pl.part).length, active.size, art.id);
    assert.ok(plans.some(playing), art.id);
    for (const plan of plans) {
      assert.deepEqual(pose(plan, 0), rest, art.id);
      assert.deepEqual(pose(plan, 99), rest, art.id);
      if (!plan.part) assert.ok(!playing(plan), art.id + ' / ' + plan.layer.id);
      else {
        assert.equal(plan.layer.shape, 'vector');
        assert.ok(playing(plan), art.id + ' / ' + plan.layer.label);
      }
    }
    assert.deepEqual(data, snapshot);
    assert.deepEqual(inspectDesign(data), []);
  }
});

test('each moving part stays in frame and within its own drawing at every frame', () => {
  for (const [i, art] of illustrations.entries()) {
    const data = animated(art.id, designFormats[i % designFormats.length]);
    const seen = new Set();
    for (const plan of motionPlan(data.pages[0], data.size)) {
      if (!plan.part || seen.has(plan.part)) continue;
      seen.add(plan.part);
      const {box, left, top, right, bottom} = plan.part;
      for (let frame = 0; frame < 100; frame++) {
        const {x, y, turn, scale, alpha} = pose(plan, frame);
        const c = Math.abs(Math.cos(turn)),
          s = Math.abs(Math.sin(turn));
        const w = (scale * (box.w * c + box.h * s)) / 2;
        const h = (scale * (box.w * s + box.h * c)) / 2;
        assert.ok(
          x - w >= left - 0.001 && x + w <= right + 0.001 && y - h >= top - 0.001 && y + h <= bottom + 0.001,
          art.id
        );
        assert.ok(alpha > 0 && alpha <= 1 && scale > 0, art.id);
      }
    }
    assert.ok(seen.size);
  }
});

test('a moving sailboat keeps both sails attached to the hull, independently of water, birds and the sun', () => {
  const data = animated('sailday');
  const plans = motionPlan(data.pages[0], data.size);
  const part = i => plans.find(p => p.layer.id === 'art-sailday-' + i);
  for (let i = 2; i <= 5; i++) assert.equal(part(i).part, part(1).part);
  for (const i of [0, 6, 7, 8, 9, 10]) assert.notDeepEqual(pose(part(i), 32), pose(part(1), 32));
  const page = data.pages[0];
  page.layers.reverse();
  const again = motionPlan(page, data.size).find(p => p.layer.id === 'art-sailday-1');
  assert.deepEqual(pose(again, 31), pose(part(1), 31));
});

test('manual motion, locks, hidden, mixed and incomplete parts keep priority over page motion', () => {
  const original = draw('sailday');
  const explicit = {effect: 'auto', start: 0, end: 1000, exit: 'none'};
  for (const patch of [
    {locked: true},
    {opacity: 0},
    {hidden: true},
    {shape: 'rect'},
    {group: ''},
    {group: 'another'},
    {motion: {...explicit, effect: 'still'}},
    {motion: {...explicit, exit: 'fade'}},
    {motion: {...explicit, start: 50}},
    {motion: {...explicit, end: 980}},
    {motion: {...explicit, path: {}}},
    {motion: {...explicit, keys: {}}},
    {id: 'art-sailday-29'},
    {id: 'art-sailday-03'},
    {id: 'art-catvinyl-0'}
  ]) {
    const p = structuredClone(original);
    Object.assign(p.layers[0], patch);
    assert.deepEqual(animatedIllustrations(p), []);
    assert.doesNotMatch(pageForm(p, true, 0), /data-value="illustration"/);
  }
  assert.equal(canMoveDrawing(original.layers.slice(1)), false);
  const clone = copies(original.layers, 0);
  assert.ok(canMoveDrawing(clone));
  clone[0].label = 'Kundenwunsch';
  clone[0].motion = explicit;
  const layers = [...original.layers, ...clone];
  assert.equal(animatedIllustrations({layers}).length, 2);
  clone[1].locked = true;
  assert.equal(animatedIllustrations({layers}).length, 1);
  assert.equal(drawingTracks({layers}, {width: 1600, height: 1600}).size, 11);
  assert.match(pageForm(original, false, 0), /Motiv beleben/);
});

test('bulk application leaves photographs and manually timed groups in a mixed carousel alone', () => {
  const a = draw('catvinyl'),
    b = draw('sailday'),
    c = draw('burgerstack'),
    other = newDesign(null).pages[0];
  a.motion = {...motion, frames: 140};
  c.layers[0].motion = {effect: 'swing', exit: 'none', start: 0, end: 1000};
  other.motion = {...motion, look: 'editorial'};
  const frozen = structuredClone([c, other]);
  assert.equal(spreadMotion([a, b, c, other], a), 2);
  assert.deepEqual([c, other], frozen);
  assert.deepEqual(b.motion, a.motion);
  assert.notEqual(b.motion, a.motion);
  assert.match(pageForm(a, true, 0), /Alle Motive beleben/);
  assert.equal(spreadMotion([a, b, c, other], other), 4);
  assert.equal(a.motion.look, 'editorial');
});
