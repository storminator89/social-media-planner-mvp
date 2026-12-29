import test from 'node:test';
import assert from 'node:assert/strict';
import {applyBrush, brushRegion, paintHistory, tools} from '../../public/designer/retouch-engine.js';
import {saveRetouch} from '../../public/designer/retouch-studio.js';

const line = (...pixels) => ({width: pixels.length, height: 1, data: new Uint8ClampedArray(pixels.flat())});
const mask = (...n) => new Uint8ClampedArray(n);
const pick = (image, p) => [...image.data.slice(4 * p, 4 * p + 4)];
test('repair interpolates the photographed surroundings without leaking marked pixels', () => {
  const width = 153,
    height = 129;
  const run = color => {
    const data = new Uint8ClampedArray(4 * width * height);
    const area = new Uint8ClampedArray(width * height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const spot = Math.hypot(x - 80, y - 51) < 23;
        data.set(spot ? color : [x, y, 193, 255], 4 * i);
        if (spot) area[i] = 255;
      }
    const frame = {width, height, data};
    assert.equal(applyBrush(frame, area, {mode: 'heal'}), true);
    for (let i = 0; i < area.length; i++) {
      const error = Math.abs(data[i * 4] - (i % width)) + Math.abs(data[i * 4 + 1] - Math.floor(i / width));
      assert.ok(error <= (area[i] ? 10 : 0), 'repair drift ' + error);
      assert.equal(data[i * 4 + 2], 193);
      assert.equal(data[i * 4 + 3], 255);
    }
    return data;
  };
  assert.deepEqual(run([240, 0, 180, 255]), run([0, 5, 0, 255]));
  const pixel = line([200, 0, 42, 255]);
  assert.throws(() => applyBrush(pixel, mask(255), {mode: 'heal'}), /Umgebung/);
  assert.deepEqual(pick(pixel, 0), [200, 0, 42, 255]);
});
test('all brushes respect the alpha mask, hidden pixels, hard edges and invalid selections', () => {
  assert.equal(Object.keys(tools).length, 8);
  for (const mode of Object.keys(tools)) {
    const f = line([100, 0, 12, 255], [240, 0, 11, 190], [25, 10, 110, 0], [60, 66, 100, 255]);
    const start = f.data.slice();
    applyBrush(f, mask(0, 255, 255, 0), {mode, source: new Uint8ClampedArray(16).fill(255)});
    assert.equal(f.data[7], 190);
    assert.deepEqual(start.slice(0, 4), f.data.slice(0, 4));
    assert.deepEqual(start.slice(8), f.data.slice(8));
    assert.equal(applyBrush(f, mask(0, 0, 0, 0), {mode, source: start}), false);
  }
  const f = line([23, 0, 0, 255]);
  assert.throws(() => applyBrush(f, mask(1, 2), {mode: 'mono'}), /Pinselauswahl/);
  assert.throws(() => applyBrush(f, mask(1), {mode: 'constructor'}), /Pinselauswahl/);
  assert.throws(() => applyBrush(f, mask(1), {mode: 'stamp'}), /Quelle/);
});
test('blur and mosaic ignore fully transparent colours and align blocks globally', () => {
  for (const mode of ['blur', 'pixel']) {
    const f = line([40, 40, 40, 255], [200, 0, 0, 0], [120, 120, 120, 255]);
    applyBrush(f, mask(255, 255, 255), {mode, radius: 5});
    for (const p of [0, 2]) {
      const [r, g, b, a] = pick(f, p);
      assert.equal(r, g);
      assert.equal(g, b);
      assert.ok(Math.abs(r - 80) <= 1);
      assert.equal(a, 255);
    }
  }
  const region = brushRegion(
    213,
    300,
    [
      {x: 90.7, y: 40},
      {x: 154, y: 351}
    ],
    15,
    'pixel',
    17
  );
  assert.equal(region.x % 17, 0);
  assert.equal(region.y % 17, 0);
  assert.equal(region.w % 17, 0);
  assert.equal(region.h + region.y, 300);
  assert.deepEqual(
    brushRegion(
      25,
      40,
      [
        {x: -1, y: 5},
        {x: 45, y: 55}
      ],
      100,
      'heal',
      3
    ),
    {x: 0, y: 0, w: 25, h: 40}
  );
});
test('stamp blends an independent source and restore can recover the original foreground', () => {
  const f = line([126, 20, 20, 255], [20, 48, 20, 255]);
  const first = f.data.slice();
  const sample = mask(0, 0, 40, 128, 100, 0, 0, 0);
  applyBrush(f, mask(255, 255), {mode: 'stamp', source: sample});
  assert.deepEqual(pick(f, 0), [63, 10, 30, 255]);
  assert.deepEqual(pick(f, 1), [20, 48, 20, 255]);
  applyBrush(f, mask(255, 0), {mode: 'restore', source: first});
  assert.deepEqual(f.data, first);
});
test('dodge, burn, local greyscale, tint, softer edges and brush strength preserve detail', () => {
  const f = line([50, 28, 37, 255], [120, 143, 187, 255], [188, 220, 200, 255]);
  const start = f.data.slice();
  applyBrush(f, mask(0, 255, 0), {mode: 'light', amount: -0.75, feather: 1});
  assert.ok(f.data[4] < start[4]);
  assert.ok(f.data[0] < start[0]);
  applyBrush(f, mask(255, 255, 255), {mode: 'light', amount: 0.95});
  assert.ok(f.data[4] > start[4]);
  applyBrush(f, mask(255, 255, 255), {mode: 'mono'});
  for (const p of [0, 1, 2]) assert.equal(pick(f, p)[0], pick(f, p)[2]);
  applyBrush(f, mask(255, 255, 255), {mode: 'tint', color: '#0066ff', amount: 0.65});
  assert.ok(f.data[0] < f.data[2]);
  assert.ok(f.data[0] < f.data[8]);
});
test('history swaps only changed rectangles and enforces the memory limit across undo branches', () => {
  const raw = v => line([v, 0, 0, 255]);
  const c = [1, 2, 3],
    hist = paintHistory(
      {
        getImageData: (x, y, w, h) => {
          assert.deepEqual([y, w, h], [0, 1, 1]);
          return raw(c[x]);
        },
        putImageData: (value, x) => {
          c[x] = value.data[0];
        }
      },
      8
    );
  const edit = (x, v) => {
    hist.record(x, 0, raw(c[x]));
    c[x] = v;
  };
  edit(0, 8);
  edit(2, 7);
  hist.travel();
  assert.deepEqual(c, [8, 2, 3]);
  hist.travel();
  assert.equal(hist.touched, false);
  hist.travel(true);
  assert.deepEqual(c, [8, 2, 3]);
  edit(1, 10);
  assert.equal(hist.canRedo, false);
  edit(2, 11);
  hist.travel();
  hist.travel();
  assert.equal(hist.touched, true);
  assert.equal(hist.canUndo, false);
  assert.deepEqual(c, [8, 2, 3]);
  hist.clear();
  assert.equal(hist.touched, false);
  assert.equal(hist.canRedo, false);
});
test('saving uploads one PNG, then swaps only the selected source after the new image is ready', async () => {
  const source = 'art:sprint',
    item = {source, panX: 0.23, frame: 'arch'};
  const s = {item, patch: props => Object.assign(s.item, props)};
  const out = {toBlob: (save, mime) => save(new Blob(['test'], {type: mime}))};
  const calls = [];
  const ctx = {
    s,
    pictures: {
      async load(src) {
        calls.push(src);
        assert.equal(item.source, source);
      }
    },
    library: {
      async upload(file) {
        assert.equal(file.type, 'image/png');
        assert.equal(file.name, 'Foto-Retusche.png');
        calls.push('upload');
        return {id: 'image1'};
      }
    }
  };
  await saveRetouch(ctx, item, source, out);
  assert.deepEqual(calls, ['upload', 'media:image1']);
  assert.deepEqual(item, {source: 'media:image1', panX: 0.23, frame: 'arch'});
  await assert.rejects(saveRetouch(ctx, item, source, out), /erneut auswählen/);
  item.source = source;
  await assert.rejects(saveRetouch(ctx, item, source, {toBlob: done => done(null)}), /PNG/);
  assert.equal(calls.length, 2);
  ctx.pictures.load = async () => {
    s.item = {source: 'art:another'};
  };
  await assert.rejects(saveRetouch(ctx, item, source, out), /Mediathek/);
  assert.equal(s.item.source, 'art:another');
  assert.equal(item.source, source);
});
