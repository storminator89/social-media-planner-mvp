import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {createLayer} from '../../public/designer/layers.js';
import {designClipboard} from '../../public/designer/clipboard.js';
import {
  atPoint,
  canvasSelection,
  menuPoint,
  fitOptions,
  canvasOptions
} from '../../public/designer/canvas-options.js';

function setup(...props) {
  const data = newDesign(templateById('blackfriday-offer'));
  data.pages[0].layers = props.map(row => createLayer('shape', {x: 40, y: 20, w: 200, h: 100}, row));
  return editorState({data});
}
const pt = {x: 140, y: 70};
test('overlap picker includes locked layers, ignores hidden and transparent ones and respects hit shapes', () => {
  const s = setup(
    {id: 'matte'},
    {id: 'mask', shape: 'ellipse'},
    {id: 'front', locked: true},
    {id: 'watermark', opacity: 0},
    {id: 'hide', hidden: true}
  );
  assert.deepEqual(
    atPoint(s.layers, pt).map(l => l.id),
    ['front', 'mask', 'matte']
  );
  assert.deepEqual(canvasSelection(s, pt), ['mask']);
  assert.deepEqual(
    atPoint(s.layers, {x: 41, y: 22}).map(l => l.id),
    ['front', 'matte']
  );
  assert.deepEqual(canvasSelection(s, {x: -4, y: 2}), []);
  s.layers[1].locked = true;
  s.layers[0].locked = true;
  assert.deepEqual(canvasSelection(s, pt), ['front']);
});
test('right-click preserves an active multi-selection or targets a group, keyboard anchor is its center', () => {
  const s = setup({id: 'bg'}, {id: 'base', group: 'g'}, {id: 'top', group: 'g'});
  assert.deepEqual(menuPoint(s), {x: s.size.width / 2, y: s.size.height / 2});
  assert.deepEqual(canvasSelection(s, pt), ['base', 'top']);
  s.select(['top', 'bg']);
  assert.deepEqual(canvasSelection(s, pt), ['top', 'bg']);
  assert.deepEqual(menuPoint(s), pt);
});
test('only valid commands appear for each stacking position and locked selections stay protected', () => {
  const s = setup({id: 'first'}, {id: 'middle'}, {id: 'last'});
  const board = designClipboard();
  const plan = () => canvasOptions(s, board, atPoint(s.layers, pt), true);
  assert.equal(plan().shortcuts, undefined);
  assert.ok(
    plan()
      .main.flat()
      .some(a => a.key === 'add-type')
  );
  s.select(['first']);
  const orders = () =>
    plan()
      .order.flat()
      .filter(a => a.key === 'order')
      .map(a => a.value);
  assert.deepEqual(orders(), ['front', 'up']);
  board.save(s, 'one');
  assert.ok(
    plan()
      .main.flat()
      .some(a => a.key === 'paste-here')
  );
  s.select(['middle']);
  assert.deepEqual(orders(), ['front', 'up', 'down', 'back']);
  s.select(['last']);
  assert.deepEqual(orders(), ['down', 'back']);
  s.item.locked = true;
  assert.deepEqual(
    plan().shortcuts.map(o => o.key),
    ['copy', 'duplicate']
  );
  assert.ok(
    !plan()
      .main.flat()
      .some(a => a.value === 'order')
  );
  assert.ok(
    plan()
      .main.flat()
      .some(a => a.key === 'lock' && a.label === 'Entsperren')
  );
});
test('positions fit at each viewport edge, including a target outside the zoomed workspace', () => {
  for (const viewport of [
    {width: 320, height: 568},
    {width: 568, height: 320},
    {width: 1440, height: 940}
  ]) {
    const rect = {width: 288, height: Math.min(viewport.height - 16, 434)};
    for (const x of [-500, 0, 180, viewport.width - 3, 5000])
      for (const y of [-150, 0, 300, viewport.height, 2000]) {
        const {left, top} = fitOptions({x, y, top: y - 16}, rect, viewport);
        assert.ok(left >= 8 && left + rect.width <= viewport.width - 8);
        assert.ok(top >= 8 && top + rect.height <= viewport.height - 8);
      }
  }
});
