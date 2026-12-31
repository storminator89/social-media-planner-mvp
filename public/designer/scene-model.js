import {canvasAllowed} from '../workflows/design-formats.mjs';
import {inspectDesign} from '../workflows/design-model.mjs';
import {clamp, createLayer} from './layers.js';
import {printId, sceneInfo, smartFit} from './mockup-model.js';

export function sceneSize(image) {
  const w = image.naturalWidth,
    h = image.naturalHeight;
  const scale = 1800 / Math.max(w, h);
  const width = Math.round(w * scale),
    height = Math.round(h * scale);
  if (!canvasAllowed(width, height))
    throw Error('Das Foto darf höchstens sechsmal so breit wie hoch sein oder umgekehrt.');
  return {id: 'custom', width, height};
}
export function centeredSurface({width, height}, ratio) {
  const rel = (ratio * height) / width;
  const dx = Math.round(3150 * Math.min(1, rel)),
    dy = Math.round(3150 * Math.min(1, 1 / rel));
  return [5000 - dx, 5000 - dy, 5000 + dx, 5000 - dy, 5000 + dx, 5000 + dy, 5000 - dx, 5000 + dy];
}
export function panelAspect({width, height, corners}) {
  const edge = (a, b) =>
    Math.hypot((corners[a] - corners[b]) * width, (corners[a + 1] - corners[b + 1]) * height);
  return clamp(Math.round((10000 * (edge(0, 2) + edge(6, 4))) / (edge(0, 6) + edge(2, 4))), 1000, 60000);
}
export function scenePlate(surface, ratio, art) {
  const aspect =
    ratio === 'auto'
      ? panelAspect(surface)
      : ratio === 'art'
        ? Math.round((10000 * art.w) / art.h)
        : Number(ratio);
  return {...surface, aspect: clamp(aspect, 1000, 60000)};
}
export function sceneData(name, source, surface) {
  const clean = name.trim(),
    {width, height} = surface;
  if (!clean || clean.length > 60 || /[\t\r\n\u2028\u2029]/.test(clean))
    throw Error('Bitte gib einen Namen mit bis zu 60 Zeichen ein.');
  const photo = createLayer(
    'photo',
    {x: 0, y: 0, w: width, h: height},
    {id: 'mockup-scene', source, locked: true, surface: structuredClone(surface)}
  );
  const data = {
    schema: 1,
    kind: 'scene',
    name: clean,
    size: {id: 'custom', width, height},
    pages: [{alt: '', template: 'mockup', background: '#ffffff', layers: [photo]}]
  };
  inspectDesign(data);
  return data;
}
export function asScene(data) {
  if (data.kind !== 'scene') throw Error('Szene nicht verfügbar.');
  inspectDesign(data);
  const {source, surface} = data.pages[0].layers[0];
  return {name: data.name, source, surface};
}
// While defining a plane, the four points live in the space of the entire
// original photo. The resulting page only rasterizes their bounding box.
export function planeLayer(key, proof) {
  const {width, height, corners, aspect, curve, wrap, shade, radius, ink} = sceneInfo(key);
  const opts = smartFit(key, proof);
  return createLayer(
    'photo',
    {x: 0, y: 0, w: width, h: height},
    {
      id: printId,
      source: proof.source,
      radius,
      blend: ink ? 'multiply' : 'normal',
      fit: 'contain',
      projection: {
        corners,
        curve,
        wrap,
        shade,
        imprint: {aspect, scale: opts.scale, stretch: opts.mode === 'stretch'}
      }
    }
  );
}
