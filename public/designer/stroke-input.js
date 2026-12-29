import {recognizeStroke} from './stroke-curves.js';
import {createLayer, clamp, rotate, center, pageLayersAllowed} from './layers.js';
import {strokeHit, cleanStroke, samplePath, strokeGeometry} from './stroke-geometry.js';
import {paintStroke} from './stroke-paint.js';

function inRange(p, size) {
  return {x: clamp(p.x, 0, size.width), y: clamp(p.y, 0, size.height)};
}
function eraser(s, from, scale, redraw) {
  const page = s.page,
    removed = new Set(),
    radius = 10 / scale;
  let previous = from;
  const targets = page.layers.filter(l => l.shape === 'ink' && !l.hidden && !l.locked && l.opacity);
  function move(p) {
    const dx = p.x - previous.x,
      dy = p.y - previous.y;
    const steps = clamp(Math.ceil(Math.hypot(dx, dy) / radius), 1, 120);
    const count = removed.size;
    for (const item of targets) {
      if (removed.has(item.id)) continue;
      const c = center(item);
      for (let i = 1; i <= steps; i++) {
        const point = rotate(
          {x: previous.x + (dx * i) / steps, y: previous.y + (dy * i) / steps},
          c,
          -item.angle
        );
        if (strokeHit(item, point.x - item.x, point.y - item.y, radius)) {
          removed.add(item.id);
          break;
        }
      }
    }
    previous = p;
    if (removed.size !== count) redraw();
  }
  move(from);
  return {
    move,
    removed,
    clear() {},
    finish() {
      if (!removed.size || page !== s.page) return;
      s.change(
        (doc, p) => {
          p.layers = p.layers.filter(l => !removed.has(l.id));
        },
        {event: 'stroke', select: []}
      );
    }
  };
}

export function startStroke(s, from, options, scale, canvas, redraw) {
  const page = s.page;
  const {brush, width, color, smooth, straight, assist} = options;
  if (brush === 'erase') return eraser(s, from, scale, redraw);
  if (!pageLayersAllowed(s.data, 1, s.index)) throw Error('Auf dieser Seite ist keine Ebene mehr frei.');
  const {size} = s;
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const factor = Math.min(3072 / Math.max(size.width, size.height), scale * dpr * 1.35);
  canvas.width = Math.max(1, Math.round(size.width * factor));
  canvas.height = Math.max(1, Math.round(size.height * factor));
  canvas.hidden = false;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / size.width, 0, 0, canvas.height / size.height, 0, 0);
  let points = [inRange(from, size)],
    straightNow = straight,
    snapped = null,
    timeout,
    frame;
  const effective = () =>
    snapped?.points || (straightNow && points.length > 1 ? [points[0], points.at(-1)] : points);
  function preview() {
    frame = null;
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.save();
    paintStroke(ctx, effective(), {brush, width, color, smooth: snapped?.smooth ?? smooth});
    ctx.restore();
  }
  function move(point, shift = false) {
    const p = inRange(point, size),
      last = points.at(-1);
    const line = straight || shift;
    const d = Math.hypot(last.x - p.x, last.y - p.y) * scale;
    if (d < (snapped ? 4 : 0.45) && line === straightNow) return;
    clearTimeout(timeout);
    snapped = null;
    straightNow = line;
    if (points.length >= 2048) points = samplePath(points, 1024);
    points.push(p);
    if (assist && !line && points.length >= 3)
      timeout = setTimeout(() => {
        snapped = recognizeStroke(points, scale);
        if (snapped && !frame) frame = requestAnimationFrame(preview);
      }, 520);
    if (!frame) frame = requestAnimationFrame(preview);
  }
  preview();
  return {
    move,
    clear() {
      clearTimeout(timeout);
      if (frame) cancelAnimationFrame(frame);
      canvas.hidden = true;
      canvas.width = canvas.height = 1;
    },
    finish() {
      if (page !== s.page) return;
      const geometry = strokeGeometry(
        snapped?.points || cleanStroke(effective(), width),
        brush,
        width,
        snapped?.smooth ?? smooth
      );
      const layer = createLayer('shape', geometry, {shape: 'ink', color});
      s.change((doc, p) => p.layers.push(layer), {event: 'stroke', select: []});
    }
  };
}
