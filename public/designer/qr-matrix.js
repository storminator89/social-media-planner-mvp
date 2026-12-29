// QR Code Model 2, ISO/IEC 18004. Byte mode with error correction level M.
// Only the canonical, ASCII serialization of a web URL is encoded. The encoder
// makes no network requests and handles no customer data outside the editor.

// Per version: data codewords, number of Reed-Solomon blocks, parity words per block.
const sizes = [
  [16, 1, 10],
  [28, 1, 16],
  [44, 1, 26],
  [64, 2, 18],
  [86, 2, 24],
  [108, 4, 16],
  [124, 4, 18],
  [154, 4, 22],
  [182, 5, 22],
  [216, 5, 26],
  [254, 5, 30],
  [290, 8, 22]
];
function product(a, b) {
  let total = 0;
  while (b) {
    if (b & 1) total ^= a;
    a = a & 128 ? (a << 1) ^ 0x11d : a << 1;
    b >>>= 1;
  }
  return total;
}
function divisor(length) {
  let poly = [1],
    alpha = 1;
  for (let i = 0; i < length; i++) {
    const next = [...poly, 0];
    for (let j = 0; j < poly.length; j++) next[j + 1] ^= product(poly[j], alpha);
    alpha = product(alpha, 2);
    poly = next;
  }
  return poly;
}
function interleave(words, blockCount, parity) {
  const base = Math.floor(words.length / blockCount),
    small = blockCount - (words.length % blockCount);
  const poly = divisor(parity);
  const result = [];
  let cursor = 0;
  const blocks = [];
  for (let n = 0; n < blockCount; n++) {
    const data = words.slice(cursor, cursor + base + (n >= small ? 1 : 0));
    cursor += data.length;
    const check = new Uint8Array(data.length + parity);
    check.set(data);
    for (let i = 0; i < data.length; i++) {
      const v = check[i];
      if (v) for (let j = 0; j < poly.length; j++) check[i + j] ^= product(v, poly[j]);
    }
    blocks.push([data, check.subarray(data.length)]);
  }
  for (const part of [0, 1]) {
    const count = blocks.at(-1)[part].length;
    for (let i = 0; i < count; i++)
      for (const block of blocks) if (i < block[part].length) result.push(block[part][i]);
  }
  return result;
}
function encode(message) {
  const count = message.length;
  const version = sizes.findIndex(([capacity], i) => capacity >= count + (i < 9 ? 2 : 3)) + 1;
  if (!version || !count || /[^\x21-\x7e]/.test(message)) throw Error('QR-Link prüfen.');
  const [length, blocks, parity] = sizes[version - 1];
  const body = new Uint8Array(length);
  let cursor = 0;
  function put(n, bits) {
    for (let i = bits - 1; i >= 0; i--) {
      body[cursor >> 3] |= ((n >>> i) & 1) << (7 - (cursor % 8));
      cursor++;
    }
  }
  put(4, 4);
  put(count, version < 10 ? 8 : 16);
  for (let pos = 0; pos < count; pos++) put(message.charCodeAt(pos), 8);
  put(0, 4);
  let pad = 0xec;
  while (cursor < length * 8) {
    put(pad, 8);
    pad ^= 0xfd;
  }
  return {version, words: interleave(body, blocks, parity)};
}

