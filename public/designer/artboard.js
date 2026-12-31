import {formatFor, safeArea} from '../workflows/design-formats.mjs';
import {createLayer, shorter, round} from './layers.js';

// Template coordinates are percentages inside the chosen placement.
// The layers themselves always use the physical pixels of the document.
export function artboard(template, size, background) {
  const format = formatFor(size),
    safe = safeArea(size),
    channel = format.id === 'youtube-channel';
  const w = size.width * (channel ? safe.w : 1),
    h = size.height * (channel ? safe.h : 1),
    x = (size.width - w) / 2,
    y = (size.height - h) / 2;
  const wide = w / h > 1.16,
    tall = h / w > 1.48,
    banner = w / h > 2.42;
  const inset =
    (format.usage === 'story' || format.usage === 'cover' || format.platform === 'tiktok') && tall;
  const page = {template, background, alt: '', layers: []};
  const scaled = n => round((n * Math.min(w, h)) / 100);
  const position = (portrait, landscape, panorama) =>
    banner && panorama ? panorama : wide && landscape ? landscape : portrait;
  function box(pos, keepSquare, bleed) {
    const [left, top, width, height] = pos;
    let a = (w * left) / 100 + x,
      b = (h * top) / 100 + y,
      c = (w * width) / 100,
      d = (h * height) / 100;
    if (bleed && channel) {
      a = (size.width * left) / 100;
      b = (size.height * top) / 100;
      c = (size.width * width) / 100;
      d = (size.height * height) / 100;
    }
    if (!bleed && inset) {
      a = w * (safe.x + (left * safe.w) / 100);
      c *= safe.w;
      b = h * (safe.y + (top * safe.h) / 100);
      d *= safe.h;
    }
    if (keepSquare) {
      const side = Math.min(c, d);
      a += (c - side) / 2;
      b += (d - side) / 2;
      c = d = side;
    }
    return {x: a, y: b, w: c, h: d};
  }
  function put(type, id, pos, {square = false, bleed = false, ...props}) {
    const item = createLayer(type, box(pos, square, bleed), {id, ...props});
    page.layers.push(item);
    return item;
  }
  const text = (id, content, pos, fs, color, font = 'sans', props = {}) =>
    put('text', id, pos, {text: content, color, font, bold: false, size: scaled(fs), ...props});
  const shape = (id, shape, color, pos, props = {}) => put('shape', id, pos, {shape, color, ...props});
  const photo = (id, source, pos, props = {}) =>
    put('photo', id, pos, {source: source.includes(':') ? source : 'art:' + source, ...props});
  const full = (id, source, props = {}) => photo(id, source, [0, 0, 100, 100], {bleed: true, ...props});
  const label = (id, content, pos, color, props = {}) =>
    text(id, content, pos, banner ? 6 : 3.1, color, 'sans', {bold: true, tracking: 0.11, ...props});
  const rule = (id, color, left, top, width, props = {}) =>
    shape(id, 'line', color, [left, top, width, banner ? 0.7 : 0.26], props);
  return {
    page,
    wide,
    tall,
    banner,
    inset,
    box,
    text,
    shape,
    photo,
    chart: (id, pos, props) => put('chart', id, pos, props),
    qr: (id, pos, props = {}) => put('qr', id, pos, {...props, square: true}),
    full,
    label,
    rule,
    scaled,
    at: position,
    short: shorter(size)
  };
}

export const white = '#ffffff';
export const ink = '#14142b';
export const paper = '#fff9ed';
export const crimson = '#fb4e2f';
export const blue = '#2441d6';
export const citrus = '#e5ff51';
export const left = {align: 'left'};
export const right = {align: 'right'};
export const display = {align: 'left', tracking: -0.047, leading: 0.98};
export function template(id, name, category, background, draw, options = {}) {
  return {
    id,
    name,
    category,
    create(size) {
      const area = artboard(id, size, background);
      draw(area);
      return area.page;
    },
    ...options
  };
}
