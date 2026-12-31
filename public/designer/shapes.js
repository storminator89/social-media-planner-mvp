import {vectorPaint} from './vector-paint.js';
import {gradientPaint} from './gradients.js';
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
export const shapePaths = {
  leaf: 'M0 100Q0 21 100 0 Q98 88 17 95 L68 34 Z',
  bolt: 'M46 0H93L61 37H93L15 100L39 54H6Z',
  bubble: 'M22 0H78Q100 0 100 27V54Q100 81 78 81H48L17 100L22 81Q0 81 0 54V27Q0 0 22 0Z',
  ticket: 'M0 50 L16 0 H96 Q100 0 100 10V90Q100 100 96 100H16Z',
  ribbon: 'M0 0 H100 L91 50 100 100H0L9 50Z',
  pin: 'M50 100C46 93 9 59 9 34A41 34 0 0 1 91 34C91 59 54 93 50 100Z',
  seal: 'M50 0L100 15V48Q100 79 50 100Q0 79 0 48V15Z',
  drop: 'M50 0Q91 37 91 61C91 113 9 113 9 61Q9 37 50 0Z',
  hex: 'M25 0H75L100 50L75 100H25L0 50Z',
  diamond: 'M50 0L100 50L50 100L0 50Z',
  petal: 'M50 12C84 -22 122 22 87 50C122 78 84 122 50 88C16 122 -22 78 13 50C-22 22 16 -22 50 12Z',
  scallop:
    'M0 12Q0 1 12 1Q25 1 25 12Q25 1 37 1Q50 1 50 12Q50 1 62 1Q75 1 75 12Q75 1 88 1Q100 1 100 12V88Q100 99 88 99Q75 99 75 88Q75 99 62 99Q50 99 50 88Q50 99 37 99Q25 99 25 88Q25 99 12 99Q0 99 0 88Z',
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
export function drawShape(ctx, item, texture) {
  if (item.shape === 'ink') return drawStroke(ctx, item);
  const {w, h, color, shape, radius, outline} = item;
  const ink = (width, height) =>
    texture ? texture() : item.gradient ? gradientPaint(ctx, item.gradient, width, height) : color;
  ctx.fillStyle = ctx.strokeStyle = ink(w, h);
  if (shape === 'vector') return vectorPaint(ctx, item);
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
    if (texture) ctx.fillStyle = ctx.strokeStyle = texture();
    else if (item.gradient)
      ctx.fillStyle = ctx.strokeStyle = gradientPaint(ctx, item.gradient, 100, 100, -50, -50);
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
    if (texture) ctx.strokeStyle = texture();
    else if (item.gradient) ctx.strokeStyle = gradientPaint(ctx, item.gradient, 100, 100, -50, -50);
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 49, 21, (i * Math.PI) / 12, 0, Math.PI * 2);
      ctx.stroke();
    }
    return;
  } else if (shape === 'haze' || shape === 'wash') {
    if (item.gradient || texture) {
      ctx.fillRect(0, 0, w, h);
      return;
    }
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
  } else if (Object.hasOwn(shapePaths, shape)) {
    ctx.scale(w / 100, h / 100);
    ctx.lineWidth = 3.4;
    if (item.gradient || texture) ctx.fillStyle = ctx.strokeStyle = ink(100, 100);
    const path = new Path2D(shapePaths[shape]);
    if (outline) ctx.stroke(path);
    else ctx.fill(path);
    return;
  }
  if (outline) ctx.stroke();
  else ctx.fill();
}
