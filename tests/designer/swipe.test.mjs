import test from 'node:test';
import assert from 'node:assert/strict';
import {previewSwipe} from '../../public/designer/preview-swipe.js';

test('preview gestures only turn pages on horizontal drags and leave multi-touch to the browser', () => {
  const canvas = new EventTarget();
  canvas.setPointerCapture = () => {};
  const pages = [];
  previewSwipe(canvas, delta => pages.push(delta));
  const pen = {pointerId: 1, isPrimary: true, button: 0, clientX: 160, clientY: 100};
  const move = count => {
    const event = Object.assign(new Event('touchmove', {cancelable: true}), {touches: new Array(count)});
    canvas.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const drag = (x, y = 100, before = () => {}) => {
    canvas.onpointerdown(pen);
    before();
    canvas.onpointerup({...pen, clientX: x, clientY: y});
  };
  assert.equal(move(1), false);
  drag(60, 102, () => assert.ok(move(1)));
  drag(220);
  drag(20, 365);
  drag(144);
  drag(40, 150, () => canvas.onpointercancel(pen));
  drag(40, 110, () => canvas.onlostpointercapture(pen));
  drag(45, 115, () => assert.equal(move(2), false));
  drag(50, 90, () => canvas.onpointerdown({...pen, pointerId: 2, isPrimary: false}));
  assert.deepEqual(pages, [1, -1]);
});
