import test from 'node:test';
import assert from 'node:assert/strict';
import {templates, newDesign, resizeDesign} from '../../public/designer/templates.js';
import {motionLooks, motionEffects, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {editorState} from '../../public/designer/state.js';
import {commitMotion} from '../../public/designer/motion-dialog.js';
import {
  frameAt,
  timed,
  timeline,
  rangeFor,
  clock,
  pageMotion,
  itemMotion,
  motionPlan,
  pose,
  videoSize,
  isVisible
} from '../../public/designer/motion.js';
import {inkPrefix} from '../../public/designer/motion-render.js';
import {targets, layerForm} from '../../public/designer/motion-ui.js';
import {mp4Clip} from '../../public/designer/motion-mp4.js';
import {motionFormats, supportedMotionFormats} from '../../public/designer/motion-encode.js';
import {silentWebM} from '../../public/narration-webm.js';

const sample = () => newDesign(templates.find(t => t.id === 'blackfriday-series'));
const offer = () => newDesign(templates.find(t => t.id === 'blackfriday-offer'));
const preset = {look: 'burst', transition: 'slide', frames: 65, overlay: 'sparkle'};
const action = {effect: 'stamp', start: 250, end: 900, exit: 'fade'};
test('temporary clip settings are reversible, saved on the selected pages only and follow a change of format', () => {
  const original = sample(),
    s = editorState({data: structuredClone(original)}, 1);
  const pages = structuredClone([s.data.pages[1], s.data.pages[3]]);
  const active = pages[0].layers.find(l => isVisible(l) && !l.locked);
  pages[0].motion = {...preset};
  pages[1].motion = {...preset, frames: 135};
  active.motion = {...action};
  assert.deepEqual(s.data, original);
  commitMotion(s, pages, [1, 3]);
  pages[0].motion.frames = 30;
  assert.equal(s.data.pages[1].motion.frames, 65);
  assert.equal(s.data.pages[3].motion.frames, 135);
  assert.deepEqual(s.data.pages[0], original.pages[0]);
  assert.deepEqual(s.data.pages[2], original.pages[2]);
  const resized = resizeDesign(
    s.data,
    designFormats.find(s => s.width === 1080 && s.height === 1920)
  );
  inspectDesign(resized);
  assert.deepEqual(resized.pages[1].layers.find(l => l.id === active.id).motion, action);
  assert.deepEqual(resized.pages[1].motion, preset);
  s.travel('undo');
  assert.deepEqual(s.data, original);
  s.travel('redo');
  assert.deepEqual(s.data.pages[1].motion, preset);
});
test('motion settings reject arbitrary actions, unsupported layer types, invalid clocks and empty or reversed windows', () => {
  const data = offer(),
    page = data.pages[0];
  const photo = page.layers.find(l => l.type === 'photo'),
    text = page.layers.find(l => l.type === 'text');
  const bad = () => assert.throws(() => inspectDesign(data), TypeError);
  for (const patch of [
    {look: '__proto__'},
    {transition: 'constructor'},
    {overlay: 'url'},
    {frames: 50.5},
    {frames: 42},
    {frames: 0},
    {frames: 305},
    {src: 'https://example.test/'}
  ]) {
    page.motion = {...preset, ...patch};
    bad();
  }
  page.motion = preset;
  for (const patch of [
    {effect: 'type'},
    {effect: 'trace'},
    {effect: 'prototype'},
    {start: -1},
    {start: 910},
    {end: 1005},
    {end: 299},
    {exit: 'javascript:'},
    {start: 12.9},
    {code: 'bad'}
  ]) {
    photo.motion = {...action, ...patch};
    bad();
  }
  delete photo.motion;
  text.motion = {...action, effect: 'type'};
  inspectDesign(data);
  text.motion.effect = 'trace';
  bad();
});
test('all bundled designs get non-destructive layer plans and a visible cover under automatic presets', () => {
  let count = 0;
  for (const template of templates) {
    const design = newDesign(template);
    for (const p of design.pages) {
      count++;
      for (const look of Object.keys(motionLooks)) {
        const page = {...p, motion: {...preset, look}};
        const layers = motionPlan(page, design.size);
        assert.deepEqual(
          layers.map(l => l.layer.id),
          p.layers.filter(isVisible).map(l => l.id)
        );
        if (layers.length)
          assert.ok(
            layers.some(l => (pose(l, 0)?.alpha ?? 0) > 0.6),
            template.id
          );
        for (const plan of layers) {
          const final = pose(plan, 64);
          assert.equal(final.alpha, 1);
          assert.equal(final.portion, 1);
          assert.equal(final.scale, 1);
        }
      }
    }
    inspectDesign(design);
  }
  assert.ok(count >= 227);
});
test('every page gets its exact frame count, including transitions and final frame', () => {
  const pages = [
    {motion: {...preset, frames: 25}},
    {motion: {...preset, frames: 100}},
    {motion: {...preset, frames: 60, transition: 'cut'}}
  ];
  const line = timeline(pages);
  assert.equal(line.frames, 185);
  assert.equal(clock(line.frames), '0:07,4');
  assert.equal(frameAt(line, -1).frame, 0);
  assert.equal(frameAt(line, 999).frame, 184);
  assert.equal(frameAt(line, 24).track.index, 0);
  assert.equal(frameAt(line, 25).track.index, 1);
  assert.equal(frameAt(line, 25).mix, 0);
  assert.equal(frameAt(line, 31).mix, 0.5);
  assert.equal(frameAt(line, 37).mix, 1);
  assert.equal(frameAt(line, 125).mix, 1);
  assert.equal(frameAt(line, 124).t, 1);
  assert.equal(frameAt(line, 184).t, 1);
  assert.equal(pageMotion({}).look, 'still');
  assert.equal(timeline(Array(10).fill({motion: {...preset, frames: 300}})).frames, 3000);
});
test('a price and its label stay together and user timings override automatic entrances', () => {
  const {
    pages: [page],
    size
  } = offer();
  page.motion = {...preset};
  const group = targets(page).find(g => g.layers.length >= 2);
  assert.ok(group);
  const grouped = motionPlan(page, size).filter(p => group.layers.includes(p.layer));
  for (let f = 0; f < 65; f++)
    assert.ok(grouped.every(p => JSON.stringify(pose(p, f)) === JSON.stringify(pose(grouped[0], f))));
  const layer = group.layers[0];
  layer.motion = {...action};
  const custom = motionPlan(page, size).find(p => p.layer === layer);
  assert.equal(custom.begin, 16);
  assert.equal(pose(custom, 15), null);
  assert.equal(pose(custom, 59), null);
  assert.equal(pose(custom, 58).alpha, 0);
  assert.equal(pose(custom, 40).alpha, 1);
  const next = timed(action, 'start', 1000);
  assert.equal(next.start, 850);
  assert.equal(timed(next, 'end', 0).end, 900);
  assert.deepEqual(rangeFor(100, itemMotion({})), {first: 0, last: 99});
  assert.equal(action.start, 250);
});
test('motion poses have finite values in every time range and a handwritten stroke advances by distance', () => {
  const plan = {box: {w: 329, h: 102}, begin: 0, last: 24, intro: 10, outro: 5, exit: 'lift'};
  for (const effect of Object.keys(motionEffects)) {
    for (let f = 0; f <= 24; f++) {
      const v = pose({...plan, effect}, f);
      assert.ok(Object.values(v).every(Number.isFinite));
      assert.ok(v.alpha >= 0 && v.alpha <= 1 && v.scale > 0);
    }
  }
  const item = {stroke: {points: [0, 0, 500, 0, 10000, 0, 10000, 10000]}, w: 50, h: 100};
  assert.deepEqual(inkPrefix(item, 0.5).points, [0, 0, 500, 0, 10000, 0, 10000, 2500]);
  assert.deepEqual(inkPrefix(item, 1).points, item.stroke.points);
});
test('export sizes remain even and within the original-video profile at all platform sizes', async () => {
  for (const size of designFormats) {
    for (const hd of [true, false]) {
      const {width: w, height: h} = videoSize(size, hd);
      assert.ok(w % 2 === 0 && h % 2 === 0 && w > 0 && h > 0);
      assert.ok(w <= size.width && h <= size.height);
      assert.ok(w * h <= (hd ? 1920 * 1080 : 1280 * 720));
      assert.ok(Math.max(w, h) <= (hd ? 1920 : 1280));
      assert.ok(Math.abs(w / h / (size.width / size.height) - 1) < 0.015);
    }
    assert.equal(motionFormats(size).at(-1).extension, 'webm');
  }
  const {width, height} = videoSize({width: 1080, height: 1350});
  assert.equal(width * 5, height * 4);
  if (!globalThis.VideoEncoder) assert.deepEqual(await supportedMotionFormats(designFormats[0]), []);
});
test('video muxers enforce independent container clocks and reject incomplete or out-of-order frames', async () => {
  const video = Array.from({length: 25}, (_, i) => ({
    timestamp: i * 40000,
    key: i === 0,
    data: new Uint8Array([0, 0, 0, 1, 1])
  }));
  const data = {width: 720, height: 1280, video, config: new Uint8Array([1, 66, 192, 40, 255, 225, 0])};
  const mp4 = mp4Clip(data),
    webm = silentWebM(data);
  assert.equal(mp4.type, 'video/mp4');
  assert.equal(webm.type, 'video/webm');
  const bytes = Buffer.from(await mp4.arrayBuffer());
  assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
  assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'));
  assert.equal(bytes.readUInt32BE(bytes.indexOf('stco') + 12), bytes.indexOf('mdat') + 4);
  for (const mux of [silentWebM, mp4Clip]) {
    assert.throws(() => mux({...data, video: []}));
    assert.throws(() => mux({...data, width: 719}));
    assert.throws(() => mux({...data, video: video.slice(1)}));
    assert.throws(() => mux({...data, video: video.with(1, video[3])}));
  }
  assert.throws(() => mp4Clip({...data, config: null}));
});
test('a name in the clip controls is rendered as text and locked artwork cannot be targeted', () => {
  const page = offer().pages[0];
  const layer = page.layers.find(l => l.type === 'text' && !l.locked);
  layer.label = '</option><img src=x>';
  const list = targets(page),
    opt = list.find(t => t.layers.includes(layer));
  assert.ok(!layerForm(page, opt, list).includes('<img'));
  layer.locked = true;
  assert.ok(targets(page).every(t => !t.layers.includes(layer)));
});
