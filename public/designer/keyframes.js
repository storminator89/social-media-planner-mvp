import {keyframeLimit} from '../workflows/design-model.mjs';
import {clamp} from './layers.js';

export const restingKey = Object.freeze({
  at: 0,
  x: 0,
  y: 0,
  scale: 100,
  angle: 0,
  opacity: 100,
  ease: 'smooth'
});
export const keyFields = ['x', 'y', 'scale', 'angle', 'opacity'];
export function easeValue(kind, t) {
  switch (kind) {
    case 'even':
      return t;
    case 'in':
      return t * t * t;
    case 'out':
      return 1 - (1 - t) ** 3;
    case 'hold':
      return t < 1 ? 0 : 1;
    case 'bounce':
      return 1 + 2.35 * (t - 1) ** 3 + 1.35 * (t - 1) ** 2;
    default:
      return t * t * (3 - 2 * t);
  }
}
export function sampleKeys(points, at) {
  const b = points.findIndex(p => p.at >= at);
  if (!points.length) return {...restingKey, at};
  if (b < 0) return {...points.at(-1), at};
  if (b === 0 || points[b].at === at) return {...points[b], at};
  const left = points[b - 1],
    right = points[b];
  const f = easeValue(left.ease, (at - left.at) / (right.at - left.at));
  const result = {at, ease: left.ease};
  for (const k of keyFields) result[k] = left[k] + (right[k] - left[k]) * f;
  result.opacity = clamp(result.opacity, 0, 100);
  result.scale = clamp(result.scale, 5, 500);
  return result;
}
export function editableKey(points, at) {
  const key = sampleKeys(points, at);
  for (const prop of keyFields) key[prop] = Math.round(key[prop]);
  key.angle = clamp(key.angle, -720, 720);
  key.x = clamp(key.x, -20000, 20000);
  key.y = clamp(key.y, -20000, 20000);
  return key;
}
export function replaceKey(points, point) {
  const other = points.filter(p => p.at !== point.at);
  if (other.length >= keyframeLimit) return points;
  return [...other, point].sort((a, b) => a.at - b.at);
}
export function moveKey(points, index, at) {
  const key = points[index];
  if (!key) return points;
  const next = clamp(Math.round(at), (points[index - 1]?.at ?? -1) + 1, (points[index + 1]?.at ?? 10001) - 1);
  return points.map((p, i) => (i === index ? {...p, at: next} : p));
}
export function reverseKeys(points) {
  const reverse = points.toReversed();
  return reverse.map((p, i) => {
    const ease = reverse[i + 1]?.ease ?? p.ease;
    return {...p, at: 10000 - p.at, ease: ease === 'in' ? 'out' : ease === 'out' ? 'in' : ease};
  });
}
export function keyAtFrame(frame, first, last) {
  return clamp(Math.round((10000 * (frame - first)) / Math.max(1, last - first)), 0, 10000);
}
export function frameForKey(at, first, last) {
  return first + Math.round((at * (last - first)) / 10000);
}
// Compose after the entrance and path transforms. A product can follow its
// own path while a price group scales about a shared pivot.
export function applyKeys(value, plan, frame) {
  const {keys, box} = plan;
  if (!keys) return;
  const at = keyAtFrame(frame, keys.first, keys.last);
  const k = sampleKeys(keys.points, at),
    turn = (k.angle * Math.PI) / 180,
    scale = k.scale / 100;
  const x = box.x + box.w / 2 - keys.cx,
    y = box.y + box.h / 2 - keys.cy;
  const dx = x + value.x,
    dy = y + value.y;
  const co = Math.cos(turn) * scale,
    si = Math.sin(turn) * scale;
  value.x = co * dx - si * dy - x + (k.x * keys.width) / 10000;
  value.y = si * dx + co * dy - y + (k.y * keys.height) / 10000;
  value.scale *= scale;
  value.turn += turn;
  value.alpha *= k.opacity / 100;
}
