// Local palette reduction. Quantize once into a five-bit histogram,
// then split by weighted variance and refine against the original colors.
const distance = (a, b) => 3 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 2 * (a[2] - b[2]) ** 2;
const colorAt = (bytes, i) => [bytes[i], bytes[i + 1], bytes[i + 2]];
const hex = rgb =>
  '#' +
  rgb
    .map(v =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0')
    )
    .join('');
const sample = (r, g, b) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
export function edgeColor({data, width, height}) {
  checkSize(width, height, data);
  const histogram = new Map();
  let total = 0,
    best = {count: 0};
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (y !== 0 && x !== 0 && y !== height - 1 && x !== width - 1) continue;
      const i = 4 * (y * width + x);
      total++;
      if (data[i + 3] < 128) continue;
      const c = colorAt(data, i),
        id = sample(...c);
      if (!histogram.has(id)) histogram.set(id, {color: hex(c), count: 0});
      const entry = histogram.get(id);
      if (++entry.count > best.count) best = entry;
    }
  return {color: best.color || '#ffffff', uniform: best.count > total * 0.68};
}

function bucket(pixels) {
  const rgb = [0, 0, 0],
    v = [0, 0, 0];
  let total = 0;
  for (const {color, count} of pixels) {
    total += count;
    for (let i = 0; i < 3; i++) {
      rgb[i] += color[i] * count;
      v[i] += color[i] * color[i] * count;
    }
  }
  const center = rgb.map(x => x / total);
  const weights = v.map((x, i) => (x - rgb[i] * center[i]) * [3, 4, 2][i]);
  const quality = pixels.length <= 1 ? 0 : Math.max(...weights);
  return {pixels, center, quality, axis: weights.indexOf(quality), total};
}
function clusters(pixels, goal) {
  let boxes = [bucket(pixels)];
  while (boxes.length < goal) {
    boxes.sort((a, b) => b.quality - a.quality);
    const {pixels: all, quality, axis, total} = boxes[0];
    if (quality < 1) break;
    all.sort((a, b) => a.color[axis] - b.color[axis]);
    let count = 0,
      i = 0;
    while (i < all.length - 1 && count < total * 0.5) count += all[i++].count;
    boxes.splice(0, 1, bucket(all.slice(0, i)), bucket(all.slice(i)));
  }
  for (let pass = 0; pass < 6; pass++) {
    const sets = boxes.map(() => []);
    for (const p of pixels) {
      let best = Infinity,
        index = 0;
      for (let i = 0; i < boxes.length; i++) {
        const d = distance(boxes[i].center, p.color);
        if (d < best) {
          best = d;
          index = i;
        }
      }
      sets[index].push(p);
    }
    boxes = sets.filter(group => group.length).map(bucket);
  }
  // Larger color areas sit behind smaller details.
  boxes.sort((a, b) => b.total - a.total);
  const ranked = [];
  for (const a of boxes) {
    const close = ranked.find(b => distance(a.center, b.center) < 9 * 9 * 9);
    if (close) close.pixels.push(...a.pixels);
    else ranked.push(a);
  }
  return ranked;
}

function classify(data, size, valid, goal) {
  const histogram = new Map(),
    lookup = new Uint16Array(size);
  for (let i = 0, j = 0; i < size; i++, j += 4) {
    if (!valid[i]) continue;
    const code = sample(data[j], data[j + 1], data[j + 2]);
    lookup[i] = code;
    let p = histogram.get(code);
    if (!p) {
      p = {code, count: 0, color: [0, 0, 0]};
      histogram.set(code, p);
    }
    p.count++;
    p.color[0] += data[j];
    p.color[1] += data[j + 1];
    p.color[2] += data[j + 2];
  }
  const pixels = [...histogram.values()];
  if (!pixels.length) return [];
  for (const p of pixels) p.color = p.color.map(v => v / p.count);
  const colors = clusters(pixels, goal);
  const ids = new Uint8Array(32768);
  colors.forEach(({pixels}, i) => {
    for (const p of pixels) ids[p.code] = i + 1;
  });
  for (let i = 0; i < size; i++) if (valid[i]) valid[i] = ids[lookup[i]];
  return colors.map(b => hex(b.center));
}
function reduceNoise(points, width, height, iterations) {
  const freq = new Uint8Array(9);
  for (let step = 0; step < iterations; step++) {
    const current = points.slice();
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const n = y * width + x,
          v = current[n];
        if (
          current[n - 1] === v &&
          current[n + 1] === v &&
          current[n - width] === v &&
          current[n + width] === v
        )
          continue;
        freq.fill(0);
        for (const j of [n - width, n, n + width]) {
          freq[current[j - 1]]++;
          freq[current[j]]++;
          freq[current[j + 1]]++;
        }
        let choice = v;
        for (let i = 0; i < freq.length; i++) if (freq[i] > freq[choice]) choice = i;
        if (freq[choice] >= 5 && freq[v] <= 3) points[n] = choice;
      }
  }
}
function checkSize(width, height, data) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 640 ||
    height > 640 ||
    data?.length !== 4 * width * height
  )
    throw Error('Das Motiv ist zu groß.');
}
export function traceColors(
  frame,
  {
    mode = 'color',
    colors = 4,
    threshold = 128,
    invert = false,
    background = null,
    tolerance = 25,
    detail = 60
  } = {}
) {
  const {width, height, data} = frame;
  const size = width * height;
  checkSize(width, height, data);
  const points = new Uint8Array(size);
  const remove = /^#[\da-f]{6}$/i.test(background)
    ? [1, 3, 5].map(i => parseInt(background.slice(i, i + 2), 16))
    : null;
  const limit = (3 * tolerance) ** 2;
  for (let i = 0, j = 0; i < size; i++, j += 4) {
    if (data[j + 3] < 100) continue;
    if (remove && distance(colorAt(data, j), remove) <= limit) continue;
    const value = (54 * data[j] + 183 * data[j + 1] + 19 * data[j + 2]) / 256;
    if (mode === 'ink' && value >= threshold !== invert) continue;
    points[i] = 1;
  }
  const palette =
    mode === 'color'
      ? classify(data, size, points, Math.max(2, Math.min(8, Math.round(colors))))
      : ['#211e36'];
  reduceNoise(points, width, height, detail > 87 ? 0 : detail > 60 ? 1 : detail > 30 ? 2 : 4);
  return {points, palette, width, height};
}
