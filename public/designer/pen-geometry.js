import {vectorLimits} from '../workflows/design-model.mjs';
import {radians, createLayer, normalizeLayer, shorter, clamp} from './layers.js';
import {shapePaths} from './shapes.js';
import {primitive} from './vector-attributes.js';
import {vectorPart} from './vector-geometry.js';
import {readPath, transformed, product} from './vector-curves.js';

export function canTrace(item) {
  return (
    item?.type === 'shape' &&
    (['vector', 'rect', 'line', 'ellipse', 'ring', 'star', 'burst'].includes(item.shape) ||
      Object.hasOwn(shapePaths, item.shape))
  );
}
function shapeGeometry({shape, w, h, radius}) {
  if (Object.hasOwn(shapePaths, shape))
    return transformed(readPath(shapePaths[shape]), [w / 100, 0, 0, h / 100, 0, 0]);
  if (shape === 'ellipse' || shape === 'ring') {
    const oval = n => primitive('ellipse', {cx: w / 2, cy: h / 2, rx: w * n, ry: h * n});
    return shape === 'ring' ? [...oval(0.5), ...oval(0.38)] : oval(0.5);
  }
  if (shape === 'star' || shape === 'burst') {
    const points = shape === 'star' ? 5 : 18,
      inset = shape === 'star' ? 0.46 : 0.84;
    const knots = Array.from({length: points * 2}, (_, i) => {
      const angle = (Math.PI * i) / points,
        r = i % 2 ? inset : 1,
        x = (w * (1 + r * Math.sin(angle))) / 2,
        y = (h * (1 - r * Math.cos(angle))) / 2;
      return [x, y, x, y, x, y];
    }).flat();
    return [{closed: true, knots}];
  }
  if (radius === 50) return primitive('ellipse', {cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2});
  return primitive('rect', {width: w, height: h, rx: (radius * Math.min(w, h)) / 100});
}

// Editing uses document pixels even for rotated shapes. Conversion back
// keeps the item's axes and recomputes its box around the edited paths.
export function penFromLayer(item, size) {
  if (!item)
    return {
      paths: [],
      outline: true,
      weight: Math.max(1, Math.round(shorter(size) * 0.012)),
      color: '#5541d1',
      cap: 'round',
      join: 'round',
      rule: 'evenodd'
    };
  if (!canTrace(item)) throw Error('Diese Ebene hat keinen bearbeitbaren Pfad.');
  const {w, h, vector: v} = item;
  const c = Math.cos(radians(item.angle)),
    s = Math.sin(radians(item.angle));
  const m = product([c, s, -s, c, item.x + w / 2, item.y + h / 2], [1, 0, 0, 1, -w / 2, -h / 2]);
  const scale = vectorLimits.precision;
  const local = v ? transformed(v.paths, [w / scale, 0, 0, h / scale, 0, 0]) : shapeGeometry(item);
  const weight = v ? (Math.max(w, h) * v.thickness) / scale : Math.min(w, h) * 0.034;
  return {
    paths: transformed(local, m),
    outline: item.outline,
    weight,
    color: item.color,
    cap: v?.cap || 'round',
    join: v?.join || 'round',
    rule: v?.rule || 'evenodd'
  };
}

export function penLayer(doc, item, id) {
  if (!doc.paths.length || doc.paths.some(p => p.knots.length < 12)) return null;
  const angle = item?.angle || 0,
    c = Math.cos(radians(angle)),
    s = Math.sin(radians(angle));
  const local = transformed(doc.paths, [c, -s, s, c, 0, 0]);
  const result = vectorPart(local, {...doc, weight: doc.outline ? doc.weight : 0});
  if (!result) return null;
  const {
    vector,
    bounds: {x, y, w, h}
  } = result;
  if (!doc.outline)
    vector.thickness = clamp(Math.round((doc.weight * vectorLimits.precision) / Math.max(w, h)), 1, 10000);
  const a = x + w / 2,
    b = y + h / 2;
  const box = {x: c * a - s * b - w / 2, y: s * a + c * b - h / 2, w, h};
  const layer = item ? structuredClone(item) : createLayer('shape', box, {id, label: 'Eigener Pfad'});
  if (doc.color !== layer.color) {
    delete layer.gradient;
    delete layer.photoFill;
  }
  return normalizeLayer({
    ...layer,
    ...box,
    vector,
    shape: 'vector',
    color: doc.color,
    outline: doc.outline,
    radius: 0
  });
}

