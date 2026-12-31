import {validColor} from './style-catalog.js';

// OKLab lets a red and a blue ink share a lightness without turning
// highlights into shadows. Keep the conversions local for canvas workers
// and older engines that cannot parse CSS color-mix().
function lab(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const n = parseInt(hex.slice(i, i + 2), 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ];
}
function linear(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ];
}
const mix = (a, b, t) => a + (b - a) * t;
const clamp = x => Math.max(0, Math.min(1, x));
function byte(v) {
  const value = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(255 * clamp(value))
    .toString(16)
    .padStart(2, '0');
}
function hex(L, a, b) {
  // Map to sRGB along the chroma axis. Direct channel clipping would
  // flatten saturated blues and reds in small, adjacent highlights.
  let low = 0,
    high = 1;
  for (let i = 0; i < 9; i++) {
    const t = i ? (low + high) / 2 : 1;
    const rgb = linear(L, a * t, b * t);
    if (rgb.every(n => n >= 0 && n <= 1)) {
      if (!i) return '#' + rgb.map(byte).join('');
      low = t;
    } else high = t;
  }
  return (
    '#' +
    linear(L, a * low, b * low)
      .map(byte)
      .join('')
  );
}
function mapper(palette) {
  const inks = palette.map(lab);
  const [, , primary, secondary] = inks;
  const tones = inks.slice().sort((x, y) => x[0] - y[0]);
  const dark = tones[0],
    light = tones.at(-1);
  return source => {
    const [L, a, b] = lab(source);
    // Warm/cool membership is continuous across the hue circle. Feed
    // achromatic contours and highlights through paper/ink instead.
    const C = Math.hypot(a, b);
    const warm = clamp(0.5 + (0.82 * a + 0.57 * b) / Math.max(0.001, C * 1.2));
    const weight = clamp(C * 7);
    const target = i => mix(mix(dark[i], light[i], L), mix(secondary[i], primary[i], warm), weight);
    const level = mix(L, target(0), 0.26);
    return [level, target(1) * 1.05, target(2) * 1.05];
  };
}
// One source ink always has one result, irrespective of layer order.
// Separate near-identical inks that round to the same 8-bit RGB so they
// remain independently editable with the existing color pickers.
export function vectorInks(source, palette) {
  if (palette.length !== 5 || !palette.every(validColor) || !source.every(validColor))
    throw Error('Ungültige Motivfarben.');
  const colors = source.map(c => c.toLowerCase());
  const map = mapper(palette),
    used = new Set(),
    values = new Map();
  for (const color of [...new Set(colors)].sort()) {
    const [L, a, b] = map(color);
    let next = hex(L, a, b);
    for (let i = 1; used.has(next) && i <= 512; i++) {
      const by = ((i % 2 ? 1 : -1) * Math.ceil(i / 2)) / 256;
      next = hex(clamp(L + by), a, b);
    }
    values.set(color, next);
    used.add(next);
  }
  return colors.map(c => values.get(c));
}
export function tintable(items) {
  return (
    items.length > 1 &&
    items.every(
      l =>
        l.type === 'shape' &&
        l.shape === 'vector' &&
        !l.locked &&
        !l.hidden &&
        l.opacity > 0 &&
        !l.gradient &&
        !l.photoFill &&
        validColor(l.color)
    )
  );
}
