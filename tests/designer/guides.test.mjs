import test from 'node:test';
import {tidyPage, tidyOptions, batches} from '../../public/designer/arrange.js';
import assert from 'node:assert/strict';
import {
  axes,
  changeGuide,
  dimension,
  fromPixel,
  markPixel,
  applyGuides,
  pixelGuides,
  layoutGuides,
  blankGuides,
  tickSizes
} from '../../public/designer/guide-math.js';
import {templates, newDesign, resizeDesign} from '../../public/designer/templates.js';
import {asElement} from '../../public/designer/elements.js';
import {editorState} from '../../public/designer/state.js';
import {createLayer, snapMove} from '../../public/designer/layers.js';
import {previewTransform} from '../../public/designer/transforms.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';

const size = {width: 1080, height: 1350};
const box = (x, y, w = 100, h = 100) => ({x, y, w, h, angle: 0});
test('grid margins, gutters and pixel coordinates round trip across every platform size', () => {
  for (const size of designFormats) {
    const config = {margin: 10, columns: 3, rows: 4, gap: 6};
    const marks = layoutGuides(size, config);
    const coords = pixelGuides(marks, size);
    for (const axis of axes) {
      const n = dimension(size, axis);
      assert.equal(coords[axis].length, axis === 'x' ? 6 : 8);
      assert.equal(coords[axis][0], 10);
      assert.equal(coords[axis].at(-1), n - 10);
      assert.ok(Math.abs(coords[axis][2] - coords[axis][1] - 6) < 0.02);
      for (const pos of [12, 45.55, n - 23])
        assert.ok(Math.abs(markPixel(fromPixel(pos, n), n) - pos) < 0.01);
    }
  }
  assert.deepEqual(pixelGuides(layoutGuides(size, {columns: 3, rows: 3}), size), {
    x: [360, 720],
    y: [450, 900],
    locked: false
  });
  for (const scale of [0.01, 0.6, 1, 1.9, 4]) {
    const ticks = tickSizes(scale);
    assert.ok(ticks.minor * scale >= 6);
    assert.equal(ticks.major, ticks.minor * 10);
  }
});
test('guide edits are ordered, bounded, independent and never change locked pages', () => {
  const empty = blankGuides(),
    x = changeGuide(empty, 'x', null, 625000);
  const y = changeGuide(x, 'x', null, 300000);
  assert.deepEqual(y.x, [300000, 625000]);
  assert.deepEqual(x.x, [625000]);
  assert.deepEqual(changeGuide(y, 'x', 625000, 300000).x, [300000]);
  assert.deepEqual(changeGuide(y, 'x', 625000, null).x, [300000]);
  assert.throws(() => changeGuide({...y, locked: true}, 'x', 625000, null));
  assert.throws(() => changeGuide({...empty, y: Array.from({length: 32}, (_, i) => i + 1)}, 'y', null, 34));
  for (const options of [
    {columns: 0},
    {margin: 600},
    {rows: 1.5},
    {columns: 13},
    {gap: -1},
    {rows: 2, gap: Infinity}
  ]) {
    assert.throws(() => layoutGuides(size, options));
  }
  const doc = newDesign(templates[0]);
  const page = doc.pages[0];
  applyGuides(page, y);
  y.x.push(700000);
  assert.deepEqual(page.guides.x, [300000, 625000]);
  applyGuides(page, empty);
  assert.ok(!('guides' in page));
});
test('persisted guides scale with designs and are not part of rendered elements', () => {
  const data = newDesign(null);
  const grid = layoutGuides(data.size, {columns: 2, rows: 2});
  applyGuides(data.pages[0], grid);
  const marks = data.pages[0].guides;
  assert.deepEqual(inspectDesign(data), []);
  for (const format of designFormats) {
    const changed = resizeDesign(data, format);
    const {x, y} = pixelGuides(changed.pages[0].guides, changed.size);
    assert.deepEqual(x, [format.width / 2]);
    assert.deepEqual(y, [format.height / 2]);
    inspectDesign(changed);
  }
  const item = asElement([createLayer('shape', box(80, 30))], 'Baustein');
  item.pages[0].guides = grid;
  assert.throws(() => inspectDesign(item));
  for (const invalid of [
    {...grid, extra: 1},
    {...grid, locked: 1},
    {...marks, x: [0]},
    {...marks, y: [3, 3]},
    {...marks, y: [4, 3]},
    {...marks, x: [1000000]},
    {...marks, x: [2.5]},
    blankGuides()
  ]) {
    data.pages[0].guides = invalid;
    assert.throws(() => inspectDesign(data));
  }
});
test('one undo restores the entire grid without changing artwork or selection', () => {
  const data = newDesign(null);
  const shape = createLayer('shape', box(30, 60));
  data.pages[0].layers.push(shape);
  const state = editorState({data}, 0);
  state.select([shape.id]);
  state.change((doc, page) => applyGuides(page, layoutGuides(doc.size, {columns: 3})), {event: 'guides'});
  assert.equal(state.page.guides.x.length, 2);
  state.travel('undo');
  assert.equal(state.page.guides, undefined);
  assert.deepEqual(state.ids, [shape.id]);
  state.travel('redo');
  assert.equal(state.page.guides.x.length, 2);
});
test('ruler snapping uses visible bounds, honors opt-out, and snaps unconstrained edge resizes', () => {
  const rect = box(0, 0),
    marks = {x: [312], y: [187]};
  assert.deepEqual(snapMove(rect, 310, 88, size, [], 4, marks), {
    x: 312,
    y: 87,
    guides: [
      {axis: 'x', value: 312},
      {axis: 'y', value: 187}
    ]
  });
  const gesture = {
    kind: 'e',
    box: rect,
    items: [createLayer('shape', rect)],
    others: [],
    from: {x: 100, y: 50}
  };
  const result = previewTransform(gesture, {x: 310, y: 50}, {}, size, 1, marks);
  assert.equal(result.items[0].w, 312);
  assert.equal(result.guides.length, 1);
  assert.equal(previewTransform(gesture, {x: 310, y: 50}, {altKey: true}, size, 1, marks).items[0].w, 310);
  assert.equal(snapMove(rect, 310, 88, size, [], 0, marks).guides.length, 0);
});
test('equal spacing works between neighbors, beyond the last, vertically and for mixed widths', () => {
  const rect = box(0, 0);
  const placed = snapMove(rect, 179, 50, size, [box(20, 50), box(344, 50)], 4);
  assert.equal(placed.x, 182);
  assert.equal(placed.guides.find(g => g.gaps).gaps[0].to, 182);
  assert.equal(snapMove(rect, 322, 50, size, [box(20, 50), box(170, 50)], 4).x, 320);
  assert.equal(snapMove(rect, 22, 50, size, [box(170, 50), box(320, 50)], 4).x, 20);
  assert.equal(snapMove(rect, 22, 50, size, [box(170, 50), box(320, 400)], 4).x, 22);
  assert.equal(snapMove(rect, 88, 327, size, [box(77, 20, 80, 85), box(80, 165, 90, 100)], 4).y, 325);
  assert.equal(snapMove(rect, 179, 50, size, [box(20, 50), box(344, 50)], 0).x, 179);
});

