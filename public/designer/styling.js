import {photoPaintKeys} from './photo-presets.js';
export const cropDefaults = Object.freeze({
  zoom: 1,
  panX: 0.5,
  panY: 0.5,
  tilt: 0,
  flip: false,
  flipY: false
});
export const toneDefaults = Object.freeze({
  brightness: 1,
  contrast: 1,
  saturation: 1,
  temperature: 0,
  hue: 0,
  vignette: 0,
  blur: 0
});
export const filterDefaults = Object.freeze({filter: 'original', intensity: 1});
export const fitPhoto = Object.freeze({...cropDefaults, ...toneDefaults, ...filterDefaults, radius: 0});
const lookKeys = [...Object.keys(toneDefaults), ...Object.keys(filterDefaults), ...photoPaintKeys];
export function photoLook(layer) {
  return Object.fromEntries(
    lookKeys
      .filter(k => Object.hasOwn(layer, k))
      .map(k => [k, k === 'recolor' ? structuredClone(layer[k]) : layer[k]])
  );
}
export function applyPhotoLook(target, source) {
  const look = photoLook(source);
  for (const k of lookKeys) delete target[k];
  Object.assign(target, look);
}
export function layerStyle(layer) {
  if (!layer) return null;
  const keys = {
    blank: [],
    chart: ['ink', 'paper', 'swatches', 'font', 'tableStyle', 'labelScale'],
    qr: ['qrInk', 'qrPaper', 'pattern'],
    shape: ['color', 'radius', 'outline'],
    photo: ['radius', ...Object.keys(photoLook(layer))],
    text: [
      'font',
      'size',
      'color',
      'bold',
      'italic',
      'underline',
      'strike',
      'align',
      'leading',
      'tracking',
      'effect',
      'accent'
    ]
  };
  if (layer.type === 'photo') {
    for (const key of ['frame', 'border', 'edgeColor']) if (Object.hasOwn(layer, key)) keys.photo.push(key);
  } else if (layer.type === 'text') {
    for (const key of ['weight', 'valign', 'bend', 'strength', 'letterPath'])
      if (Object.hasOwn(layer, key)) keys.text.push(key);
  }
  return {
    type: layer.type,
    values: {
      ...Object.fromEntries(
        ['opacity', ...keys[layer.type]].map(k => [
          k,
          ['letterPath', 'recolor'].includes(k)
            ? structuredClone(layer[k])
            : k === 'swatches'
              ? [...layer[k]]
              : layer[k]
        ])
      ),
      ...(layer.blend ? {blend: layer.blend} : {}),
      ...(layer.photoFill ? {photoFill: structuredClone(layer.photoFill)} : {}),
      ...(layer.gradient ? {gradient: structuredClone(layer.gradient)} : {})
    }
  };
}

export function applyStyle(layer, style) {
  if (!style || style.type !== layer.type || layer.locked) return;
  const optional =
    layer.type === 'text'
      ? ['weight', 'valign', 'bend', 'strength', 'letterPath']
      : layer.type === 'photo'
        ? ['frame', 'border', 'edgeColor', ...lookKeys]
        : [];
  for (const key of optional) delete layer[key];
  delete layer.gradient;
  delete layer.blend;
  delete layer.photoFill;
  const {gradient, photoFill, ...values} = style.values;
  if (photoFill && layer.shape !== 'ink') layer.photoFill = structuredClone(photoFill);
  Object.assign(layer, values);
  if (values.letterPath) layer.letterPath = structuredClone(values.letterPath);
  if (values.recolor) layer.recolor = structuredClone(values.recolor);
  if (values.swatches) layer.swatches = [...values.swatches];
  if (gradient && layer.shape !== 'ink') layer.gradient = structuredClone(gradient);
}
