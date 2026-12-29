import {center, normalizeLayer, rotate} from './layers.js';
import {strokeGeometry, strokeWidth, localPath, midpoint} from './stroke-geometry.js';
import {curvePreset} from './stroke-curves.js';

function absolute(item) {
  return localPath(item).map(({x, y}) => ({x: x + item.x, y: y + item.y}));
}
function withPoints(item, points, smooth) {
  const box = strokeGeometry(points, item.stroke.brush, strokeWidth(item), smooth);
  const next = rotate(center(box), center(item), item.angle);
  return normalizeLayer({...item, ...box, x: next.x - box.w * 0.5, y: next.y - box.h * 0.5});
}
export function reshapeStroke(item, kind) {
  const curve = curvePreset(absolute(item), kind);
  return curve ? withPoints(item, curve.points, curve.smooth) : item;
}
function closed(points) {
  const a = points[0],
    b = points.at(-1);
  return points.length > 3 && Math.hypot(a.x - b.x, a.y - b.y) < 0.2;
}
export function controlPoints(item, scale) {
  const path = absolute(item);
  if (path.length < 2) return [];
  const loop = closed(path);
  const last = path.length - 1;
  const step = Math.max(1, Math.ceil(last / 14));
  const show = [];
  function add(point, index) {
    const p = rotate(point, center(item), item.angle);
    if (show.some(n => Math.hypot(p.x - n.x, p.y - n.y) * scale < 18)) return;
    show.push({...p, index});
  }
  add(path[0], 0);
  if (!loop) add(path[last], last);
  if (last === 1) add(midpoint(path[0], path[1]), -1);
  for (let i = step; i < last; i += step) add(path[i], i);
  return show;
}
export function moveControl(item, index, dx, dy) {
  const path = absolute(item);
  const delta = rotate({x: dx, y: dy}, {x: 0, y: 0}, -item.angle);
  const add = (p, k) => ({x: p.x + k * delta.x, y: p.y + k * delta.y});
  if (index === -1 && path.length === 2) {
    path.splice(1, 0, add(midpoint(path[0], path[1]), 1));
    return withPoints(item, path, true);
  }
  if (!path[index]) return item;
  const loop = closed(path),
    last = path.length - 1;
  const reach = Math.ceil(last / 14);
  const points = path.map((p, i) => {
    const d = Math.abs(i - index),
      offset = loop ? Math.min(d, last - d) : d;
    if (!loop && (i === 0 || i === last) && i !== index) return p;
    return add(p, Math.max(0, 1 - offset / reach));
  });
  return withPoints(item, points, item.stroke.smooth);
}
export function nudgeControl(ctx, e) {
  const target = e.target.closest('[data-ink-point]');
  const {s} = ctx;
  if (!target || ctx.panel !== 'stroke' || s.item?.shape !== 'ink' || s.locked) return false;
  const dirs = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  if (!Object.hasOwn(dirs, e.key)) return false;
  e.preventDefault();
  const index = Number(target.dataset.inkPoint),
    [x, y] = dirs[e.key],
    distance = e.shiftKey ? 10 : 1;
  s.patch(moveControl(s.item, index, x * distance, y * distance), 'stroke-point-' + index);
  if (index === -1) ctx.root.querySelector('[data-ink-point="1"]')?.focus({preventScroll: true});
  return true;
}
export function drawControls(container, item, scale) {
  if (!item) {
    if (container.firstChild) container.replaceChildren();
    return;
  }
  const nodes = new Map([...container.children].map(c => [+c.dataset.inkPoint, c]));
  const points = controlPoints(item, scale);
  for (const {x, y, index} of points) {
    let el = nodes.get(index);
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'gd-stroke-node';
      el.dataset.inkPoint = index;
      el.title =
        index < 0
          ? 'Linie biegen'
          : index === 0
            ? 'Anfang verschieben'
            : index === item.stroke.points.length / 2 - 1
              ? 'Ende verschieben'
              : 'Kurve anpassen';
      el.setAttribute('aria-label', el.title);
      container.append(el);
    }
    nodes.delete(index);
    el.style.left = x * scale + 'px';
    el.style.top = y * scale + 'px';
  }
  for (const el of nodes.values()) el.remove();
}