test('tidy keeps each group rigid and preserves layer order, rotation and unselected items', () => {
  const data = newDesign(null);
  const a = createLayer('shape', box(100, 110), {group: 'a'}),
    b = createLayer('text', box(120, 130, 50, 50), {group: 'a'}),
    c = createLayer('shape', box(400, 105), {angle: 27}),
    d = createLayer('shape', box(550, 210));
  const page = data.pages[0];
  page.layers = [a, d, b, c];
  const options = tidyOptions(batches([a, b, c]), data.size);
  const copy = structuredClone(page);
  const ids = [a.id, b.id, c.id];
  const result = tidyPage(page, data.size, ids, {...options, columns: 2, margin: 80, gap: 12, guides: true});
  assert.deepEqual(
    result.layers.map(l => l.id),
    page.layers.map(l => l.id)
  );
  const [first, other, second, last] = result.layers;
  assert.equal(first.group, second.group);
  assert.ok(Math.abs((second.x - first.x) / first.w - 0.2) < 0.0001);
  assert.deepEqual(d, other);
  assert.equal(last.angle, 27);
  assert.equal(result.guides.x.length, 4);
  assert.deepEqual(page, copy);
  inspectDesign({...data, pages: [result]});
  assert.throws(() => tidyPage(page, data.size, [b.id, c.id], options), /Gruppe/);
  assert.throws(() => tidyPage(page, data.size, ids, {...options, margin: 901}), /verkleinern/);
  c.locked = true;
  assert.throws(() => tidyPage(page, data.size, ids, options));
});
test('photo tile mode preserves media and converts four placements into an editable, equally spaced grid', () => {
  const data = newDesign(null),
    page = data.pages[0];
  const photos = [0, 1, 2, 3].map(i =>
    createLayer('photo', box(40, 40, 120, 190), {source: 'art:coffee', zoom: 2})
  );
  page.layers = photos;
  const options = {
    columns: 2,
    margin: 20,
    gap: 10,
    canvas: true,
    order: 'layers',
    mode: 'crop',
    guides: true
  };
  const ids = photos.map(p => p.id);
  const result = tidyPage(page, size, ids, options);
  for (const [i, l] of result.layers.entries()) {
    assert.equal(l.x, i % 2 ? 545 : 20);
    assert.equal(l.y, i > 1 ? 680 : 20);
    assert.equal(l.w, 515);
    assert.equal(l.h, 650);
    assert.equal(l.zoom, 1);
    assert.equal(l.source, 'art:coffee');
  }
  inspectDesign({...data, pages: [result]});
  result.guides.locked = true;
  assert.throws(() => tidyPage(result, size, ids, options), /entsperren/);
});
