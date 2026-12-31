import {planeProjection, inverseProjection} from './projection.js';

// Inverse sample pixel centres. Projecting one quad instead of drawing a
// triangle grid avoids both diagonal seams and overdraw on translucent ink.
export function bendPixels(src, dst, projection) {
  const {data: bytes, width: w, height: h} = src;
  const {data: out, width: width, height: height} = dst;
  const [a, b, c, d, e, f, g, j, k] = inverseProjection(planeProjection(projection.corners));
  const angle = (projection.wrap * Math.PI) / 200;
  const sine = Math.sin(angle);
  const curve = projection.curve / 100,
    base = Math.max(0, -curve),
    den = 1 - Math.abs(curve);
  const shade = projection.shade / 100;
  const px = a / width,
    py = d / width,
    pz = g / width;
  for (let y = 0; y < height; y++) {
    const row = (y + 0.5) / height;
    let u = b * row + c + 0.5 * px,
      v = e * row + f + 0.5 * py,
      z = j * row + k + 0.5 * pz;
    for (let x = 0; x < width; x++, u += px, v += py, z += pz) {
      const offset = 4 * (y * width + x);
      const tx = u / z;
      if (!(tx >= -0.01 && tx <= 1.01)) continue;
      const ty = (v / z - base - curve * 4 * tx * (1 - tx)) / den;
      if (!(ty >= -0.01 && ty <= 1.01)) continue;
      // Approximate one-pixel antialiasing at both straight and curved edges.
      const duX = (a - g * tx) / z / width,
        duY = (b - j * tx) / z / height;
      const dvX = ((d - (g * v) / z) / z / width - curve * 4 * (1 - 2 * tx) * duX) / den;
      const dvY = ((e - (j * v) / z) / z / height - curve * 4 * (1 - 2 * tx) * duY) / den;
      const edgeX = Math.min(1, 0.5 + Math.min(tx, 1 - tx) / Math.sqrt(duX * duX + duY * duY));
      const edgeY = Math.min(1, 0.5 + Math.min(ty, 1 - ty) / Math.sqrt(dvX * dvX + dvY * dvY));
      if (edgeX <= 0 || edgeY <= 0) continue;
      const around = Math.max(-1, Math.min(1, tx * 2 - 1));
      const sample = angle ? 0.5 + (0.5 * Math.asin(around * sine)) / angle : tx;
      const col = Math.max(0, Math.min(w - 1, sample * w - 0.5)),
        line = Math.max(0, Math.min(h - 1, ty * h - 0.5));
      const ix = Math.floor(col),
        iy = Math.floor(line);
      const tl = (iy * w + ix) * 4,
        tr = tl + (ix < w - 1 ? 4 : 0),
        bl = tl + (iy < h - 1 ? 4 * w : 0),
        br = bl + tr - tl;
      const dx = col - ix,
        dy = line - iy;
      const a0 = (1 - dx) * (1 - dy) * bytes[tl + 3],
        a1 = dx * (1 - dy) * bytes[tr + 3];
      const a2 = (1 - dx) * dy * bytes[bl + 3],
        a3 = dx * dy * bytes[br + 3];
      const alpha = a0 + a1 + a2 + a3;
      if (!alpha) continue;
      const light = shade ? 1 - shade * (0.43 * around * around + 0.14 * around) : 1;
      const gain = light / alpha;
      for (let channel = 0; channel < 3; channel++) {
        out[offset + channel] =
          (bytes[tl + channel] * a0 +
            bytes[tr + channel] * a1 +
            bytes[bl + channel] * a2 +
            bytes[br + channel] * a3) *
          gain;
      }
      out[offset + 3] = alpha * edgeX * edgeY;
    }
  }
  return dst;
}

export function projectCanvas(raw, projection, w = raw.width, h = raw.height) {
  const next = raw.ownerDocument.createElement('canvas');
  next.width = w;
  next.height = h;
  const ctx = next.getContext('2d');
  const src = raw.getContext('2d').getImageData(0, 0, raw.width, raw.height);
  const result = bendPixels(src, ctx.createImageData(w, h), projection);
  ctx.putImageData(result, 0, 0);
  return next;
}
// Each destination holds at most 5.3 Mpx of derived graphics. Quantize
// preview resolution so a pulsing or moving logo reuses its last bitmap.
const projections = new WeakMap();
export function projectPhoto(ctx, item, image, draw) {
  if (!image || !item.projection) return draw(ctx, item, image);
  const {a, b} = ctx.getTransform(),
    zoom = Math.hypot(a, b);
  const scale = Math.min(
    4096 / Math.max(item.w, item.h),
    Math.sqrt(5300000 / (item.w * item.h)),
    Math.max(0.25, Math.ceil(zoom * 4) / 4)
  );
  const w = Math.max(1, Math.round(item.w * scale)),
    h = Math.max(1, Math.round(item.h * scale));
  const key = JSON.stringify({...item, x: 0, y: 0, angle: 0, opacity: 1, motion: null, width: w, height: h});
  const entries = projections.get(ctx.canvas) || [];
  let photo = entries.find(x => x.key === key && x.image === image)?.photo;
  if (!photo) {
    const stage = document.createElement('canvas');
    stage.width = w;
    stage.height = h;
    const g = stage.getContext('2d', {willReadFrequently: true});
    g.scale(w / item.w, h / item.h);
    g.imageSmoothingQuality = 'high';
    draw(g, item, image);
    photo = projectCanvas(stage, item.projection);
    stage.width = stage.height = 1;
    let pixels = w * h;
    const keep = [{image, key, photo}];
    for (const entry of entries) {
      const cost = entry.photo.width * entry.photo.height;
      if (pixels + cost <= 5300000 && keep.length < 12) {
        keep.push(entry);
        pixels += cost;
      }
    }
    projections.set(ctx.canvas, keep);
  }
  ctx.drawImage(photo, 0, 0, item.w, item.h);
}
