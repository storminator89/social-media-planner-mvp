import {createLayer} from './layers.js';
import {geometryBounds} from './vector-geometry.js';
import {illustrations} from './illustration-index.js';

// The masters contain only local, numeric closed paths. Do not retain SVG
// markup, external references, DOM nodes or a serialized design. A knot on
// a straight segment can omit both handles. Decode only the chosen drawing.
function decode([color, x, y, w, h, paths, opacity = 1, evenOdd = 0]) {
  return {
    bounds: {x, y, w, h},
    color,
    opacity,
    vector: {
      paths: paths.map(points => ({
        closed: true,
        knots: points.flatMap(p => (p.length === 2 ? [...p, ...p, ...p] : p))
      })),
      rule: evenOdd ? 'evenodd' : 'nonzero',
      cap: 'round',
      join: 'round',
      thickness: 200
    }
  };
}
export function illustrationLayers(entry, box) {
  const parts = JSON.parse(entry.drawing).map(decode);
  const bounds = geometryBounds(parts);
  const fit = Math.min(box.w / bounds.w, box.h / bounds.h);
  const x = box.x + (box.w - bounds.w * fit) / 2,
    y = box.y + (box.h - bounds.h * fit) / 2;
  return parts.map(({bounds: b, color, opacity, vector}, i) =>
    createLayer(
      'shape',
      {
        x: x + (b.x - bounds.x) * fit,
        y: y + (b.y - bounds.y) * fit,
        w: b.w * fit,
        h: b.h * fit
      },
      {
        id: 'art-' + entry.id + '-' + i,
        shape: 'vector',
        vector,
        color,
        opacity,
        group: 'figure-' + entry.id,
        label: entry.labels?.[i] || entry.label + ' · ' + (i + 1)
      }
    )
  );
}
export function previewIllustration(thumbs, canvas, art) {
  thumbs.add(
    canvas,
    () => ({
      background: 'transparent',
      layers: illustrationLayers(art, {x: 40, y: 40, w: 920, h: 920})
    }),
    {width: 1000, height: 1000},
    260
  );
}
export const illustratedPieces = illustrations.map(entry => ({
  id: 'figure-' + entry.id,
  category: 'Illustrationen',
  topic: entry.topic,
  name: entry.label,
  tags: [entry.title, entry.sub, entry.tags, 'Illustration SVG Grafik Vektor'].join(' '),
  create: () => illustrationLayers(entry, {x: 0, y: 0, w: 1000, h: 1000})
}));
