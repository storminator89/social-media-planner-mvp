import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {motionPlan, pose, itemMotion, sceneHit} from '../../public/designer/motion.js';
import {
  arrangeTiming,
  timingHistory,
  timeMarks,
  spanOf,
  retime,
  snapFrame,
  hasOffer
} from '../../public/designer/timing-model.js';
import {trackRows, trackMarkup, describeTrack} from '../../public/designer/timing-view.js';
import {templates, templateById, newDesign} from '../../public/designer/templates.js';

const item = (start, end) => ({start, end, effect: 'still', exit: 'none'});
const single = () => newDesign(templateById('blackfriday-offer'));
const catalog = () => newDesign(templateById('offers-ernte-4'));

test('trimming an envelope addresses real frame boundaries and preserves offsets on moves', () => {
  const original = [item(103, 505), item(353, 753)],
    c = structuredClone(original);
  assert.deepEqual(spanOf(c, 100), {start: 10, end: 76});
  assert.deepEqual(timeMarks(c, 100), [0, 10, 35, 51, 76, 100]);
  assert.deepEqual(retime(c, 100, 'move', 0), c);
  assert.deepEqual(retime(c, 100, 'move', -600), [item(0, 402), item(250, 650)]);
  assert.deepEqual(retime(c, 100, 'move', 700), [item(350, 752), item(600, 1000)]);
  assert.deepEqual(retime(c, 100, 'move', -1), [item(93, 495), item(343, 743)]);
  for (let frames = 25; frames <= 300; frames += 5) {
    const {start, end} = spanOf(c, frames);
    assert.equal(spanOf(retime(c, frames, 'start', 1), frames).start, start + 1);
    assert.equal(spanOf(retime(c, frames, 'end', -1), frames).end, end - 1);
    for (const mode of ['start', 'move', 'end'])
      for (const delta of [-600, -13, -5, 0, 1, 16, 600]) {
        const next = retime(c, frames, mode, delta);
        assert.ok(
          next.every(
            v =>
              Number.isInteger(v.start) &&
              Number.isInteger(v.end) &&
              v.start >= 0 &&
              v.end <= 1000 &&
              v.end - v.start >= 50
          )
        );
        assert.ok(next[0].start <= next[1].start && next[0].end <= next[1].end);
      }
  }
  assert.deepEqual(c, original);
  assert.deepEqual(snapFrame([5, 12], 2.6, [1, 7, 15], 2), {mark: 15, delta: 3});
  assert.equal(snapFrame([6], 0.3, [7], -1).delta, 0);
});
test('retail timing strikes the old price before the offer appears, with no change to the still image', () => {
  const doc = single(),
    original = structuredClone(doc),
    page = doc.pages[0];
  assert.ok(hasOffer(page));
  arrangeTiming(page);
  inspectDesign(doc);
  const plans = motionPlan(page, doc.size);
  const old = plans.find(l => l.layer.id === 'item0-old'),
    price = plans.find(l => l.layer.id === 'item0-price');
  assert.ok(old.begin + old.intro < price.begin);
  assert.equal(pose(old, old.begin).portion, 0);
  assert.equal(pose(old, old.begin).alpha, 1);
  assert.equal(pose(old, price.begin).portion, 1);
  assert.equal(pose(price, price.begin - 1), null);
  const l = old.layer;
  assert.equal(
    sceneHit({...page, layers: [l]}, doc.size, old.begin, {x: l.x + l.w / 2, y: l.y + l.h / 2}).id,
    l.id
  );
  for (const layer of page.layers) delete layer.motion;
  assert.deepEqual(doc, original);
  page.layers.find(l => l.type === 'photo').motion = {...item(0, 1000), effect: 'strike'};
  assert.throws(() => inspectDesign(doc), TypeError);
});
test('presets keep locked and hidden items unchanged, maintain existing paths, and support every design', () => {
  const {pages} = catalog(),
    page = pages[0];
  const locked = page.layers.find(l => l.id === 'item0-old');
  const hidden = page.layers.find(l => l.id === 'item2-photo');
  locked.locked = true;
  hidden.hidden = true;
  const custom = page.layers.find(l => l.id === 'item1-photo');
  custom.motion = {...item(0, 650), path: {example: true}};
  for (const offer of [true, false]) {
    const changed = arrangeTiming(page, offer);
    assert.ok(!changed.includes(locked) && !changed.includes(hidden));
    assert.deepEqual(custom.motion.path, {example: true});
  }
  for (const template of templates) {
    const d = newDesign(template);
    for (const p of d.pages) arrangeTiming(p);
    inspectDesign(d);
  }
});
test('nested retail groups keep individual layer timing and safely render names', () => {
  const page = catalog().pages[0];
  arrangeTiming(page);
  const rows = trackRows(page),
    group = rows.find(r => r.id === 'g:item0');
  assert.ok(group.children.length > 5);
  assert.ok(group.children.every(c => c.parent === group.id));
  const price = group.children.find(c => c.kind === 'price');
  assert.equal(describeTrack(price, 100).start, 38);
  assert.equal(describeTrack(group, 100).description.includes('Gemischt'), true);
  assert.ok(!trackMarkup({...price, name: '<img onload>', caption: '<input>'}, 3).includes('<img'));
  assert.equal(itemMotion(group.layers.find(l => l.id === 'item0-old')).effect, 'strike');
});
test('animation history restores all pages, batches slider edits and branches after undo', () => {
  const doc = single(),
    pages = [...doc.pages, structuredClone(doc.pages[0])];
  const before = structuredClone(pages),
    h = timingHistory(pages);
  assert.equal(h.record(), false);
  arrangeTiming(pages[1]);
  assert.ok(h.record());
  pages[0].motion = {frames: 45};
  assert.ok(h.record('slider', 10));
  pages[0].motion.frames = 50;
  h.record('slider', 50);
  assert.equal(h.step(-1), true);
  assert.deepEqual(pages[0], before[0]);
  assert.ok(h.step(1));
  assert.equal(pages[0].motion.frames, 50);
  assert.ok(h.step(-1) && h.step(-1));
  assert.deepEqual(pages, before);
  assert.equal(h.undo, false);
  assert.equal(h.redo, true);
  arrangeTiming(pages[0]);
  assert.ok(h.record());
  assert.equal(h.redo, false);
});