export const penPoint = (knots, i) => ({x: knots[i], y: knots[i + 1]});
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mix = (a, b, t) => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
export function segment(k, i, t = 0.5) {
  const j = (i + 6) % k.length;
  const a = penPoint(k, i),
    b = penPoint(k, i + 4),
    c = penPoint(k, j + 2),
    d = penPoint(k, j);
  const p = mix(a, b, t),
    q = mix(b, c, t),
    r = mix(c, d, t),
    u = mix(p, q, t),
    v = mix(q, r, t);
  return {point: mix(u, v, t), p, u, v, r};
}
// De Casteljau subdivision preserves the exact curve on both sides.
// A straight segment remains a pair of line segments with collapsed handles.
export function splitPen(path, i, t = 0.5) {
  const k = path.knots;
  if (i < 0 || i >= k.length || (!path.closed && i === k.length - 6)) return null;
  const j = (i + 6) % k.length;
  const {point, p, u, v, r} = segment(k, i, t),
    {x, y} = point;
  const linear =
    distance(penPoint(k, i), penPoint(k, i + 4)) < 1e-8 &&
    distance(penPoint(k, j), penPoint(k, j + 2)) < 1e-8;
  if (linear) k.splice(i + 6, 0, x, y, x, y, x, y);
  else {
    k[i + 4] = p.x;
    k[i + 5] = p.y;
    k[j + 2] = r.x;
    k[j + 3] = r.y;
    k.splice(i + 6, 0, x, y, u.x, u.y, v.x, v.y);
  }
  return i + 6;
}
export function nodeCurve(path, i, smooth) {
  const k = path.knots,
    p = penPoint(k, i);
  let dx = 0,
    dy = 0,
    left = 0,
    right = 0;
  if (smooth && k.length >= 12) {
    const prev = i > 0 ? penPoint(k, i - 6) : path.closed ? penPoint(k, k.length - 6) : p;
    const next = i + 6 < k.length ? penPoint(k, i + 6) : path.closed ? penPoint(k, 0) : p;
    const r = distance(next, prev);
    if (r < 1e-6) {
      const d = distance(p, next);
      dx = (p.y - next.y) / (d || 1);
      dy = (next.x - p.x) / (d || 1);
    } else {
      dx = (next.x - prev.x) / r;
      dy = (next.y - prev.y) / r;
    }
    left = distance(prev, p) / 3;
    right = distance(p, next) / 3;
  }
  k.splice(i + 2, 4, p.x - dx * left, p.y - dy * left, p.x + dx * right, p.y + dy * right);
}
export function dragControl(k, i, which, at, independent = false, symmetric = false) {
  const a = penPoint(k, i),
    j = i + 6 - which;
  const opposite = penPoint(k, j);
  if (!independent) {
    const r = distance(a, at);
    const factor = symmetric ? 1 : r ? distance(a, opposite) / r : 0;
    k[j] = a.x + (a.x - at.x) * factor;
    k[j + 1] = a.y + (a.y - at.y) * factor;
  }
  k[i + which] = at.x;
  k[i + which + 1] = at.y;
}
export function moveNode(k, i, at) {
  const dx = at.x - k[i],
    dy = at.y - k[i + 1];
  for (let j = i; j < i + 6; j += 2) {
    k[j] += dx;
    k[j + 1] += dy;
  }
}
export function penCount(paths) {
  return paths.reduce((total, p) => total + p.knots.length / 6, 0);
}
