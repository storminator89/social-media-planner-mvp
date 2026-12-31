import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tracePicture} from '../../public/designer/trace-engine.js';
import {traceColors} from '../../public/designer/trace-colors.js';
import {tracePaths} from '../../public/designer/trace-paths.js';
import {traceRunner} from '../../public/designer/trace-runner.js';
import {traceParts, tracedLayers, tracedPhoto} from '../../public/designer/trace-preview.js';
import {vectorDocument} from '../../public/designer/vector-assembly.js';
import {editorState} from '../../public/designer/state.js';
import {newDesign} from '../../public/designer/templates.js';
import {createLayer} from '../../public/designer/layers.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';

function image(width, height, color) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(color(x, y), 4 * (x + y * width));
  return {width, height, data};
}
const blue = [34, 56, 123, 255],
  red = [222, 44, 55, 255],
  white = [255, 255, 255, 255];
const mark = image(60, 40, (x, y) =>
  x < 4 || x >= 56 || y < 5 || y >= 35 || (x >= 24 && x < 36 && y >= 16 && y < 24)
    ? white
    : x < 42
      ? blue
      : red
);
test('local color extraction preserves a transparent hole, accepts overrides and never stores source pixels', () => {
  const original = structuredClone(mark);
  const out = tracePicture(mark, {background: 'auto', colors: 4, detail: 100});
  assert.equal(out.edges.color, '#ffffff');
  assert.equal(out.edges.uniform, true);
  assert.deepEqual(
    out.layers.map(l => l.color),
    ['#22387b', '#de2c37']
  );
  assert.deepEqual(
    out.layers.map(l => l.paths.length),
    [2, 1]
  );
  assert.equal(out.count, 12);
  const layers = tracedLayers(traceParts(out, ['#fa3333']), mark, null, 'Logo <unsafe>');
  const svg = vectorDocument(layers);
  assert.ok(svg.includes('#fa3333'));
  assert.doesNotMatch(svg, /\bimage\b|data:|unsafe|base64/);
  assert.equal(layers[0].x, 4);
  assert.equal(layers[0].w, 52);
  assert.equal(layers[0].h, 30);
  assert.equal(layers[0].vector.rule, 'evenodd');
  assert.deepEqual(mark, original);
});
test('transparent RGB values do not alter any path, ink supports inversion and edge colors are optional', () => {
  const visible = image(50, 50, (x, y) => (x > 8 && x < 42 && y > 5 && y < 45 ? red : [5, 9, 180, 0]));
  const transparent = structuredClone(visible);
  for (let i = 0; i < visible.data.length; i += 4)
    if (!visible.data[i + 3]) transparent.data.set([222, 34, 6, 0], i);
  assert.deepEqual(tracePicture(visible), tracePicture(transparent));
  assert.equal(tracePicture(visible).edges.uniform, false);
  const invert = tracePicture(mark, {mode: 'ink', threshold: 158, invert: true, detail: 100});
  assert.equal(invert.layers.length, 1);
  assert.equal(invert.layers[0].paths.length, 3);
  assert.equal(tracePicture(mark, {mode: 'solid', detail: 100}).layers[0].paths.length, 1);
  assert.equal(
    tracePicture(mark, {mode: 'solid', background: 'auto', detail: 100}).layers[0].paths.length,
    2
  );
  assert.throws(() => traceColors({...mark, width: 61}), /zu groß/);
});
test('diagonal contacts give independent loops, noise is bounded and simplified paths keep crisp corners', () => {
  const pixels = image(16, 16, (x, y) => (x < 8 === y < 8 ? red : [0, 0, 0, 0]));
  const result = tracePicture(pixels, {detail: 100});
  assert.equal(result.layers[0].paths.length, 2);
  assert.equal(result.count, 8);
  const points = new Uint8Array(180 * 180);
  for (let y = 0; y < 180; y++)
    for (let x = 0; x < 180; x++) if (x % 6 < 3 && y % 6 < 3) points[y * 180 + x] = 1;
  const many = tracePaths({width: 180, height: 180, palette: ['#fe1234'], points}, {detail: 100});
  assert.ok(many.layers[0].paths.length <= 256);
  assert.ok(many.count <= 2048);
});
test('auto preserves solid labels and fine contours, manual removal remains deliberate', () => {
  const label = image(36, 26, () => blue);
  const out = tracePicture(label, {background: 'auto'});
  assert.equal(out.layers.length, 1);
  assert.equal(out.edges.uniform, false);
  assert.equal(tracePicture(label, {background: '#22387b'}).layers.length, 0);
  const stroke = image(80, 48, (x, y) => (x === 32 && y > 5 && y < 42 ? blue : white));
  assert.equal(tracePicture(stroke, {detail: 100, background: 'auto'}).count, 4);
  assert.throws(() => tracePicture({...label, width: 200000000}), /zu groß/);
});
test('a rotated photo remains available and a grouped result occupies its original spot; one undo restores all', () => {
  const s = editorState({data: newDesign()});
  const photo = createLayer(
    'photo',
    {x: 80, y: 150, w: 480, h: 300},
    {angle: 24, source: 'art:berries', opacity: 0.8}
  );
  const label = createLayer('text', {x: 40, y: 20, w: 190, h: 40});
  s.add([photo, label]);
  s.select([photo.id]);
  const before = structuredClone(s.data);
  const result = tracePicture(mark, {background: 'auto'});
  const layers = tracedLayers(traceParts(result, []), mark, photo, 'Zeichen');
  const edit = tracedPhoto(s, photo);
  const preview = edit.preview(layers);
  assert.equal(preview.layers[0].hidden, true);
  assert.equal(photo.hidden, false);
  assert.equal(layers.length, 2);
  assert.ok(layers.every(l => l.opacity === 0.8 && l.angle === 24));
  assert.ok(layers[0].group && layers[0].group === layers[1].group);
  edit.apply(layers);
  inspectDesign(s.data);
  assert.equal(s.grouped, true);
  assert.deepEqual(s.layers.at(-1), label);
  assert.throws(() => edit.apply(layers), /geändert/);
  s.travel('undo');
  assert.deepEqual(s.data, before);
  assert.throws(() => tracedPhoto(s, {...photo, locked: true}));
});
test('without a worker the most recent request wins and closing prevents late writes', async () => {
  const applied = [];
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('missing trace')), 4000);
    const local = traceRunner(mark, ({result, error}) => {
      if (error) {
        reject(Error(error));
        return;
      }
      applied.push(result.layers.length);
      local.run({mode: 'solid'});
      local.close();
      clearTimeout(timer);
      resolve();
    });
    local.run({mode: 'solid'}, 30);
    local.run({mode: 'color', background: 'auto'});
  });
  assert.deepEqual(applied, [2]);
});
