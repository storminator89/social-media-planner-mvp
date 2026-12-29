import {drawStroke} from './stroke-paint.js';
// Paths use the layer's own coordinate system so handles match the result.
export function boxPath(ctx, w, h, radius) {
  ctx.beginPath();
  if (radius === 50) ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else ctx.roundRect(0, 0, w, h, (Math.min(w, h) * radius) / 100);
}
function star(ctx, w, h, n, inset) {
  for (let i = 0; i < 2 * n; i++) {
    const r = i % 2 ? inset : 1,
      a = (Math.PI * i) / n;
    const x = ((1 + r * Math.sin(a)) * w) / 2,
      y = ((1 - r * Math.cos(a)) * h) / 2;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
const paths = {
  triangle: 'M50 0 L100 100 H0 Z',
  spark: 'M50 0 C56 38 62 44 100 50 C62 56 56 62 50 100 C44 62 38 56 0 50 C38 44 44 38 50 0 Z',
  arrow: 'M0 43 H75 L46 10 L56 0 L100 50 L56 100 L46 90 L75 57 H0 Z',
  heart: 'M50 100 C20 74 0 56 0 30 C0 -3 32 -10 50 15 C68 -10 100 -3 100 30 C100 56 80 74 50 100Z',
  arch: 'M0 100 V50 A50 50 0 0 1 100 50 V100Z',
  quote:
    'M0 100 V57 Q0 16 40 0 L45 14 Q24 25 23 48 H44 V100 Z M55 100 V57 Q55 16 95 0 L100 14 Q79 25 78 48 H99 V100 Z',
  wave: 'M0 52 C18 -22 31 -8 50 38 S80 95 100 5 V48 C82 122 69 108 50 62 S20 5 0 95Z',
  scribble:
    'M2 32 Q31 -1 90 8 Q97 10 93 23 Q86 33 31 65 Q64 48 94 52 Q100 56 96 65 Q83 77 55 95 Q63 83 77 72 Q52 73 18 98 Q6 97 8 82 Q16 65 67 30 Q31 39 5 46Z'
};
export function drawShape(ctx, item) {
  if (item.shape === 'ink') return drawStroke(ctx, item);
  const {w, h, color, shape, radius, outline} = item;
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = Math.min(w, h) * 0.034;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (shape === 'rect' || shape === 'line') boxPath(ctx, w, h, radius);
  else if (shape === 'ellipse' || shape === 'ring') {
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    if (shape === 'ring') {
      ctx.moveTo(0.88 * w, h / 2);
      ctx.ellipse(w / 2, h / 2, 0.38 * w, 0.38 * h, 0, 0, Math.PI * 2, true);
    }
  } else if (shape === 'star' || shape === 'burst')
    star(ctx, w, h, shape === 'star' ? 5 : 18, shape === 'star' ? 0.46 : 0.84);
  else if (shape === 'sun' || shape === 'flower') {
    const n = shape === 'sun' ? 18 : 10;
    ctx.translate(w / 2, h / 2);
    ctx.scale(w / 100, h / 100);
    ctx.lineWidth = 2;
    for (let i = 0; i < n; i++) {
      ctx.rotate((2 * Math.PI) / n);
      if (shape === 'sun') ctx.rect(-3, -50, 6, 26);
      else {
        ctx.moveTo(12, -27);
        ctx.ellipse(0, -27, 12, 23, 0, 0, Math.PI * 2);
      }
    }
    ctx.moveTo(20, 0);
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
  } else if (shape === 'dots' || shape === 'checkers') {
    const n = shape === 'dots' ? 8 : 6;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if (shape === 'dots') {
          ctx.moveTo((w * (i + 0.73)) / n, (h * (j + 0.5)) / n);
          ctx.ellipse(
            (w * (i + 0.5)) / n,
            (h * (j + 0.5)) / n,
            (w * 0.23) / n,
            (h * 0.23) / n,
            0,
            0,
            Math.PI * 2
          );
        } else if ((i + j) % 2 === 0) ctx.rect((i * w) / n, (j * h) / n, w / n + 0.1, h / n + 0.1);
      }
  } else if (shape === 'stripes') {
    for (let i = 0; i < 9; i++) ctx.rect((2 * i * w) / 17, 0, w / 17, h);
  } else if (shape === 'orbit') {
    ctx.lineWidth = Math.min(w, h) * 0.009;
    ctx.translate(w / 2, h / 2);
    ctx.scale(w / 100, h / 100);
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 49, 21, (i * Math.PI) / 12, 0, Math.PI * 2);
      ctx.stroke();
    }
    return;
  } else if (shape === 'haze' || shape === 'wash') {
    ctx.scale(w / 100, h / 100);
    const g =
      shape === 'haze'
        ? ctx.createRadialGradient(50, 50, 0, 50, 50, 50)
        : ctx.createLinearGradient(0, 100, 0, 0);
    g.addColorStop(0, color);
    g.addColorStop(1, color + '00');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 100, 100);
    return;
  } else if (Object.hasOwn(paths, shape)) {
    ctx.scale(w / 100, h / 100);
    ctx.lineWidth = 3.4;
    const path = new Path2D(paths[shape]);
    if (outline) ctx.stroke(path);
    else ctx.fill(path);
    return;
  }
  if (outline) ctx.stroke();
  else ctx.fill();
}
