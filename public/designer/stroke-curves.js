import {midpoint} from './stroke-geometry.js';
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function bounds(points) {
  const xs = points.map(p => p.x),
    ys = points.map(p => p.y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  return {x: left, y: top, w: Math.max(...xs) - left, h: Math.max(...ys) - top};
}
const rect = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0]
];
export function curvePreset(points, kind) {
  const {x, y, w, h} = bounds(points),
    start = points[0],
    last = points.at(-1);
  const length = distance(start, last);
  const at = (u, v) => ({x: x + w * u, y: y + h * v});
  if (kind === 'line' || kind === 'arc') {
    const [a, b] = length < Math.max(w, h) * 0.22 ? [at(0, 0.5), at(1, 0.5)] : [start, last];
    if (kind === 'line') return {points: [a, b], smooth: false};
    const m = midpoint(a, b);
    return {points: [a, {x: m.x + (b.y - a.y) * 0.45, y: m.y - (b.x - a.x) * 0.45}, b], smooth: true};
  }
  if (kind === 'oval') {
    const points = Array.from({length: 41}, (_, i) =>
      at(0.5 + 0.5 * Math.cos((Math.PI * i) / 20), 0.5 + 0.5 * Math.sin((Math.PI * i) / 20))
    );
    points[40] = points[0];
    return {points, smooth: true};
  }
  if (kind === 'triangle') return {points: [at(0.5, 0), at(1, 1), at(0, 1), at(0.5, 0)], smooth: false};
  if (kind === 'rect') return {points: rect.map(([x, y]) => at(x, y)), smooth: false};
  return null;
}

// A deliberate pause at the end of a gesture is required. Freehand
// handwriting, asymmetric scribbles and unfinished loops stay untouched.
export function recognizeStroke(points, scale) {
  const first = points[0],
    last = points.at(-1);
  const {x, y, w, h} = bounds(points);
  const d = Math.hypot(w, h),
    gap = distance(first, last);
  if (points.length < 3 || d * scale < 28) return null;
  let length = 0;
  for (let i = 1; i < points.length; i++) length += distance(points[i - 1], points[i]);
  if (gap > 0.88 * d && length < gap * 1.12) return curvePreset(points, 'line');
  if (gap > d * 0.22 || Math.min(w, h) * scale < 14 || points.length < 5) return null;
  // Uniform arc-length samples make classification independent of the
  // input device's sampling frequency and a slow corner or endpoint.
  const sample = [];
  const step = length / 56;
  let t = 0;
  for (let i = 1; i < points.length && sample.length < 56; i++) {
    const a = points[i - 1],
      b = points[i],
      span = distance(a, b);
    while (t < span) {
      sample.push({x: (a.x + ((b.x - a.x) * t) / span - x) / w, y: (a.y + ((b.y - a.y) * t) / span - y) / h});
      t += step;
    }
    t -= span;
  }
  if (sample.length < 50 || length > 2.42 * (w + h) || length < 1.24 * (w + h)) return null;
  const average = fn => sample.reduce((s, p) => s + fn(p), 0) / sample.length;
  const edges = average(p => Math.min(p.x, p.y, 1 - p.x, 1 - p.y));
  if (edges < 0.046 && rect.every(([x, y]) => sample.some(p => distance(p, {x, y}) < 0.14)))
    return curvePreset(points, 'rect');
  const ring = average(p => Math.abs(distance(p, {x: 0.5, y: 0.5}) - 0.5));
  if (
    ring < 0.082 &&
    edges > 0.04 &&
    [0, 1, 2, 3].every(k => sample.some(p => +(p.x > 0.5) + 2 * (p.y > 0.5) === k))
  )
    return curvePreset(points, 'oval');
  const triangle = average(p => Math.min(1 - p.y, Math.abs(2 * Math.abs(p.x - 0.5) - p.y) / Math.sqrt(5)));
  if (triangle < 0.042 && sample.some(p => p.y < 0.15 && Math.abs(p.x - 0.5) < 0.1))
    return curvePreset(points, 'triangle');
  return null;
}
