import {vectorLimits} from '../workflows/design-model.mjs';
import {pathBounds} from './vector-geometry.js';
import {planarSegments, complexShape} from './combine-lines.js';

// Build a small scanline index once, including self-intersections and
// compound parts. Each shape owns one bit of the coverage mask.
function coverage(edges, items) {
  const bins = Array.from({length: 128}, () => []);
  const bin = y => Math.min(127, Math.max(0, Math.floor(y * 128)));
  let work = 0;
  for (const edge of edges) {
    if (edge.bottom === edge.top) continue;
    for (let j = bin(edge.top); j <= bin(edge.bottom); j++) bins[j].push(edge);
  }
  const winding = new Int32Array(items.length);
  return (x, y) => {
    if (x < -1e-8 || x > 1 + 1e-8 || y < -1e-8 || y > 1 + 1e-8) return 0;
    winding.fill(0);
    const bucket = bins[bin(y)];
    work += bucket.length;
    if (work > 13000000) complexShape();
    for (const {a, b, top, bottom, hi, curve} of bucket) {
      if (y < top || y >= bottom || x >= hi) continue;
      const right = a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
      if (right > x) winding[curve.source] += b.y > a.y ? 1 : -1;
    }
    let mask = 0;
    for (let j = 0; j < winding.length; j++) {
      if (items[j].rule === 'evenodd' ? winding[j] & 1 : winding[j] !== 0) mask |= 1 << j;
    }
    return mask;
  };
}
export function shapeRegions(items) {
  if (items.length > 16 || items.length < 2) complexShape();
  const box = pathBounds(items.flatMap(item => item.paths));
  const {edges, parts} = planarSegments(items, box);
  const cover = coverage(edges, items);
  const walls = [];
  for (const seg of parts) {
    const {from: p, to: q} = seg;
    const dx = q.x - p.x,
      dy = q.y - p.y,
      len = Math.hypot(dx, dy);
    const midX = (p.x + q.x) / 2,
      midY = (p.y + q.y) / 2;
    const d = Math.min(5e-8 / len, 0.05);
    const left = cover(midX - dy * d, midY + dx * d);
    const right = cover(midX + dy * d, midY - dx * d);
    if (left !== right) walls.push({seg, left, right});
  }
  return {box, walls, count: items.length};
}
function predicate(count, op, source) {
  if (op === 'merge') return n => n !== 0;
  if (op === 'intersect') return n => n === (1 << count) - 1;
  if (op === 'minus') return n => n === 1 << source;
  if (op === 'xor')
    return n => {
      let parity = false;
      while (n) {
        parity = !parity;
        n &= n - 1;
      }
      return parity;
    };
  throw Error('Unbekannte Kombination.');
}
const angle = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
const turn = Math.PI * 2;
function loops({count, walls}, op, source) {
  const outgoing = new Map(),
    edges = [];
  const inside = predicate(count, op, source);
  for (const {seg, left, right} of walls) {
    if (inside(left) === inside(right)) continue;
    const e = inside(left)
      ? {...seg}
      : {from: seg.to, to: seg.from, curve: seg.curve, start: seg.end, end: seg.start};
    e.heading = angle(e.from, e.to);
    if (!outgoing.has(e.from)) outgoing.set(e.from, []);
    outgoing.get(e.from).push(e);
    edges.push(e);
  }
  const contours = [];
  for (const first of edges) {
    if (first.used) continue;
    const ring = [];
    let e = first;
    do {
      if (!e || e.used) throw Error('Kanten liegen zu dicht beieinander. Bitte eine Form leicht versetzen.');
      ring.push(e);
      e.used = true;
      const incoming = e.heading + Math.PI;
      let next = null,
        best = Infinity;
      for (const choice of outgoing.get(e.to) || []) {
        if (choice.used && choice !== first) continue;
        const delta = (incoming - choice.heading + turn) % turn;
        if (delta < best) {
          best = delta;
          next = choice;
        }
      }
      e = next;
    } while (e !== first);
    if (ring.length >= 3) contours.push(ring);
  }
  return contours;
}
// Keep an entire run of split segments on its original cubic. Only
// intersection points and original corners become editable anchors.
function joined(ring) {
  const pieces = [];
  for (const e of ring) {
    const last = pieces.at(-1);
    if (last && last.curve === e.curve && Math.abs(last.end - e.start) < 1e-8) {
      last.to = e.to;
      last.end = e.end;
    } else pieces.push({...e});
  }
  const a = pieces[0],
    b = pieces.at(-1);
  if (a !== b && a.curve === b.curve && Math.abs(b.end - a.start) < 1e-8) {
    a.from = b.from;
    a.start = b.start;
    pieces.pop();
  }
  return pieces;
}
function handle({a, b, c, d, straight}, t, k, p) {
  if (straight) return p;
  const u = 1 - t;
  const offset = (a, b, c, d) => k * (u * u * (b - a) + 2 * t * u * (c - b) + t * t * (d - c));
  return {x: p.x + offset(a.x, b.x, c.x, d.x), y: p.y + offset(a.y, b.y, c.y, d.y)};
}
export function combineContours(regions, op, base = 0) {
  const {x, y, w, h} = regions.box;
  const span = Math.max(w, h);
  const paths = [];
  let total = 0;
  for (const ring of loops(regions, op, base)) {
    let pieces = joined(ring);
    if (pieces.length < 2) pieces = ring;
    const knots = [];
    for (let i = 0; i < pieces.length; i++) {
      const current = pieces[i],
        prev = pieces.at(i - 1);
      const p = current.from;
      const a = handle(prev.curve, prev.end, prev.start - prev.end, p);
      const b = handle(current.curve, current.start, current.end - current.start, p);
      for (const point of [p, a, b]) knots.push(x + point.x * span, y + point.y * span);
    }
    total += pieces.length;
    if (total > vectorLimits.knots || paths.length >= vectorLimits.paths) complexShape();
    paths.push({closed: true, knots});
  }
  return paths;
}
