import {localPath, strokeWidth, arrowHead, tracePath, midpoint} from './stroke-geometry.js';
function line(ctx, points, smooth) {
  if (points.length < 2) return;
  ctx.moveTo(points[0].x, points[0].y);
  if (!smooth || points.length < 3) {
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  } else {
    for (let i = 1; i < points.length - 1; i++) {
      const b = points[i],
        c = midpoint(b, points[i + 1]);
      ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
    }
    ctx.lineTo(points.at(-1).x, points.at(-1).y);
  }
}
function taperedInk(ctx, path, width) {
  let length = 0;
  const lengths = path.map((p, i) => {
    if (i) length += Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y);
    return length;
  });
  if (length < width * 0.3) return false;
  const a = [],
    b = [];
  for (const [i, p] of path.entries()) {
    const prev = path[i - 1] || p,
      next = path[i + 1] || p;
    const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    const t = lengths[i] / length;
    const radius = width * (0.08 + 0.42 * Math.pow(Math.sin(Math.PI * t), 0.68));
    const dx = Math.cos(angle) * radius,
      dy = Math.sin(angle) * radius;
    a.push({x: p.x - dy, y: p.y + dx});
    b.push({x: p.x + dy, y: p.y - dx});
  }
  ctx.beginPath();
  line(ctx, [...a, ...b.reverse()], false);
  ctx.closePath();
  ctx.fill();
  return true;
}
export function paintStroke(ctx, path, {brush, smooth, color, width}) {
  if (!path.length) return;
  const start = path[0];
  const single = path.length === 1 || path.every(p => p.x === start.x && p.y === start.y);
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = brush === 'marker' ? 'square' : 'round';
  ctx.lineWidth = width;
  if (brush === 'marker') ctx.globalAlpha *= 0.48;
  if (brush === 'brush' && !single && taperedInk(ctx, tracePath(path, smooth), width)) return;
  ctx.beginPath();
  if (!single) {
    line(ctx, path, smooth);
    if (brush === 'arrow') line(ctx, arrowHead(path, width), false);
  }
  const draw = (weight, ink = color) => {
    if (single) {
      ctx.beginPath();
      ctx.fillStyle = ink;
      ctx.arc(start.x, start.y, weight / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.lineWidth = weight;
    ctx.strokeStyle = ink;
    ctx.stroke();
  };
  if (brush === 'neon') {
    const alpha = ctx.globalAlpha;
    for (const [factor, opacity] of [
      [3.5, 0.1],
      [2.5, 0.18],
      [1.65, 0.4],
      [1, 0.95]
    ]) {
      ctx.globalAlpha = alpha * opacity;
      draw(width * factor);
    }
    ctx.globalAlpha = alpha;
    draw(width * 0.4, '#ffffff');
    return;
  }
  const unit = Math.max(0.75, width);
  if (brush === 'dots') ctx.setLineDash([0.01, unit * 2.15]);
  if (brush === 'dashes') ctx.setLineDash([unit * 2.7, unit * 1.9]);
  draw(width);
}
export function drawStroke(ctx, item) {
  paintStroke(ctx, localPath(item), {
    brush: item.stroke.brush,
    smooth: item.stroke.smooth,
    color: item.color,
    width: strokeWidth(item)
  });
}
