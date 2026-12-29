import {tickSizes} from './guide-math.js';

// Draw only the visible stretch, including while panning a magnified design.
// Never put guides in the artwork canvas or an exported bitmap.
export function rulerScale(canvas, axis, offset, scale, length) {
  const {width: w, height: h} = canvas.getBoundingClientRect();
  const vertical = axis === 'y',
    span = vertical ? h : w,
    depth = vertical ? w : h;
  if (w < 1 || h < 1) return;
  const d = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * d);
  canvas.height = Math.round(h * d);
  const c = canvas.getContext('2d');
  c.scale(d, d);
  if (vertical) c.transform(0, 1, 1, 0, 0, 0);
  c.fillStyle = '#f8f9fc';
  c.fillRect(0, 0, span, depth);
  c.fillStyle = '#ebeafb';
  c.fillRect(offset, 0, length * scale, depth);
  const {major, minor} = tickSizes(scale);
  const first = Math.max(0, Math.ceil(-offset / (scale * minor)));
  const end = Math.floor(Math.min(span - offset, length * scale) / (scale * minor));
  c.font = '500 10px sans-serif';
  c.textAlign = 'left';
  for (let i = first; i <= end; i++) {
    const x = Math.round(offset + i * minor * scale);
    const main = i % 10 === 0;
    const h = main ? 10 : i % 5 === 0 ? 7 : 4;
    c.fillStyle = main ? '#696389' : '#abaac5';
    c.fillRect(x, depth - h, 1, h);
    if (!main) continue;
    c.save();
    if (vertical) {
      c.translate(x + 4, 11);
      c.scale(1, -1);
      c.translate(0, 7);
    } else c.translate(x + 3, 11);
    c.fillStyle = '#504b6d';
    c.fillText(String(Math.round(i * minor)), 0, 0);
    c.restore();
  }
}
export function gapMarks(root, {axis, gaps}, scale) {
  const horizontal = axis === 'x';
  for (const {from, to, level} of gaps) {
    const el = document.createElement('i');
    el.className = 'gd-gap-size gd-gap-' + axis;
    const start = from * scale,
      size = (to - from) * scale,
      at = level * scale;
    el.style[horizontal ? 'left' : 'top'] = start + 'px';
    el.style[horizontal ? 'width' : 'height'] = size + 'px';
    el.style[horizontal ? 'top' : 'left'] = at + 'px';
    const label = document.createElement('b');
    label.textContent = String(Math.round((to - from) * 10) / 10);
    el.append(label);
    root.append(el);
  }
}
