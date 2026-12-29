// Fill a small, painted blemish with its surroundings. Work up through a
// pyramid so colour propagates through a wide stroke without a large kernel.
// Boundary samples and the alpha channel of the user's image never change.
function solve(field, width, height) {
  const count = width * height,
    w = Math.ceil(width / 2),
    h = Math.ceil(height / 2);
  if (count > 16) {
    const child = new Uint8ClampedArray(4 * w * h);
    for (let y = 0; y < height; y += 2)
      for (let x = 0; x < width; x += 2) {
        let r = 0,
          g = 0,
          b = 0,
          n = 0;
        const i = 4 * ((y >> 1) * w + (x >> 1));
        for (let sy = y; sy < Math.min(y + 2, height); sy++)
          for (let sx = x; sx < Math.min(x + 2, width); sx++) {
            const k = 4 * (sy * width + sx);
            if (!field[k + 3]) continue;
            r += field[k];
            g += field[k + 1];
            b += field[k + 2];
            n++;
          }
        if (n) {
          child[i] = r / n;
          child[i + 1] = g / n;
          child[i + 2] = b / n;
          child[i + 3] = 255;
        }
      }
    solve(child, w, h);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = 4 * (y * width + x);
        if (field[i + 3]) continue;
        const k = 4 * ((y >> 1) * w + (x >> 1));
        field[i] = child[k];
        field[i + 1] = child[k + 1];
        field[i + 2] = child[k + 2];
      }
  } else {
    let n = 0,
      r = 0,
      g = 0,
      b = 0;
    for (let p = 0; p < field.length; p += 4)
      if (field[p + 3]) {
        n++;
        r += field[p];
        g += field[p + 1];
        b += field[p + 2];
      }
    if (!n) throw Error('Bitte etwas Umgebung um die Stelle freilassen.');
    for (let p = 0; p < field.length; p += 4)
      if (!field[p + 3]) {
        field[p] = r / n;
        field[p + 1] = g / n;
        field[p + 2] = b / n;
      }
  }
  // Alternating sweeps suppress a directional bias along a long brush stroke.
  for (let pass = 0; pass < (count > 500000 ? 4 : 8); pass++) {
    const forward = pass % 2 === 0;
    for (let pos = 0; pos < count; pos++) {
      const p = forward ? pos : count - pos - 1,
        i = 4 * p;
      if (field[i + 3]) continue;
      const left = p % width ? i - 4 : i,
        right = (p + 1) % width ? i + 4 : i,
        top = p >= width ? i - width * 4 : i,
        bottom = p + width < count ? i + width * 4 : i;
      for (let c = 0; c < 3; c++)
        field[i + c] = (field[left + c] + field[right + c] + field[top + c] + field[bottom + c]) / 4;
    }
  }
}
function grain(source, field, w, h) {
  // Sample a little of the existing high-frequency texture. Use adjacent
  // known blocks only. Never copy a marked pixel back into the repair.
  const block = 8,
    cols = Math.ceil(w / block),
    rows = Math.ceil(h / block),
    size = cols * rows;
  const near = new Int32Array(size).fill(-1),
    queue = new Int32Array(size);
  let tail = 0;
  for (let y = 0; y + block <= h; y += block)
    for (let x = 0; x + block <= w; x += block) {
      let clean = true;
      for (let dy = 0; dy < block && clean; dy++)
        for (let dx = 0; dx < block; dx++) {
          if (!field[4 * ((y + dy) * w + x + dx) + 3]) {
            clean = false;
            break;
          }
        }
      if (clean) {
        const i = (y / block) * cols + x / block;
        near[i] = i;
        queue[tail++] = i;
      }
    }
  if (!tail) return;
  function visit(p, parent) {
    if (p < 0 || p >= size || near[p] !== -1) return;
    near[p] = near[parent];
    queue[tail++] = p;
  }
  for (let i = 0; i < tail; i++) {
    const p = queue[i];
    if (p % cols) visit(p - 1, p);
    if (p % cols !== cols - 1) visit(p + 1, p);
    visit(p - cols, p);
    visit(p + cols, p);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = 4 * (y * w + x);
      if (field[p + 3] || !source[p + 3]) continue;
      const cell = near[(y >> 3) * cols + (x >> 3)];
      const sx = (cell % cols) * block + 1 + (x % 6),
        sy = Math.floor(cell / cols) * block + 1 + (y % 6);
      const from = 4 * (sy * w + sx);
      for (let c = 0; c < 3; c++) {
        const i = from + c;
        const detail =
          source[i] - (source[i - 4] + source[i + 4] + source[i - 4 * w] + source[i + 4 * w]) / 4;
        field[p + c] += Math.min(9, Math.max(-9, detail)) * 0.72;
      }
    }
}
export function heal(frame, mask) {
  const {width, height, data} = frame;
  const field = new Uint8ClampedArray(data);
  for (let i = 0; i < mask.length; i++) if (mask[i] || data[i * 4 + 3] < 35) field[i * 4 + 3] = 0;
  solve(field, width, height);
  grain(data, field, width, height);
  return field;
}
