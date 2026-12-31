import {clamp} from './layers.js';
import {dragPrint} from './mockup-model.js';

export function mockupInput(canvas, size, {read, apply, finish, available}) {
  let base = null,
    prev = null,
    gesture = null;
  const pointers = new Map();
  function point(e) {
    const box = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - box.left) * size.width) / box.width,
      y: ((e.clientY - box.top) * size.height) / box.height
    };
  }
  function position() {
    const [a, b] = pointers.values();
    return b ? {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))} : a;
  }
  function begin() {
    base = read();
    prev = position();
    if (!gesture) gesture = base;
  }
  canvas.onpointerdown = e => {
    if (!available() || pointers.size >= 2 || e.button !== 0) return;
    e.preventDefault();
    canvas.focus({preventScroll: true});
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, point(e));
    begin();
  };
  canvas.onpointermove = e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, point(e));
    const pos = position(),
      {print, box, settings} = base;
    const shift = dragPrint(print, box, prev, pos);
    if (pos.d) shift.scale = clamp(Math.round((settings.scale * pos.d) / prev.d), 10, 250);
    apply(shift, true);
  };
  function close(cancel = false) {
    if (!gesture) return;
    const old = gesture;
    pointers.clear();
    gesture = null;
    prev = null;
    base = null;
    finish(old.settings, cancel);
  }
  canvas.onpointerup = e => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size) begin();
    else close();
  };
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (pointers.has(e.pointerId)) close(true);
  };
  canvas.onkeydown = e => {
    if (!available() || pointers.size) return;
    const {print, box, settings} = read();
    const dir = {ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0], ArrowLeft: [-1, 0]}[e.key];
    const step = e.shiftKey ? 10 : 1;
    if (dir) {
      const start = {x: print.x + print.w / 2, y: print.y + print.h / 2};
      const end = {x: start.x + step * dir[0], y: start.y + step * dir[1]};
      apply(dragPrint(print, box, start, end), false, 'arrows');
    } else if (['+', '=', '-'].includes(e.key))
      apply({scale: clamp(settings.scale + (e.key === '-' ? -step : step), 10, 250)}, false, 'scale');
    else return;
    e.preventDefault();
  };
  return {
    cancel: () => close(true),
    get active() {
      return !!gesture;
    }
  };
}
