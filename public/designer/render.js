import {designArtwork, designFonts, marketArtwork} from '../workflows/design-model.mjs';
import {radians, clamp} from './layers.js';
import {boxPath, drawShape} from './shapes.js';
import {drawText, clearTextMeasurements} from './text.js';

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

export function sourceBox(image, source) {
  const index = marketArtwork.indexOf(source.slice(4));
  const width = image.naturalWidth || image.width,
    height = image.naturalHeight || image.height;
  if (index < 0) return {x: 0, y: 0, w: width, h: height};
  const w = width / 3,
    h = height / 2;
  return {x: (index % 3) * w + 1, y: Math.floor((index % 6) / 3) * h + 1, w: w - 2, h: h - 2};
}
export function photoPlacement(item, box) {
  const fit = item.fit === 'cover' ? Math.max : Math.min;
  const scale =
    fit(item.w / box.w, item.h / box.h) * item.zoom * (item.matte && item.fit === 'contain' ? 0.84 : 1);
  const w = box.w * scale,
    h = box.h * scale;
  return {w, h, x: (item.w - w) * item.panX, y: (item.h - h) * item.panY};
}
function drawPhoto(ctx, item, image) {
  const {w, h} = item;
  boxPath(ctx, w, h, item.radius);
  ctx.clip();
  if (!image) {
    ctx.fillStyle = '#e7e5ef';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#9690a9';
    ctx.lineWidth = Math.min(w, h) * 0.014;
    ctx.beginPath();
    ctx.moveTo(w * 0.37, h * 0.6);
    ctx.lineTo(w * 0.45, h * 0.45);
    ctx.lineTo(w * 0.51, h * 0.54);
    ctx.lineTo(w * 0.55, h * 0.5);
    ctx.lineTo(w * 0.63, h * 0.6);
    ctx.closePath();
    ctx.stroke();
    return;
  }
  if (item.flip) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  const src = sourceBox(image, item.source);
  const target = photoPlacement(item, src);
  if (item.matte) {
    // Keep the backing as part of the logo, including on resize and rotation.
    const inset = Math.min(w, h) * 0.08;
    const x = Math.max(target.x - inset, 0),
      y = Math.max(target.y - inset, 0);
    ctx.fillStyle = item.matte === 'light' ? '#ffffff' : '#17172b';
    ctx.beginPath();
    ctx.roundRect(x, y, Math.min(w - x, target.w + inset * 2), Math.min(h - y, target.h + inset * 2), inset * 1.6);
    ctx.fill();
  }
  if (item.brightness !== 1 || item.contrast !== 1 || item.saturation !== 1) {
    ctx.filter = `brightness(${item.brightness}) contrast(${item.contrast}) saturate(${item.saturation})`;
  }
  // Restrict the source rectangle as well as clipping the frame, avoiding
  // enormous intermediate surfaces with zoomed, filtered artwork.
  const x = Math.max(target.x, 0),
    y = Math.max(target.y, 0);
  const dw = Math.min(target.x + target.w, w) - x,
    dh = Math.min(target.y + target.h, h) - y;
  const sx = src.w / target.w,
    sy = src.h / target.h;
  if (dw > 0 && dh > 0)
    ctx.drawImage(image, src.x + (x - target.x) * sx, src.y + (y - target.y) * sy, dw * sx, dh * sy, x, y, dw, dh);
}
export function drawLayer(ctx, item, image) {
  if (item.hidden || !item.opacity) return;
  ctx.save();
  ctx.globalAlpha = item.opacity;
  ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
  ctx.rotate(radians(item.angle));
  ctx.translate(-item.w / 2, -item.h / 2);
  try {
    if (item.type === 'text') drawText(ctx, item);
    else if (item.type === 'shape') drawShape(ctx, item);
    else drawPhoto(ctx, item, image);
  } finally {
    ctx.restore();
  }
}

export function paint(canvas, page, size, pictures, {maxSide, omit} = {}) {
  const scale = maxSide ? Math.min(1, maxSide / Math.max(size.width, size.height)) : 1;
  const width = Math.max(1, Math.round(size.width * scale)),
    height = Math.max(1, Math.round(size.height * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(width / size.width, 0, 0, height / size.height, 0, 0);
  ctx.clearRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = 'high';
  if (page.background !== 'transparent') {
    ctx.fillStyle = page.background;
    ctx.fillRect(0, 0, size.width, size.height);
  }
  const missing = new Set();
  for (const item of page.layers) {
    if (item.id === omit || item.hidden || !item.opacity) continue;
    const picture = item.type === 'photo' ? pictures?.get(item.source) : null;
    if (item.type === 'photo' && !picture) missing.add(item.source);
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
          if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40_000_000)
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
    const refs = value.layers.filter(l => l.type === 'photo' && !l.hidden && l.opacity > 0).map(l => l.source);
    const fonts = value.layers.filter(l => l.type === 'text' && !l.hidden && l.opacity > 0).map(l => l.font);
    return Promise.all([loadDesignFonts(fonts), ...[...new Set(refs)].map(load)]);
  }
  function trim(keep) {
    const used = new Set(
      keep.flatMap(p => p.layers.filter(l => l.type === 'photo').map(l => pictureUrl(l.source)))
    );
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
  {type = 'image/jpeg', maxBytes = 8 * 1024 * 1024, quality = 0.95} = {}
) {
  await pictures.page(page);
  const canvas = document.createElement('canvas');
  try {
    const background = type === 'image/jpeg' && page.background === 'transparent' ? '#ffffff' : page.background;
    if (paint(canvas, {...page, background}, size, pictures).size)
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
