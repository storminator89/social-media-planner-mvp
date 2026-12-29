export const fitPhoto = Object.freeze({
  zoom: 1,
  panX: 0.5,
  panY: 0.5,
  brightness: 1,
  contrast: 1,
  saturation: 1,
  radius: 0,
  flip: false
});
export function layerStyle(layer) {
  if (!layer) return null;
  const keys = {
    shape: ['color', 'radius', 'outline'],
    photo: ['radius', 'brightness', 'contrast', 'saturation'],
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
  if (layer.type === 'text' && Object.hasOwn(layer, 'weight')) keys.text.push('weight');
  return {type: layer.type, values: Object.fromEntries(['opacity', ...keys[layer.type]].map(k => [k, layer[k]]))};
}
