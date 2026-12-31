// Follow oriented pixel edges, keeping the foreground on the right. At
// diagonal contacts we turn right first, giving separate closed contours.
function outlines({points, width: w, height: h}, level, minArea) {
  const stride = w + 1,
    edges = new Uint8Array((w + 1) * (h + 1));
  const jump = [1, stride, -1, -stride];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = y * w + x;
      if (points[j] < level) continue;
      const i = y * stride + x;
      if (!y || points[j - w] < level) edges[i] |= 1;
      if (x === w - 1 || points[j + 1] < level) edges[i + 1] |= 2;
      if (y === h - 1 || points[j + w] < level) edges[i + 1 + stride] |= 4;
      if (!x || points[j - 1] < level) edges[i + stride] |= 8;
    }
  const kept = [];
  for (let start = 0; start < edges.length; start++)
    while (edges[start]) {
      let i = start,
        dir = 31 - Math.clz32(edges[i]),
        last = -1,
        area = 0;
      const turns = [];
      do {
        const x = i % stride,
          y = Math.floor(i / stride);
        if (dir !== last) turns.push(i);
        last = dir;
        edges[i] &= ~(1 << dir);
        area += [-y, x, y, -x][dir];
        i += jump[dir];
        const m = edges[i];
        if (m & (1 << (dir + 1) % 4)) dir = (dir + 1) % 4;
        else if (!(m & (1 << dir))) dir = (dir + 3) % 4;
      } while (i !== start);
      const size = Math.abs(area) / 2;
      if (size < minArea || turns.length < 3) continue;
      if (kept.length === 256 && kept.at(-1).size > size) continue;
      const entry = {size, turns};
      if (kept.length < 256 || size > kept.at(-1).size) {
        let lo = 0,
          hi = kept.length;
        while (lo < hi) {
          const j = (lo + hi) >> 1;
          if (kept[j].size > size) lo = j + 1;
          else hi = j;
        }
        kept.splice(lo, 0, entry);
        if (kept.length > 256) kept.pop();
      }
    }
  return kept.map(({turns}) => turns.map(i => ({x: i % stride, y: Math.floor(i / stride)})));
}
const sq = (x, y) => x * x + y * y;
const distance = (a, b) => Math.sqrt(sq(a.x - b.x, a.y - b.y));
function pivot(points, k) {
  const p = points[k];
  let max = 0,
    answer = 0;
  for (let i = 0; i < points.length; i++) {
    const v = sq(points[i].x - p.x, points[i].y - p.y);
    if (v > max) {
      answer = i;
      max = v;
    }
  }
  return answer;
}
// Split at opposite ends before simplifying a closed loop. Use an explicit
// stack for very long boundaries and cap the number of distance checks.
function reduce(points, tolerance, budget) {
  const n = points.length;
  const a = pivot(points, 0),
    b = pivot(points, a);
  const start = Math.min(a, b),
    middle = Math.max(a, b);
  const stack = [
    [start, middle],
    [middle, start + n]
  ];
  const keep = new Uint8Array(n);
  keep[a] = keep[b] = 1;
  while (stack.length) {
    const [i, j] = stack.pop();
    if (j === i + 1) continue;
    budget.left -= j - i;
    if (budget.left < 0) return [];
    const p = points[i % n],
      q = points[j % n];
    const dx = q.x - p.x,
      dy = q.y - p.y,
      len = sq(dx, dy);
    let max = tolerance * tolerance,
      k = -1;
    for (let m = i + 1; m < j; m++) {
      const r = points[m % n];
      const x = r.x - p.x,
        y = r.y - p.y;
      const t = len ? Math.min(1, Math.max(0, (x * dx + y * dy) / len)) : 0;
      const d = sq(x - t * dx, y - t * dy);
      if (d > max) {
        k = m;
        max = d;
      }
    }
    if (k !== -1) {
      keep[k % n] = 1;
      stack.push([i, k], [k, j]);
    }
  }
  return points.filter((_, i) => keep[i]);
}
function fitCurves(poly, amount) {
  const k = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      a = poly.at(i - 1),
      b = poly[(i + 1) % poly.length];
    const u = distance(p, a),
      v = distance(p, b),
      span = distance(a, b);
    const dot = ((p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y)) / (u * v || 1);
    // Leave crisp corners and long straight edges intact.
    const factor = span && dot > 0.43 && Math.max(u, v) < 4.5 * Math.min(u, v) ? (amount * 0.36) / span : 0;
    const x = factor * (b.x - a.x),
      y = factor * (b.y - a.y);
    k.push(p.x, p.y, p.x - x * u, p.y - y * u, p.x + x * v, p.y + y * v);
  }
  return {closed: true, knots: k};
}
export function tracePaths(labels, {detail = 60, smooth = 75} = {}) {
  const fine = Math.max(0, Math.min(100, detail)) / 100;
  const amount = Math.max(0, Math.min(100, smooth)) / 100;
  // Stack larger regions first. Each mask also covers the colors above
  // it, so subpixel antialiasing cannot create seams between adjacent fills.
  const groups = labels.palette.map((color, i) => ({
    color,
    loops: outlines(labels, i + 1, Math.max(2, Math.floor((1 - fine) ** 2 * 65)))
  }));
  let tolerance = 0.65 + 2.9 * (1 - fine) ** 2;
  for (let round = 0; round < 10; round++) {
    const budget = {left: 14000000};
    let count = 0,
      discard = false;
    const layers = [];
    for (const {color, loops} of groups) {
      const paths = [];
      let n = 0;
      for (const loop of loops) {
        const poly = reduce(loop, tolerance, budget);
        if (budget.left < 0) {
          discard = true;
          break;
        }
        if (poly.length < 3) continue;
        n += poly.length;
        count += poly.length;
        if (n > 2048 || count > 4050) {
          discard = true;
          break;
        }
        paths.push(fitCurves(poly, amount));
      }
      if (discard) break;
      if (paths.length) layers.push({color, paths});
    }
    if (!discard) return {layers, count, simplified: round > 0};
    tolerance *= 1.33;
  }
  throw Error('Zu viele Details. Bitte weniger Farben oder einen einfacheren Ausschnitt wählen.');
}
