// Path positions are relative to the selected layer or group's home
// position. Ten thousand units span one page, separately for each axis.
export const travelOptions = {
  smooth: true,
  pace: 'ease',
  trip: 'once',
  orient: false,
  spin: 0,
  zoom: 100,
  group: false
};
const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const centerOf = box => ({x: box.x + box.w / 2, y: box.y + box.h / 2});
export function relativePoint(p, size, center = {x: 0, y: 0}) {
  return [
    clamp(Math.round(((p.x - center.x) * 10000) / size.width), -15000, 15000),
    clamp(Math.round(((p.y - center.y) * 10000) / size.height), -15000, 15000)
  ];
}
export function pathPoints(data, size, center = {x: 0, y: 0}) {
  const out = [];
  for (let i = 0; i < data.length; i += 2)
    out.push({
      x: center.x + (data[i] * size.width) / 10000,
      y: center.y + (data[i + 1] * size.height) / 10000
    });
  return out;
}
export function cleanPoints(flat) {
  const out = [];
  for (let i = 0; i < flat.length; i += 2)
    if (!out.length || flat[i] !== out.at(-2) || flat[i + 1] !== out.at(-1)) out.push(flat[i], flat[i + 1]);
  return out;
}
// Reduce a pen gesture by keeping the largest remaining deviation from
// the chord. A hard cap limits storage and leaves editable handles.
export function simplifyPath(positions, tolerance = 3, max = 48) {
  if (positions.length < 3) return positions.slice();
  const kept = [0, positions.length - 1];
  while (kept.length < max) {
    let best = tolerance * tolerance,
      at = -1,
      k;
    for (let i = 1; i < kept.length; i++) {
      const a = positions[kept[i - 1]],
        b = positions[kept[i]];
      const dx = b.x - a.x,
        dy = b.y - a.y,
        den = dx * dx + dy * dy || 1;
      for (let j = kept[i - 1] + 1; j < kept[i]; j++) {
        const p = positions[j];
        const u = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / den, 0, 1);
        const d = (p.x - a.x - u * dx) ** 2 + (p.y - a.y - u * dy) ** 2;
        if (d > best) {
          best = d;
          at = j;
          k = i;
        }
      }
    }
    if (at === -1) break;
    kept.splice(k, 0, at);
  }
  return kept.map(i => positions[i]);
}

// Convert the control polygon to a sampled curve once per scene. Clamp
// tangents at uneven intervals to avoid large overshoots near tight turns.
export function travelTable(path, size) {
  const pts = pathPoints(path.points, size);
  const first = pts[0];
  if (!first || pts.length < 2) return null;
  const closed = path.trip === 'loop';
  if (closed && distance(first, pts.at(-1)) < 0.001) pts.pop();
  if (pts.length < 2) return null;
  const steps = closed ? pts.length : pts.length - 1;
  const at = i => (closed ? pts[(i + pts.length) % pts.length] : pts[clamp(i, 0, pts.length - 1)]);
  const samples = [{...first, s: 0, index: 0}];
  let length = 0;
  function add(x, y, index) {
    const old = samples.at(-1),
      d = Math.hypot(x - old.x, y - old.y);
    if (d < 1e-8) return;
    length += d;
    samples.push({x, y, s: length, index});
  }
  for (let i = 0; i < steps; i++) {
    const a = at(i - 1),
      b = at(i),
      c = at(i + 1),
      d = at(i + 2);
    const span = distance(b, c);
    if (path.smooth && pts.length > 2 && span > 0) {
      const f = span / (distance(a, b) + span),
        g = span / (distance(c, d) + span);
      const n = clamp(Math.ceil(span / 10), 12, 48);
      for (let j = 1; j < n; j++) {
        const t = j / n,
          r = 1 - t,
          l = 1 - r * r * (1 + 2 * t);
        const u = f * r * r * t,
          v = -g * t * t * r;
        add(
          b.x + l * (c.x - b.x) + u * (c.x - a.x) + v * (d.x - b.x),
          b.y + l * (c.y - b.y) + u * (c.y - a.y) + v * (d.y - b.y),
          i
        );
      }
    }
    add(c.x, c.y, i);
  }
  return length > 0 ? {samples, length, path} : null;
}
export function atDistance(table, t) {
  const {samples, length} = table,
    seek = clamp(t, 0, 1) * length;
  let left = 0,
    right = samples.length - 1;
  while (left + 1 < right) {
    const mid = (left + right) >> 1;
    if (samples[mid].s <= seek) left = mid;
    else right = mid;
  }
  const a = samples[left],
    b = samples[right],
    m = (seek - a.s) / (b.s - a.s);
  return {x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m, heading: Math.atan2(b.y - a.y, b.x - a.x)};
}
export function alongPath(table, portion) {
  const {path} = table;
  const t = clamp(portion, 0, 1);
  const clock = path.trip === 'back' ? 1 - Math.abs(2 * t - 1) : t;
  const p =
    path.pace === 'in'
      ? clock * clock
      : path.pace === 'out'
        ? 1 - (1 - clock) ** 2
        : path.pace === 'ease'
          ? clock * clock * (3 - 2 * clock)
          : clock;
  const {x, y, heading} = atDistance(table, p);
  const drive = path.trip === 'loop' ? Math.sin(Math.PI * p) ** 2 : p;
  const turns = path.trip === 'loop' && path.spin % 360 ? drive : p;
  return {
    x,
    y,
    scale: 1 + (path.zoom / 100 - 1) * drive,
    turn: (path.spin * Math.PI * turns) / 180 + (path.orient ? heading : 0)
  };
}
