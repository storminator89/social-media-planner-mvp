import {dragControl, moveNode, distance, penPoint} from './pen-geometry.js';
const midpoint = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
function stepAngle(p, pivot) {
  const r = distance(p, pivot);
  const theta = (Math.round((Math.atan2(p.y - pivot.y, p.x - pivot.x) * 4) / Math.PI) * Math.PI) / 4;
  return {x: pivot.x + Math.cos(theta) * r, y: pivot.y + Math.sin(theta) * r};
}

export function penInput({canvas, view, session, update, state, message}) {
  let drag = null,
    zooming = null,
    space = false;
  const pointers = new Map();
  function stop() {
    if (drag && drag.kind !== 'pan') session.cancel();
    drag = null;
    state.hover = null;
  }
  function pinch() {
    const [a, b] = [...pointers.values()];
    const pair = {center: midpoint(a, b), r: Math.max(1, distance(a, b))};
    if (zooming) {
      view.pan(pair.center.x - zooming.center.x, pair.center.y - zooming.center.y);
      view.zoom(pair.r / zooming.r, pair.center);
    }
    zooming = pair;
    update();
  }
  const touch = e => e.pointerType === 'touch';
  canvas.onpointerdown = e => {
    if ((e.button !== 0 && e.button !== 1) || pointers.size >= 2) return;
    e.preventDefault();
    canvas.focus({preventScroll: true});
    canvas.setPointerCapture(e.pointerId);
    const p = view.position(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      stop();
      pinch();
      return;
    }
    state.hover = null;
    message('');
    if (state.mode === 'hand' || state.clean || space || e.button === 1) {
      drag = {kind: 'pan', p};
      canvas.style.cursor = 'grabbing';
      return;
    }
    const hit = view.hitTest(p, touch(e));
    const next = view.toDocument(p);
    try {
      session.begin();
      if (hit) {
        const {index, i, kind, side} = hit;
        const path = session.path;
        if (
          kind === 'point' &&
          state.mode === 'pen' &&
          index === session.index &&
          !path.closed &&
          path.knots.length >= 18 &&
          ((i === 0 && session.point === path.knots.length - 6) ||
            (i === path.knots.length - 6 && session.point === 0))
        ) {
          session.toggleClosed();
          state.mode = 'edit';
          session.finish();
          update();
          return;
        }
        if (kind === 'split') session.split(index, i);
        else session.select(index, i);
        const start = penPoint(session.path.knots, session.point + (side || 0));
        drag = {kind: kind === 'control' ? 'control' : 'point', side, start, p};
      } else if (state.mode === 'pen') {
        const side = session.add(next);
        drag = {kind: 'new', side, p, start: next};
      } else {
        session.finish();
        drag = {kind: 'pan', p};
        canvas.style.cursor = 'grabbing';
      }
    } catch (error) {
      stop();
      message(error.message);
    }
    update();
  };
  canvas.onpointermove = e => {
    const p = view.position(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    if (zooming) {
      if (pointers.size === 2) pinch();
      return;
    }
    if (!drag || !pointers.has(e.pointerId)) {
      if (touch(e)) return;
      const hit = view.hitTest(p, false);
      canvas.style.cursor =
        space || state.mode === 'hand' || state.clean
          ? 'grab'
          : hit
            ? hit.kind === 'split'
              ? 'copy'
              : 'move'
            : state.mode === 'pen'
              ? 'crosshair'
              : 'default';
      state.hover = hit?.p || p;
      if (state.mode === 'pen') update();
      return;
    }
    if (drag.kind === 'pan') {
      view.pan(p.x - drag.p.x, p.y - drag.p.y);
      drag.p = p;
      update();
      return;
    }
    if (!drag.moved && distance(p, drag.p) < (touch(e) ? 5 : 2.5)) return;
    drag.moved = true;
    const move = view.toDocument(p),
      origin = view.toDocument(drag.p);
    let pos = {x: drag.start.x + move.x - origin.x, y: drag.start.y + move.y - origin.y};
    const k = session.path.knots,
      i = session.point;
    if (drag.kind === 'point') {
      if (e.shiftKey) {
        const dx = Math.abs(pos.x - drag.start.x),
          dy = Math.abs(pos.y - drag.start.y);
        if (dx >= dy) pos.y = drag.start.y;
        else pos.x = drag.start.x;
      }
      moveNode(k, i, pos);
    } else {
      if (e.shiftKey) pos = stepAngle(pos, penPoint(k, i));
      dragControl(k, i, drag.side, pos, e.altKey, drag.kind === 'new');
    }
    update();
  };
  function end(e, abort) {
    if (!pointers.delete(e.pointerId)) return;
    if (!pointers.size) zooming = null;
    if (abort) stop();
    else if (drag) {
      session.finish();
      drag = null;
    }
    canvas.style.cursor = state.mode === 'pen' ? 'crosshair' : 'default';
    state.hover = null;
    update();
  }
  canvas.onpointerup = e => end(e, false);
  canvas.onlostpointercapture = canvas.onpointercancel = e => end(e, true);
  canvas.onpointerleave = () => {
    state.hover = null;
    if (!drag) update();
  };
  canvas.onwheel = e => {
    e.preventDefault();
    e.stopPropagation();
    if (!drag) {
      view.zoom(Math.exp(-Math.max(-120, Math.min(e.deltaY, 120)) * 0.0026), view.position(e));
      update();
    }
  };
  canvas.oncontextmenu = e => e.preventDefault();
  return {
    get busy() {
      return !!drag || !!zooming;
    },
    space(active) {
      space = active;
      if (!drag) canvas.style.cursor = active ? 'grab' : 'default';
    },
    cancel() {
      pointers.clear();
      zooming = null;
      stop();
      update();
    }
  };
}
