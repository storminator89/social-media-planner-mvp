import {sourceBox} from './photo-paint.js';
import {clamp} from './layers.js';

export const imageSource = layer => (layer.type === 'photo' ? layer.source : layer.photoFill?.source);
export const photoFill = source => ({source, panX: 0.5, panY: 0.5, zoom: 1, flip: false});
export function canFill(item) {
  return (
    !!item &&
    !item.hidden &&
    !item.locked &&
    (item.type === 'text' || (item.type === 'shape' && item.shape !== 'ink'))
  );
}
export function attachPhotoFill(item, fill) {
  if (!canFill(item)) return;
  delete item.gradient;
  if (item.type === 'text' && ['gradient', 'hollow'].includes(item.effect)) item.effect = 'none';
  item.photoFill = {...fill};
}

// Embedded product illustrations may share a sprite. Crop before making the
// pattern, so neighboring items can never appear when panning or flipping.
const cropCache = new WeakMap();
export function patternSource(fill, image) {
  const box = sourceBox(image, fill.source);
  if (!box.x && !box.y) return image;
  if (!cropCache.has(image)) cropCache.set(image, new Map());
  const cache = cropCache.get(image);
  if (!cache.has(fill.source)) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(box.w);
    canvas.height = Math.round(box.h);
    canvas.getContext('2d').drawImage(image, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
    cache.set(fill.source, canvas);
  }
  return cache.get(fill.source);
}
export function coverImage({w, h}, fill, image) {
  const width = image.naturalWidth || image.width,
    height = image.naturalHeight || image.height;
  // A small bleed keeps italic overhangs inside the visible photo.
  const edgeX = w * 0.055,
    edgeY = h * 0.035;
  const scale = Math.max((w + 2 * edgeX) / width, (h + 2 * edgeY) / height) * fill.zoom;
  const dx = Math.max(0, width * scale - w - 2 * edgeX),
    dy = Math.max(0, height * scale - h - 2 * edgeY);
  return {
    x: -edgeX - dx * fill.panX,
    y: -edgeY - dy * fill.panY,
    width: width * scale,
    height: height * scale,
    scale,
    dx,
    dy
  };
}
export function panFill(item, fill, image, dx, dy) {
  const area = coverImage(item, fill, image);
  return {
    ...fill,
    panX: area.dx > 0.00001 ? clamp(fill.panX - dx / area.dx, 0, 1) : fill.panX,
    panY: area.dy > 0.00001 ? clamp(fill.panY - dy / area.dy, 0, 1) : fill.panY
  };
}
export function patternFor(ctx, item, image) {
  const bitmap = patternSource(item.photoFill, image);
  const {x, y, width, scale} = coverImage(item, item.photoFill, bitmap);
  const flip = item.photoFill.flip;
  const anchor = ctx
    .getTransform()
    .translate(x + (flip ? width : 0), y)
    .scale(flip ? -scale : scale, scale);
  const pattern = ctx.createPattern(bitmap, 'no-repeat');
  // Path normalisation and curved type temporarily change local coordinates.
  // Resolve the original layer transform again at each draw.
  return () => {
    pattern.setTransform(ctx.getTransform().inverse().multiply(anchor));
    return pattern;
  };
}
