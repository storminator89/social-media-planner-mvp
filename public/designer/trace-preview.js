import {inspectDesign} from '../workflows/design-model.mjs';
import {createLayer, rotateItems, center, uid} from './layers.js';
import {vectorPart} from './vector-geometry.js';
import {drawLayer} from './render.js';

export function samplePicture(image, item) {
  const width = item?.w || image.naturalWidth,
    height = item?.h || image.naturalHeight;
  const scale = 640 / Math.max(width, height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width * scale));
  c.height = Math.max(1, Math.round(height * scale));
  const g = c.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  g.scale(c.width / width, c.height / height);
  if (item) drawLayer(g, {...item, x: 0, y: 0, angle: 0, opacity: 1, blend: 'normal'}, image);
  else g.drawImage(image, 0, 0, width, height);
  return g.getImageData(0, 0, c.width, c.height);
}
export function traceParts(result, colors) {
  return result.layers
    .map(({paths, color}, i) => vectorPart(paths, {color: colors[i] || color, rule: 'evenodd'}))
    .filter(Boolean);
}
export function tracedLayers(parts, frame, item, name) {
  const {width, height} = frame;
  const base = item || {x: 0, y: 0, w: width, h: height, angle: 0, opacity: 1};
  const group = parts.length > 1 ? uid() : null;
  const layers = parts.map(({bounds: b, vector, color}, i) =>
    createLayer(
      'shape',
      {
        x: base.x + (b.x * base.w) / width,
        y: base.y + (b.y * base.h) / height,
        w: (b.w * base.w) / width,
        h: (b.h * base.h) / height
      },
      {
        shape: 'vector',
        vector: structuredClone(vector),
        color,
        opacity: base.opacity,
        ...(group ? {group} : {}),
        label: (name + (parts.length > 1 ? ' · ' + (i + 1) : '')).slice(0, 60).toWellFormed()
      }
    )
  );
  return base.angle ? rotateItems(layers, center(base), base.angle) : layers;
}
// Keep the source as an independent hidden layer. Photo links, grids,
// captions and ownership references remain intact. Dropping another
// sticker never repurposes an existing photo slot.
export function tracedPhoto(s, item) {
  if (!item || item.type !== 'photo' || item.locked || item.hidden || !s.layers.includes(item))
    throw Error('Bitte ein sichtbares Foto auswählen.');
  const index = s.index,
    snapshot = JSON.stringify(s.data);
  function preview(layers) {
    if (!layers.length) throw Error('Keine Konturen im Bild.');
    const list = s.layers.flatMap(l => (l === item ? [{...l, hidden: true}, ...layers] : [l]));
    const page = {...s.page, layers: list};
    const pages = [...s.data.pages];
    pages[index] = page;
    inspectDesign({...s.data, pages});
    return page;
  }
  function apply(layers) {
    if (index !== s.index || !s.layers.includes(item) || item.locked || snapshot !== JSON.stringify(s.data))
      throw Error('Das Foto wurde geändert. Bitte öffne es erneut.');
    const page = preview(layers);
    return s.change(
      (doc, current) => {
        current.layers = page.layers;
      },
      {select: layers.map(l => l.id), event: 'add'}
    );
  }
  return {preview, apply};
}
