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
export function photoLook(layer) {
  const keys = [...Object.keys(toneDefaults), ...Object.keys(filterDefaults)];
  return Object.fromEntries(keys.filter(k => Object.hasOwn(layer, k)).map(k => [k, layer[k]]));
}
export function applyPhotoLook(target, source) {
  for (const k of [...Object.keys(toneDefaults), ...Object.keys(filterDefaults)]) delete target[k];
  Object.assign(target, photoLook(source));
}
export function layerStyle(layer) {
  if (!layer) return null;
  const keys = {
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
    for (const key of ['weight', 'valign', 'bend', 'strength'])
      if (Object.hasOwn(layer, key)) keys.text.push(key);
  }
  return {
    type: layer.type,
    values: Object.fromEntries(['opacity', ...keys[layer.type]].map(k => [k, layer[k]]))
  };
}

export function applyStyle(layer, style) {
  if (!style || style.type !== layer.type || layer.locked) return;
  const optional =
    layer.type === 'text'
      ? ['weight', 'valign', 'bend', 'strength']
      : layer.type === 'photo'
        ? ['frame', 'border', 'edgeColor', ...Object.keys(toneDefaults), ...Object.keys(filterDefaults)]
        : [];
  for (const key of optional) delete layer[key];
  Object.assign(layer, style.values);
}
