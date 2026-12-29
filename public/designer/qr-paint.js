import {qrMatrix} from './qr-matrix.js';

// Each code owns an opaque four-module quiet zone. Keep finder, timing and
// alignment marks intact even when the decorative dots option is selected.
export const quietZone = 4;
const last = new WeakMap();
function tileFor(ctx, item) {
  const {link, qrInk, qrPaper, pattern} = item;
  const key = [link, qrInk, qrPaper, pattern].join('\n');
  if (last.get(ctx)?.key === key) return last.get(ctx).canvas;
  const {size, bits, fixed} = qrMatrix(link);
  const unit = pattern === 'square' ? 1 : 8;
  const tile = document.createElement('canvas');
  tile.width = tile.height = (size + quietZone * 2) * unit;
  const g = tile.getContext('2d');
  g.fillStyle = qrPaper;
  g.fillRect(0, 0, tile.width, tile.height);
  g.fillStyle = qrInk;
  g.translate(quietZone * unit, quietZone * unit);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const slot = y * size + x;
      if (!bits[slot]) continue;
      if (fixed[slot] || pattern === 'square') {
        g.fillRect(x * unit, y * unit, unit, unit);
      } else {
        g.beginPath();
        if (pattern === 'dots') g.arc((x + 0.5) * unit, (y + 0.5) * unit, unit * 0.49, 0, Math.PI * 2);
        else g.roundRect(x * unit, y * unit, unit, unit, unit * 0.28);
        g.fill();
      }
    }
  last.set(ctx, {key, canvas: tile});
  return tile;
}
function emptyCode(ctx, item, side) {
  ctx.scale(side / 100, side / 100);
  ctx.fillStyle = item.qrPaper;
  ctx.fillRect(0, 0, 100, 100);
  ctx.fillStyle = ctx.strokeStyle = item.qrInk;
  ctx.lineWidth = 4;
  for (const [x, y] of [
    [11, 11],
    [71, 11],
    [11, 71]
  ]) {
    ctx.strokeRect(x, y, 18, 18);
    ctx.fillRect(x + 6, y + 6, 6, 6);
  }
  ctx.font = '700 13px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('QR-Link', 50, 50, 73);
  ctx.fillRect(69, 78, 20, 4);
  ctx.fillRect(77, 70, 4, 20);
}
export function drawQr(ctx, item) {
  const side = Math.min(item.w, item.h);
  ctx.save();
  try {
    ctx.translate((item.w - side) / 2, (item.h - side) / 2);
    if (!item.link) return emptyCode(ctx, item, side);
    const tile = tileFor(ctx, item);
    ctx.imageSmoothingEnabled = item.pattern !== 'square';
    ctx.drawImage(tile, 0, 0, side, side);
  } finally {
    ctx.restore();
  }
}

export function checkCodes(page, index) {
  if (!page.layers.some(l => l.type === 'qr' && !l.hidden && l.opacity > 0 && !l.link)) return;
  const where = Number.isInteger(index) ? ' auf Seite ' + (index + 1) : '';
  throw Error('Bitte den QR-Link' + where + ' ergänzen oder die Ebene ausblenden.');
}
