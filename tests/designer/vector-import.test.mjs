import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  readPath,
  transformList,
  transformed,
  identity,
  numericList
} from '../../public/designer/vector-curves.js';
import {pathBounds, relativePaths, vectorPart} from '../../public/designer/vector-geometry.js';
import {placeGraphic, vectorDocument} from '../../public/designer/vector-assembly.js';
import {readInk, primitive, readAttributes} from '../../public/designer/vector-attributes.js';
import {vectorTrace} from '../../public/designer/vector-paint.js';
import {vectorXML} from '../../public/designer/vector-file.js';
import {newDesign, resizeDesign} from '../../public/designer/templates.js';
import {editorState} from '../../public/designer/state.js';
import {union} from '../../public/designer/layers.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';

test('normalizes absolute, repeated, relative and shorthand commands to the same editable knots', () => {
  const path = readPath('M1 1L4 1 4 5L1 5Z');
  assert.deepEqual(readPath('m1 1 h3v4H1z'), path);
  assert.deepEqual(readPath('M1,1 4,1 4,5 1,5 1,1 Z'), path);
  assert.deepEqual(pathBounds(path), {x: 1, y: 1, w: 3, h: 4});
  assert.deepEqual(readPath('M0 0q1 2 2 0t2 0'), readPath('M0 0Q1 2 2 0 Q3 -2 4 0'));
  assert.deepEqual(readPath('M0 0c1 1 3 2 4 1s2 0 3 0'), readPath('M0 0 C1 1 3 2 4 1 C5 0 6 1 7 1'));
  assert.deepEqual(numericList('1e-2, +.04 -5-5 2.'), [0.01, 0.04, -5, -5, 2]);
  assert.deepEqual(readPath('M10 10h10v10Z m2 2l1 1')[1].knots.slice(0, 2), [12, 12]);
});
test('extrema include bezier handles and elliptical arcs, curved closing edges stay curved', () => {
  const cubic = readPath('M0 0 C0 100 100 100 100 0Z');
  assert.deepEqual(pathBounds(cubic), {x: 0, y: 0, w: 100, h: 75});
  assert.equal(relativePaths(cubic, pathBounds(cubic))[0].knots[5], 13333);
  const shape = primitive('ellipse', {cx: '20', cy: '30', rx: '10px', ry: '15'});
  const b = pathBounds(shape, 2);
  assert.ok(Math.abs(b.w - 22) < 1e-6 && Math.abs(b.h - 32) < 1e-6);
  const paths = readPath('M0 0a10 10 0 0120 0 a10 10 0 0 1-20 0Z');
  assert.equal(paths[0].closed, true);
  assert.equal(paths[0].knots.length, 24);
  const calls = [];
  vectorTrace(
    {
      moveTo() {},
      closePath() {},
      bezierCurveTo(...v) {
        calls.push(v);
      }
    },
    {w: 24, h: 24, vector: {paths: relativePaths(paths, pathBounds(paths))}}
  );
  assert.equal(calls.length, 4);
  assert.deepEqual(
    calls
      .at(-1)
      .slice(-2)
      .map(n => Number(n.toFixed(8))),
    [0, 12]
  );
  const rect = primitive('rect', {x: '2', width: '8', height: '12', rx: '2'});
  assert.equal(rect[0].knots.length, 48);
});
test('applies nested transforms in order and rotates around the supplied pivot', () => {
  assert.deepEqual(transformList('translate(2 5)scale(2 3)'), [2, 0, 0, 3, 2, 5]);
  const rendered = transformed(readPath('M10 0 L0 0 H10'), transformList('rotate(90 5 0)'));
  assert.ok(Math.abs(rendered[0].knots[0] - 5) < 1e-6);
  assert.ok(Math.abs(rendered[0].knots[1] - 5) < 1e-6);
  assert.deepEqual(identity, [1, 0, 0, 1, 0, 0]);
  assert.throws(() => transformList('scale(1e160)'));
  assert.throws(() => transformList('translate(1 1) unknown(1)'));
});
test('the importer rejects declarations, styles with references, active attributes and unbounded numbers', () => {
  assert.ok(vectorXML('<?xml version="1.0"?>\n<svg/>').startsWith('<svg'));
  for (const bad of [
    'x'.repeat(530000),
    '<!DOCTYPE svg><svg/>',
    '<?xml-stylesheet type="text/css"?><svg/>',
    '<!ENTITY>',
    '<svg>\0</svg>'
  ])
    assert.throws(() => vectorXML(bad));
  for (const bad of [
    'M0 0M1 2Z',
    'M-1 0L1e400 100',
    'M0 0A0 0 0 2 1 3 4',
    'V1',
    'M0 0a4 5 10 0 1 1',
    'M2 3 X2 4',
    'M0 0 ' + '1 1 '.repeat(2050)
  ])
    assert.throws(() => readPath(bad));
  assert.throws(() => readInk('url(#ref)'));
  const tag = {localName: 'path', attributes: [{name: 'onclick', value: 'code'}]};
  assert.throws(() => readAttributes(tag, {}));
  assert.deepEqual(readInk('#6f8'), {color: '#66ff88', alpha: 1});
  assert.deepEqual(readInk('rgba(10,20,30,0.25)'), {color: '#0a141e', alpha: 0.25});
  assert.deepEqual(readInk('currentColor', '#f35'), {color: '#ff3355', alpha: 1});
});
const parts = () => [
  vectorPart(readPath('M0 0H2V3H0Z'), {color: '#672345'}),
  vectorPart(readPath('M4 4L4 8'), {color: '#452392', weight: 1, cap: 'square'})
];
test('placement, grouping, atomic undo, recolouring and resizing preserve editable geometry', () => {
  const s = editorState({data: newDesign()});
  const items = placeGraphic(parts(), s.size, {
    anchor: 8,
    scale: 35,
    colors: new Map([['#672345', '#123456']])
  });
  assert.equal(items[0].color, '#123456');
  assert.ok(items[0].group && items[0].group === items[1].group);
  const bounds = union(items);
  assert.ok(bounds.x > s.size.width * 0.5 && bounds.y > s.size.height * 0.5);
  s.add(items);
  inspectDesign(s.data);
  assert.equal(s.grouped, true);
  for (const size of designFormats) inspectDesign(resizeDesign(s.data, size));
  s.travel('undo');
  assert.equal(s.layers.length, 0);
  s.travel('redo');
  assert.deepEqual(s.layers, items);
  const copy = placeGraphic(parts(), s.size, {drop: {x: -2, y: 200}, grouped: false});
  assert.ok(!copy[0].group);
  assert.equal(union(copy).x, 0);
});
test('only numeric geometry persists, generated SVG contains no user labels or original XML', () => {
  const doc = newDesign();
  const items = placeGraphic(parts(), doc.size, {name: '<title>Private Branding</title>'});
  doc.pages[0].layers.push(...items);
  inspectDesign(doc);
  const source = vectorDocument(items);
  assert.match(source, /^<svg xmlns=/);
  assert.doesNotMatch(source, /title|Private|style=|script|href/);
  assert.equal((source.match(/<path /g) || []).length, 2);
  for (const mutate of [
    l => delete l.vector,
    l => l.vector.paths[0].knots.splice(0, 2),
    l => (l.vector.paths[0].knots[0] = NaN),
    l => (l.vector.paths[0].knots[0] = -1),
    l => (l.vector.paths[0].knots[3] = 50001),
    l => (l.vector.paths[0].data = 'raw'),
    l => (l.vector.cap = 'other'),
    l => (l.vector.paths[0].closed = 'true'),
    l => (l.vector.thickness = 0),
    l => (l.vector.paths = []),
    l => (l.shape = 'rect'),
    l => (l.vector.paths = Array(257).fill(l.vector.paths[0]))
  ]) {
    const bad = structuredClone(doc);
    mutate(bad.pages[0].layers[0]);
    assert.throws(() => inspectDesign(bad));
  }
  items[0].color = 'bad';
  assert.throws(() => vectorDocument(items));
});
