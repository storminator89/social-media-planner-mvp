import test from 'node:test';
import assert from 'node:assert/strict';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {photoLook, layerStyle, applyStyle, applyPhotoLook} from '../../public/designer/styling.js';
import {editorState} from '../../public/designer/state.js';
import {applyMap} from '../../public/designer/recolor-dialog.js';
import {colorTargets} from '../../public/designer/palette.js';
import {replaceColors, sampleHex, spotPalette} from '../../public/designer/recolor.js';
import {presetPhoto} from '../../public/designer/photo-presets.js';
const brush = (from, to, range = 32, strength = 100) => ({from, to, range, strength});
const red = brush('#e61122', '#0ba158'),
  green = brush('#0ba158', '#ff9900');
const run = (pixels, spots = [red], isolate = false, selection = -1) => [
  ...replaceColors(Uint8ClampedArray.from(pixels), {spots, isolate}, selection)
];
test('colour changes match the chosen values, retain opacity and never cascade through other pairs', () => {
  const pixels = [230, 17, 34, 132, 11, 161, 88, 255, 140, 110, 210, 255, 230, 17, 34, 0];
  const expected = [11, 161, 88, 132, 255, 153, 0, 255, 140, 110, 210, 255, 230, 17, 34, 0];
  assert.deepEqual(run(pixels, [red, green]), expected);
  assert.deepEqual(run(pixels, [green, red]), expected);
  assert.deepEqual(run(pixels, [{...red, strength: 0}]), pixels);
  assert.deepEqual(run(pixels, [{...red, to: red.from}]), pixels);
  assert.deepEqual(run(pixels, [{...red, strength: 50}]).slice(0, 4), [120, 89, 61, 132]);
});
test('red wraps through the hue seam while white details and unrelated hues survive', () => {
  const toBlue = brush('#f8080d', '#1634dd');
  const v = run(
    [248, 13, 8, 255, 128, 6, 6, 255, 38, 2, 2, 255, 218, 218, 218, 238, 232, 219, 29, 241],
    [toBlue]
  );
  assert.ok(v[2] > v[0] && v[2] > v[6] && v[6] > v[10] && v[10] > v[8]);
  assert.deepEqual(v.slice(12), [218, 218, 218, 238, 232, 219, 29, 241]);
  const sample = [201, 84, 35, 255];
  assert.deepEqual(run(sample, [{...red, range: 2}]), sample);
  assert.notDeepEqual(run(sample, [{...red, range: 72}]), sample);
});
test('neutral colours follow brightness and preserve subjects in black-and-white mode', () => {
  const p = [240, 240, 240, 255, 40, 40, 40, 128, 230, 17, 34, 255];
  const cream = brush('#f0f0f0', '#ffdaab');
  assert.deepEqual(run(p, [cream]), [255, 218, 171, 255, 40, 40, 40, 128, 230, 17, 34, 255]);
  const unchanged = {...red, to: red.from};
  assert.deepEqual(run(p, [unchanged], true), p);
  const q = run([230, 17, 34, 255, 30, 40, 190, 224], [unchanged], true);
  assert.deepEqual(q.slice(0, 4), [230, 17, 34, 255]);
  assert.equal(q[4], q[5]);
  assert.equal(q[5], q[6]);
  assert.equal(q[7], 224);
  const highlight = run(p, [cream, red], false, 1);
  assert.deepEqual(highlight.slice(-4), [156, 116, 255, 255]);
  assert.equal(highlight[0], highlight[1]);
});
test('sampling at a transparent cutout edge ignores invisible neighbours and uses bounds', () => {
  const p = {
    width: 3,
    height: 1,
    data: new Uint8ClampedArray([255, 0, 0, 0, 83, 56, 40, 156, 22, 44, 55, 0])
  };
  assert.equal(sampleHex(p, 0, 0), '#533828');
  assert.equal(sampleHex(p, 3, 0), '');
  assert.equal(sampleHex(p, 2, 0), '#533828');
});
test('copying looks never shares mutable colour mappings or changes the target crop', () => {
  const a = {type: 'photo', recolor: {spots: [red], isolate: true}, source: 'art:gelato'};
  const other = {type: 'photo', source: 'art:sprint', zoom: 1.75};
  applyPhotoLook(other, a);
  assert.deepEqual(a.recolor, other.recolor);
  assert.equal(other.zoom, 1.75);
  assert.equal(other.source, 'art:sprint');
  const styled = {type: 'photo'},
    style = layerStyle(a);
  applyStyle(styled, style);
  styled.recolor.spots[0].range = 62;
  assert.equal(style.values.recolor.spots[0].range, 32);
  assert.equal(photoLook(a).recolor.spots[0].range, 32);
  assert.deepEqual(presetPhoto(a, 'duo', 'pop').recolor, a.recolor);
  applyPhotoLook(other, {type: 'photo'});
  assert.equal(other.recolor, undefined);
});
test('photo mappings round trip and reject duplicates, custom fields, other layer types or out-of-range values', () => {
  const d = newDesign(templateById('table-club'));
  const item = d.pages[0].layers.find(l => l.type === 'photo');
  const normal = {isolate: false, spots: [red, green]};
  item.recolor = structuredClone(normal);
  inspectDesign(d);
  for (const bad of [
    {...normal, id: 'x'},
    {...normal, isolate: 'no'},
    {...normal, spots: []},
    {...normal, spots: [red, {...red, from: red.from.toUpperCase()}]},
    {...normal, spots: Array.from({length: 6}, (_, i) => ({...red, from: '#12345' + i}))},
    ...[
      {from: 'red'},
      {to: 'url()'},
      {target: 1},
      {range: 0},
      {strength: -1},
      {strength: 101},
      {range: 10.3}
    ].map(patch => ({...normal, spots: [{...red, ...patch}]}))
  ]) {
    item.recolor = bad;
    assert.throws(() => inspectDesign(d), TypeError);
  }
  delete item.recolor;
  d.pages[0].layers.find(l => l.type === 'text').recolor = normal;
  assert.throws(() => inspectDesign(d), TypeError);
});

