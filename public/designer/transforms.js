import {
  center,
  clamp,
  normalizeLayer,
  outerBounds,
  resizeBox,
  rotate,
  rotateItems,
  round,
  scaleItems,
  selectionBox,
  snapMove
} from './layers.js';
import {sourceBox} from './photo-paint.js';
import {panPhoto, zoomPhoto} from './photo-geometry.js';

export function marquee(from, to) {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    w: Math.abs(to.x - from.x),
    h: Math.abs(to.y - from.y),
    angle: 0
  };
}
export function enclosed(layers, rect) {
  return layers
    .filter(l => {
      if (l.hidden || l.locked || !l.opacity) return false;
      const b = outerBounds(l);
      return b.x >= rect.x && b.y >= rect.y && b.x + b.w <= rect.x + rect.w && b.y + b.h <= rect.y + rect.h;
    })
    .map(l => l.id);
}

export function previewTransform(gesture, to, {shiftKey, altKey}, size, scale, marks) {
  const {kind, box, from, items, others, image} = gesture;
  if (kind === 'rotate') {
    const c = center(box);
    const angle = p => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
    let delta = angle(to) - angle(from);
    const target = box.angle + delta;
    const snap = shiftKey ? 15 : 45;
    const nearest = Math.round(target / snap) * snap;
    if (shiftKey || (!altKey && Math.abs(nearest - target) < 3)) delta = nearest - box.angle;
    return {items: rotateItems(items, c, delta), angle: round((delta + box.angle + 720) % 360)};
  }
  if (kind === 'crop' || kind === 'cropZoom') {
    const [item] = items;
    if (!image) return {items};
    const source = sourceBox(image, item.source);
    if (kind === 'crop') return {items: [panPhoto(item, source, from, to)]};
    const c = center(item);
    const length = point => Math.hypot(point.x - c.x, point.y - c.y);
    const distance = Math.max(1, length(from));
    const zoom = (item.zoom * length(to)) / distance;
    return {items: [zoomPhoto(item, source, zoom)]};
  }
  if (kind === 'move') {
    let dx = to.x - from.x,
      dy = to.y - from.y;
    if (shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const {x, y, guides} = snapMove(box, dx, dy, size, others, altKey || shiftKey ? 0 : 4 / scale, marks);
    return {items: items.map(item => normalizeLayer({...item, x: item.x + x, y: item.y + y})), guides};
  }
  const corner = kind.length === 2;
  const proportional = corner ? !shiftKey : shiftKey;
  const guides = [];
  if (!altKey && marks && !proportional && !box.angle) {
    const target = {...to};
    for (const axis of ['x', 'y']) {
      const horizontal = axis === 'x';
      const edge = horizontal ? /[ew]/.test(kind) : /[ns]/.test(kind);
      if (!edge) continue;
      const start = box[axis] + (kind.includes(horizontal ? 'e' : 's') ? box[horizontal ? 'w' : 'h'] : 0);
      const near = start + to[axis] - from[axis];
      const closest = marks[axis]?.reduce(
        (best, mark) => (Math.abs(mark - near) < Math.abs(best - near) ? mark : best),
        Infinity
      );
      if (Math.abs(closest - near) < 4 / scale) {
        target[axis] = from[axis] + closest - start;
        guides.push({axis, value: closest});
      }
    }
    to = target;
  }
  const next = resizeBox(box, kind, from, to, proportional, Math.min(8 / scale, box.w, box.h));
  const result = scaleItems(items, box, next, corner || proportional);
  if (result.length === 1 && result[0].autoHeight && !proportional && ['n', 's'].includes(kind))
    result[0].autoHeight = false;
  return {items: result, dimensions: selectionBox(result), guides};
}

export function gestureFor(s, kind, from, image) {
  const items = s.selected;
  return {
    items,
    kind,
    from,
    box: selectionBox(items),
    image,
    others: s.layers.filter(l => !s.ids.includes(l.id) && !l.hidden && l.opacity).map(outerBounds)
  };
}
