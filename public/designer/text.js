import {letterPlan} from './letter-curves.js';
import {gradientPaint} from './gradients.js';
import {designFonts, designLimits, designWeights} from '../workflows/design-model.mjs';
import {clamp, round, radians} from './layers.js';

export const inlineStyles = [
  'bold',
  'italic',
  'underline',
  'strike',
  'color',
  'highlight',
  'font',
  'scale',
  'script'
];
const markOnly = {highlight: null, scale: 1, script: null};
const baseStyle = (layer, key) => (Object.hasOwn(markOnly, key) ? markOnly[key] : layer[key]);
export const partial = (layer, range) =>
  !!range && range.to > range.from && (range.from > 0 || range.to < layer.text.length);
export const typefaces = layer => [
  layer.font,
  ...layer.marks.flatMap(m => (m.style.font ? [m.style.font] : []))
];
export const glyphSize = (size, style) => size * (style.scale ?? 1) * (style.script ? 0.62 : 1);
export const glyphOffset = (size, style) =>
  (style.script === 'super' ? -0.38 : style.script === 'sub' ? 0.19 : 0) * (style.scale ?? 1) * size;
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
  if (whole && !Object.hasOwn(markOnly, key)) {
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
      if (value === baseStyle(layer, key) || value == null) delete style[key];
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
  const font = style.font ?? layer.font;
  const bold = font === 'sans' ? 800 : 700;
  const limits = designWeights[font];
  if (!limits) return (style.bold ?? layer.bold) ? bold : 400;
  const weight = layer.weight ?? (layer.bold ? bold : 400);
  const actual =
    style.bold === undefined ? weight : style.bold ? Math.max(weight, bold) : Math.min(weight, 400);
  return clamp(actual, limits[0], limits[1]);
}
export function fontStyle(layer, size = layer.size, style = {}) {
  const italic = style.italic ?? layer.italic;
  const weight = fontWeight(layer, style);
  return `${italic ? 'italic ' : ''}${weight} ${glyphSize(size, style)}px "${designFonts[style.font ?? layer.font]}", sans-serif`;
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
    tallest = size * Math.max(1, ...layer.marks.map(m => m.style.scale ?? 1)),
    lh = tallest * layer.leading;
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
    if (row.width > w + 0.25 || tallest + (lines.length - 1) * lh > h + 0.25) overflow = true;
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
  const sweep = (Math.abs(layer.bend || 0) * Math.PI) / 180;
  let height = lines.length ? tallest + (lines.length - 1) * lh : 0;
  if (sweep) {
    for (const row of lines) {
      row.radius = row.width / sweep;
      row.rise = row.radius * (1 - Math.cos(sweep / 2));
      const span = (2 * row.radius + tallest) * Math.sin(sweep / 2);
      height += row.rise;
      if (span > w + 0.25 || height > h + 0.25) overflow = true;
    }
  }
  return {lines, height, size, tallest, lh, overflow};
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
    typefaces(layer).map(f => loaded.has(f)),
    layer.size,
    layer.w,
    layer.h,
    layer.leading,
    layer.tracking,
    layer.weight,
    layer.bold,
    layer.italic,
    layer.marks,
    layer.bend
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
  const largest = layer.marks.reduce(
    (prev, mark) => (glyphSize(1, mark.style) > glyphSize(1, prev) ? mark.style : prev),
    {}
  );
  configure(ctx, layer, layout.size, largest);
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
export const textTop = (layer, height) =>
  (layer.h - height) * (layer.valign === 'top' ? 0 : layer.valign === 'bottom' ? 1 : 0.5);

// Free text boxes expand while typing. Template boxes keep their fixed
// size. Store the resulting geometry with the edit for exact undo/export.
export function textSizing(ctx) {
  const previous = new WeakMap();
  return (doc, index) => {
    for (const page of index == null ? doc.pages : [doc.pages[index]]) {
      for (const item of page?.layers || []) {
        if (item.type !== 'text' || item.letterPath || !item.autoHeight || item.locked || item.hidden)
          continue;
        const key = JSON.stringify([
          item.w,
          item.size,
          item.bold,
          item.italic,
          item.font,
          item.leading,
          item.tracking,
          item.bend,
          item.weight,
          item.text,
          item.marks,
          doc.size.height
        ]);
        if (previous.get(item) === key) continue;
        previous.set(item, key);
        const {height, size} = layoutText(ctx, {...item, h: doc.size.height});
        const desired = round(clamp((height || size) + size * 0.14, 1, doc.size.height));
        if (desired === item.h) continue;
        // Keep the chosen alignment edge fixed even for rotated headings.
        const shift =
          (desired - item.h) * (item.valign === 'top' ? 0.5 : item.valign === 'bottom' ? -0.5 : 0);
        const angle = radians(item.angle);
        let y = item.y + (item.h - desired) / 2 + shift * Math.cos(angle);
        if (item.y >= 0 && item.y + item.h <= doc.size.height && !item.angle)
          y = clamp(y, 0, doc.size.height - desired);
        item.x = round(clamp(item.x - shift * Math.sin(angle), -16384, 16384));
        item.y = round(clamp(y, -16384, 16384));
        item.h = desired;
      }
    }
  };
}

function lettering(ctx, layer, layout, run, x, mid, fill) {
  const {size, baseline, lh} = layout;
  const {text, style, width} = run;
  const em = glyphSize(size, style);
  const y = mid + baseline + glyphOffset(size, style);
  const stroke = Math.max(em * 0.048, 0.5);
  const amount = (layer.strength ?? 1) * stroke;
  ctx.save();
  configure(ctx, layer, size, style);
  if (style.highlight || ((layer.bend || layer.letterPath) && layer.effect === 'highlight')) {
    ctx.fillStyle = style.highlight || layer.accent;
    ctx.fillRect(x, mid - lh * 0.5, width, lh);
  }
  if (layer.effect === 'shadow' || layer.effect === 'neon') {
    const {a, b} = ctx.getTransform();
    const scale = Math.hypot(a, b);
    ctx.shadowColor = layer.accent;
    ctx.shadowBlur = clamp(amount * (layer.effect === 'neon' ? 3.75 : 1.67) * scale, 0, 160);
    if (layer.effect === 'shadow') ctx.shadowOffsetX = ctx.shadowOffsetY = amount * scale;
  } else if (layer.effect === 'echo' || layer.effect === 'split') {
    ctx.fillStyle = layer.accent;
    ctx.fillText(text, x + amount * 1.6, y + (layer.effect === 'split' ? 0 : amount * 1.6));
    if (layer.effect === 'split') {
      ctx.fillStyle = '#12dfe3';
      ctx.fillText(text, x - amount * 1.6, y);
    }
  } else if (layer.effect === 'outline' || layer.effect === 'hollow') {
    const hollow = layer.effect === 'hollow';
    ctx.strokeStyle = hollow ? (style.color ?? layer.color) : layer.accent;
    ctx.lineWidth = Math.max(0.01, amount * (hollow ? 0.7 : 2));
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = layer.photoFill ? fill : (style.color ?? fill);
  if (layer.effect !== 'hollow') ctx.fillText(text, x, y);
  if (style.underline ?? layer.underline) ctx.fillRect(x, y + em * 0.09, width, stroke);
  // Use the original character offsets across rich text, arcs and curved labels.
  const length =
    layer.strikeProgress === undefined
      ? (style.strike ?? layer.strike)
        ? 1
        : 0
      : clamp((layer.strikeProgress * layer.text.length - run.from) / Math.max(1, text.length), 0, 1);
  if (length > 0) ctx.fillRect(x, y - em * 0.29, width * length, stroke);
  ctx.restore();
}

// Keep emoji and accents together and distribute each run by its measured
// advances. Bending never changes the string, marks or text box.
const segments = new Intl.Segmenter('de', {granularity: 'grapheme'});
function arc(ctx, layer, layout, row, mid, fill, textEnd, texture) {
  const direction = Math.sign(layer.bend);
  const width = 2 * row.radius * Math.sin(row.width / (2 * row.radius));
  const cx = startX(layer, width) + width / 2;
  const cy = mid - (direction * row.rise) / 2;
  let advance = -row.width / 2;
  for (const run of row.runs) {
    configure(ctx, layer, layout.size, run.style);
    const glyphs = Array.from(segments.segment(run.text), ({segment: text}) => ({
      text,
      style: run.style,
      width: ctx.measureText(text).width
    }));
    const ratio = run.width / (glyphs.reduce((sum, g) => sum + g.width, 0) || 1);
    let pos = run.from;
    for (const glyph of glyphs) {
      glyph.from = pos;
      pos += glyph.text.length;
      if (pos > textEnd) return;
      const distance = glyph.width * ratio;
      const angle = (advance + distance / 2) / row.radius;
      ctx.save();
      ctx.translate(cx + Math.sin(angle) * row.radius, cy + direction * row.radius * (1 - Math.cos(angle)));
      ctx.rotate(angle * direction);
      let glyphFill = texture ? texture() : fill;
      if (layer.effect === 'gradient') {
        // Each glyph is drawn in its own coordinate system. Offset the
        // gradient by the unrolled advance so it spans the whole word.
        const left = -glyph.width / 2 - advance - row.width / 2;
        if (layer.gradient)
          glyphFill = gradientPaint(
            ctx,
            layer.gradient,
            layer.w,
            layer.h,
            left - startX(layer, row.width),
            -mid
          );
        else {
          glyphFill = ctx.createLinearGradient(left, 0, left + row.width, 0);
          glyphFill.addColorStop(0, layer.color);
          glyphFill.addColorStop(1, layer.accent);
        }
      }
      lettering(ctx, layer, layout, glyph, -glyph.width / 2, 0, glyphFill);
      ctx.restore();
      advance += distance;
    }
  }
}

const curved = new WeakMap();
export function pathLayout(ctx, layer) {
  const key = JSON.stringify([
    layer.text,
    layer.font,
    typefaces(layer).map(f => loaded.has(f)),
    layer.size,
    layer.w,
    layer.h,
    layer.leading,
    layer.tracking,
    layer.weight,
    layer.bold,
    layer.italic,
    layer.marks,
    layer.letterPath,
    layer.align
  ]);
  const cached = curved.get(layer);
  if (cached?.key === key) return cached.value;
  ctx.save();
  const glyphs = [];
  const runs = textRuns(layer);
  let i = 0;
  for (const {segment, index} of segments.segment(layer.text)) {
    while (i < runs.length - 1 && index >= runs[i].to) i++;
    const style = runs[i].style;
    const text = segment.replace(/\s/gu, ' ');
    configure(ctx, layer, 100, style);
    const advance = Math.max(0.025, ctx.measureText(text).width / 100);
    glyphs.push({from: index, to: index + segment.length, text, style, advance});
  }
  const value = letterPlan(layer, glyphs);
  configure(ctx, layer, 100, {});
  const cap = ctx.measureText('H');
  value.baseline = (value.size * (cap.actualBoundingBoxAscent || 72)) / 200;
  value.lh = value.size * layer.leading;
  ctx.restore();
  curved.set(layer, {key, value});
  return value;
}
function drawPathText(ctx, layer, textEnd, texture) {
  const layout = pathLayout(ctx, layer);
  for (const glyph of layout.glyphs) {
    if (glyph.to > textEnd) break;
    ctx.save();
    try {
      ctx.translate(glyph.x, glyph.y);
      ctx.rotate(glyph.angle);
      let fill = texture ? texture() : layer.color;
      if (layer.effect === 'gradient') {
        const left = -glyph.along * layer.w;
        if (layer.gradient) fill = gradientPaint(ctx, layer.gradient, layer.w, layer.h, left, -glyph.y);
        else {
          fill = ctx.createLinearGradient(left, 0, left + layer.w, 0);
          fill.addColorStop(0, layer.color);
          fill.addColorStop(1, layer.accent);
        }
      }
      lettering(ctx, layer, layout, glyph, -glyph.width / 2, 0, fill);
    } finally {
      ctx.restore();
    }
  }
}
// A partial reveal keeps the full original wrapping, alignment and glyph metrics.
export function drawText(ctx, layer, textEnd = Infinity, texture) {
  if (layer.letterPath) return drawPathText(ctx, layer, textEnd, texture);
  const layout = layoutText(ctx, layer);
  const {lines, height, size, lh, tallest} = layout;
  let top = textTop(layer, height) + (tallest ?? size) / 2;
  for (const row of lines) {
    const mid = top + (row.rise || 0) / 2;
    top += lh + (row.rise || 0);
    if (!row.width || row.runs[0]?.from >= textEnd) continue;
    let x = startX(layer, row.width);
    let fill = texture ? texture() : layer.color;
    if (layer.gradient) fill = gradientPaint(ctx, layer.gradient, layer.w, layer.h);
    else if (layer.effect === 'gradient') {
      fill = ctx.createLinearGradient(x, mid, x + row.width, mid);
      fill.addColorStop(0, layer.color);
      fill.addColorStop(1, layer.accent);
    }
    if (layer.bend) {
      arc(ctx, layer, layout, row, mid, fill, textEnd, texture);
      continue;
    }
    if (layer.effect === 'highlight') {
      const pad = (layer.strength ?? 1) * 0.1 * size;
      ctx.fillStyle = layer.accent;
      ctx.beginPath();
      ctx.roundRect(x - pad, mid - lh * 0.5, row.width + 2 * pad, lh, pad * 0.7);
      ctx.fill();
    }
    for (const run of row.runs) {
      if (run.from >= textEnd) break;
      if (run.to > textEnd) {
        const text = run.text.slice(0, textEnd - run.from);
        ctx.save();
        configure(ctx, layer, size, run.style);
        const width = ctx.measureText(text).width;
        ctx.restore();
        lettering(ctx, layer, layout, {...run, text, width}, x, mid, fill);
        break;
      }
      lettering(ctx, layer, layout, run, x, mid, fill);
      x += run.width;
    }
  }
}
