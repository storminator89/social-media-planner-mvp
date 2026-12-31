// Work in a unit box to give large posters and small logos the same
// intersection precision. Split points retain the original Bézier parameter
// so the finished path can have smooth handles again.
const resolution = 1e8;
const epsilon = 1 / resolution;
const tolerance = 1 / 32768;
const sq = (x, y) => x * x + y * y;
const cross = (x1, y1, x2, y2) => x1 * y2 - x2 * y1;
const mid = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
const key = (x, y) => Math.round(x * resolution) + ',' + Math.round(y * resolution);

export function complexShape() {
  throw Error('Zu viele Schnittpunkte. Bitte weniger oder einfachere Formen wählen.');
}
function flat(a, b, c, d) {
  const dx = d.x - a.x,
    dy = d.y - a.y,
    len = sq(dx, dy);
  const near = p => {
    const t = len ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
    return sq(p.x - a.x - dx * t, p.y - a.y - dy * t) <= tolerance * tolerance;
  };
  return near(b) && near(c);
}
function sample(curve, emit) {
  function recurse(a, b, c, d, t0, t1, depth) {
    if (curve.straight || flat(a, b, c, d)) return emit(curve, a, d, t0, t1);
    if (depth > 18) complexShape();
    const ab = mid(a, b),
      bc = mid(b, c),
      cd = mid(c, d),
      m = mid(ab, bc),
      n = mid(bc, cd);
    const p = mid(m, n),
      t = (t0 + t1) / 2;
    recurse(a, ab, m, p, t0, t, depth + 1);
    recurse(p, n, cd, d, t, t1, depth + 1);
  }
  recurse(curve.a, curve.b, curve.c, curve.d, 0, 1, 0);
}
function lines(items, box) {
  const result = [],
    len = Math.max(box.w, box.h);
  function emit(curve, a, b, t0, t1) {
    if (sq(a.x - b.x, a.y - b.y) < epsilon * epsilon) return;
    if (result.length >= 12000) complexShape();
    result.push({
      curve,
      a,
      b,
      t0,
      t1,
      lo: Math.min(a.x, b.x),
      hi: Math.max(a.x, b.x),
      top: Math.min(a.y, b.y),
      bottom: Math.max(a.y, b.y),
      cuts: []
    });
  }
  if (len <= epsilon) return result;
  for (const [source, {paths}] of items.entries())
    for (const {knots: k, closed} of paths) {
      const at = i => ({x: (k[i] - box.x) / len, y: (k[i + 1] - box.y) / len});
      for (let i = 0; i < k.length; i += 6) {
        const j = (i + 6) % k.length;
        const a = at(i),
          d = at(j);
        // A filled open subpath closes with a straight segment.
        const implicit = !j && !closed,
          b = implicit ? a : at(i + 4),
          c = implicit ? d : at(j + 2);
        sample(
          {source, a, b, c, d, straight: a.x === b.x && a.y === b.y && c.x === d.x && c.y === d.y},
          emit
        );
      }
    }
  return result;
}
function intersect(s, t) {
  const ax = s.b.x - s.a.x,
    ay = s.b.y - s.a.y,
    bx = t.b.x - t.a.x,
    by = t.b.y - t.a.y;
  const x = t.a.x - s.a.x,
    y = t.a.y - s.a.y;
  const det = cross(ax, ay, bx, by),
    p = cross(x, y, bx, by),
    q = cross(x, y, ax, ay);
  if (Math.abs(det) > 1e-14 * Math.hypot(ax, ay) * Math.hypot(bx, by)) {
    const r = p / det,
      v = q / det;
    if (r >= -1e-10 && r <= 1 + 1e-10 && v >= -1e-10 && v <= 1 + 1e-10) {
      if (r > 0 && r < 1) s.cuts.push(r);
      if (v > 0 && v < 1) t.cuts.push(v);
    }
  } else if (Math.abs(q) < epsilon * Math.hypot(ax, ay)) {
    // Coincident edges can share only part of a side. Align their
    // subdivisions before evaluating which side belongs to the result.
    for (const [edge, dx, dy, a, b] of [
      [s, ax, ay, t.a, t.b],
      [t, bx, by, s.a, s.b]
    ]) {
      for (const pt of [a, b]) {
        const f = Math.abs(dx) > Math.abs(dy) ? (pt.x - edge.a.x) / dx : (pt.y - edge.a.y) / dy;
        if (f > 0 && f < 1) edge.cuts.push(f);
      }
    }
  }
}
function cutEdges(edges) {
  edges.sort((a, b) => a.lo - b.lo);
  let visits = 0,
    cuts = 0;
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i];
    for (let j = i + 1; j < edges.length && edges[j].lo <= a.hi + epsilon; j++) {
      if (++visits > 2100000) complexShape();
      const b = edges[j];
      if (a.bottom < b.top - epsilon || b.bottom < a.top - epsilon) continue;
      const prior = a.cuts.length + b.cuts.length;
      intersect(a, b);
      cuts += a.cuts.length + b.cuts.length - prior;
      if (cuts > 46000) complexShape();
    }
  }
}
export function planarSegments(items, box) {
  const edges = lines(items, box);
  cutEdges(edges);
  const vertices = new Map(),
    parts = new Map();
  function vertex(p) {
    const id = key(p.x, p.y);
    if (!vertices.has(id)) vertices.set(id, {...p, id: vertices.size});
    return vertices.get(id);
  }
  for (const s of edges) {
    const {a, b, t0, t1, curve} = s;
    let from = vertex(a),
      start = t0;
    s.cuts.sort((a, b) => a - b);
    s.cuts.push(1);
    for (const f of s.cuts) {
      const to = vertex(f === 1 ? b : {x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f});
      if (from === to) continue;
      const end = t0 + (t1 - t0) * f;
      const k = from.id < to.id ? from.id + '/' + to.id : to.id + '/' + from.id;
      if (!parts.has(k)) parts.set(k, {from, to, curve, start, end});
      from = to;
      start = end;
    }
  }
  return {edges, parts: [...parts.values()]};
}
