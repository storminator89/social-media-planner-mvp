import {center, rotate, radians, clamp, normalizeLayer} from './layers.js';

// Each carousel slide clips a different portion of one virtual frame.
// Project the slide offset into photo space, including horizontal mirroring.
// The bitmap and the renderer always stay the size of one real slide.
function sliceOffset(item) {
  const part = item.fit === 'cover' && item.panorama;
  if (!part) return {x: 0, y: 0};
  const angle = radians(item.tilt || 0);
  const x = ((part.count - 1) / 2 - part.part) * item.w * (item.flip ? -1 : 1);
  return {x: x * Math.cos(angle), y: -x * Math.sin(angle)};
}

export function photoPlacement(item, box) {
  // A tilted sign occupies a wider bounding box than its printed surface.
  // Compute the crop and pan in print space, before warping the bitmap.
  const print = item.projection?.imprint;
  if (print && !item.panorama) {
    const ratio = item.w / item.h;
    const w = print.stretch ? box.h * ratio : (box.w * ratio) / (print.aspect / 10000);
    return photoPlacement(
      {...item, projection: undefined, zoom: (item.zoom * print.scale) / 100},
      {...box, w}
    );
  }
  // Project the frame on the axes of a straightened photo. Cover always
  // reaches all four corners, even at the most extreme allowed pan.
  const a = radians(item.tilt || 0);
  const c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a));
  const across = item.w * c + item.h * s,
    down = item.h * c + item.w * s;
  const extra = item.fit === 'cover' && item.panorama ? (item.panorama.count - 1) * item.w : 0;
  const offset = sliceOffset(item);
  const scale =
    item.fit === 'cover'
      ? Math.max((across + extra * c) / box.w, (down + extra * s) / box.h)
      : Math.min(item.w / (box.w * c + box.h * s), item.h / (box.h * c + box.w * s)) *
        (item.matte ? 0.84 : 1);
  const w = box.w * scale * item.zoom,
    h = box.h * scale * item.zoom;
  const dx = across + extra * c - w,
    dy = down + extra * s - h;
  return {
    w,
    h,
    x: (item.w - w) / 2 + offset.x + dx * (item.panX - 0.5),
    y: (item.h - h) / 2 + offset.y + dy * (item.panY - 0.5),
    dx,
    dy,
    across,
    down
  };
}

const origin = {x: 0, y: 0};
function intoPhoto(item, point) {
  const pos = center(item);
  const p = rotate(point, pos, -item.angle);
  return rotate(
    {x: (p.x - pos.x) * (item.flip ? -1 : 1), y: (p.y - pos.y) * (item.flipY ? -1 : 1)},
    origin,
    -(item.tilt || 0)
  );
}
function fraction(pixel, delta) {
  return Math.abs(delta) < 0.001 ? 0.5 : clamp(0.5 + pixel / delta, 0, 1);
}
export function panPhoto(item, box, from, to) {
  const a = intoPhoto(item, from),
    b = intoPhoto(item, to);
  const {dx, dy} = photoPlacement(item, box);
  return {
    ...item,
    panX: fraction((item.panX - 0.5) * dx + b.x - a.x, dx),
    panY: fraction((item.panY - 0.5) * dy + b.y - a.y, dy)
  };
}
export function zoomPhoto(item, box, to, anchor = center(item)) {
  const p = intoPhoto(item, anchor);
  const offset = sliceOffset(item);
  p.x -= offset.x;
  p.y -= offset.y;
  const zoom = clamp(to, 1, 5);
  const k = zoom / item.zoom;
  const before = photoPlacement(item, box);
  const after = photoPlacement({...item, zoom}, box);
  return {
    ...item,
    zoom,
    panX: fraction((1 - k) * p.x + k * before.dx * (item.panX - 0.5), after.dx),
    panY: fraction((1 - k) * p.y + k * before.dy * (item.panY - 0.5), after.dy)
  };
}
export function cropAspect(item, ratio) {
  const c = center(item);
  const w = Math.min(item.w, item.h * ratio);
  const h = w / ratio;
  return normalizeLayer({...item, x: c.x - w / 2, y: c.y - h / 2, w, h});
}

// Tiny local saliency map. Contrast against the border helps with product
// photos, fine detail with landscapes, alpha with transparent artwork.
export function focalPoint({data, width: w, height: h}) {
  const sums = [0, 0, 0];
  let edges = 0;
  const tone = new Float32Array(w * h);
  let transparent = 0;
  for (let p = 0; p < tone.length; p++) {
    const i = p * 4;
    if (data[i + 3] < 32) {
      transparent++;
      continue;
    }
    tone[p] = data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
    if (p >= w && p < w * (h - 1) && p % w && (p + 1) % w) continue;
    for (let k = 0; k < 3; k++) sums[k] += data[i + k];
    edges++;
  }
  const bg = sums.map(v => v / Math.max(1, edges));
  let mass = 0,
    x = 0,
    y = 0;
  for (let r = 1; r < h - 1; r++)
    for (let c = 1; c < w - 1; c++) {
      const p = r * w + c,
        i = p * 4;
      if (!data[i + 3]) continue;
      const gradient = Math.abs(tone[p - 1] - tone[p + 1]) + Math.abs(tone[p - w] - tone[p + w]);
      const diff = Math.min(
        1,
        ((data[i] - bg[0]) ** 2 + (data[i + 1] - bg[1]) ** 2 + (data[i + 2] - bg[2]) ** 2) / 32000
      );
      const detail = Math.min(1, gradient / 100);
      const weight =
        (data[i + 3] / 255) *
        (transparent > tone.length * 0.18 ? 0.8 + 0.2 * detail : 0.7 * detail + 0.3 * diff);
      mass += weight;
      x += (c + 0.5) * weight;
      y += (r + 0.5) * weight;
    }
  return mass < 0.001 ? {x: 0.5, y: 0.5} : {x: x / mass / w, y: y / mass / h};
}
export function focusPhoto(item, box, focus) {
  const next = {...item, fit: 'cover'};
  const {w, h, dx, dy} = photoPlacement(next, box);
  return {...next, panX: fraction((0.5 - focus.x) * w, dx), panY: fraction((0.5 - focus.y) * h, dy)};
}
