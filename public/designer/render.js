import {drawChart} from './chart-paint.js';
import {drawQr, checkCodes} from './qr-paint.js';
import {imageSource, patternFor} from './photo-fill.js';
import {gradientPaint} from './gradients.js';
import {designArtwork, designFonts, marketArtwork} from '../workflows/design-model.mjs';
import {radians, clamp} from './layers.js';
import {drawShape} from './shapes.js';
import {drawPhoto} from './photo-paint.js';
export {sourceBox} from './photo-paint.js';
export {photoPlacement} from './photo-geometry.js';
import {drawText, clearTextMeasurements, typefaces} from './text.js';

export function pictureUrl(source) {
  if (source.startsWith('art:')) {
    const name = source.slice(4);
    const index = marketArtwork.indexOf(name);
    const sheet = index < 0 ? name : ['market', 'produce', 'harvest', 'counter'][Math.floor(index / 6)];
    if (Object.hasOwn(designArtwork, name)) return './designer/assets/art/' + sheet + '.webp';
  }
  if (/^media:[A-Za-z0-9_-]{1,100}$/.test(source)) return '/api/planner/media/' + source.slice(6);
  throw Error('Bildquelle prüfen.');
}

export function drawLayer(ctx, item, image, textEnd) {
  if (item.type === 'blank' || item.hidden || !item.opacity) return;
  ctx.save();
  ctx.globalAlpha *= item.opacity;
  if (item.blend && item.blend !== 'normal') ctx.globalCompositeOperation = item.blend;
  ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
  ctx.rotate(radians(item.angle));
  ctx.translate(-item.w / 2, -item.h / 2);
  try {
    const texture = item.photoFill && image ? patternFor(ctx, item, image) : null;
    if (item.type === 'text') drawText(ctx, item, textEnd, texture);
    else if (item.type === 'shape') drawShape(ctx, item, texture);
    else if (item.type === 'chart') drawChart(ctx, item);
    else if (item.type === 'qr') drawQr(ctx, item);
    else drawPhoto(ctx, item, image);
  } finally {
    ctx.restore();
  }
}

export function paint(canvas, page, size, pictures, {maxSide, omit, pixelScale = 1, region} = {}) {
  const view = region || size;
  const scale = maxSide ? Math.min(region ? 3 : 1, maxSide / Math.max(view.width, view.height)) : pixelScale;
  const width = Math.max(1, Math.round(view.width * scale)),
    height = Math.max(1, Math.round(view.height * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(width / view.width, 0, 0, height / view.height, 0, 0);
  ctx.clearRect(0, 0, view.width, view.height);
  if (region) ctx.translate(-view.x, -view.y);
  ctx.imageSmoothingQuality = 'high';
  if (page.background !== 'transparent') {
    ctx.fillStyle = page.gradient
      ? gradientPaint(ctx, page.gradient, size.width, size.height)
      : page.background;
    ctx.fillRect(0, 0, size.width, size.height);
  }
  const missing = new Set();
  for (const item of page.layers) {
    if (item.id === omit || item.hidden || !item.opacity) continue;
    const source = imageSource(item);
    const picture = source ? pictures?.get(source) : null;
    if (source && !picture) missing.add(source);
    drawLayer(ctx, item, picture);
  }
  return missing;
}

const fontRequests = new Map();
const defaultFonts = ['sans', 'black', 'serif', 'poster', 'hand', 'mono'];
export function loadFont(key) {
  if (!Object.hasOwn(designFonts, key)) throw Error('Schrift nicht verfügbar.');
  if (!fontRequests.has(key)) {
    const request = document.fonts
      .load((key === 'hand' ? '700 ' : '400 ') + '36px "' + designFonts[key] + '"', 'Takt Ä 123 €')
      .then(faces => {
        if (!faces.length) throw Error('Schrift fehlt.');
        clearTextMeasurements(key);
      })
      .catch(() => {
        fontRequests.delete(key);
        throw Error(designFonts[key] + ' konnte nicht geladen werden. Bitte noch einmal versuchen.');
      });
    fontRequests.set(key, request);
  }
  return fontRequests.get(key);
}
export async function loadDesignFonts(fonts = defaultFonts) {
  await Promise.all([...new Set(fonts)].map(loadFont));
}

// A short-lived picture cache per open designer. Nothing is written to
// browser storage or shared between accounts.
export function pictureStore() {
  const cache = new Map(),
    pending = new Map();
  let active = true;
  const get = source => cache.get(pictureUrl(source));
  function load(source) {
    const url = pictureUrl(source);
    if (cache.has(url)) return Promise.resolve(cache.get(url));
    if (pending.has(url)) return pending.get(url);
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    const work = image
      .decode()
      .then(
        () => {
          if (!active) return;
          if (
            !image.naturalWidth ||
            !image.naturalHeight ||
            image.naturalWidth * image.naturalHeight > 40_000_000
          )
            throw Error('Dieses Bild ist zu groß. Bitte zuerst verkleinern.');
          cache.set(url, image);
          return image;
        },
        () => {
          throw Error('Ein Foto konnte nicht geladen werden. Erneut versuchen oder ersetzen.');
        }
      )
      .finally(() => pending.delete(url));
    pending.set(url, work);
    return work;
  }
  function page(value) {
    const refs = value.layers
      .filter(l => !l.hidden && l.opacity > 0)
      .map(imageSource)
      .filter(Boolean);
    const fonts = value.layers
      .filter(l => (l.type === 'text' || l.type === 'chart') && !l.hidden && l.opacity > 0)
      .flatMap(layer => (layer.type === 'chart' ? [layer.font] : typefaces(layer)));
    if (value.style?.fonts.length) fonts.push(...value.style.fonts);
    return Promise.all([loadDesignFonts(fonts), ...[...new Set(refs)].map(load)]);
  }
  function trim(keep) {
    const used = new Set(keep.flatMap(p => p.layers.map(imageSource).filter(Boolean).map(pictureUrl)));
    for (const url of cache.keys()) if (url.startsWith('/') && !used.has(url)) cache.delete(url);
  }
  return {
    get,
    load,
    page,
    trim,
    close() {
      active = false;
      cache.clear();
    }
  };
}

export async function exportImage(
  page,
  size,
  pictures,
  {type = 'image/jpeg', maxBytes = 8 * 1024 * 1024, quality = 0.95, pixelScale = 1} = {}
) {
  checkCodes(page);
  await pictures.page(page);
  const canvas = document.createElement('canvas');
  try {
    const background =
      type === 'image/jpeg' && page.background === 'transparent' ? '#ffffff' : page.background;
    if (paint(canvas, {...page, background}, size, pictures, {pixelScale}).size)
      throw Error('Bitte die fehlenden Bilder ersetzen.');
    const encode = q =>
      new Promise((resolve, reject) =>
        canvas.toBlob(
          blob => (blob?.size ? resolve(blob) : reject(Error('Bild konnte nicht erstellt werden.'))),
          type,
          q
        )
      );
    let blob = await encode(quality);
    if (type === 'image/jpeg' && blob.size > maxBytes) {
      for (const q of [0.87, 0.75, 0.6, 0.48]) {
        blob = await encode(clamp(q, 0.4, quality));
        if (blob.size <= maxBytes) break;
      }
    }
    if (blob.size > maxBytes) throw Error('Bild zu groß. Bitte JPEG oder ein kleineres Format wählen.');
    return blob;
  } finally {
    canvas.width = canvas.height = 1;
  }
}
