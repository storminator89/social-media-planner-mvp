import {designFonts, designLimits, designWeights} from '../workflows/design-model.mjs';
import {clamp} from './layers.js';

export const inlineStyles = ['bold', 'italic', 'underline', 'strike', 'color', 'highlight'];
const baseStyle = (layer, key) => (key === 'highlight' ? null : layer[key]);
export const atStyle = (layer, index, key) =>
  layer.marks.find(m => m.from <= index && index < m.to)?.style[key] ?? baseStyle(layer, key);

export function textRuns(layer, from = 0, to = layer.text.length) {
  const stops = [from, ...layer.marks.flatMap(m => [m.from, m.to]).filter(i => from < i && i < to), to];
  const runs = [];
  for (let i = 1; i < stops.length; i++) {
    const start = stops[i - 1],
      end = stops[i];
    if (start === end) continue;
    const mark = layer.marks.find(m => m.from <= start && m.to > start);
    runs.push({text: layer.text.slice(start, end), from: start, to: end, style: mark?.style ?? {}});
  }
  return runs;
}
function appendMark(marks, from, to, style) {
  if (from >= to || !Object.keys(style).length) return;
  const prev = marks.at(-1);
  if (prev && prev.to === from && inlineStyles.every(k => prev.style[k] === style[k])) prev.to = to;
  else marks.push({from, to, style});
}
function applyMarks(layer, marks) {
  if (marks.length > 100)
    throw Error('Zu viele Formatwechsel in diesem Textfeld. Bitte ein neues Textfeld anlegen.');
  layer.marks = marks;
}
export function formatRange(layer, key, value, from = 0, to = layer.text.length) {
  if (!inlineStyles.includes(key)) return;
  const next = [];
  const whole = from === to || (from === 0 && to === layer.text.length);
  if (whole && key !== 'highlight') {
    for (const run of layer.marks) {
      const style = {...run.style};
      delete style[key];
      appendMark(next, run.from, run.to, style);
    }
    layer[key] = value;
    if (key === 'bold') delete layer.weight;
  } else {
    if (whole) {
      from = 0;
      to = layer.text.length;
    }
    for (const run of textRuns(layer)) {
      if (run.to <= from || run.from >= to) {
        appendMark(next, run.from, run.to, run.style);
        continue;
      }
      appendMark(next, run.from, from, run.style);
      const style = {...run.style};
      if (value === baseStyle(layer, key)) delete style[key];
      else style[key] = value;
      appendMark(next, Math.max(run.from, from), Math.min(run.to, to), style);
      appendMark(next, to, run.to, run.style);
    }
  }
  applyMarks(layer, next);
}

export function changeText(layer, raw) {
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .slice(0, designLimits.text)
    .toWellFormed();
  const old = layer.text;
  if (text === old) return;
  let start = 0,
    tail = 0;
  while (start < old.length && old[start] === text[start]) start++;
  while (tail < Math.min(old.length, text.length) - start && old.at(-tail - 1) === text.at(-tail - 1)) tail++;
  const next = [];
  for (const mark of layer.marks) appendMark(next, mark.from, Math.min(start, mark.to), mark.style);
  const position = start && start === old.length - tail ? start - 1 : start;
  const inherited = layer.marks.find(m => m.from <= position && position < m.to);
  if (inherited) appendMark(next, start, text.length - tail, inherited.style);
  const diff = text.length - old.length;
  for (const mark of layer.marks)
    appendMark(next, Math.max(text.length - tail, mark.from + diff), mark.to + diff, mark.style);
  applyMarks(layer, next);
  layer.text = text;
}

export function fontWeight(layer, style = {}) {
  const bold = layer.font === 'sans' ? 800 : 700;
  const limits = designWeights[layer.font];
  if (!limits) return (style.bold ?? layer.bold) ? bold : 400;
  const weight = layer.weight ?? (layer.bold ? bold : 400);
  const actual = style.bold === undefined ? weight : style.bold ? Math.max(weight, bold) : Math.min(weight, 400);
  return clamp(actual, limits[0], limits[1]);
}
export function fontStyle(layer, size = layer.size, style = {}) {
  const italic = style.italic ?? layer.italic;
  const weight = fontWeight(layer, style);
  return `${italic ? 'italic ' : ''}${weight} ${size}px "${designFonts[layer.font]}", sans-serif`;
}
function configure(ctx, layer, size, style) {
  ctx.font = fontStyle(layer, size, style);
  if ('letterSpacing' in ctx) ctx.letterSpacing = layer.tracking * size + 'px';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if ('fontKerning' in ctx) ctx.fontKerning = 'normal';
}

