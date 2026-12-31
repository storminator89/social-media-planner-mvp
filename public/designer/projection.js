import {validCorners} from '../workflows/design-model.mjs';
import {clamp} from './layers.js';

export const flatProjection = Object.freeze({
  corners: Object.freeze([0, 0, 10000, 0, 10000, 10000, 0, 10000]),
  curve: 0,
  wrap: 0,
  shade: 0
});
export const projectionStyles = Object.freeze({
  flat: ['Gerade', flatProjection],
  left: ['Links', {...flatProjection, corners: [0, 0, 10000, 1660, 10000, 8340, 0, 10000]}],
  right: ['Rechts', {...flatProjection, corners: [0, 1660, 10000, 0, 10000, 10000, 0, 8340]}],
  floor: ['Fläche', {...flatProjection, corners: [1540, 400, 8460, 400, 10000, 9600, 0, 9600]}],
  print: ['Plakat', {...flatProjection, corners: [1290, 820, 9940, 0, 8780, 8740, 60, 10000]}],
  round: ['Dose', {...flatProjection, curve: 11, wrap: 88, shade: 57}],
  mug: ['Becher', {corners: [0, 0, 10000, 0, 9140, 10000, 860, 10000], curve: 12, wrap: 70, shade: 42}],
  curve: ['Bogen', {...flatProjection, curve: -22}]
});
export function isFlat({corners, curve, wrap, shade}) {
  return !curve && !wrap && !shade && corners.every((v, i) => v === flatProjection.corners[i]);
}
export function changeCorner(points, index, x, y) {
  const pos = index * 2;
  const next = points.slice();
  next[pos] = clamp(Math.round(x), 0, 10000);
  next[pos + 1] = clamp(Math.round(y), 0, 10000);
  if (validCorners(next)) return next;
  let lo = 0,
    hi = 1,
    best = points;
  for (let step = 0; step < 16; step++) {
    const t = (lo + hi) / 2;
    const test = points.slice();
    test[pos] = Math.round(points[pos] + (next[pos] - points[pos]) * t);
    test[pos + 1] = Math.round(points[pos + 1] + (next[pos + 1] - points[pos + 1]) * t);
    if (validCorners(test)) {
      best = test;
      lo = t;
    } else hi = t;
  }
  return best;
}
export function moveSurface(points, x, y) {
  const xs = points.filter((_, i) => !(i % 2)),
    ys = points.filter((_, i) => i % 2);
  const dx = clamp(Math.round(x), -Math.min(...xs), 10000 - Math.max(...xs));
  const dy = clamp(Math.round(y), -Math.min(...ys), 10000 - Math.max(...ys));
  return points.map((n, i) => n + (i % 2 ? dy : dx));
}
export function planeProjection(corners) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = corners.map(v => v / 10000);
  const u = x1 - x2,
    v = x3 - x2,
    s = y1 - y2,
    t = y3 - y2;
  const m = x0 - x1 + x2 - x3,
    n = y0 - y1 + y2 - y3;
  const denominator = u * t - v * s;
  const g = (m * t - n * v) / denominator,
    h = (n * u - m * s) / denominator;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}
export function inverseProjection([a, b, c, d, e, f, g, h, i]) {
  return [
    e * i - f * h,
    c * h - b * i,
    b * f - c * e,
    f * g - d * i,
    a * i - c * g,
    c * d - a * f,
    d * h - e * g,
    b * g - a * h,
    a * e - b * d
  ];
}
export function projectPoint([a, b, c, d, e, f, g, h, i], u, v) {
  const w = g * u + h * v + i;
  return {x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w};
}
export function surfacePoint(transform, params, u, v) {
  const angle = (params.wrap * Math.PI) / 200;
  const t = angle ? 0.5 + (0.5 * Math.sin((2 * u - 1) * angle)) / Math.sin(angle) : u;
  const bend = params.curve / 100;
  const y = v * (1 - Math.abs(bend)) + Math.max(0, -bend) + bend * 4 * t * (1 - t);
  return projectPoint(transform, t, y);
}
export function surfaceOutline(projection, density = 32) {
  const plane = planeProjection(projection.corners);
  const points = [];
  for (let j = 0; j <= density; j++) points.push(surfacePoint(plane, projection, j / density, 0));
  for (let j = density; j >= 0; j--) points.push(surfacePoint(plane, projection, j / density, 1));
  return points;
}
