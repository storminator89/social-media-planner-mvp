// Colour-based extraction, local to the current photo. Match the dominant
// border colour, or a colour selected by the user. Similar colours *inside*
// an object stay intact unless separately picked. Only visit a pixel once.
function distance(data, offset, rgb) {
  const r = data[offset] - rgb[0],
    g = data[offset + 1] - rgb[1],
    b = data[offset + 2] - rgb[2];
  return r * r + g * g + b * b;
}
function edgeColor({data, width: w, height: h}) {
  const colors = [];
  function sample(pixel) {
    const i = pixel * 4;
    if (data[i + 3] >= 240) colors.push([data[i], data[i + 1], data[i + 2]]);
  }
  for (let f = 0; f <= 24; f++) {
    const x = Math.round(((w - 1) * f) / 24),
      y = Math.round(((h - 1) * f) / 24);
    sample(x);
    sample(x + w * (h - 1));
    sample(y * w);
    sample(y * w + w - 1);
  }
  let best = 0,
    rgb = null;
  for (const color of colors) {
    let count = 0;
    const sum = [0, 0, 0];
    for (const c of colors) {
      if (distance(c, 0, color) > 36 * 36) continue;
      for (let j = 0; j < 3; j++) sum[j] += c[j];
      count++;
    }
    if (count > best) {
      best = count;
      rgb = sum.map(n => n / count);
    }
  }
  return best >= 10 ? rgb : null;
}

export function backgroundMask(image, tolerance, point) {
  const {width: w, height: h, data} = image;
  const count = w * h,
    mask = new Uint8ClampedArray(count).fill(255);
  const x = t => Math.max(0, Math.min(w - 1, Math.floor(t * w)));
  const y = t => Math.max(0, Math.min(h - 1, Math.floor(t * h)));
  const start = point ? y(point.y) * w + x(point.x) : 0;
  if (point && !data[start * 4 + 3]) return mask;
  const rgb = point ? data.subarray(start * 4, start * 4 + 3) : edgeColor(image);
  if (!rgb) return mask;
  const queue = new Uint32Array(count),
    seen = new Uint8Array(count);
  const threshold = tolerance * 1.65;
  const fade = 3 + threshold * 0.25;
  const low = threshold * threshold,
    high = (threshold + fade) ** 2;
  let next = 0,
    end = 0;
  function enqueue(p) {
    if (seen[p]) return;
    seen[p] = 1;
    const i = p * 4;
    if (!data[i + 3]) return;
    const d = distance(data, i, rgb);
    if (d >= high) return;
    mask[p] = d <= low ? 0 : ((Math.sqrt(d) - threshold) * 255) / fade;
    queue[end++] = p;
  }
  if (point) enqueue(start);
  else {
    for (let i = 0; i < w; i++) {
      enqueue(i);
      enqueue(count - w + i);
    }
    for (let i = 0; i < count; i += w) {
      enqueue(i);
      enqueue(i + w - 1);
    }
  }
  while (next < end) {
    const p = queue[next++];
    if (p % w) enqueue(p - 1);
    if ((p + 1) % w) enqueue(p + 1);
    if (p >= w) enqueue(p - w);
    if (p + w < count) enqueue(p + w);
  }
  return mask;
}

export function visibleBox({data, width, height}) {
  let x = width,
    y = height,
    r = -1,
    b = -1;
  for (let i = 3, p = 0; i < data.length; i += 4, p++) {
    if (data[i] < 8) continue;
    const col = p % width,
      row = (p - col) / width;
    x = Math.min(x, col);
    y = Math.min(y, row);
    r = Math.max(r, col);
    b = Math.max(b, row);
  }
  return r < 0 ? null : {x, y, w: r - x + 1, h: b - y + 1};
}
