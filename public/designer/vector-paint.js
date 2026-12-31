import {vectorLimits} from '../workflows/design-model.mjs';
const unit = vectorLimits.precision;

// Every knot carries its absolute point, incoming and outgoing control
// points, in that order. Keeping these as numbers works on the canvas,
// in exports and for hit-testing even when the shape is stretched.
export function vectorTrace(ctx, item) {
  const x = item.w / unit,
    y = item.h / unit;
  for (const {closed, knots: k} of item.vector.paths) {
    ctx.moveTo(k[0] * x, k[1] * y);
    const end = k.length + (closed ? 6 : 0);
    for (let i = 6; i < end; i += 6) {
      const j = i % k.length;
      if (k[i - 2] === k[i - 6] && k[i - 1] === k[i - 5] && k[j + 2] === k[j] && k[j + 3] === k[j + 1])
        ctx.lineTo(k[j] * x, k[j + 1] * y);
      else ctx.bezierCurveTo(k[i - 2] * x, k[i - 1] * y, k[j + 2] * x, k[j + 3] * y, k[j] * x, k[j + 1] * y);
    }
    if (closed) ctx.closePath();
  }
}
function strokeConfig(ctx, item) {
  ctx.lineWidth = (item.vector.thickness * Math.max(item.w, item.h)) / unit;
  ctx.lineJoin = item.vector.join;
  ctx.lineCap = item.vector.cap;
  ctx.miterLimit = 4;
}
export function vectorPaint(ctx, item) {
  ctx.beginPath();
  vectorTrace(ctx, item);
  if (!item.outline) ctx.fill(item.vector.rule);
  else {
    strokeConfig(ctx, item);
    ctx.stroke();
  }
}
let probe;
export function vectorHit(item, x, y) {
  if (typeof document === 'undefined') return x >= 0 && y >= 0 && x <= item.w && y <= item.h;
  probe ??= document.createElement('canvas').getContext('2d');
  probe.beginPath();
  vectorTrace(probe, item);
  if (!item.outline) return probe.isPointInPath(x, y, item.vector.rule);
  strokeConfig(probe, item);
  probe.lineWidth = Math.max(5, probe.lineWidth);
  return probe.isPointInStroke(x, y);
}
