// Hues form a circle in the chromatic plane perpendicular to the grey
// axis. Chord distance avoids a discontinuity at red. Achromatic colours
// instead select by brightness. Evaluate every spot on the original pixel.
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const saturate = n => Math.min(1, Math.max(0, n));
const root3 = Math.sqrt(3);
function spotFor({from, to, range, strength}) {
  const [r, g, b] = rgb(from);
  const a = 2 * r - g - b,
    c = root3 * (g - b);
  const length = Math.hypot(a, c);
  const high = Math.max(r, g, b);
  const sat = (high - Math.min(r, g, b)) / Math.max(36, high);
  const neutral = sat < 0.11;
  const radius = neutral ? 0.02 + (0.69 * range) / 100 : 0.05 + (1.25 * range) / 100;
  const y = luma(r, g, b);
  return {
    x: a / (length || 1),
    z: c / (length || 1),
    sat,
    neutral,
    y,
    inv: 1 / (radius * radius),
    shade: rgb(to),
    amount: from.toLowerCase() === to.toLowerCase() ? 0 : strength / 100
  };
}
export function replaceColors(data, {spots, isolate}, selection = -1) {
  const rules = spots.map(spotFor);
  for (let k = 0; k < data.length; k += 4) {
    if (data[k + 3] === 0) continue;
    const r = data[k],
      g = data[k + 1],
      b = data[k + 2];
    const lum = luma(r, g, b);
    const max = Math.max(r, g, b);
    const sat = (max - Math.min(r, g, b)) / Math.max(36, max);
    const a = 2 * r - g - b,
      c = root3 * (g - b),
      length = Math.sqrt(a * a + c * c) || 1;
    let winner = null,
      best = 1;
    for (let i = 0; i < rules.length; i++) {
      if (selection !== -1 && i !== selection) continue;
      const rule = rules[i],
        dy = (lum - rule.y) / 255;
      const diff = sat - rule.sat;
      const dist = rule.neutral
        ? dy * dy + 1.8 * diff * diff
        : sat < 0.04
          ? 9
          : 2 - (2 * (a * rule.x + c * rule.z)) / length + diff * diff * 0.47 + dy * dy * 0.14;
      const rel = dist * rule.inv;
      if (rel < best) {
        winner = rule;
        best = rel;
      }
    }
    if (!winner && !isolate && selection === -1) continue;
    const edge = saturate((1 - best) / 0.75);
    const weight = edge * edge * (3 - 2 * edge);
    if (selection !== -1) {
      const shade = lum * 0.36;
      data[k] = shade + (156 - shade) * weight;
      data[k + 1] = shade + (116 - shade) * weight;
      data[k + 2] = shade + (255 - shade) * weight;
      continue;
    }
    const rest = isolate ? 1 - weight : 0;
    const amount = winner ? winner.amount * weight : 0;
    // Map the selected colour exactly. Retain the local light and shadow
    // gradients around it, even for replacements such as white or black.
    const dy = winner ? lum - winner.y : 0;
    const factor = dy < 0 ? dy / Math.max(1, winner.y) : dy / Math.max(1, 255 - (winner?.y || 0));
    for (let i = 0; i < 3; i++) {
      const was = data[k + i];
      let v = was + (lum - was) * rest;
      if (amount) {
        const mid = winner.shade[i];
        const tint = mid + factor * (dy < 0 ? mid : 255 - mid);
        v += (tint - was) * amount;
      }
      data[k + i] = v;
    }
  }
  return data;
}

export function sampleHex({width, height, data}, x, y) {
  const left = Math.round(x),
    top = Math.round(y);
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let j = Math.max(0, top - 1); j <= Math.min(height - 1, top + 1); j++)
    for (let i = Math.max(0, left - 1); i <= Math.min(width - 1, left + 1); i++) {
      const k = (j * width + i) * 4;
      const weight = data[k + 3];
      if (weight < 18) continue;
      r += data[k] * weight;
      g += data[k + 1] * weight;
      b += data[k + 2] * weight;
      n += weight;
    }
  if (!n) return '';
  return (
    '#' +
    [r, g, b]
      .map(v =>
        Math.round(v / n)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}

// Preserve small accents such as laces and labels, even if a large
// background provides most of the high-frequency histogram bins.
export function spotPalette({width, height, data}, limit = 8) {
  const bins = new Map(),
    skip = Math.max(1, Math.floor(Math.sqrt((width * height) / 22000)));
  let count = 0;
  for (let y = 0; y < height; y += skip)
    for (let x = 0; x < width; x += skip) {
      const i = 4 * (y * width + x);
      if (data[i + 3] < 120) continue;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const id = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
      const v = bins.get(id) || {r: 0, g: 0, b: 0, n: 0};
      v.r += r;
      v.g += g;
      v.b += b;
      v.n++;
      bins.set(id, v);
      count++;
    }
  const choices = [];
  for (const v of bins.values()) {
    if (v.n < Math.max(1, count * 0.0018)) continue;
    const r = v.r / v.n,
      g = v.g / v.n,
      b = v.b / v.n;
    const a = 2 * r - g - b,
      c = root3 * (g - b),
      length = Math.sqrt(a * a + c * c) || 1;
    const high = Math.max(r, g, b);
    choices.push({
      r,
      g,
      b,
      x: a / length,
      z: c / length,
      lum: luma(r, g, b) / 255,
      sat: (high - Math.min(r, g, b)) / Math.max(40, high),
      score: Math.sqrt(v.n / count)
    });
  }
  const out = [];
  while (choices.length && out.length < limit) {
    choices.sort((a, b) => b.score - a.score);
    const v = choices.shift();
    if (v.score < 0.016) break;
    out.push('#' + [v.r, v.g, v.b].map(n => Math.round(n).toString(16).padStart(2, '0')).join(''));
    for (const c of choices) {
      const delta = Math.abs(c.lum - v.lum),
        diff = Math.abs(c.sat - v.sat);
      const hue = Math.sqrt(Math.max(0, 2 - 2 * (v.x * c.x + v.z * c.z))) * Math.min(v.sat, c.sat);
      if (delta + diff + hue < 0.35) c.score = 0;
      else c.score *= Math.min(1, hue * 1.6 + delta * 0.42 + diff * 0.9);
    }
  }
  return out;
}

export function recolorSurface(image, box, maxEdge = 4096, megapixels = 8.5) {
  const scale = Math.min(
    1,
    maxEdge / Math.max(box.w, box.h),
    Math.sqrt((megapixels * 1e6) / (box.w * box.h))
  );
  const node = document.createElement('canvas');
  node.width = Math.max(1, Math.round(box.w * scale));
  node.height = Math.max(1, Math.round(box.h * scale));
  const ctx = node.getContext('2d', {willReadFrequently: true});
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, box.x, box.y, box.w, box.h, 0, 0, node.width, node.height);
  return ctx;
}

// Keep the last look per decoded image. Key the product tile as well as
// the mappings: several product cutouts can share the same source bitmap.
const cache = new WeakMap();
export function mappedPhoto(image, box, recolor) {
  const key = JSON.stringify([box, recolor]);
  const last = cache.get(image);
  if (last?.key === key) return last.value;
  const ctx = recolorSurface(image, box);
  const {width: w, height: h} = ctx.canvas;
  const pixels = ctx.getImageData(0, 0, w, h);
  replaceColors(pixels.data, recolor);
  ctx.putImageData(pixels, 0, 0);
  const value = {image: ctx.canvas, src: {x: 0, y: 0, w, h}};
  cache.set(image, {key, value});
  return value;
}