function wrap(ctx, layer, size) {
  const {w, h, text} = layer,
    lh = size * layer.leading;
  if (!text) return {lines: [], height: 0, size, lh, overflow: false};
  const measure = (from, to) => {
    const runs = textRuns(layer, from, to);
    let width = 0;
    for (const run of runs) {
      configure(ctx, layer, size, run.style);
      run.width = ctx.measureText(run.text).width;
      width += run.width;
    }
    return {runs, width};
  };
  const lines = [];
  let overflow = false;
  function line(from, to) {
    const row = measure(from, to);
    lines.push(row);
    if (row.width > w + 0.25 || size + (lines.length - 1) * lh > h + 0.25) overflow = true;
  }
  let offset = 0;
  for (const paragraph of text.split('\n')) {
    let start = offset,
      end = offset;
    if (/-(price|old|base)$/.test(layer.id) || ['brand', 'week', 'address'].includes(layer.id)) {
      line(start, start + paragraph.length);
      offset += paragraph.length + 1;
      if (overflow) break;
      continue;
    }
    for (const match of paragraph.matchAll(/\S+|\s+/gu)) {
      if (!match[0].trim()) continue;
      const word = offset + match.index;
      const stop = word + match[0].length;
      if (measure(start, stop).width > w + 0.25) {
        if (end > start) {
          line(start, end);
          start = word;
        }
        if (overflow) break;
        if (measure(start, stop).width > w + 0.25) {
          // A heading, a price and a product name must not break in the
          // middle of a word. Reserve emergency wrapping for long URLs.
          if (match[0].length <= 30) {
            overflow = true;
            break;
          }
          let cursor = start;
          for (const glyph of text.slice(start, stop)) {
            const cut = cursor + glyph.length;
            if (cursor > start && measure(start, cut).width > w + 0.25) {
              line(start, cursor);
              start = cursor;
              if (overflow) break;
            }
            cursor = cut;
          }
        }
      }
      end = stop;
      if (overflow) break;
    }
    if (!overflow) line(start, end);
    offset += paragraph.length + 1;
    if (overflow) break;
  }
  return {lines, height: lines.length ? size + (lines.length - 1) * lh : 0, size, lh, overflow};
}

// Preview, direct text editing, thumbnails and export share the same fit.
// Font size is an upper bound: a longer product name can wrap, then shrink.
const cache = new WeakMap();
const loaded = new Set();
export function clearTextMeasurements(key) {
  loaded.add(key);
}
export function layoutText(ctx, layer) {
  const key = JSON.stringify([
    layer.text,
    layer.font,
    loaded.has(layer.font),
    layer.size,
    layer.w,
    layer.h,
    layer.leading,
    layer.tracking,
    layer.weight,
    layer.bold,
    layer.italic,
    layer.marks
  ]);
  const prev = cache.get(layer);
  if (prev?.key === key) return prev.layout;
  ctx.save();
  let layout = wrap(ctx, layer, layer.size);
  if (layout.overflow) {
    let lo = 0.25,
      hi = layer.size;
    layout = wrap(ctx, layer, lo);
    for (let i = 0; i < 13 && hi - lo > 0.03; i++) {
      const n = (lo + hi) * 0.5,
        result = wrap(ctx, layer, n);
      if (result.overflow) hi = n;
      else {
        lo = n;
        layout = result;
      }
    }
  }
  configure(ctx, layer, layout.size, {});
  const metrics = ctx.measureText('HjgÄ');
  const ascent = metrics.fontBoundingBoxAscent || layout.size * 0.85;
  const descent = metrics.fontBoundingBoxDescent || layout.size * 0.23;
  layout.baseline = (ascent - descent) / 2;
  ctx.restore();
  cache.set(layer, {key, layout});
  return layout;
}

const startX = (layer, width) =>
  layer.align === 'center' ? (layer.w - width) / 2 : layer.align === 'right' ? layer.w - width : 0;
export function drawText(ctx, layer) {
  const {lines, height, size, lh, baseline} = layoutText(ctx, layer);
  const start = (layer.h - height) / 2 + size / 2;
  const stroke = Math.max(size * 0.048, 0.5);
  for (const [i, row] of lines.entries()) {
    if (!row.runs.length) continue;
    let x = startX(layer, row.width);
    const mid = start + i * lh,
      y = mid + baseline;
    if (layer.effect === 'highlight') {
      ctx.fillStyle = layer.accent;
      ctx.beginPath();
      ctx.roundRect(x - 0.1 * size, mid - lh * 0.5, row.width + size * 0.2, lh, 0.07 * size);
      ctx.fill();
    }
    for (const run of row.runs) {
      const style = run.style;
      ctx.save();
      configure(ctx, layer, size, style);
      if (style.highlight) {
        ctx.fillStyle = style.highlight;
        ctx.fillRect(x, mid - lh * 0.5, run.width, lh);
      }
      if (layer.effect === 'shadow' || layer.effect === 'neon') {
        ctx.shadowColor = layer.accent;
        ctx.shadowBlur = clamp(
          size * (layer.effect === 'neon' ? 0.18 : 0.08) * Math.abs(ctx.getTransform().a || 1),
          0.01,
          160
        );
        if (layer.effect === 'shadow') {
          ctx.shadowOffsetX = ctx.shadowOffsetY = stroke * Math.abs(ctx.getTransform().a);
        }
      } else if (layer.effect === 'echo') {
        ctx.fillStyle = layer.accent;
        ctx.fillText(run.text, x + stroke * 1.6, y + stroke * 1.6);
      } else if (layer.effect === 'outline') {
        ctx.strokeStyle = layer.accent;
        ctx.lineWidth = stroke * 2;
        ctx.lineJoin = 'round';
        ctx.strokeText(run.text, x, y);
      }
      ctx.fillStyle = style.color ?? layer.color;
      ctx.fillText(run.text, x, y);
      if (style.underline ?? layer.underline) ctx.fillRect(x, y + size * 0.09, run.width, stroke);
      if (style.strike ?? layer.strike) ctx.fillRect(x, y - size * 0.29, run.width, stroke);
      ctx.restore();
      x += run.width;
    }
  }
}
