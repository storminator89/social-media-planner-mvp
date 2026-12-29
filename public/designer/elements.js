import {inspectDesign} from '../workflows/design-model.mjs';
import {clamp, copies, scaleItems, shorter, uid, union} from './layers.js';

export function usableLayers(items) {
  return items.filter(
    l => l.type !== 'blank' && !l.hidden && l.opacity > 0 && (l.type !== 'text' || l.text.trim())
  );
}

// Take a detached snapshot. Product fields and page numbers are ordinary text
// in a sticker. New identities prevent changes reaching the source document.
function editable(items) {
  const layers = copies(usableLayers(items), 0);
  if (!layers.length) throw Error('Wähle mindestens eine sichtbare Ebene.');
  const group = layers.length > 1 ? uid() : '';
  for (const l of layers) {
    l.locked = false;
    if (group) l.group = group;
    else delete l.group;
  }
  return layers;
}

function fit(items, bounds, scale, cx, cy) {
  const w = bounds.w * scale,
    h = bounds.h * scale;
  return scaleItems(items, bounds, {x: cx - w / 2, y: cy - h / 2, w, h});
}

export function asElement(items, name) {
  const layers = editable(items);
  const bounds = union(layers);
  const scale = 960 / Math.max(bounds.w, bounds.h);
  const width = Math.max(180, Math.ceil(bounds.w * scale + 64)),
    height = Math.max(180, Math.ceil(bounds.h * scale + 64));
  const data = {
    schema: 1,
    kind: 'element',
    name: name.trim(),
    size: {id: 'custom', width, height},
    pages: [
      {
        background: 'transparent',
        alt: '',
        template: 'blank',
        layers: fit(layers, bounds, scale, width / 2, height / 2)
      }
    ]
  };
  inspectDesign(data);
  return data;
}

export function placeElement(items, size, point) {
  const layers = editable(items),
    box = union(layers);
  const edge = shorter(size);
  const scale = Math.min((edge * 0.52) / box.w, (edge * 0.48) / box.h);
  const x = clamp(point?.x ?? size.width / 2, (box.w * scale) / 2, size.width - (box.w * scale) / 2);
  const y = clamp(point?.y ?? size.height / 2, (box.h * scale) / 2, size.height - (box.h * scale) / 2);
  return fit(layers, box, scale, x, y);
}
