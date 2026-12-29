import {adaptPage} from './templates.js';
import {checkCodes} from './qr-paint.js';
import {paint, exportImage} from './render.js';
import {catalogPdf} from './paper-pdf.js';
import {cropLines} from './paper-layout.js';

export function paperPage(data, plan, index) {
  const page = data.pages[index];
  if (plan.cut !== 5) return page;
  const inset = 18;
  const trim = {id: 'custom', width: plan.size.width - inset * 2, height: plan.size.height - inset * 2};
  const layout = adaptPage(page, data.size, trim);
  for (const item of layout.layers) {
    item.x += inset;
    item.y += inset;
    const background =
      item.type === 'photo'
        ? item.fit !== 'contain'
        : item.type === 'shape' && item.shape === 'rect' && !item.outline;
    if (!background || item.angle || item.radius) continue;
    if (item.x + item.w >= trim.width + inset - 0.5) item.w += inset;
    if (item.y + item.h >= trim.height + inset - 0.5) item.h += inset;
    if (item.x <= inset + 0.5) {
      item.x -= inset;
      item.w += inset;
    }
    if (item.y <= inset + 0.5) {
      item.y -= inset;
      item.h += inset;
    }
  }
  return layout;
}

export function proofSheet(canvas, data, pictures, plan, number, scratch) {
  const sheet = plan.sheets[number];
  const factor = 1340 / Math.max(plan.w, plan.h);
  canvas.width = Math.round(plan.w * factor);
  canvas.height = Math.round(plan.h * factor);
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.imageSmoothingQuality = 'high';
  c.setTransform(canvas.width / plan.w, 0, 0, canvas.height / plan.h, 0, 0);
  let last = -1;
  for (const {clip, image, index} of sheet) {
    if (index !== last) {
      const page = paperPage(data, plan, index);
      const flat = page.background === 'transparent' ? {...page, background: '#ffffff'} : page;
      if (
        paint(scratch, flat, plan.size, pictures, {
          maxSide: Math.max(180, Math.min(1430, Math.ceil(factor * Math.max(image.w, image.h))))
        }).size
      )
        throw Error('Bitte das fehlende Foto auf Seite ' + (index + 1) + ' ersetzen.');
      last = index;
    }
    c.save();
    c.beginPath();
    c.rect(clip.x, clip.y, clip.w, clip.h);
    c.clip();
    c.drawImage(scratch, image.x, image.y, image.w, image.h);
    c.restore();
  }
  c.beginPath();
  c.lineWidth = Math.max(0.12, 0.95 / factor);
  c.strokeStyle = '#1b1b1b';
  for (const [x, y, a, b] of cropLines(plan, sheet)) {
    c.moveTo(x, y);
    c.lineTo(a, b);
  }
  c.stroke();
  if (plan.cut === 5) {
    const t = plan.trim;
    c.lineWidth = 1.5 / factor;
    c.setLineDash([6 / factor, 6 / factor]);
    c.strokeStyle = '#5e34cf';
    c.strokeRect(t.x, t.y, t.w, t.h);
  }
}
export async function paperDocument(plan, data, pictures, progress, signal) {
  const assets = new Map();
  const used = new Set(plan.sheets.flat().map(c => c.index));
  for (const index of used) checkCodes(data.pages[index], index);
  const {pixelScale, quality} = plan;
  const width = Math.max(1, Math.round(plan.size.width * pixelScale));
  const height = Math.max(1, Math.round(plan.size.height * pixelScale));
  let total = 0;
  for (const index of used) {
    signal.throwIfAborted();
    progress(assets.size + 1, used.size);
    const blob = await exportImage(paperPage(data, plan, index), plan.size, pictures, {
      quality,
      pixelScale,
      maxBytes: 24 * 1024 * 1024
    });
    signal.throwIfAborted();
    total += blob.size;
    if (total >= 120 * 1024 * 1024) throw Error('PDF zu groß. Bitte Kompakt oder weniger Seiten wählen.');
    assets.set(index, {blob, width, height});
  }
  return catalogPdf(data.name, plan, assets);
}
