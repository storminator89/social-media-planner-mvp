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
import {photoPlacement, sourceBox} from './render.js';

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

export function previewTransform(gesture, to, {shiftKey, altKey}, size, scale) {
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
  if (kind === 'crop') {
    const [item] = items;
    if (!image) return {items};
    const c = center(item);
    const a = rotate(from, c, -item.angle),
      b = rotate(to, c, -item.angle);
    const {w, h} = photoPlacement(item, sourceBox(image, item.source));
    const panX =
      Math.abs(w - item.w) < 0.01
        ? 0.5
        : clamp(item.panX + ((b.x - a.x) * (item.flip ? -1 : 1)) / (item.w - w), 0, 1);
    const panY = Math.abs(h - item.h) < 0.01 ? 0.5 : clamp(item.panY + (b.y - a.y) / (item.h - h), 0, 1);
    return {items: [{...item, panX, panY}]};
  }
  if (kind === 'move') {
    let dx = to.x - from.x,
      dy = to.y - from.y;
    if (shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const {x, y, guides} = snapMove(box, dx, dy, size, others, altKey || shiftKey ? 0 : 4 / scale);
    return {items: items.map(item => normalizeLayer({...item, x: item.x + x, y: item.y + y})), guides};
  }
  const corner = kind.length === 2;
  const proportional = corner ? !shiftKey : shiftKey;
  const next = resizeBox(box, kind, from, to, proportional, Math.min(8 / scale, box.w, box.h));
  const result = scaleItems(items, box, next, corner || proportional);
  return {items: result, dimensions: selectionBox(result)};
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
