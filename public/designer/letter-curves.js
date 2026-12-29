import {travelTable, atDistance} from './travel.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const flat = (code, kind, n = 7) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    out.push(Math.round(600 + 8800 * t), Math.round(5000 + code(t) * 2420 * kind));
  }
  return out;
};
const arch = t => 1 - 2 * Math.sin(Math.PI * t);
const ring = (start, step) =>
  Array.from({length: 16}, (_, i) => {
    const a = start + step * i;
    return [Math.round(5000 + 3950 * Math.cos(a)), Math.round(5000 + 3950 * Math.sin(a))];
  }).flat();

export const letteringPresets = Object.freeze({
  rise: {
    name: 'Aufwind',
    height: 0.29,
    points: [650, 7300, 3800, 5800, 6500, 5330, 9360, 2600],
    d: 'M2 18 C10 14 15 18 22 5'
  },
  swell: {
    name: 'Welle',
    height: 0.34,
    points: flat(t => -Math.sin(t * 2 * Math.PI), 0.82, 9),
    d: 'M2 12 C10 -5 14 29 22 12'
  },
  arch: {name: 'Bogen', height: 0.44, points: flat(arch, 1), d: 'M2 18 Q12 -6 22 18'},
  smile: {name: 'Mulde', height: 0.44, points: flat(arch, -1), d: 'M2 6 Q12 30 22 6'},
  hill: {
    name: 'Hügel',
    height: 0.31,
    points: flat(t => Math.cos(3 * Math.PI * t), 0.75, 11),
    d: 'M2 17 C6 17 6 6 10 6 S14 17 17 17 S20 6 22 6'
  },
  angle: {
    name: 'Dach',
    height: 0.36,
    points: [630, 7210, 5000, 2790, 9370, 7210],
    smooth: false,
    d: 'M2 18 L12 6 22 18'
  },
  ring: {
    name: 'Kreis',
    height: 1,
    points: ring(Math.PI / 2, Math.PI / 8),
    closed: true,
    d: 'M12 2 a10 10 0 1 1 0 20 a10 10 0 1 1 0-20'
  },
  oval: {
    name: 'Oval',
    height: 0.62,
    points: ring(Math.PI / 2, Math.PI / 8),
    closed: true,
    d: 'M2 12 a10 6.5 0 1 0 20 0 a10 6.5 0 1 0 -20 0'
  },
  loop: {
    name: 'Schleife',
    height: 0.82,
    points: [
      500, 7230, 2500, 6950, 5800, 5000, 6500, 2510, 4800, 1690, 3520, 3590, 4750, 6490, 7550, 7580, 9500,
      7280
    ],
    d: 'M2 18C24 16 17 0 11 5S10 21 22 18'
  }
});
export function presetLetters(name) {
  const recipe = letteringPresets[name];
  if (!Object.hasOwn(letteringPresets, name)) return;
  return {
    points: recipe.points.slice(),
    smooth: recipe.smooth !== false,
    trip: recipe.closed ? 'loop' : 'once',
    upright: false,
    distributed: true,
    reverse: false,
    offset: 0
  };
}

export function matchingLetters(path) {
  if (!path) return '';
  return (
    Object.keys(letteringPresets).find(id => {
      const preset = letteringPresets[id];
      return (
        !!preset.closed === (path.trip === 'loop') &&
        path.points.length === preset.points.length &&
        preset.points.every((n, i) => n === path.points[i])
      );
    }) || ''
  );
}
export function fitCurve(item, shape, page) {
  const ratio = letteringPresets[shape]?.height;
  if (!ratio) return item;
  const h = Math.round(clamp(item.w * ratio, 1, Math.min(page.height, 8192)) * 100) / 100;
  const cy = item.y + item.h / 2;
  const y = clamp(Math.round((cy - h / 2) * 100) / 100, 0, page.height - h);
  return {...item, y, h, letterPath: presetLetters(shape)};
}
export function letterPlan(layer, glyphs) {
  const path = layer.letterPath;
  const table = travelTable(path, {width: layer.w, height: layer.h});
  if (!table || !glyphs.length) return {glyphs: [], size: layer.size, length: table?.length || 0};
  const {length} = table;
  const cycle = path.trip === 'loop';
  const total = glyphs.reduce((sum, g) => sum + g.advance, 0);
  const maxEm = glyphs.reduce((h, g) => Math.max(h, g.style.scale ?? 1), 1);
  const maxHeight = cycle ? Math.min(layer.w, layer.h) * 0.18 : layer.h * 0.51;
  const limit = Math.min(layer.size, maxHeight / maxEm);
  const position = s => {
    let t = s / length;
    if (path.reverse) t = 1 - t;
    return atDistance(table, cycle ? ((t % 1) + 1) % 1 : t);
  };
  const gaps = new Float64Array(glyphs.length);
  const spaces = cycle ? glyphs.length : glyphs.length - 1;
  function place() {
    const required = total + gaps.reduce((sum, n) => sum + n, 0);
    const size = Math.max(0.001, Math.min(limit, length / (required + (cycle ? 0.2 : 0.04))));
    const extra = Math.max(0, length - required * size);
    const distribute = path.distributed && spaces > 0;
    const gap = distribute ? extra / spaces : 0;
    const shift = path.offset / 1000;
    const start = cycle ? shift * length + (gaps.at(-1) * size + gap) * 0.5 : distribute ? 0 : extra * shift;
    let cursor = start;
    const parts = glyphs.map((g, i) => {
      const width = g.advance * size;
      const mid = cursor + width / 2;
      cursor += width + gap + gaps[i] * size;
      const {x, y} = position(mid);
      const delta = Math.min(length * 0.016, Math.max(0.05, width * 0.42));
      const a = position(mid - delta),
        b = position(mid + delta);
      const angle = path.upright ? 0 : Math.atan2(b.y - a.y, b.x - a.x);
      return {...g, width, x, y, angle, along: (mid - start) / length};
    });
    return {size, glyphs: parts, length};
  }
  // Extra space on the inside of a turn depends on how far adjacent
  // letters rotate. A second pass stabilises the new positions, including
  // the seam of a closed curve. There is no pairwise search per frame.
  let plan = place();
  for (let pass = 0; pass < 2 && glyphs.length > 1; pass++) {
    let changed = false;
    for (let i = 0; i < spaces; i++) {
      const a = plan.glyphs[i],
        b = plan.glyphs[(i + 1) % glyphs.length];
      if (!a.text?.trim() || !b.text?.trim()) continue;
      const turn = Math.abs(Math.sin((a.angle - b.angle) / 2));
      const scale = Math.max(a.style.scale ?? 1, b.style.scale ?? 1);
      const clear = path.upright
        ? Math.min(0.6, (Math.abs(a.y - b.y) / plan.size) * 0.6)
        : Math.min(0.55, turn * 0.84);
      const amount = clear * scale;
      if (amount > gaps[i] + 0.002) {
        gaps[i] = amount;
        changed = true;
      }
    }
    if (!changed) break;
    plan = place();
  }
  return plan;
}
