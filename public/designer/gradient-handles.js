import {handles, moveHandle, legacyFill, assignFill, fillBox, supportsGradient} from './gradients.js';
export function gradientsFor(s) {
  if (s.ids.length && !supportsGradient(s.item)) return null;
  const layer = s.item || s.page;
  const fill = legacyFill(layer);
  return fill ? {layer, fill, box: fillBox(layer, s.size)} : null;
}
export function drawFillAxis(root, active, scale) {
  root.hidden = !active;
  if (!active) return;
  const {box, fill} = active;
  if (!root.firstChild) {
    const line = document.createElement('span');
    root.append(line);
    for (const [index, name] of ['Verlaufsanfang', 'Verlaufsende'].entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.gradPoint = index;
      button.title = name + ' verschieben';
      button.setAttribute('aria-label', button.title);
      root.append(button);
    }
  }
  const [line, a, b] = root.children;
  const [start, end] = handles(fill, box);
  const place = (elem, p) => {
    elem.style.left = p.x * scale + 'px';
    elem.style.top = p.y * scale + 'px';
  };
  place(line, start);
  place(a, start);
  place(b, end);
  const dx = end.x - start.x,
    dy = end.y - start.y;
  line.style.width = Math.hypot(dx, dy) * scale + 'px';
  line.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
  a.style.backgroundColor = fill.stops[0].color;
  b.style.backgroundColor = fill.stops.at(-1).color;
}

export function previewAxis(drag, point) {
  const {layer, box, fill, index, from} = drag;
  const base = handles(fill, box)[index];
  const gradient = moveHandle(fill, box, index, {x: base.x + point.x - from.x, y: base.y + point.y - from.y});
  return layer.type ? {items: [{...layer, gradient}], gradient} : {gradient};
}

export function nudgeAxis(ctx, e) {
  const el = e.target.closest('[data-grad-point]');
  if (!el || ctx.panel !== 'gradient') return false;
  const dirs = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  if (!Object.hasOwn(dirs, e.key)) return false;
  const {s} = ctx,
    active = gradientsFor(s);
  if (!active) return false;
  const index = Number(el.dataset.gradPoint),
    [x, y] = dirs[e.key];
  const {box, fill, layer} = active;
  const from = handles(fill, box)[index];
  const step = Math.max(1, Math.max(box.w, box.h) / 1000) * (e.shiftKey ? 10 : 1);
  const result = moveHandle(fill, box, index, {x: from.x + step * x, y: from.y + step * y});
  e.preventDefault();
  s.change(() => assignFill(layer, result), {key: 'axis/' + (layer.id || 'page') + '/' + index});
  return true;
}