function formatCells(version) {
  const size = version * 4 + 17;
  const cells = new Int8Array(size * size).fill(-1);
  const set = (x, y, v) => {
    if (x >= 0 && y >= 0 && x < size && y < size) cells[y * size + x] = Number(v);
  };
  function square(cx, cy, radius, ring) {
    for (let y = -radius; y <= radius; y++)
      for (let x = -radius; x <= radius; x++) {
        const radiusHere = Math.max(Math.abs(x), Math.abs(y));
        set(cx + x, cy + y, radiusHere < ring - 1 || radiusHere === ring);
      }
  }
  for (let i = 0; i < size; i++) {
    set(6, i, !(i % 2));
    set(i, 6, !(i % 2));
  }
  square(3, 3, 4, 3);
  square(size - 4, 3, 4, 3);
  square(3, size - 4, 4, 3);
  if (version > 1) {
    const centers = version < 7 ? [6, size - 7] : [6, (size - 1) / 2, size - 7];
    for (const x of centers)
      for (const y of centers) {
        if ((x === 6 && (y === 6 || y === size - 7)) || (y === 6 && x === size - 7)) continue;
        square(x, y, 2, 2);
      }
  }
  if (version >= 7) {
    // Version information is written twice, transposed.
    let rem = version << 12;
    for (let i = 17; i >= 12; i--) if (rem & (1 << i)) rem ^= 0x1f25 << (i - 12);
    const v = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3),
        b = Math.floor(i / 3),
        val = (v >> i) & 1;
      set(a, b, val);
      set(b, a, val);
    }
  }
  function format(mask) {
    let remainder = mask << 10; // M uses the two high information bits 00.
    for (let i = 14; i >= 10; i--) if (remainder & (1 << i)) remainder ^= 0x537 << (i - 10);
    const info = ((mask << 10) | remainder) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const bit = (info >> i) & 1;
      if (i < 8) set(8, i + (i >= 6 ? 1 : 0), bit);
      else set(i === 8 ? 7 : 14 - i, 8, bit);
      if (i < 8) set(size - 1 - i, 8, bit);
      else set(8, size + i - 15, bit);
    }
    set(8, size - 8, 1);
  }
  format(0);
  return {size, cells, format};
}
const masks = [
  (x, y) => (x + y) % 2,
  (x, y) => y % 2,
  x => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2
];
// Penalize long runs, uniform blocks, false finder patterns and uneven
// density. Each pass scores both axes without allocating a row per line.
function score(matrix, n) {
  let penalty = 0,
    dark = 0;
  for (let i = 0; i < n; i++) {
    for (const stride of [1, n]) {
      const first = stride === 1 ? i * n : i;
      let prev = -1,
        run = 0,
        recent = 0;
      for (let j = 0, k = first; j < n; j++, k += stride) {
        const b = matrix[k];
        run = b === prev ? run + 1 : 1;
        prev = b;
        if (run >= 5) penalty += run === 5 ? 3 : 1;
        recent = ((recent << 1) | b) & 0x7ff;
        if (j >= 10 && (recent === 0x5d0 || recent === 0x05d)) penalty += 40;
        if (stride === 1) {
          dark += b;
          if (i && j && matrix[k - 1] === b && matrix[k - n] === b && matrix[k - n - 1] === b) penalty += 3;
        }
      }
    }
  }
  return penalty + 10 * Math.floor(Math.abs((20 * dark) / (n * n) - 10));
}
export function qrMatrix(url) {
  const {version, words} = encode(url);
  const {size, cells, format} = formatCells(version);
  const path = [];
  for (let right = size - 1, up = true; right >= 1; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < size; i++) {
      const y = up ? size - 1 - i : i;
      for (let x = right; x > right - 2; x--) {
        const offset = y * size + x;
        if (cells[offset] === -1) path.push(offset);
      }
    }
  }
  if (path.length < words.length * 8 || path.length > words.length * 8 + 7) throw Error('QR-Raster prüfen.');
  let best,
    least = Infinity;
  for (const [mask, pattern] of masks.entries()) {
    format(mask);
    const bits = cells.slice();
    for (let i = 0; i < path.length; i++) {
      const k = path[i];
      const b = ((words[i >> 3] || 0) >> (7 - (i % 8))) & 1;
      bits[k] = b ^ Number(pattern(k % size, Math.floor(k / size)) === 0);
    }
    const penalty = score(bits, size);
    if (penalty < least) {
      best = {size, mask, bits, fixed: cells.map(bit => Number(bit !== -1))};
      least = penalty;
    }
  }
  return best;
}
