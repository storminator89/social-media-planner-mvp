import {designLimits, vectorLimits} from '../workflows/design-model.mjs';
import {identity, product, transformList, transformed, vectorFailure} from './vector-curves.js';
import {
  lengthValue,
  readInk,
  opacity,
  readAttributes,
  primitive,
  unsupportedSvg
} from './vector-attributes.js';
import {vectorPart, geometryBounds} from './vector-geometry.js';
const maximum = 512 * 1024;
const svg = 'http://www.w3.org/2000/svg';

// This is deliberately a shape importer. No DOM nodes, CSS documents,
// foreign images, reference targets or event handlers are retained.
export function vectorXML(source) {
  if (typeof source !== 'string' || source.length > maximum)
    throw Error('SVG-Dateien dürfen bis zu 512 KB groß sein.');
  let raw = source.trim();
  if (/^<\?xml\s/.test(raw)) {
    const end = raw.indexOf('?>');
    if (end < 0 || end > 240) unsupportedSvg();
    raw = raw.slice(end + 2).trim();
  }
  if (/<!(?:DOCTYPE|ENTITY|\[CDATA)|<\?|\0/i.test(raw)) unsupportedSvg();
  if (!raw.startsWith('<')) unsupportedSvg();
  return raw;
}
export function readVector(source) {
  const raw = vectorXML(source);
  const xml = new DOMParser().parseFromString(raw, 'application/xml');
  const root = xml.documentElement;
  if (root?.localName !== 'svg' || xml.doctype || xml.getElementsByTagName('parsererror').length)
    unsupportedSvg();
  const parts = [];
  let count = 0,
    total = 0;
  function add(paths, ink, settings) {
    if (!ink) return;
    const part = vectorPart(paths, {...settings, color: ink.color, opacity: settings.opacity * ink.alpha});
    if (!part) return;
    total += paths.reduce((sum, p) => sum + p.knots.length / 6, 0);
    if (total > 4096) vectorFailure();
    if (parts.length >= designLimits.layers)
      throw Error('Die SVG hat mehr als 80 Ebenen. Bitte zuerst die Formen vereinfachen.');
    parts.push(part);
  }
  function visit(el, n, parent, matrix, alpha) {
    if (n > 24 || ++count > 512) vectorFailure();
    const tag = el.localName;
    if (el.namespaceURI && el.namespaceURI !== svg) unsupportedSvg();
    if (['desc', 'title', 'metadata'].includes(tag)) {
      if (el.childElementCount) unsupportedSvg();
      return;
    }
    if (tag === 'svg' && el !== root) unsupportedSvg();
    if (tag === 'defs' && !el.childElementCount) return;
    const a = readAttributes(el, parent);
    if (a.display === 'none' || a.visibility === 'hidden') return;
    const m = product(matrix, transformList(a.transform));
    const intensity = alpha * opacity(a.opacity);
    if (tag === 'g' || tag === 'svg') {
      for (const child of Array.from(el.children)) visit(child, n + 1, a, m, intensity);
      return;
    }
    if (el.childElementCount) unsupportedSvg();
    // Some generated SVGs include empty, invisible placeholders. Their
    // element, attributes and transform must still pass the import policy.
    if (tag === 'path' && intensity === 0 && !a.d?.trim()) return;
    const paths = transformed(primitive(tag, a), m);
    if (paths.length > vectorLimits.paths) vectorFailure();
    const rule = a['fill-rule'] || 'nonzero',
      join = a['stroke-linejoin'] || 'miter',
      cap = a['stroke-linecap'] || 'butt';
    if (
      !['nonzero', 'evenodd'].includes(rule) ||
      !['round', 'bevel', 'miter'].includes(join) ||
      !['round', 'square', 'butt'].includes(cap)
    )
      unsupportedSvg();
    const label = (a['aria-label'] || '').trim().replace(/\s+/g, ' ').slice(0, 40).toWellFormed();
    const fill = readInk(a.fill ?? 'black', a.color);
    if (tag !== 'line') add(paths, fill, {rule, label, opacity: intensity * opacity(a['fill-opacity'])});
    const stroke = readInk(a.stroke ?? 'none', a.color);
    if (stroke) {
      const u = Math.hypot(m[0], m[1]),
        v = Math.hypot(m[2], m[3]);
      const weight = lengthValue(a['stroke-width'] ?? '1') * u;
      if (!weight) return;
      // A skew or unequal scale would turn a circular nib into an ellipse.
      // Request outlined strokes instead of silently changing the drawing.
      if (Math.abs(u - v) > u * 0.0001 || Math.abs(m[0] * m[2] + m[1] * m[3]) > u * v * 0.0001)
        throw Error('Bitte verzerrte Konturen vor dem Import in Flächen umwandeln.');
      add(paths, stroke, {weight, cap, join, label, opacity: intensity * opacity(a['stroke-opacity'])});
    }
  }
  visit(root, 0, {}, identity, 1);
  if (!parts.length) throw Error('Keine sichtbare Vektorform gefunden.');
  geometryBounds(parts);
  return parts;
}
export async function svgFile(file) {
  if (!file?.size || file.size > maximum) throw Error('Bitte eine SVG-Datei bis 512 KB auswählen.');
  const bytes = await file.arrayBuffer();
  let text;
  try {
    text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    throw Error('Bitte eine UTF-8-kodierte SVG-Datei wählen.');
  }
  return readVector(text);
}
