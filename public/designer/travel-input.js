import {lineAt, controlAt} from './travel-board.js';
import {cleanPoints, pathPoints, relativePoint, travelTable, simplifyPath} from './travel.js';

export function trackPath(canvas, {size, home, dialog, bounded = false}, controller) {
  let drag = null;
  const {show, apply, select, report, state, editing} = controller;
  const positions = p => pathPoints(p, size, home);
  const local = p => ({x: p.x - home.x, y: p.y - home.y});
  const snap = (p, u) => {
    if (bounded) return relativePoint(p, size, home).map(n => Math.max(0, Math.min(10000, n)));
    return Math.hypot(p.x - home.x, p.y - home.y) <= 7 * u ? [0, 0] : relativePoint(p, size, home);
  };
  function point(e) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - bounds.x) * size.width) / bounds.width,
      y: ((e.clientY - bounds.y) * size.height) / bounds.height
    };
  }
  function abort() {
    if (!drag) return;
    drag = null;
    show();
  }
  function move(e) {
    const current = state();
    const p = point(e);
    if (!drag) {
      if (editing()) {
        const r = (10 * size.width) / canvas.getBoundingClientRect().width;
        canvas.style.cursor = controlAt(positions(current.points), p, r) < 0 ? 'crosshair' : 'grab';
      }
      return;
    }
    if (e.pointerId !== drag.id) return;
    const {origin, index, unit, stroke} = drag;
    const d = Math.hypot(p.x - origin.x, p.y - origin.y);
    if (!drag.started && d < unit * 3) return;
    drag.started = true;
    if (index >= 0) {
      if (e.shiftKey) {
        if (Math.abs(p.x - origin.x) > Math.abs(p.y - origin.y)) p.y = origin.y;
        else p.x = origin.x;
      }
      const next = current.points.slice();
      next.splice(index * 2, 2, ...snap(p, unit));
      drag.next = next;
      show({...current, points: next}, index);
    } else {
      const last = stroke.at(-1);
      if (Math.hypot(last.x - p.x, last.y - p.y) < unit) return;
      if (stroke.length > 1600) drag.stroke = simplifyPath(stroke, unit, 80);
      drag.stroke.push(p);
      show(current, -1, drag.stroke);
    }
  }
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || drag) return;
    e.preventDefault();
    canvas.focus({preventScroll: true});
    if (!editing()) {
      show();
      return;
    }
    const current = state();
    const p = point(e);
    const unit = size.width / canvas.getBoundingClientRect().width;
    const index = controlAt(positions(current.points), p, unit * (e.pointerType === 'touch' ? 18 : 10));
    drag = {id: e.pointerId, origin: p, unit, stroke: [p], index, started: false};
    canvas.setPointerCapture(e.pointerId);
    if (index >= 0) {
      select(index);
      canvas.style.cursor = 'grabbing';
    }
  };
  canvas.onpointermove = move;
  canvas.onpointerup = e => {
    if (!drag || drag.id !== e.pointerId) return;
    move(e);
    const {index, origin, started, unit, stroke, next} = drag;
    drag = null;
    canvas.style.cursor = 'crosshair';
    const current = state();
    if (index >= 0) {
      if (!started) {
        select(index);
        return;
      }
      const flat = cleanPoints(next);
      apply({...current, points: flat}, Math.min(index, flat.length / 2 - 1));
      return;
    }
    if (started) {
      const simple = simplifyPath(stroke, unit * 3.4);
      const points = cleanPoints(simple.flatMap(p => snap(p, unit)));
      if (points.length < 4) {
        show();
        return;
      }
      apply({...current, points}, points.length / 2 - 1);
      return;
    }
    if (current.points.length >= 128) {
      report('Bis zu 64 Punkte pro Pfad.');
      return;
    }
    const points = current.points.slice();
    const near = lineAt(travelTable(current, size), local(origin), 8 * unit);
    let pos;
    if (near) {
      pos = near.index;
      points.splice(2 * pos, 0, ...(bounded ? snap(near, unit) : relativePoint(near, size)));
    } else {
      const p = snap(origin, unit);
      if (!bounded && !points.length && (p[0] || p[1])) points.push(0, 0);
      pos = points.length / 2;
      points.push(...p);
    }
    apply({...current, points: cleanPoints(points)}, pos);
  };
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (e.pointerId === drag?.id) abort();
  };
  window.addEventListener('blur', abort);
  dialog.addEventListener('close', () => window.removeEventListener('blur', abort), {once: true});
  return {
    abort,
    get active() {
      return !!drag;
    }
  };
}
