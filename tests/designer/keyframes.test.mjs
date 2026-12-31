import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDesign, keyframeLimit, keyframeCurves} from '../../modules/workflows/design-model.mjs';
import {newDesign, templateById, resizeDesign} from '../../public/designer/templates.js';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {keyPresets, keySession, presetKeys} from '../../public/designer/key-session.js';
import {itemMotion, motionPlan, pose, sceneHit} from '../../public/designer/motion.js';
import {arrangeTiming} from '../../public/designer/timing-model.js';
import {
  restingKey,
  keyAtFrame,
  frameForKey,
  replaceKey,
  moveKey,
  editableKey,
  sampleKeys,
  applyKeys
} from '../../public/designer/keyframes.js';
const offer = () => newDesign(templateById('blackfriday-offer'));
const photo = doc => doc.pages[0].layers.find(l => l.id === 'item0-photo');
const key = (at, extra = {}) => ({...restingKey, at, ...extra});
const add = (l, points, group = false) => {
  l.motion = {...itemMotion(l), keys: {points, group}};
};
test('only bounded ordered numeric keyframes with fixed interpolation names are accepted', () => {
  const doc = offer(),
    l = photo(doc);
  add(l, presetKeys('float'));
  inspectDesign(doc);
  for (const points of [
    null,
    [],
    [key(-1)],
    [key(150), key(150)],
    [key(850), key(750)],
    [key(10001)],
    Array.from({length: keyframeLimit + 1}, (_, i) => key(i))
  ]) {
    l.motion.keys.points = points;
    assert.throws(() => inspectDesign(doc), TypeError);
  }
  for (const change of [
    {x: 20001},
    {x: NaN},
    {y: Infinity},
    {opacity: -1},
    {opacity: 101},
    {opacity: 0.5},
    {scale: 501},
    {scale: 0},
    {angle: -721},
    {angle: 701.5},
    {ease: '__proto__'},
    {payload: 'full'}
  ]) {
    add(l, [key(0, change)]);
    assert.throws(() => inspectDesign(doc), TypeError);
  }
  add(l, [key(0)], 'yes');
  assert.throws(() => inspectDesign(doc), TypeError);
  add(l, [key(0, {x: -20000, y: 20000, scale: 500, angle: -720, opacity: 0})]);
  inspectDesign(doc);
});
test('all motion recipes and easing functions produce finite transforms at any frame, including brief shots', () => {
  const doc = offer(),
    l = photo(doc);
  for (const id of Object.keys(keyPresets)) {
    const points = presetKeys(id);
    add(l, points);
    inspectDesign(doc);
    for (const ease of Object.keys(keyframeCurves)) {
      const list = points.map(p => ({...p, ease}));
      for (let i = 0; i < 101; i++) {
        const v = sampleKeys(list, i * 100);
        assert.ok(v.opacity >= 0 && v.opacity <= 100 && v.scale >= 5 && v.scale <= 500);
        assert.ok([v.x, v.y, v.scale, v.angle, v.opacity].every(Number.isFinite));
      }
    }
  }
  for (const ease of Object.keys(keyframeCurves)) {
    const pts = [key(0, {ease, x: -20000, angle: -720}), key(10000, {angle: 720, x: 20000})];
    add(l, [editableKey(pts, 6500)]);
    inspectDesign(doc);
  }
  for (let length = 1; length < 300; length++) {
    for (let f = 0; f <= length; f++)
      assert.equal(frameForKey(keyAtFrame(f + 3, 3, length + 3), 3, length + 3), f + 3);
  }
  assert.equal(sampleKeys([key(0, {ease: 'hold'}), key(7000, {x: 250})], 6999).x, 0);
  assert.equal(sampleKeys([key(0, {ease: 'hold'}), key(7000, {x: 250})], 7000).x, 250);
});
test('an authored move composes after paths, rotates about the group and is picked at its painted position', () => {
  const value = {x: 20, y: 10, turn: 0, scale: 1, alpha: 0.5};
  const plan = {
    box: {x: 50, y: 45, w: 20, h: 10},
    keys: {
      first: 0,
      last: 20,
      cx: 50,
      cy: 50,
      width: 100,
      height: 100,
      points: [key(0, {angle: 90, opacity: 50, x: 1000, scale: 200})]
    }
  };
  applyKeys(value, plan, 9);
  assert.ok(Math.abs(value.x + 20) < 0.00001);
  assert.equal(value.y, 60);
  assert.equal(value.scale, 2);
  assert.equal(value.alpha, 0.25);
  const doc = offer(),
    l = photo(doc);
  const page = {...doc.pages[0], layers: [l]};
  add(l, [key(0), key(10000, {x: 5000, angle: 23, scale: 70, opacity: 30})]);
  const p = motionPlan(page, doc.size)[0],
    v = pose(p, 99);
  assert.equal(v.x, doc.size.width / 2);
  assert.equal(v.alpha, 0.3);
  assert.equal(sceneHit(page, doc.size, 99, {x: l.x + l.w / 2 + v.x, y: l.y + l.h / 2}).id, l.id);
  l.motion.keys.points[1].opacity = 0;
  assert.equal(sceneHit(page, doc.size, 99, {x: l.x + l.w / 2 + v.x, y: l.y + l.h / 2}), undefined);
});
test('a shared transform follows the full group envelope without replacing per-layer entrances or retail dates', () => {
  const doc = newDesign(templateById('offers-ernte-4')),
    page = doc.pages[0];
  arrangeTiming(page);
  const group = page.layers.filter(l => l.group === 'item0' && l.type !== 'blank' && !l.hidden);
  for (const l of group) add(l, [key(0), key(10000, {y: -1200})], true);
  const plans = motionPlan(page, doc.size).filter(p => group.includes(p.layer));
  const price = plans.find(l => l.layer.id === 'item0-price'),
    old = plans.find(l => l.layer.id === 'item0-old');
  assert.equal(price.effect, 'pop');
  assert.equal(old.effect, 'strike');
  assert.ok(price.begin > old.begin);
  assert.equal(price.keys.first, 0);
  assert.equal(old.keys.first, 0);
  assert.equal(pose(old, 75).y, pose(price, 75).y);
  inspectDesign(doc);
  const other = resizeDesign(
    doc,
    designFormats.find(s => s.id === 'instagram-story')
  );
  inspectDesign(other);
  assert.deepEqual(photo(other).motion.keys, photo(doc).motion.keys);
});
test('the editor supports reversible gestures, deleting one cue, branches, merged inputs and boundary guards', () => {
  const session = keySession([], 10, 110, 5000);
  session.patch({angle: 20}, 'rotate');
  session.patch({angle: 55}, 'rotate');
  assert.equal(session.points.length, 2);
  session.restore(false);
  assert.equal(session.points.length, 0);
  session.restore(true);
  assert.equal(session.value.angle, 55);
  session.begin();
  session.patch({scale: 50});
  session.patch({scale: 200});
  session.finish(true);
  assert.equal(session.value.scale, 100);
  session.begin();
  session.patch({angle: 42});
  session.patch({angle: 37});
  session.finish();
  session.restore(false);
  assert.equal(session.value.angle, 55);
  session.shift(1, 0);
  assert.equal(session.position(session.points[1].at), 11);
  assert.ok(!session.redo);
  session.go(0);
  session.loop();
  assert.equal(session.at, 10000);
  assert.equal(session.value.angle, 0);
  session.restore(false);
  session.go(0);
  session.reverse();
  assert.equal(session.at, 10000);
  session.remove();
  assert.equal(session.points.length, 1);
  session.clear();
  assert.equal(session.points.length, 0);
  const full = Array.from({length: keyframeLimit}, (_, i) => key(i * 100));
  assert.equal(replaceKey(full, key(9700)), full);
  assert.equal(moveKey(full, 1, 5000)[1].at, 199);
  assert.equal(replaceKey(full, key(0, {opacity: 0}))[0].opacity, 0);
});
