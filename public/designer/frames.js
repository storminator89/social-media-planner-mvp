// Unit coordinates are used both by hit testing and by the canvas clip.
// That lets the user reach an object peeking through a frame's empty corner.
const paths = new Map();
const TAU = Math.PI * 2;

function outline(kind) {
  const points = [];
  const add = (x, y) => points.push({x, y});
  if (kind === 'diamond')
    return [
      {x: 0.5, y: 0},
      {x: 1, y: 0.5},
      {x: 0.5, y: 1},
      {x: 0, y: 0.5}
    ];
  if (kind === 'arch') {
    add(0, 1);
    for (let i = 0; i <= 80; i++) {
      const t = (Math.PI * i) / 80;
      add(0.5 - 0.5 * Math.cos(t), 0.5 - 0.5 * Math.sin(t));
    }
    add(1, 1);
    return points;
  }
  if (kind === 'ticket' || kind === 'postage') {
    const n = kind === 'postage' ? 12 : 1;
    const project = [
      (x, y) => add(x, y),
      (x, y) => add(1 - y, x),
      (x, y) => add(1 - x, 1 - y),
      (x, y) => add(y, 1 - x)
    ];
    for (const [index, side] of project.entries()) {
      side(0, 0);
      if (kind === 'ticket' && index % 2 === 0) continue;
      const r = kind === 'ticket' ? 0.087 : 0.029;
      for (let j = 0; j < n; j++)
        for (let i = 0; i <= 12; i++) {
          const t = (Math.PI * i) / 12;
          side((j + 0.5) / n - Math.cos(t) * r, Math.sin(t) * r);
        }
    }
    return points;
  }
  const count = kind === 'sunburst' ? 34 : 320;
  for (let i = 0; i < count; i++) {
    const t = (TAU * i) / count;
    const x = Math.sin(t),
      y = -Math.cos(t);
    if (kind === 'heart') {
      add(16 * x ** 3, -13 * Math.cos(t) + 5 * Math.cos(2 * t) + 2 * Math.cos(3 * t) + Math.cos(4 * t));
      continue;
    }
    if (kind === 'squircle') {
      const power = v => Math.sign(v) * Math.pow(Math.abs(v), 0.52);
      add(power(x), power(y));
      continue;
    }
    const r =
      kind === 'sunburst'
        ? i % 2
          ? 0.81
          : 1
        : kind === 'pebble'
          ? 1 + 0.095 * Math.sin(3 * t) + 0.048 * Math.cos(2 * t) + 0.027 * Math.sin(5 * t)
          : kind === 'petals'
            ? 1 + 0.116 * Math.cos(8 * t)
            : kind === 'scallop'
              ? 1 + 0.085 * Math.abs(Math.sin(10 * t))
              : 1;
    add(x * r, y * r);
  }
  const xs = points.map(p => p.x),
    ys = points.map(p => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  return points.map(p => ({x: (p.x - x) / w, y: (p.y - y) / h}));
}
function points(frame) {
  if (!paths.has(frame)) paths.set(frame, outline(frame));
  return paths.get(frame);
}
export function frameContains(item, x, y) {
  if (!item.frame || item.frame === 'rect') {
    if (item.radius === 50) return Math.hypot(x - 0.5, y - 0.5) <= 0.5;
    const r = (Math.min(item.w, item.h) * (item.radius || 0)) / 100;
    const dx = Math.max(0, r - Math.min(x, 1 - x) * item.w);
    const dy = Math.max(0, r - Math.min(y, 1 - y) * item.h);
    return Math.hypot(dx, dy) <= r;
  }
  const path = points(item.frame);
  let prev = path.at(-1),
    inside = false;
  for (const p of path) {
    if (p.y > y !== prev.y > y && x < ((prev.x - p.x) * (y - p.y)) / (prev.y - p.y) + p.x) inside = !inside;
    prev = p;
  }
  return inside;
}
export function framePath(ctx, {w, h, frame, radius}) {
  ctx.beginPath();
  if (frame === 'oval' || ((!frame || frame === 'rect') && radius === 50))
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, TAU);
  else if (!frame || frame === 'rect') ctx.roundRect(0, 0, w, h, (Math.min(w, h) * (radius || 0)) / 100);
  else {
    for (const [i, p] of points(frame).entries()) {
      if (!i) ctx.moveTo(p.x * w, p.y * h);
      else ctx.lineTo(p.x * w, p.y * h);
    }
    ctx.closePath();
  }
}
