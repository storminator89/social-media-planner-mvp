import {travelTable, pathPoints} from './travel.js';
import {paint} from './render.js';
import {pathLayout} from './text.js';
import {setPageText} from './state.js';

export function letterDraft(page, id, settings) {
  const item = page.layers.find(l => l.id === id);
  if (!item || item.type !== 'text' || item.locked) throw Error('Die Textebene wurde geändert.');
  if (settings.text !== item.text) setPageText(page, id, settings.text);
  item.size = settings.size;
  item.y = settings.y;
  item.h = settings.h;
  delete item.bend;
  if (settings.letterPath) item.letterPath = structuredClone(settings.letterPath);
  else delete item.letterPath;
  return item;
}

function guide(canvas, box, path, index, stroke) {
  const ctx = canvas.getContext('2d');
  const unit = box.width / Math.max(1, canvas.getBoundingClientRect().width);
  ctx.setTransform(canvas.width / box.width, 0, 0, canvas.height / box.height, 0, 0);
  const route = stroke || travelTable(path, box)?.samples || [];
  ctx.save();
  ctx.beginPath();
  for (const p of route) ctx.lineTo(p.x, p.y);
  ctx.setLineDash(stroke ? [] : [4 * unit, 4 * unit]);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (route.length) {
    ctx.strokeStyle = '#ffffffaa';
    ctx.lineWidth = 2.7 * unit;
    ctx.stroke();
    ctx.strokeStyle = stroke ? '#5438ed' : '#5438edb0';
    ctx.lineWidth = 1.4 * unit;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (!stroke)
    for (const [i, p] of pathPoints(path.points, box).entries()) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, unit * (i === index ? 6.6 : 4.2), 0, Math.PI * 2);
      ctx.strokeStyle = '#5e43dc';
      ctx.lineWidth = 3.2 * unit;
      ctx.stroke();
      ctx.fillStyle = i === index ? '#5e43dc' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = 1.25 * unit;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
  ctx.restore();
}

function paper(color) {
  const rgb = parseInt(color.slice(1), 16);
  const value = (rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114;
  return value < 143 ? '#ffffff' : '#202034';
}
export function drawLetterProof(canvas, {settings, item, page, size, pictures, mode, index, stroke}) {
  const copy = structuredClone(page);
  const layer = letterDraft(copy, item.id, settings);
  const whole = mode === 'page';
  const box = whole ? size : {width: item.w, height: layer.h};
  const part = {...layer, x: 0, y: 0, angle: 0, opacity: 1, blend: 'normal'};
  const detail = {background: paper(part.color || '#202034'), layers: [part]};
  const pixelScale = Math.min(1536 / Math.max(box.width, box.height), 1280);
  const missing = paint(canvas, whole ? copy : detail, box, pictures, {pixelScale});
  if (missing.size) throw Error('Ein Foto ist noch nicht verfügbar.');
  if (mode === 'edit' && layer.letterPath) guide(canvas, box, layer.letterPath, index, stroke);
  canvas.dataset.mode = mode;
  if (layer.letterPath && layer.letterPath.points.length > 2)
    return pathLayout(canvas.getContext('2d'), whole ? layer : part).size;
  return layer.size;
}
