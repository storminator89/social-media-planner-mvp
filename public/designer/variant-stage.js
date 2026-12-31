import {paint} from './render.js';
import {safeArea} from '../workflows/design-formats.mjs';
import {union, center} from './layers.js';
import {variantTarget, variantItems, transformVariant} from './variant-model.js';

export function variantStage(dialog, size, pictures, edit) {
  const q = sel => dialog.querySelector(sel);
  const surface = q('.gd-variant-space'),
    paper = q('.gd-variant-paper');
  const canvas = q('[data-variant-preview]'),
    selection = q('.gd-variant-box');
  const axis = [q('.gd-variant-x'), q('.gd-variant-y')],
    safe = q('.gd-variant-safe');
  const area = safeArea(size);
  const position = (node, left, top, width, height) =>
    Object.assign(node.style, {
      left: 100 * left + '%',
      top: 100 * top + '%',
      width: 100 * width + '%',
      height: 100 * height + '%'
    });
  position(safe, area.x, area.y, area.w, area.h);
  if (area.circle) safe.style.borderRadius = '50%';
  let request = 0,
    live,
    drag,
    guides = [];
  const touches = new Map();
  function bounds(page, id) {
    const layers = variantItems(page, size, id).filter(l => !l.hidden && l.opacity > 0);
    return layers.length ? union(layers) : null;
  }
  function draw() {
    request = 0;
    if (!dialog.open) return;
    const k = Math.min(surface.clientWidth / size.width, surface.clientHeight / size.height);
    if (k <= 0) return;
    paper.style.width = k * size.width + 'px';
    paper.style.height = k * size.height + 'px';
    const page = live || edit.page(),
      id = edit.selection();
    const box = bounds(page, id);
    selection.hidden = !box || (!id && !live);
    if (!selection.hidden)
      position(selection, box.x / size.width, box.y / size.height, box.w / size.width, box.h / size.height);
    safe.hidden = !edit.safe();
    for (let i = 0; i < 2; i++) {
      const guide = guides.find(g => g.axis === (i ? 'y' : 'x') && Number.isFinite(g.value));
      axis[i].hidden = !guide;
      if (guide)
        axis[i].style[i ? 'top' : 'left'] = (100 * guide.value) / (i ? size.height : size.width) + '%';
    }
    const maxSide = Math.min(
      drag ? 770 : 1680,
      Math.ceil(k * Math.max(size.width, size.height) * Math.max(1.6, window.devicePixelRatio || 1))
    );
    paint(canvas, page, size, pictures, {maxSide});
  }
  function redraw() {
    if (!request) request = requestAnimationFrame(draw);
  }
  function point(e) {
    const b = paper.getBoundingClientRect();
    return {x: ((e.clientX - b.x) * size.width) / b.width, y: ((e.clientY - b.y) * size.height) / b.height};
  }
  function nudge(params, key) {
    if (drag || !edit.ready()) return;
    edit.change(transformVariant(edit.page(), size, edit.selection(), params).page, key);
  }
  function end(cancel = false) {
    if (!drag) return;
    const value = live;
    drag = null;
    live = null;
    guides = [];
    for (const id of touches.keys()) if (paper.hasPointerCapture(id)) paper.releasePointerCapture(id);
    touches.clear();
    if (value && !cancel) edit.change(value);
    redraw();
  }
  function pinch() {
    const [a, b] = [...touches.values()];
    return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, length: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))};
  }
  paper.onpointerdown = e => {
    if (e.button !== 0 || touches.size >= 2 || !edit.ready()) return;
    const now = point(e);
    e.preventDefault();
    paper.focus({preventScroll: true});
    if (!drag) {
      const page = edit.page();
      const knob = e.target.closest('[data-variant-handle]');
      const id = knob ? edit.selection() : variantTarget(page, size, now);
      if (id === null) return;
      edit.choose(id);
      const box = bounds(page, id);
      if (!box) return;
      drag = {from: now, page, id, pivot: center(box), scale: !!knob};
    }
    paper.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, now);
    if (touches.size === 2) drag = {...drag, page: live || drag.page, from: pinch(), pinch: true};
    redraw();
  };
  function move(e) {
    if (!drag || !touches.has(e.pointerId)) return;
    touches.set(e.pointerId, point(e));
    const {from, page, id, pivot} = drag;
    const now = drag.pinch ? pinch() : touches.get(e.pointerId);
    let dx = now.x - from.x,
      dy = now.y - from.y;
    const unit = size.width / paper.getBoundingClientRect().width;
    if (
      !live &&
      Math.hypot(dx, dy) < 2 * unit &&
      (!drag.pinch || Math.abs(now.length - from.length) < 2 * unit)
    )
      return;
    let scale = 1;
    if (drag.pinch) scale = now.length / from.length;
    else if (drag.scale) {
      const distance = p => Math.hypot(p.x - pivot.x, p.y - pivot.y);
      scale = distance(now) / Math.max(1, distance(from));
      dx = dy = 0;
    } else if (e.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const result = transformVariant(page, size, id, {
      dx,
      dy,
      scale,
      threshold: e.altKey || drag.scale || drag.pinch ? 0 : 3 * unit
    });
    live = result.page;
    guides = result.guides;
    redraw();
  }
  paper.onpointermove = move;
  paper.onpointerup = e => {
    if (touches.has(e.pointerId)) {
      move(e);
      end();
    }
  };
  paper.onlostpointercapture = paper.onpointercancel = e => {
    if (touches.has(e.pointerId)) end(true);
  };
  paper.onkeydown = e => {
    const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    if (!d && !['+', '=', '-'].includes(e.key)) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    nudge(
      d ? {dx: d[0] * step, dy: d[1] * step} : {scale: e.key === '-' ? 1 / 1.05 : 1.05},
      (d ? 'move-' : 'zoom-') + edit.selection()
    );
  };
  const observer = new ResizeObserver(redraw);
  observer.observe(surface);
  dialog.addEventListener(
    'close',
    () => {
      observer.disconnect();
      cancelAnimationFrame(request);
      canvas.width = canvas.height = 1;
    },
    {once: true}
  );
  return {
    redraw,
    nudge,
    cancel: () => end(true),
    get active() {
      return !!drag;
    }
  };
}
