import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {panoramaTemplates} from '../../public/designer/templates-panorama.js';
import {newDesign, templateById, resizeDesign} from '../../public/designer/templates.js';
import {panoramaPlan, panoramaGroup, detachPanorama} from '../../public/designer/panorama.js';
import {photoPlacement, zoomPhoto} from '../../public/designer/photo-geometry.js';
import {adjustProduct, replaceSource, readProduct} from '../../public/designer/offers.js';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
const get = p => p.layers.find(l => l.panorama);
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, x + ' != ' + y);
const source = {w: 1962, h: 802};
// Map points on two neighbours back into the original bitmap. Shared edges
// must refer to exactly the same photo coordinates, including when rotated.
function uv(item, x, y) {
  const p = photoPlacement(item, source),
    a = ((item.tilt || 0) * Math.PI) / 180;
  const dx = (x - item.w / 2) * (item.flip ? -1 : 1),
    dy = (y - item.h / 2) * (item.flipY ? -1 : 1);
  return [
    (item.w / 2 + Math.cos(a) * dx + Math.sin(a) * dy - p.x) / p.w,
    (item.h / 2 - Math.sin(a) * dx + Math.cos(a) * dy - p.y) / p.h
  ];
}
test('all adjacent edges match across 2–10 cropped frames, with flips, horizon corrections and extreme pans', () => {
  const s = editorState({data: newDesign()});
  const plan = panoramaPlan(s);
  for (let count = 2; count <= 10; count++)
    for (const frame of ['top', 'middle', 'full', 'bottom'])
      for (const tilt of [-90, -11.2, 0, 50, 180])
        for (const flip of [true, false]) {
          const opts = {
            ...plan.initial,
            count,
            frame,
            tilt,
            flip,
            flipY: !flip,
            zoom: count % 2 ? 1 : 1.75,
            panX: flip ? 1 : 0,
            panY: flip ? 0 : 1
          };
          const {photos} = plan.preview(opts);
          for (const [index, l] of photos.entries()) {
            for (const y of [0, l.h / 2, l.h]) {
              const a = uv(l, l.w, y),
                b = uv(l, 0, y);
              for (const n of [...a, ...b]) assert.ok(n >= -1e-8 && n <= 1.00000001);
              if (index) {
                const prior = uv(photos[index - 1], l.w, y);
                near(prior[0], b[0]);
                near(prior[1], b[1]);
              }
            }
          }
        }
});
test('zooming at a particular point keeps it stationary in any panel', () => {
  const doc = newDesign(templateById('pano-rail'));
  for (const p of doc.pages) {
    const l = {...get(p), tilt: 7, zoom: 1.2};
    const x = l.w * 0.52,
      y = l.h * 0.42;
    const old = uv(l, x, y),
      next = uv(zoomPhoto(l, source, 1.8, {x, y}), x, y);
    near(old[0], next[0]);
    near(old[1], next[1]);
  }
});
test('a new design shares one source, keeps its parent intact and adapts a centred band to any format', () => {
  const data = newDesign(templateById('school-series')),
    original = structuredClone(data);
  const s = editorState({data}),
    plan = panoramaPlan(s);
  const result = plan.apply({...plan.initial, count: 10, frame: 'middle', amount: 42});
  assert.deepEqual(data, original);
  assert.equal(s.history.canUndo, false);
  assert.equal(result.pages.length, 10);
  assert.deepEqual([...(inspectDesign(result).media || [])], []);
  for (const size of designFormats) {
    const doc = resizeDesign(result, size);
    inspectDesign(doc);
    for (const [i, p] of doc.pages.entries()) {
      const l = get(p);
      near(l.w, size.width);
      assert.ok(Math.abs(l.h - size.height * 0.42) < 0.05);
      assert.equal(l.panorama.part, i);
    }
  }
});
test('preview, apply, edit, undo and save preserve user text and independent prices on each page', () => {
  const data = newDesign(templateById('pano-berries'));
  const s = editorState({data}, 1);
  const id = get(s.page).id;
  s.select([id]);
  adjustProduct(s.page, 'item0', 'price', '1,99 €');
  const original = structuredClone(s.data);
  const plan = panoramaPlan(s);
  assert.equal(plan.initial.mode, 'edit');
  const opts = {...plan.initial, zoom: 1.17, source: 'art:alpinerail', panX: 0.22, flip: true};
  const preview = plan.preview(opts);
  assert.deepEqual(data, original);
  plan.apply(opts);
  assert.deepEqual(data.pages, preview.pages);
  assert.equal(readProduct(data.pages[1], 'item0').price, '1,99 €');
  assert.equal(readProduct(data.pages[1], 'item0').base, '7,96 €/kg');
  for (const [i, page] of data.pages.entries()) {
    assert.equal(get(page).source, opts.source);
    assert.equal(get(page).panorama.part, i);
    assert.deepEqual(
      page.layers.filter(l => l.type !== 'photo'),
      original.pages[i].layers.filter(l => l.type !== 'photo')
    );
  }
  assert.throws(() => plan.apply(opts), /geändert/);
  s.travel('undo');
  assert.deepEqual(s.data, original);
  s.travel('redo');
  inspectDesign(s.data);
  assert.equal(panoramaGroup(s.data, s.index, s.item).count, 3);
});
test('inserting over a page range remains one edit, including protection of locked and missing targets', () => {
  const data = newDesign(templateById('school-series'));
  const old = structuredClone(data);
  const s = editorState({data});
  const plan = panoramaPlan(s);
  const opts = {...plan.initial, mode: 'here', behind: true, start: 1, count: 3};
  assert.throws(() => plan.apply({...opts, count: 4}), /Seiten/);
  plan.apply(opts);
  assert.deepEqual(data.pages[0], old.pages[0]);
  assert.equal(s.index, 1);
  for (const p of data.pages.slice(1)) assert.equal(p.layers[0].id, s.item.id);
  get(data.pages[2]).locked = true;
  const guarded = panoramaPlan(s);
  assert.ok(guarded.group.locked);
  assert.throws(() => guarded.apply({...opts, mode: 'edit'}), /entsperren/);
  get(data.pages[2]).locked = false;
  get(data.pages[3]).hidden = true;
  assert.equal(panoramaPlan(s).group.locked, true);
  data.pages.reverse();
  assert.equal(panoramaGroup(data, 2, get(data.pages[2])), null);
  s.travel('undo');
  assert.deepEqual(s.data, old);
});
test('invalid panel metadata is rejected. Replacing just one photo returns it to its own frame', () => {
  const data = newDesign(templateById('pano-pastry'));
  const item = get(data.pages[0]);
  for (const panorama of [
    null,
    {},
    {part: 0, count: 1},
    {part: 3, count: 3},
    {part: 0.01, count: 3},
    {part: 0, count: 11},
    {part: 0, count: 3, url: 'photo'}
  ]) {
    item.panorama = panorama;
    assert.throws(() => inspectDesign(data), TypeError);
  }
  item.panorama = {part: 0, count: 3};
  replaceSource(item, 'art:apples');
  assert.ok(!item.panorama);
  const other = get(data.pages[2]);
  detachPanorama(other);
  assert.ok(!other.panorama);
  assert.equal(get(data.pages[1]).panorama.part, 1);
  inspectDesign(data);
});
test('all offer text stays clear of the picture band, including story and TV safe areas', () => {
  for (const t of panoramaTemplates.filter(x => x.retail))
    for (const size of designFormats) {
      const d = newDesign(t, size);
      for (const p of d.pages) {
        const frame = get(p);
        for (const id of ['item0-name', 'item0-price', 'item0-old']) {
          const layer = p.layers.find(l => l.id === id);
          assert.ok(frame.y + frame.h < layer.y + 0.02, t.id + ' ' + size.id + ' ' + id);
        }
        assert.equal(frame.x, 0);
        assert.equal(frame.w, size.width);
      }
    }
});
