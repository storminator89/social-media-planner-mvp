import {numericList, readPath, vectorFailure} from './vector-curves.js';
const presentation = new Set([
  'fill',
  'stroke',
  'stroke-width',
  'fill-opacity',
  'stroke-opacity',
  'opacity',
  'color',
  'fill-rule',
  'stroke-linejoin',
  'stroke-linecap',
  'visibility',
  'display'
]);
const allowed = {
  svg: [
    'width',
    'height',
    'viewBox',
    'version',
    'x',
    'y',
    'preserveAspectRatio',
    'xmlns',
    'xmlns:xlink',
    'baseProfile',
    'xml:space'
  ],
  path: ['d'],
  g: [],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  polygon: ['points'],
  polyline: ['points'],
  line: ['x1', 'y1', 'x2', 'y2']
};
const inert = new Set([
  'transform',
  'id',
  'class',
  'role',
  'aria-label',
  'aria-labelledby',
  'aria-hidden',
  'focusable',
  'shape-rendering'
]);
const names = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  gray: '#808080',
  grey: '#808080',
  silver: '#c0c0c0',
  aqua: '#00ffff',
  fuchsia: '#ff00ff',
  lime: '#00ff00',
  maroon: '#800000',
  navy: '#000080',
  olive: '#808000',
  purple: '#800080',
  teal: '#008080',
  orange: '#ffa500',
  pink: '#ffc0cb',
  gold: '#ffd700',
  cyan: '#00ffff',
  magenta: '#ff00ff'
};
export function unsupportedSvg() {
  throw Error(
    'Bitte eine einfache SVG mit Pfaden oder Grundformen verwenden. Text zuerst in Pfade umwandeln. Einbettungen, Filter und externe Inhalte werden nicht übernommen.'
  );
}

function setProperty(out, name, value) {
  if (!presentation.has(name)) unsupportedSvg();
  if (value === 'inherit') return;
  out[name] = value;
}
export function readAttributes(el, parent) {
  if (!Object.hasOwn(allowed, el.localName)) unsupportedSvg();
  const result = Object.create(null);
  for (const key of presentation) if (key !== 'opacity' && parent[key] != null) result[key] = parent[key];
  for (const {name, value} of Array.from(el.attributes)) {
    const clean = value.trim();
    if (name === 'style') continue;
    if (presentation.has(name)) setProperty(result, name, clean);
    else if (inert.has(name) || allowed[el.localName].includes(name)) result[name] = clean;
    else if (!name.startsWith('data-')) unsupportedSvg();
  }
  if (el.hasAttribute('style')) {
    const declarations = el.getAttribute('style').split(';');
    for (const entry of declarations) {
      if (!entry.trim()) continue;
      const parts = entry.split(':');
      if (parts.length !== 2) unsupportedSvg();
      setProperty(result, parts[0].trim(), parts[1].trim());
    }
  }
  return result;
}

export function lengthValue(s = '0') {
  const v = numericList(String(s).replace(/px$/i, ''));
  if (v.length !== 1) vectorFailure();
  return v[0];
}
function scalar(str, scale = 1) {
  const s = String(str).trim(),
    amount = lengthValue(s.endsWith('%') ? s.slice(0, -1) : s);
  return Math.max(0, Math.min(scale, s.endsWith('%') ? (amount * scale) / 100 : amount));
}
export function opacity(value) {
  return scalar(value ?? 1);
}
export function readInk(raw, color) {
  let s = String(raw).toLowerCase();
  if (s === 'none' || s === 'transparent') return null;
  if (s === 'currentcolor') s = color?.toLowerCase() || 'black';
  if (Object.hasOwn(names, s)) s = names[s];
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(s)) {
    if (s.length <= 5) s = '#' + Array.from(s.slice(1), c => c + c).join('');
    return {color: s.slice(0, 7), alpha: s.length === 9 ? Number.parseInt(s.slice(-2), 16) / 255 : 1};
  }
  if (/^rgba?\([\d.,%+\-/\s]+\)$/.test(s)) {
    const fields = s
      .slice(s.indexOf('(') + 1, -1)
      .trim()
      .split(/[,/\s]+/);
    if (fields.length === 3 || fields.length === 4)
      return {
        color:
          '#' +
          fields
            .slice(0, 3)
            .map(v => Math.round(scalar(v, 255)).toString(16).padStart(2, '0'))
            .join(''),
        alpha: opacity(fields[3])
      };
  }
  unsupportedSvg();
}
export function primitive(tag, attrs) {
  const n = name => lengthValue(attrs[name]);
  if (tag === 'path') return readPath(attrs.d);
  if (tag === 'polygon' || tag === 'polyline') {
    const values = numericList(attrs.points);
    if (values.length < 4 || values.length % 2) vectorFailure();
    return [
      {
        closed: tag === 'polygon',
        knots: Array.from({length: values.length / 2}, (_, i) => {
          const x = values[i * 2],
            y = values[i * 2 + 1];
          return [x, y, x, y, x, y];
        }).flat()
      }
    ];
  }
  if (tag === 'line') return readPath(['M', n('x1'), n('y1'), 'L', n('x2'), n('y2')].join(' '));
  if (tag === 'ellipse' || tag === 'circle') {
    const cx = n('cx'),
      cy = n('cy'),
      rx = n(tag === 'circle' ? 'r' : 'rx'),
      ry = n(tag === 'circle' ? 'r' : 'ry');
    if (rx <= 0 || ry <= 0) vectorFailure();
    return readPath(
      `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`
    );
  }
  if (tag !== 'rect') unsupportedSvg();
  const x = n('x'),
    y = n('y'),
    w = n('width'),
    h = n('height');
  const rx = Math.min(w / 2, n(attrs.rx == null ? 'ry' : 'rx')),
    ry = Math.min(h / 2, n(attrs.ry == null ? 'rx' : 'ry'));
  if (w <= 0 || h <= 0 || rx < 0 || ry < 0) vectorFailure();
  if (!rx || !ry) return readPath(`M${x} ${y} h${w} v${h} h${-w} Z`);
  const a = `A${rx} ${ry} 0 0 1`;
  return readPath(
    `M${x + rx} ${y} H${x + w - rx} ${a} ${x + w} ${y + ry} V${y + h - ry} ${a} ${x + w - rx} ${y + h} H${x + rx} ${a} ${x} ${y + h - ry} V${y + ry} ${a} ${x + rx} ${y} Z`
  );
}
