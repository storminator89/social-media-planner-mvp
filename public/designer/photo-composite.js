import {clamp, radians} from './layers.js';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

export function duotone(data, low, high, mix = 1) {
  const from = rgb(low),
    to = rgb(high);
  const table = from.map((v, i) =>
    Float32Array.from({length: 256}, (_, x) => mix * (v + ((to[i] - v) * x) / 255))
  );
  for (let p = 0; p < data.length; p += 4) {
    if (!data[p + 3]) continue;
    const y = (54 * data[p] + 183 * data[p + 1] + 19 * data[p + 2] + 128) >> 8;
    data[p] = data[p] * (1 - mix) + table[0][y];
    data[p + 1] = data[p + 1] * (1 - mix) + table[1][y];
    data[p + 2] = data[p + 2] * (1 - mix) + table[2][y];
  }
}

// Approximate distance to visible pixels with two linear sweeps. The work
// per pixel is bounded independently of the size of the sticker border.
export function outline(data, w, h, radius, color) {
  const d = new Uint16Array(w * h),
    limit = Math.ceil((radius + 2) * 10);
  const [r, g, b] = rgb(color);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const a = data[4 * i + 3];
      // A few barely visible background pixels on a cutout must not turn
      // into large opaque circles when the sticker outline expands.
      let v = a >= 128 ? Math.round(((255 - a) * 10) / 255) : limit;
      if (x) v = Math.min(v, d[i - 1] + 10);
      if (y)
        v = Math.min(v, d[i - w] + 10, x ? d[i - w - 1] + 14 : limit, x < w - 1 ? d[i - w + 1] + 14 : limit);
      d[i] = v;
    }
  for (let y = h - 1, i = w * h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--, i--) {
      let v = d[i];
      if (x < w - 1) v = Math.min(v, d[i + 1] + 10);
      if (y < h - 1)
        v = Math.min(v, d[i + w] + 10, x < w - 1 ? d[i + w + 1] + 14 : limit, x ? d[i + w - 1] + 14 : limit);
      d[i] = v;
      data[i * 4] = r;
      data[i * 4 + 1] = g;
      data[i * 4 + 2] = b;
      data[i * 4 + 3] = 255 * clamp(radius + 0.5 - v / 10, 0, 1);
    }
}
export function lineAcross(w, h, angle) {
  const x = Math.cos(radians(angle)),
    y = Math.sin(radians(angle));
  const reach = (Math.abs(x * w) + Math.abs(y * h)) / 2;
  return [w / 2 - reach * x, h / 2 - reach * y, w / 2 + reach * x, h / 2 + reach * y];
}

function raster(w, h, read = false) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d', {willReadFrequently: read});
}
function silhouette(photo, item) {
  const {width: w, height: h} = photo;
  const scale = Math.min(1, 1800 / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale)),
    height = Math.max(1, Math.round(h * scale));
  const radius = Math.min(width, height) * (item.shadowWidth ?? 0.28) * 0.1;
  const pad = Math.ceil(radius) + 2;
  const mask = raster(width + 2 * pad, height + 2 * pad, true);
  mask.drawImage(photo, pad, pad, width, height);
  const pixels = mask.getImageData(0, 0, mask.canvas.width, mask.canvas.height);
  outline(pixels.data, pixels.width, pixels.height, radius, item.shadowColor || '#ffffff');
  mask.putImageData(pixels, 0, 0);
  return {mask: mask.canvas, padX: (pad * item.w) / width, padY: (pad * item.h) / height};
}
function develop(draw, image, item, w, h) {
  const stage = raster(w, h, !!item.duoLow);
  stage.scale(w / item.w, h / item.h);
  stage.imageSmoothingQuality = 'high';
  stage.save();
  draw(stage, item, image);
  stage.restore();
  stage.resetTransform();
  if (item.duoLow && item.duoHigh && item.duoMix !== 0) {
    const pixel = stage.getImageData(0, 0, w, h);
    duotone(pixel.data, item.duoLow, item.duoHigh, item.duoMix);
    stage.putImageData(pixel, 0, 0);
  }
  if (item.shadeColor) {
    const shade = stage.createLinearGradient(...lineAcross(w, h, item.shadeAngle ?? 90));
    shade.addColorStop(1 - (item.shadeDepth ?? 0.74), item.shadeColor + '00');
    shade.addColorStop(1, item.shadeColor);
    stage.globalAlpha = item.shadeAmount ?? 0.96;
    stage.globalCompositeOperation = 'source-atop';
    stage.fillStyle = shade;
    stage.fillRect(0, 0, w, h);
  }
  return {
    photo: stage.canvas,
    edge:
      ['sticker', 'print'].includes(item.shadowStyle) && item.shadowWidth !== 0
        ? silhouette(stage.canvas, item)
        : null
  };
}

// Keep just the last composite for each destination. Moving the same photo
// must not rebuild its pixel mask on every frame. No shared cross-user cache.
const lastRaster = new WeakMap();
function composite(ctx, item, image, draw) {
  const t = ctx.getTransform();
  const scale = Math.min(
    Math.hypot(t.a, t.b),
    4096 / Math.max(item.w, item.h),
    Math.sqrt(8_500_000 / (item.w * item.h))
  );
  const w = Math.max(1, Math.ceil(scale * item.w)),
    h = Math.max(1, Math.ceil(scale * item.h));
  const key = JSON.stringify({
    ...item,
    x: 0,
    y: 0,
    angle: 0,
    opacity: 1,
    shadowOpacity: 1,
    shadowDistance: 0,
    shadowAngle: 0,
    shadowBlur: 0,
    width: w,
    height: h
  });
  const previous = lastRaster.get(ctx.canvas);
  if (previous?.image === image && previous.key === key) return previous.value;
  const value = develop(draw, image, item, w, h);
  if (Math.max(w, h) > 290) lastRaster.set(ctx.canvas, {image, key, value});
  return value;
}
export function styledPhoto(ctx, item, image, draw) {
  if (!image || (!item.shadowStyle && !item.duoLow && !item.shadeColor && !item.vignette))
    return draw(ctx, item, image);
  const {photo, edge} = composite(ctx, item, image, draw);
  const {w, h} = item;
  ctx.save();
  if (item.shadowStyle) {
    const t = ctx.getTransform();
    const k = Math.min(w, h) * Math.hypot(t.a, t.b);
    const length = (item.shadowDistance ?? 0.23) * 0.18 * k;
    const angle = radians(item.shadowAngle ?? 80) + Math.atan2(t.b, t.a);
    const opacity = item.shadowOpacity ?? 0.6;
    if (edge) {
      ctx.save();
      ctx.translate(
        (Math.cos(radians(item.shadowAngle || 0)) * length) / Math.hypot(t.a, t.b),
        (Math.sin(radians(item.shadowAngle || 0)) * length) / Math.hypot(t.a, t.b)
      );
      ctx.globalAlpha *= opacity;
      ctx.drawImage(edge.mask, -edge.padX, -edge.padY, w + edge.padX * 2, h + edge.padY * 2);
      ctx.restore();
    } else if (item.shadowStyle !== 'sticker') {
      ctx.shadowOffsetX = length * Math.cos(angle);
      ctx.shadowOffsetY = length * Math.sin(angle);
      ctx.shadowBlur = Math.min(256, k * 0.15 * (item.shadowBlur ?? 0.4));
      ctx.shadowColor = `rgba(${rgb(item.shadowColor || '#141428').join(',')},${opacity})`;
    }
  }
  ctx.drawImage(photo, 0, 0, w, h);
  ctx.restore();
}