test('photo suggestions prefer distinct small accents over multiple shades of background', () => {
  const data = Uint8ClampedArray.from(
    Array.from({length: 100}, (_, i) =>
      i < 84
        ? [22, 44 + (i % 12), 188 + (i % 9), 255]
        : i < 95
          ? [191, 48, 30, 255]
          : i < 99
            ? [244, 201, 23, 255]
            : [200, 140, 203, 0]
    ).flat()
  );
  const palette = spotPalette({width: 10, height: 10, data});
  assert.equal(palette.length, 3);
  assert.ok(palette.includes('#f4c917'));
  assert.ok(palette.includes('#bf301e'));
});

test('creating a colourway inserts one editable page, preserves the source and rolls back atomically', () => {
  const d = newDesign(templateById('table-club'));
  const s = editorState({data: d});
  s.select(['hero']);
  const a = structuredClone(s.page),
    src = s.item;
  const map = {spots: [red], isolate: true};
  applyMap(s, src, map, true);
  assert.equal(s.index, 1);
  assert.deepEqual(s.data.pages[0], a);
  assert.deepEqual(s.item.recolor, map);
  assert.equal(s.item.source, src.source);
  assert.equal(
    colorTargets(s.data, red.to).some(t => t.owner === s.item.recolor.spots[0] && t.key === 'to'),
    true
  );
  assert.equal(
    colorTargets(s.data, red.from).some(t => t.owner === s.item.recolor.spots[0]),
    false
  );
  applyMap(s, src, null, false);
  assert.deepEqual(s.item.recolor, map);
  s.travel('undo');
  assert.equal(s.index, 0);
  assert.equal(s.data.pages.length, 1);
  assert.deepEqual(s.page, a);
  s.travel('redo');
  assert.equal(s.index, 1);
  assert.deepEqual(s.item.recolor, map);
  applyMap(s, s.item, null);
  assert.ok(!s.item.recolor);
  assert.equal(s.data.pages.length, 2);
});
