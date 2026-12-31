import {cornerLens} from './projection-lens.js';
import {paint} from './render.js';
import {radians} from './layers.js';
import {icon} from './ui.js';
import {
  moveSurface,
  changeCorner,
  planeProjection,
  projectPoint,
  surfacePoint,
  surfaceOutline
} from './projection.js';

export function surfaceFrame(size, item, isolated) {
  if (isolated) return {width: item.w, height: item.h, box: {x: 0, y: 0, w: item.w, h: item.h, angle: 0}};
  return {width: size.width, height: size.height, box: item};
}
export function localPoint(box, u, v) {
  const co = Math.cos(radians(box.angle)),
    si = Math.sin(radians(box.angle));
  const dx = (u - 0.5) * box.w,
    dy = (v - 0.5) * box.h;
  return {x: box.x + box.w / 2 + dx * co - dy * si, y: box.y + box.h / 2 + dx * si + dy * co};
}
export function localOffset(box, x, y) {
  const co = Math.cos(radians(box.angle)),
    si = Math.sin(radians(box.angle));
  return {x: (10000 * (x * co + y * si)) / box.w, y: (10000 * (y * co - x * si)) / box.h};
}
const corners = ['Oben links', 'Oben rechts', 'Unten rechts', 'Unten links'];
export function surfaceControls() {
  return `<div class="gd-projection-stage"><div class="gd-projection-paper">
    <canvas data-projected aria-label="Vorschau der Perspektive"></canvas>
    <canvas data-mesh aria-hidden="true"></canvas>
    ${[...corners, 'Fläche verschieben'].map((name, i) => `<button type="button" class="gd-projection-pin" data-pin="${i}" aria-label="${name}" title="${name}">${i === 4 ? icon('move') : ''}</button>`).join('')}
  </div></div>`;
}
export function projectionStage(dialog, {page, item, size, pictures}, edit) {
  const q = k => dialog.querySelector(k);
  const surface = q('.gd-projection-stage'),
    paper = q('.gd-projection-paper');
  const mesh = q('[data-mesh]'),
    canvas = q('[data-projected]');
  const magnify = cornerLens(surface, canvas, edit.sample);
  const pins = [...paper.querySelectorAll('[data-pin]')];
  let view,
    request = 0,
    drag;
  function fit() {
    view = surfaceFrame(size, item, edit.isolated());
    const factor = Math.min(surface.clientWidth / view.width, surface.clientHeight / view.height);
    paper.style.width = view.width * factor + 'px';
    paper.style.height = view.height * factor + 'px';
  }
  function guides() {
    const projection = edit.read();
    const {box, width, height} = view;
    const plane = planeProjection(projection.corners);
    const show = !edit.before();
    const w = paper.clientWidth,
      h = paper.clientHeight;
    mesh.width = Math.max(1, Math.round(w * 2));
    mesh.height = Math.max(1, Math.round(h * 2));
    const ctx = mesh.getContext('2d');
    ctx.scale(2, 2);
    function instant(point) {
      const xy = localPoint(box, point.x, point.y);
      return [(xy.x * w) / width, (xy.y * h) / height];
    }
    function guide(points, close = false) {
      ctx.beginPath();
      for (const [i, p] of points.entries()) {
        const [x, y] = instant(p);
        if (!i) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      if (close) ctx.closePath();
      ctx.strokeStyle = '#262543ac';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = close ? '#c5bfff' : '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    function rail(at, vertical) {
      return Array.from({length: 25}, (_, j) =>
        surfacePoint(plane, projection, vertical ? at : j / 24, vertical ? j / 24 : at)
      );
    }
    if (show && edit.grid()) {
      guide(surfaceOutline(projection), true);
      ctx.setLineDash([4, 5]);
      for (const t of [1 / 3, 2 / 3]) {
        guide(rail(t, false));
        guide(rail(t, true));
      }
    }
    const normalized = projection.corners.map(v => v / 10000);
    const index = drag?.pin;
    magnify(
      show && index < 4 ? instant({x: normalized[index * 2], y: normalized[index * 2 + 1]}) : null,
      paper
    );
    pins.forEach((pin, i) => {
      const [x, y] = instant(
        i === 4 ? projectPoint(plane, 0.5, 0.5) : {x: normalized[i * 2], y: normalized[i * 2 + 1]}
      );
      pin.style.left = x + 'px';
      pin.style.top = y + 'px';
      pin.hidden = !show;
      pin.setAttribute('aria-pressed', String(i === edit.selected()));
      if (i < 4)
        pin.setAttribute(
          'aria-description',
          (normalized[i * 2] * 100).toFixed(1) + ' %, ' + (normalized[i * 2 + 1] * 100).toFixed(1) + ' %'
        );
    });
  }
  function render() {
    request = 0;
    const source = edit.preview ? edit.preview() : {...item};
    if (!edit.preview) {
      if (edit.before()) delete source.projection;
      else source.projection = edit.read();
    }
    const panel = edit.isolated()
      ? {background: 'transparent', layers: [{...source, x: 0, y: 0, angle: 0, opacity: 1, blend: 'normal'}]}
      : {...page, layers: page.layers.map(l => (l.id === item.id ? source : l))};
    paint(canvas, panel, view, pictures, {maxSide: drag ? 680 : 1280});
    guides();
  }
  function redraw() {
    fit();
    if (!request) request = requestAnimationFrame(render);
  }
  function alter(points, index, x, y) {
    return index === 4
      ? moveSurface(points, x, y)
      : changeCorner(points, index, points[index * 2] + x, points[index * 2 + 1] + y);
  }
  function choose(index) {
    if (index !== edit.selected()) {
      edit.choose(index);
      guides();
    }
  }
  function pointer(e) {
    if (e.pointerId !== drag?.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    const unit = localOffset(
      view.box,
      (dx * view.width) / paper.clientWidth,
      (dy * view.height) / paper.clientHeight
    );
    if (e.shiftKey) {
      if (Math.abs(unit.x) > Math.abs(unit.y)) unit.y = 0;
      else unit.x = 0;
    }
    const original = drag.value.corners;
    const next = alter(original, drag.pin, unit.x, unit.y);
    edit.change({...drag.value, corners: next}, true);
  }
  function end(cancel = false) {
    if (!drag) return;
    const held = drag;
    drag = null;
    if (paper.hasPointerCapture(held.id)) paper.releasePointerCapture(held.id);
    edit.finish(held.value, cancel);
  }
  paper.onpointerdown = e => {
    if (drag || e.button !== 0 || !e.isPrimary || edit.before()) return;
    const pin = e.target.closest('[data-pin]');
    const index = pin ? Number(pin.dataset.pin) : 4;
    e.preventDefault();
    choose(index);
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY, pin: index, value: edit.read()};
    paper.setPointerCapture(e.pointerId);
    pins[index].focus({preventScroll: true});
    guides();
  };
  paper.onpointermove = pointer;
  paper.onpointerup = e => {
    if (e.pointerId === drag?.id) {
      pointer(e);
      end();
    }
  };
  paper.onpointercancel = paper.onlostpointercapture = e => {
    if (e.pointerId === drag?.id) end(true);
  };
  paper.onkeydown = e => {
    const button = e.target.closest('[data-pin]');
    if (!button || drag) return;
    const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1]}[e.key];
    if (!delta) return;
    e.preventDefault();
    choose(Number(button.dataset.pin));
    const v = edit.read(),
      step = e.shiftKey ? 100 : 10;
    edit.change(
      {...v, corners: alter(v.corners, edit.selected(), step * delta[0], step * delta[1])},
      false,
      'nudge-' + edit.selected()
    );
  };
  const observer = new ResizeObserver(redraw);
  observer.observe(surface);
  dialog.addEventListener(
    'close',
    () => {
      observer.disconnect();
      cancelAnimationFrame(request);
      mesh.width = mesh.height = canvas.width = canvas.height = 1;
    },
    {once: true}
  );
  return {
    redraw,
    cancel: () => end(true),
    get active() {
      return !!drag;
    }
  };
}
