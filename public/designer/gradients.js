import {clamp, center, rotate, radians} from './layers.js';

export const gradientTypes = Object.freeze({linear: 'Linear', radial: 'Radial', conic: 'Winkel'});
export function makeGradient(colors, kind = 'linear', axis, alpha = []) {
  const endpoints = axis || (kind === 'linear' ? [0, 500, 1000, 500] : [500, 500, 1000, 500]);
  return {
    kind,
    axis: [...endpoints],
    stops: colors.map((color, i) => ({
      color,
      at: Math.round((i * 100) / (colors.length - 1)),
      opacity: alpha[i] ?? 100
    }))
  };
}
export function legacyFill(item) {
  if (item?.gradient) return item.gradient;
  if (item?.effect === 'gradient') return makeGradient([item.color, item.accent]);
  if (item?.shape === 'wash' || item?.shape === 'haze') {
    return makeGradient(
      [item.color, item.color],
      item.shape === 'haze' ? 'radial' : 'linear',
      item.shape === 'haze' ? null : [500, 1000, 500, 0],
      [100, 0]
    );
  }
  return null;
}
export function fillBox(target, size) {
  return target.type ? target : {x: 0, y: 0, w: size.width, h: size.height, angle: 0};
}
export function supportsGradient(item) {
  return (
    item &&
    !item.locked &&
    !item.hidden &&
    (item.type === 'text' || (item.type === 'shape' && item.shape !== 'ink'))
  );
}

export function assignFill(item, fill) {
  delete item.photoFill;
  item.gradient = structuredClone(fill);
  if (!item.type) item.background = fill.stops[0].color;
  else item.color = fill.stops[0].color;
  if (item.type === 'text') {
    item.effect = 'gradient';
    item.accent = fill.stops.at(-1).color;
  }
}
export function clearFill(item) {
  delete item.gradient;
  if (item.type === 'text' && item.effect === 'gradient') item.effect = 'none';
}

const hex = n => Math.round(n).toString(16).padStart(2, '0');
export const alphaColor = ({color, opacity}) => color + hex((opacity * 255) / 100);
export function colorAt(stops, at) {
  const i = stops.findIndex(s => s.at >= at);
  if (i <= 0) return {...stops[i < 0 ? stops.length - 1 : 0], at};
  const a = stops[i - 1],
    b = stops[i],
    t = (at - a.at) / (b.at - a.at);
  const mix = (x, y) => x + (y - x) * t;
  return {
    at,
    opacity: Math.round(mix(a.opacity, b.opacity)),
    color:
      '#' +
      [1, 3, 5]
        .map(k => hex(mix(parseInt(a.color.slice(k, k + 2), 16), parseInt(b.color.slice(k, k + 2), 16))))
        .join('')
  };
}
export function addStop(fill, index) {
  if (fill.stops.length >= 5) return index;
  const widths = fill.stops.slice(1).map((s, i) => s.at - fill.stops[i].at);
  const i = widths[index] > 1 ? index : widths.indexOf(Math.max(...widths));
  const at = Math.floor(fill.stops[i].at + widths[i] / 2);
  fill.stops.splice(i + 1, 0, colorAt(fill.stops, at));
  return i + 1;
}
export function reverseStops(fill) {
  fill.stops = fill.stops.toReversed().map(stop => ({...stop, at: 100 - stop.at}));
}
export function direction(fill, {w, h}) {
  const [x0, y0, x1, y1] = fill.axis;
  return (Math.round((Math.atan2((y1 - y0) * h, (x1 - x0) * w) * 180) / Math.PI) + 360) % 360;
}
export function angleAxis(deg, {w, h}, kind) {
  const x = Math.cos(radians(deg)),
    y = Math.sin(radians(deg));
  const r = 0.5 / Math.max(Math.abs(x) / w, Math.abs(y) / h);
  const dx = Math.round((1000 * r * x) / w),
    dy = Math.round((1000 * r * y) / h);
  return kind === 'linear' ? [500 - dx, 500 - dy, 500 + dx, 500 + dy] : [500, 500, 500 + dx, 500 + dy];
}

// Handles are stored in the unrotated layer, in thousandths. Neither
// resizing a post nor zooming the workspace changes the saved axis.
export function handles(fill, box) {
  const [x, y, u, v] = fill.axis;
  const map = (u, v) =>
    rotate({x: box.x + (box.w * u) / 1000, y: box.y + (box.h * v) / 1000}, center(box), box.angle);
  return [map(x, y), map(u, v)];
}
export function moveHandle(fill, box, index, point) {
  const q = rotate(point, center(box), -box.angle);
  const x = clamp(Math.round(((q.x - box.x) * 1000) / box.w), 0, 1000);
  const y = clamp(Math.round(((q.y - box.y) * 1000) / box.h), 0, 1000);
  const axis = fill.axis.slice();
  if (Math.hypot(x - axis[2 - 2 * index], y - axis[3 - 2 * index]) < 12) return fill;
  axis.splice(2 * index, 2, x, y);
  return {...fill, axis};
}

export function gradientPaint(ctx, fill, w, h, x = 0, y = 0) {
  const [u, v, p, q] = fill.axis;
  const x0 = x + (u * w) / 1000,
    y0 = y + (v * h) / 1000,
    dx = ((p - u) * w) / 1000,
    dy = ((q - v) * h) / 1000;
  let g;
  if (fill.kind === 'conic' && ctx.createConicGradient)
    g = ctx.createConicGradient(Math.atan2(dy, dx), x0, y0);
  else if (fill.kind !== 'linear') g = ctx.createRadialGradient(x0, y0, 0, x0, y0, Math.hypot(dx, dy));
  else g = ctx.createLinearGradient(x0, y0, x0 + dx, y0 + dy);
  for (const stop of fill.stops) g.addColorStop(stop.at / 100, alphaColor(stop));
  return g;
}
