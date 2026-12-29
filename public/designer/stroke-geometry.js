import {strokePoints} from '../workflows/design-model.mjs';

// Coordinates use 1/10000 of the path's own bounds. The stroke width is
// relative to the frame, so scaling a layer also scales its brush tip.
const inset = brush => ({neon: 1.75, arrow: 2.55, marker: 0.72})[brush] || 0.5;
const range = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export function strokeWidth(item) {
  return Math.min(item.w, item.h) * Math.min(item.stroke.width / 100000, 0.5 / inset(item.stroke.brush));
}
function distanceSq(p, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = range(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
}
// Iterative line simplification keeps corners without serializing every
// coalesced pointer sample, even for an unusually long pen gesture.
function simplify(path, epsilon) {
  if (path.length <= 2) return path;
  const end = path.length - 1,
    keep = new Uint8Array(path.length);
  keep[0] = keep[end] = 1;
  const stack = [[0, end]];
  while (stack.length) {
    const [start, stop] = stack.pop();
    let index = 0,
      threshold = epsilon * epsilon;
    for (let i = start + 1; i < stop; i++) {
      const d = distanceSq(path[i], path[start], path[stop]);
      if (d > threshold) {
        threshold = d;
        index = i;
      }
    }
    if (index) {
      keep[index] = 1;
      stack.push([start, index], [index, stop]);
    }
  }
  return path.filter((_, i) => keep[i]);
}
export function samplePath(path, max) {
  if (path.length <= max) return path;
  return Array.from({length: max}, (_, i) => path[Math.round(((path.length - 1) * i) / (max - 1))]);
}
export function cleanStroke(path, width) {
  const raw = samplePath(path, 2048);
  let tolerance = Math.max(0.35, Math.min(width * 0.05, 1.8));
  let reduced = simplify(raw, tolerance);
  for (let i = 0; reduced.length > strokePoints && i < 4; i++) {
    tolerance *= 1.8;
    reduced = simplify(reduced, tolerance);
  }
  return samplePath(reduced, strokePoints);
}
export function strokeGeometry(path, brush, width, smooth) {
  const padding = inset(brush) * width;
  const xs = path.map(p => p.x),
    ys = path.map(p => p.y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const dx = Math.max(...xs) - left,
    dy = Math.max(...ys) - top;
  const w = dx + padding * 2,
    h = dy + padding * 2;
  const scaled = (n, total) => (total ? range(Math.round((n * 10000) / total), 0, 10000) : 5000);
  return {
    x: left - padding,
    y: top - padding,
    w,
    h,
    stroke: {
      brush,
      width: range(Math.round((width / Math.min(w, h)) * 100000), 1, 100000),
      smooth,
      points: path.flatMap(p => [scaled(p.x - left, dx), scaled(p.y - top, dy)])
    }
  };
}
export function localPath(item) {
  const {
    w,
    h,
    stroke: {points, brush}
  } = item;
  const pad = strokeWidth(item) * inset(brush),
    list = [];
  for (let i = 0; i < points.length; i += 2)
    list.push({
      x: pad + (points[i] * (w - pad * 2)) / 10000,
      y: pad + (points[i + 1] * (h - pad * 2)) / 10000
    });
  return list;
}
// Change the nib without shifting the original centerline, including
// after a non-proportional resize or rotation.
export function restroke(
  layer,
  {brush = layer.stroke.brush, width = strokeWidth(layer), smooth = layer.stroke.smooth}
) {
  const path = localPath(layer).map(p => ({x: p.x + layer.x, y: p.y + layer.y}));
  return strokeGeometry(path, brush, width, smooth);
}
export function arrowHead(path, width) {
  if (path.length < 2) return [];
  const tip = path.at(-1);
  let i = path.length - 2;
  while (i > 0 && Math.hypot(path[i].x - tip.x, path[i].y - tip.y) < width * 1.4) i--;
  const dx = tip.x - path[i].x,
    dy = tip.y - path[i].y;
  const angle = Math.atan2(dy, dx);
  const length = Math.min(width * 2.15, Math.hypot(dx, dy) * 0.65);
  const point = a => ({x: tip.x - length * Math.cos(a), y: tip.y - length * Math.sin(a)});
  return [point(angle - 0.68), tip, point(angle + 0.68)];
}
export const midpoint = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
export function tracePath(path, smooth) {
  if (!smooth || path.length < 3) return path;
  const result = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const a = result.at(-1),
      b = path[i],
      c = midpoint(b, path[i + 1]);
    const samples = range(Math.ceil(Math.sqrt(distanceSq(b, a, c)) * 0.4), 2, 12);
    for (let n = 1; n <= samples; n++) {
      const t = n / samples,
        u = 1 - t;
      result.push({
        x: a.x * u * u + 2 * u * t * b.x + c.x * t * t,
        y: a.y * u * u + 2 * u * t * b.y + c.y * t * t
      });
    }
  }
  result.push(path.at(-1));
  return result;
}
const traced = new WeakMap();
export function strokeHit(item, x, y, extra = 0) {
  const {stroke, w, h} = item;
  const width = strokeWidth(item),
    margin = Math.max(2, width * 0.6) + extra;
  if (x < -margin || x > w + margin || y < -margin || y > h + margin) return false;
  let sample = traced.get(stroke);
  if (!sample || sample.w !== w || sample.h !== h) {
    const raw = localPath(item),
      paths = [tracePath(raw, stroke.smooth)];
    if (stroke.brush === 'arrow') paths.push(arrowHead(raw, width));
    sample = {w, h, paths};
    traced.set(stroke, sample);
  }
  const p = {x, y};
  for (const path of sample.paths)
    for (let i = 0; i < path.length; i++) {
      if (distanceSq(p, path[i - 1] || path[i], path[i]) <= margin * margin) return true;
    }
  return false;
}
