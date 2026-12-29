import {heal} from './heal.js';

export const tools = {
  heal: ['Reparieren', 'heal', 'Über einen kleinen Fleck streichen.'],
  stamp: ['Stempel', 'stamp', 'Zuerst die Quelle im Foto wählen.'],
  pixel: ['Verpixeln', 'mosaic', 'Über die gewünschte Stelle streichen.'],
  blur: ['Unschärfe', 'droplet', 'Über die gewünschte Stelle streichen.'],
  light: ['Licht', 'sun', 'Für Schatten nach links regeln.'],
  tint: ['Färben', 'palette', 'Wunschfarbe wählen und aufmalen.'],
  mono: ['Schwarzweiß', 'half', 'Entfernt die Farbe im Pinselbereich.'],
  restore: ['Original', 'eraser', 'Malt das Original zurück.']
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export function brushRegion(w, h, points, diameter, mode, radius) {
  const margin =
    diameter * 0.5 +
    (mode === 'heal' ? Math.max(14, diameter * 0.6) : mode === 'blur' ? radius * 2 : diameter * 0.25) +
    3;
  let a = w,
    b = h,
    c = 0,
    d = 0;
  for (const p of points) {
    a = Math.min(a, p.x);
    b = Math.min(b, p.y);
    c = Math.max(c, p.x);
    d = Math.max(d, p.y);
  }
  const block = mode === 'pixel' ? radius : 1;
  const x = clamp(Math.floor((a - margin) / block) * block, 0, w);
  const y = clamp(Math.floor((b - margin) / block) * block, 0, h);
  const right = clamp(Math.ceil((c + margin) / block) * block, x, w),
    bottom = clamp(Math.ceil((d + margin) / block) * block, y, h);
  return {x, y, w: right - x, h: bottom - y};
}
// Separable running sums, with clipped windows at image edges.
function pass(input, output, width, height, channels, r, vertical) {
  const across = vertical ? height : width,
    lines = vertical ? width : height,
    skip = vertical ? channels * width : channels;
  for (let line = 0; line < lines; line++)
    for (let ch = 0; ch < channels; ch++) {
      const start = (vertical ? line : line * width) * channels + ch;
      let sum = 0,
        lo = 0,
        hi = 0;
      for (let i = 0; i < across; i++) {
        while (hi < across && hi <= i + r) sum += input[start + skip * hi++];
        while (lo < i - r) sum -= input[start + skip * lo++];
        output[start + i * skip] = sum / (hi - lo);
      }
    }
}
function soften(data, width, height, channels, r) {
  if (!r) return data;
  const tmp = new Uint8ClampedArray(data.length),
    result = new Uint8ClampedArray(data.length);
  pass(data, tmp, width, height, channels, r, false);
  pass(tmp, result, width, height, channels, r, true);
  pass(result, tmp, width, height, channels, r, false);
  pass(tmp, result, width, height, channels, r, true);
  return result;
}
function pixelate({width, height, data}, side) {
  const paint = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y += side)
    for (let x = 0; x < width; x += side) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      const bottom = Math.min(y + side, height),
        right = Math.min(x + side, width);
      for (let dy = y; dy < bottom; dy++)
        for (let dx = x; dx < right; dx++) {
          const k = 4 * (dy * width + dx);
          const v = data[k + 3];
          r += data[k] * v;
          g += data[k + 1] * v;
          b += data[k + 2] * v;
          a += v;
        }
      if (!a) continue;
      for (let dy = y; dy < bottom; dy++)
        for (let dx = x; dx < right; dx++) {
          const k = 4 * (dy * width + dx);
          paint[k] = r / a;
          paint[k + 1] = g / a;
          paint[k + 2] = b / a;
        }
    }
  return paint;
}
function softPicture({width, height, data}, radius) {
  const rgb = new Uint8ClampedArray(data);
  for (let i = 0; i < rgb.length; i += 4) {
    const a = rgb[i + 3] / 255;
    if (a < 1) for (let c = 0; c < 3; c++) rgb[i + c] *= a;
  }
  const out = soften(rgb, width, height, 4, radius);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] !== 255 && out[i + 3]) for (let c = 0; c < 3; c++) out[i + c] *= 255 / out[i + 3];
  }
  return out;
}
// All tools preserve transparency. The source of a stamp is snapshotted
// before painting, so an overlapping stroke cannot sample its own output.
export function applyBrush(
  frame,
  mask,
  {mode, amount = 1, radius = 10, feather = 0, source, color = '#6532ea'}
) {
  const {width: w, height: h, data} = frame;
  if (data.length !== 4 * w * h || mask.length !== w * h || !Object.hasOwn(tools, mode))
    throw Error('Pinselauswahl prüfen.');
  if ((mode === 'stamp' || mode === 'restore') && source?.length !== data.length)
    throw Error('Bitte eine Quelle im Bild wählen.');
  const opacity = mode === 'light' ? 1 : clamp(amount, 0, 1);
  const weights = soften(mask, w, h, 1, clamp(Math.round(feather), 0, 100));
  const side = clamp(Math.round(radius), 1, 256);
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  const brightness = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  let target;
  if (mode === 'heal') target = heal(frame, mask);
  if (mode === 'stamp' || mode === 'restore') target = source;
  if (mode === 'blur') target = softPicture(frame, side);
  if (mode === 'pixel') target = pixelate(frame, side);
  let changed = false;
  for (let i = 0; i < weights.length; i++) {
    const k = 4 * i;
    if (!weights[i] || !data[k + 3]) continue;
    let alpha = (weights[i] * opacity) / 255;
    if (mode === 'stamp') alpha *= source[k + 3] / 255;
    if (alpha === 0) continue;
    const lum = 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2];
    for (let c = 0; c < 3; c++) {
      const before = data[k + c];
      let next = before;
      if (target) next = target[k + c];
      else if (mode === 'mono') next = lum;
      else if (mode === 'light')
        next = amount < 0 ? before * (1 + 0.78 * amount) : before + (255 - before) * amount * 0.72;
      else if (mode === 'tint') {
        // Preserve shading instead of painting a flat RGB patch.
        next =
          lum < brightness
            ? (rgb[c] * lum) / Math.max(1, brightness)
            : rgb[c] + ((255 - rgb[c]) * (lum - brightness)) / Math.max(1, 255 - brightness);
      }
      data[k + c] = before + (next - before) * alpha;
      if (data[k + c] !== before) changed = true;
    }
  }
  return changed;
}

export function paintHistory(ctx, budget = 24 * 1024 * 1024) {
  const past = [],
    future = [];
  let bytes = 0,
    dropped = false;
  const size = step => step.value.data.byteLength;
  function record(x, y, value) {
    for (const entry of future) bytes -= size(entry);
    future.length = 0;
    past.push({x, y, value});
    bytes += value.data.byteLength;
    while (past.length > 1 && (bytes > budget || past.length > 48)) {
      bytes -= size(past.shift());
      dropped = true;
    }
  }
  function travel(redo = false) {
    const entry = (redo ? future : past).pop();
    if (!entry) return;
    const {x, y, value} = entry;
    entry.value = ctx.getImageData(x, y, value.width, value.height);
    ctx.putImageData(value, x, y);
    (redo ? past : future).push(entry);
  }
  return {
    record,
    travel,
    get touched() {
      return dropped || !!past.length;
    },
    get canUndo() {
      return !!past.length;
    },
    get canRedo() {
      return !!future.length;
    },
    clear() {
      past.length = 0;
      future.length = 0;
      bytes = 0;
      dropped = false;
    }
  };
}
