import {vectorLimits} from '../workflows/design-model.mjs';
import {vectorFailure} from './vector-curves.js';

// Find true cubic extrema rather than the control polygon. A steep handle
// may be far away from the visible curve and must not add empty space.
function extent(a, b, c, d, include) {
  const A = 3 * (b - c) + d - a,
    B = 2 * (a - 2 * b + c),
    C = b - a;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return;
  const roots =
    Math.abs(A) < 1e-10 ? [-C / B] : [(-B + Math.sqrt(disc)) / (2 * A), (-B - Math.sqrt(disc)) / (2 * A)];
  for (const t of roots) {
    if (!(t > 0 && t < 1)) continue;
    const r = 1 - t;
    include(r * r * r * a + 3 * r * r * t * b + 3 * r * t * t * c + t * t * t * d);
  }
}

export function pathBounds(paths, weight = 0) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  function x(v) {
    left = Math.min(left, v);
    right = Math.max(right, v);
  }
  function y(v) {
    top = Math.min(top, v);
    bottom = Math.max(bottom, v);
  }
  for (const {knots: k, closed} of paths) {
    for (let i = 0; i < k.length; i += 6) {
      x(k[i]);
      y(k[i + 1]);
      if (i === 0 && !closed) continue;
      const j = i === 0 ? k.length - 6 : i - 6;
      extent(k[j], k[j + 4], k[i + 2], k[i], x);
      extent(k[j + 1], k[j + 5], k[i + 3], k[i + 1], y);
    }
  }
  if (![left, right, top, bottom, weight].every(Number.isFinite) || weight < 0) vectorFailure();
  return {x: left - weight / 2, y: top - weight / 2, w: right - left + weight, h: bottom - top + weight};
}

export function relativePaths(paths, bounds) {
  const p = vectorLimits.precision,
    {x, y, w, h} = bounds;
  return paths.map(({closed, knots}) => ({
    closed,
    knots: knots.map((v, i) => {
      const a = Math.round((i % 2 ? (v - y) / h : (v - x) / w) * p);
      if (!Number.isFinite(a) || a < -4 * p || a > 5 * p) vectorFailure();
      return i % 6 < 2 ? Math.max(0, Math.min(p, a)) : a;
    })
  }));
}
export function geometryBounds(graphic) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const {bounds: b} of graphic) {
    left = Math.min(left, b.x);
    right = Math.max(right, b.x + b.w);
    top = Math.min(top, b.y);
    bottom = Math.max(bottom, b.y + b.h);
  }
  const w = right - left,
    h = bottom - top;
  if (!Number.isFinite(w) || !Number.isFinite(h) || Math.min(w, h) < 1e-7 || Math.max(w, h) > 1e8)
    vectorFailure();
  return {x: left, y: top, w, h};
}

// Store each paint independently, preserving the original drawing order.
// A filled shape with a stroke becomes a pair in the same editable group.
export function vectorPart(
  paths,
  {color, opacity = 1, weight = 0, rule = 'nonzero', cap = 'round', join = 'round', label = ''}
) {
  const bounds = pathBounds(paths, weight);
  if (!color || opacity <= 0 || Math.min(bounds.w, bounds.h) <= 1e-8) return null;
  const vector = {
    paths: relativePaths(paths, bounds),
    cap,
    join,
    rule,
    thickness: weight
      ? Math.max(1, Math.round((weight * vectorLimits.precision) / Math.max(bounds.w, bounds.h)))
      : 200
  };
  return {bounds, color, opacity, outline: weight > 0, vector, label};
}
