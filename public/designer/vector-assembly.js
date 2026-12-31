import {vectorLimits} from '../workflows/design-model.mjs';
import {geometryBounds} from './vector-geometry.js';
import {clamp, createLayer, uid, union} from './layers.js';

export function placeGraphic(
  parts,
  size,
  {name = 'Grafik', scale = 50, anchor = 4, grouped = true, drop, colors = new Map()} = {}
) {
  const bounds = geometryBounds(parts),
    margin = Math.min(size.width, size.height) * 0.045;
  const fit =
    Math.min((size.width - 2 * margin) / bounds.w, (size.height - 2 * margin) / bounds.h) *
    clamp(scale / 100, 0.05, 1);
  const w = bounds.w * fit,
    h = bounds.h * fit;
  const x = drop
    ? clamp(drop.x - w / 2, 0, size.width - w)
    : margin + ((size.width - w - 2 * margin) * (anchor % 3)) / 2;
  const y = drop
    ? clamp(drop.y - h / 2, 0, size.height - h)
    : margin + ((size.height - h - 2 * margin) * Math.floor(anchor / 3)) / 2;
  const group = grouped && parts.length > 1 ? uid() : null;
  return parts.map((p, i) => {
    const b = p.bounds;
    return createLayer(
      'shape',
      {x: x + (b.x - bounds.x) * fit, y: y + (b.y - bounds.y) * fit, w: b.w * fit, h: b.h * fit},
      {
        color: colors.get(p.color) || p.color,
        opacity: p.opacity,
        outline: p.outline,
        shape: 'vector',
        vector: structuredClone(p.vector),
        ...(group ? {group} : {}),
        label: (p.label || name + (parts.length > 1 ? ' · ' + (i + 1) : '')).slice(0, 60).toWellFormed()
      }
    );
  });
}
export function vectorColors(parts) {
  return [...new Set(parts.map(p => p.color.toLowerCase()))];
}
export function onlyVectors(layers) {
  return !!layers.length && layers.every(item => item.shape === 'vector' && !item.hidden);
}
export function canWriteSvg(layers) {
  return onlyVectors(layers) && layers.every(item => !item.gradient && !item.photoFill && !item.blend);
}

function decimal(n) {
  if (!Number.isFinite(n)) throw Error('Ungültige Koordinate.');
  return String(Number(n.toFixed(5)));
}
function commands(item) {
  const sx = item.w / vectorLimits.precision,
    sy = item.h / vectorLimits.precision;
  return item.vector.paths
    .map(({closed, knots: k}) => {
      const xy = i => decimal(k[i] * sx) + ' ' + decimal(k[i + 1] * sy);
      let path = 'M' + xy(0);
      for (let i = 6; i < k.length + (closed ? 6 : 0); i += 6) {
        const j = i % k.length;
        if (k[i - 2] === k[i - 6] && k[i - 1] === k[i - 5] && k[j + 2] === k[j] && k[j + 3] === k[j + 1]) {
          if (j !== 0) path += 'L' + xy(j);
        } else path += 'C' + xy(i - 2) + ' ' + xy(j + 2) + ' ' + xy(j);
      }
      return path + (closed ? 'Z' : '');
    })
    .join('');
}

// Rebuild from validated coordinates and a tiny list of style values.
// No input document strings, filenames, labels, links or metadata.
export function vectorDocument(layers) {
  if (!canWriteSvg(layers)) throw Error('Für den SVG-Export bitte Vektoren mit Vollfarben auswählen.');
  const region = union(layers);
  // Sharp joins may protrude past an ordinary selection rectangle.
  const bleed = layers.reduce((v, l) => {
    if (!l.outline) return v;
    const stroke = (Math.max(l.w, l.h) * l.vector.thickness) / vectorLimits.precision;
    return Math.max(
      v,
      l.vector.join === 'miter' ? 1.5 * stroke : l.vector.cap === 'square' ? 0.25 * stroke : 0
    );
  }, 0);
  region.x -= bleed;
  region.y -= bleed;
  region.w += 2 * bleed;
  region.h += 2 * bleed;
  const paths = layers.map(item => {
    const {rule, cap, join, thickness} = item.vector;
    if (
      !/^#[\da-f]{6}$/i.test(item.color) ||
      !['evenodd', 'nonzero'].includes(rule) ||
      !['round', 'butt', 'square'].includes(cap) ||
      !['round', 'bevel', 'miter'].includes(join)
    )
      throw Error('Ungültige Grafikfarbe oder Kontur.');
    const x = decimal(item.x - region.x),
      y = decimal(item.y - region.y);
    const shift =
      `translate(${x} ${y})` +
      (item.angle ? ` rotate(${decimal(item.angle)} ${decimal(item.w / 2)} ${decimal(item.h / 2)})` : '');
    const stroke = decimal((Math.max(item.w, item.h) * thickness) / vectorLimits.precision);
    const ink = item.outline
      ? `fill="none" stroke="${item.color}" stroke-width="${stroke}" stroke-linecap="${cap}" stroke-linejoin="${join}"`
      : `fill="${item.color}" fill-rule="${rule}"`;
    return `<path transform="${shift}" ${ink} opacity="${decimal(item.opacity)}" d="${commands(item)}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${decimal(region.w)} ${decimal(region.h)}">
${paths.join('\n')}
</svg>`;
}
