import {clamp} from './layers.js';

export function keyInput(dialog, {session, stage, pause, render, update, first, last}) {
  const {canvas} = stage;
  const pointers = new Map();
  const lane = dialog.querySelector('[data-key-points]');
  let drag, marker;
  function point(e) {
    return {x: e.clientX, y: e.clientY};
  }
  function hand() {
    const [a, b] = [...pointers.values()];
    return !b
      ? {...a}
      : {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
          angle: Math.atan2(b.y - a.y, b.x - a.x)
        };
  }
  function begin() {
    drag = {from: hand(), base: session.value, rect: canvas.getBoundingClientRect()};
  }
  function cancel() {
    if (!drag && !marker) return;
    marker = null;
    drag = null;
    pointers.clear();
    stage.guides();
    session.finish(true);
    render();
  }
  canvas.onpointerdown = e => {
    if (e.button !== 0 || pointers.size >= 2 || marker || session.full) return;
    e.preventDefault();
    pause();
    canvas.focus({preventScroll: true});
    canvas.setPointerCapture(e.pointerId);
    if (!pointers.size) session.begin();
    pointers.set(e.pointerId, point(e));
    begin();
  };
  canvas.onpointermove = e => {
    if (!drag || !pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, point(e));
    const {from, rect, base} = drag,
      to = hand();
    const dx = to.x - from.x,
      dy = to.y - from.y;
    if (!from.distance && Math.hypot(dx, dy) < 1 && !drag.moved) return;
    drag.moved = true;
    const x = base.x + (10000 * dx) / rect.width,
      y = base.y + (10000 * dy) / rect.height;
    const snapX = !e.altKey && Math.abs((x * rect.width) / 10000) < 3;
    const snapY = !e.altKey && Math.abs((y * rect.height) / 10000) < 3;
    const change = {
      x: snapX ? 0 : clamp(Math.round(x), -20000, 20000),
      y: snapY ? 0 : clamp(Math.round(y), -20000, 20000)
    };
    if (from.distance && to.distance) {
      change.scale = clamp(Math.round((base.scale * to.distance) / from.distance), 5, 500);
      const angle = Math.atan2(Math.sin(to.angle - from.angle), Math.cos(to.angle - from.angle));
      change.angle = clamp(Math.round(base.angle + (angle * 180) / Math.PI), -720, 720);
    } else if (e.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) change.y = base.y;
      else change.x = base.x;
    }
    stage.guides(snapX, snapY);
    update(change);
  };
  canvas.onpointerup = e => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size) {
      begin();
      return;
    }
    drag = null;
    stage.guides();
    session.finish();
    render();
  };
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (pointers.has(e.pointerId)) cancel();
  };
  canvas.onkeydown = e => {
    if (session.active) return;
    const move = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    if (!move) return;
    e.preventDefault();
    pause();
    const d = e.shiftKey ? 100 : 10,
      v = session.value;
    update({x: clamp(v.x + move[0] * d, -20000, 20000), y: clamp(v.y + move[1] * d, -20000, 20000)}, 'nudge');
  };
  lane.onpointerdown = e => {
    const button = e.target.closest('[data-key-point]');
    if (!button || session.active || e.button !== 0) return;
    e.preventDefault();
    pause();
    const index = Number(button.dataset.keyPoint);
    session.go(session.points[index].at);
    session.begin();
    marker = {index, id: e.pointerId, x: e.clientX, frame: session.frame, width: lane.clientWidth};
    button.focus({preventScroll: true});
    lane.setPointerCapture(e.pointerId);
    render(false);
  };
  lane.onpointermove = e => {
    if (e.pointerId !== marker?.id) return;
    const delta = Math.round(((e.clientX - marker.x) * (last - first)) / marker.width);
    if (!delta && !marker.moved) return;
    marker.moved = true;
    session.shift(marker.index, marker.frame + delta);
    render();
  };
  lane.onpointerup = e => {
    if (e.pointerId !== marker?.id) return;
    marker = null;
    session.finish();
    render(false);
  };
  lane.onpointercancel = lane.onlostpointercapture = e => {
    if (e.pointerId === marker?.id) cancel();
  };
  lane.onclick = e => {
    const button = e.target.closest('[data-key-point]');
    if (!button || session.active) return;
    pause();
    session.go(session.points[Number(button.dataset.keyPoint)].at);
    render(false);
  };
  lane.onkeydown = e => {
    if (session.active || !['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
    const button = e.target.closest('[data-key-point]');
    if (!button) return;
    e.preventDefault();
    pause();
    const n = Number(button.dataset.keyPoint);
    session.shift(
      n,
      session.position(session.points[n].at) + (e.shiftKey ? 5 : 1) * (e.key === 'ArrowRight' ? 1 : -1)
    );
    render();
  };
  window.addEventListener('blur', cancel);
  dialog.addEventListener('close', () => window.removeEventListener('blur', cancel), {once: true});
  return cancel;
}
