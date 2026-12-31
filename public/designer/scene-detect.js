import {validCorners} from '../workflows/design-model.mjs';

// Find a likely unprinted panel locally. Work on small neutral-light masks.
// A connected region must fit its convex quadrilateral tightly. Avoid proposing
// a cloud, the background or a group of bright specks as the print surface.
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function hull(points) {
  const chain = rows => {
    const out = [];
    for (const p of rows) {
      while (out.length > 1 && cross(out.at(-2), out.at(-1), p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return chain(points).concat(chain(points.slice().reverse()));
}
function quad(points) {
  const out = hull(points);
  if (out.length < 4) return;
  // Remove shallow bends until only the four largest turns remain.
  while (out.length > 4) {
    let small = Infinity,
      at = -1;
    for (let i = 0; i < out.length; i++) {
      const cost = Math.abs(cross(out.at(i - 1), out[i], out[(i + 1) % out.length]));
      if (cost < small) {
        small = cost;
        at = i;
      }
    }
    out.splice(at, 1);
  }
  let first = 0;
  for (let i = 1; i < 4; i++) if (out[i].x + out[i].y < out[first].x + out[first].y) first = i;
  return out.slice(first).concat(out.slice(0, first));
}
// Recover the intersections of the long edges even on rounded displays.
// Ignore the far ends of each edge so a missing corner does not tilt a side.
function fittedCorners(quad, points) {
  const lines = quad.map((a, i) => {
    const b = quad[(i + 1) % 4],
      dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy);
    const ux = dx / len,
      uy = dy / len;
    let n = 0,
      x = 0,
      y = 0,
      xx = 0,
      xy = 0,
      yy = 0;
    for (const p of points) {
      const vx = p.x - a.x,
        vy = p.y - a.y,
        s = vx * ux + vy * uy,
        t = vy * ux - vx * uy;
      if (s < len * 0.17 || s > len * 0.83 || Math.abs(t) > Math.max(len * 0.14, 4)) continue;
      n++;
      x += s;
      y += t;
      xx += s * s;
      xy += s * t;
      yy += t * t;
    }
    const variance = n * xx - x * x;
    if (n < Math.max(4, len * 0.28) || variance < 0.02 * xx * n) return;
    const k = (n * xy - x * y) / variance;
    if (!Number.isFinite(k) || Math.abs(k) > 0.34) return;
    const c = (y - k * x) / n;
    const error = Math.sqrt(Math.max(0, (yy - k * xy - c * y) / n));
    return {x: a.x - uy * c, y: a.y + ux * c, u: ux - k * uy, v: uy + k * ux, error};
  });
  const result = quad.map((p, i) => {
    const a = lines.at(i - 1),
      b = lines[i];
    if (!a || !b) return p;
    const t = ((b.x - a.x) * b.v - (b.y - a.y) * b.u) / (a.u * b.v - a.v * b.u);
    const x = a.x + a.u * t,
      y = a.y + a.v * t;
    if (!Number.isFinite(x + y) || Math.hypot(x - p.x, y - p.y) > 60) return p;
    return {x, y};
  });
  const clean = lines.reduce((n, l) => n + (l && l.error < 1.6 ? 1 : 0), 0);
  return {result, clean};
}
function shape(xs, ys, top, bottom, width, height, count) {
  const points = [];
  for (let y = 0; y < height; y++)
    if (ys[y] >= xs[y]) {
      points.push({x: xs[y] + 0.5, y: y + 0.5});
      if (xs[y] !== ys[y]) points.push({x: ys[y] + 0.5, y: y + 0.5});
    }
  const initial = quad(points);
  if (!initial) return;
  const edges = [];
  for (let y = 0; y < height; y++)
    if (ys[y] >= xs[y]) edges.push({x: xs[y], y: y + 0.5}, {x: ys[y] + 1, y: y + 0.5});
  for (let x = 0; x < width; x++)
    if (bottom[x] >= top[x]) edges.push({x: x + 0.5, y: top[x]}, {x: x + 0.5, y: bottom[x] + 1});
  const {result: p, clean} = fittedCorners(initial, edges);
  if (clean < 2) return;
  const area = (cross(p[0], p[1], p[2]) + cross(p[0], p[2], p[3])) / 2;
  const frame = width * height,
    coverage = area / frame,
    fill = count / area;
  if (coverage < 0.04 || coverage > 0.88 || fill < 0.86 || fill > 1.17) return;
  let angles = 1;
  for (let i = 0; i < 4; i++) {
    const a = p.at(i - 1),
      b = p[i],
      c = p[(i + 1) % 4];
    if (b.x < 1 || b.y < 1 || b.x > width - 1 || b.y > height - 1) return;
    const ab = Math.hypot(a.x - b.x, a.y - b.y),
      bc = Math.hypot(b.x - c.x, b.y - c.y);
    if (Math.min(ab, bc) < 0.08 * Math.min(width, height)) return;
    angles = Math.min(angles, cross(a, b, c) / (ab * bc));
  }
  if (angles < 0.62) return;
  const centering = Math.hypot(
    p.reduce((n, q) => n + q.x, 0) / (4 * width) - 0.5,
    p.reduce((n, q) => n + q.y, 0) / (4 * height) - 0.5
  );
  const score =
    (0.56 + clean * 0.11) *
    Math.sqrt(coverage) *
    angles *
    (1 - Math.abs(1 - fill) * 2) *
    (1 - 0.65 * centering);
  const corners = p.flatMap(q => [Math.round((q.x / width) * 10000), Math.round((q.y / height) * 10000)]);
  if (validCorners(corners)) return {score, corners};
}
export function findPanel({width, height, data}) {
  const n = width * height;
  if (n < 100 || n > 250000 || data.length !== n * 4) return null;
  const mask = new Uint8Array(n),
    values = new Uint8Array(n),
    queue = new Int32Array(n);
  const left = new Int32Array(height),
    right = new Int32Array(height);
  const top = new Int32Array(width),
    bottom = new Int32Array(width);
  let best;
  for (let i = 0; i < n; i++) {
    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
    const lo = Math.min(r, g, b),
      hi = Math.max(r, g, b);
    if (data[i * 4 + 3] > 216 && hi - lo < 74) values[i] = Math.max(0, lo - (hi - lo) * 0.36);
  }
  for (const threshold of [226, 203, 177, 150, 125, 94]) {
    for (let i = 0; i < n; i++) mask[i] = values[i] >= threshold ? 1 : 0;
    for (let start = 0; start < n; start++) {
      if (!mask[start]) continue;
      let end = 1,
        d = 0;
      mask[start] = 0;
      queue[0] = start;
      while (d < end) {
        const i = queue[d++],
          x = i % width;
        if (x > 0 && mask[i - 1]) {
          mask[i - 1] = 0;
          queue[end++] = i - 1;
        }
        if (x < width - 1 && mask[i + 1]) {
          mask[i + 1] = 0;
          queue[end++] = i + 1;
        }
        if (i >= width && mask[i - width]) {
          mask[i - width] = 0;
          queue[end++] = i - width;
        }
        if (i < n - width && mask[i + width]) {
          mask[i + width] = 0;
          queue[end++] = i + width;
        }
      }
      if (end < n * 0.04 || end > n * 0.92) continue;
      left.fill(width);
      right.fill(-1);
      top.fill(height);
      bottom.fill(-1);
      for (let j = 0; j < end; j++) {
        const i = queue[j],
          y = Math.floor(i / width),
          x = i % width;
        top[x] = Math.min(top[x], y);
        bottom[x] = Math.max(bottom[x], y);
        left[y] = Math.min(left[y], x);
        right[y] = Math.max(right[y], x);
      }
      const result = shape(left, right, top, bottom, width, height, end);
      if (result) result.score *= 1 + 0.0005 * (threshold - 150);
      if (result && (!best || best.score < result.score)) best = result;
    }
  }
  return best?.score > 0.19 ? best.corners : null;
}

export function scanPanel(image) {
  const canvas = document.createElement('canvas');
  try {
    const w = image.naturalWidth,
      h = image.naturalHeight,
      k = Math.min(1, 440 / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return findPanel(ctx.getImageData(0, 0, canvas.width, canvas.height));
  } catch {
    return null;
  } finally {
    canvas.width = canvas.height = 1;
  }
}
