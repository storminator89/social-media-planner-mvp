import {vectorHit} from './vector-paint.js';
import {spacingSnap} from './spacing-snaps.js';
import {strokeHit} from './stroke-geometry.js';
import {chartDefaults} from './chart-data.js';
import {designLimits, qrDefaults} from '../workflows/design-model.mjs';
import {frameContains} from './frames.js';

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const round = n => Math.round(n * 100) / 100;
export const uid = () => crypto.randomUUID();
export const radians = n => (n * Math.PI) / 180;
export const degrees = n => round(((((n + 180) % 360) + 360) % 360) - 180);
export const center = ({x, y, w, h}) => ({x: x + w / 2, y: y + h / 2});
export const shorter = size => Math.min(size.width, size.height);

export function createLayer(type, box, properties = {}) {
  const standard =
    type === 'text'
      ? {
          text: 'Neue Überschrift',
          font: 'sans',
          size: Math.max(1, box.h * 0.8),
          color: '#161631',
          bold: true,
          italic: false,
          underline: false,
          strike: false,
          align: 'center',
          leading: 1.04,
          tracking: 0,
          effect: 'none',
          accent: '#ffd990',
          marks: []
        }
      : type === 'photo'
        ? {
            source: 'art:bloom',
            radius: 0,
            fit: 'cover',
            zoom: 1,
            panX: 0.5,
            panY: 0.5,
            flip: false,
            brightness: 1,
            contrast: 1,
            saturation: 1
          }
        : type === 'chart'
          ? chartDefaults()
          : type === 'qr'
            ? qrDefaults
            : type === 'blank'
              ? {}
              : {shape: 'rect', color: '#7057e6', radius: 0, outline: false};
  return normalizeLayer({
    id: properties.id || uid(),
    type,
    ...box,
    angle: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    ...standard,
    ...properties
  });
}

export function normalizeLayer(item) {
  for (const key of ['x', 'y']) item[key] = round(clamp(item[key], -16384, 16384));
  for (const key of ['w', 'h']) item[key] = round(clamp(item[key], 1, 16384));
  item.angle = degrees(item.angle);
  if (item.type === 'text') item.size = round(clamp(item.size, 1, 4096));
  return item;
}

export function pageLayersAllowed(data, count, index = 0) {
  return (
    data.pages[index].layers.length + count <= designLimits.layers &&
    data.pages.reduce((n, page) => n + page.layers.length, 0) + count <= designLimits.total
  );
}

export function centerBox(size, width, height, x = 0.5, y = 0.5) {
  return {x: size.width * x - width / 2, y: size.height * y - height / 2, w: width, h: height};
}

export function rotate(point, pivot, angle) {
  const c = Math.cos(radians(angle)),
    s = Math.sin(radians(angle)),
    dx = point.x - pivot.x,
    dy = point.y - pivot.y;
  return {x: pivot.x + dx * c - dy * s, y: pivot.y + dx * s + dy * c};
}
export function outerBounds(box) {
  const c = center(box),
    s = Math.abs(Math.sin(radians(box.angle || 0))),
    cos = Math.abs(Math.cos(radians(box.angle || 0)));
  const w = box.w * cos + box.h * s,
    h = box.h * cos + box.w * s;
  return {x: c.x - w / 2, y: c.y - h / 2, w, h};
}
export function union(items) {
  const bounds = items.map(outerBounds);
  const x = Math.min(...bounds.map(b => b.x)),
    y = Math.min(...bounds.map(b => b.y));
  return {
    x,
    y,
    w: Math.max(...bounds.map(b => b.x + b.w)) - x,
    h: Math.max(...bounds.map(b => b.y + b.h)) - y,
    angle: 0
  };
}
export function selectionBox(items) {
  if (!items.length) return null;
  if (items.length > 1) return union(items);
  const {x, y, w, h, angle} = items[0];
  return {x, y, w, h, angle};
}

export function containsPoint(item, point) {
  const p = rotate(point, center(item), -item.angle);
  if (item.shape === 'vector') return vectorHit(item, p.x - item.x, p.y - item.y);
  if (item.shape === 'ink') return strokeHit(item, p.x - item.x, p.y - item.y);
  const x = (p.x - item.x) / item.w,
    y = (p.y - item.y) / item.h;
  if (x < 0 || x > 1 || y < 0 || y > 1) return false;
  if (item.type === 'photo') return frameContains(item, x, y);
  const r = Math.hypot(x - 0.5, y - 0.5);
  if (item.shape === 'ellipse' || item.shape === 'ring') {
    return r <= 0.5 && (!(item.outline || item.shape === 'ring') || r >= 0.36);
  }
  if (item.shape === 'rect' && item.outline) return Math.min(x, y, 1 - x, 1 - y) < 0.08;
  return true;
}
export function hits(layers, point) {
  return layers
    .filter(
      item =>
        item.type !== 'blank' &&
        !item.hidden &&
        !item.locked &&
        item.opacity > 0 &&
        containsPoint(item, point)
    )
    .reverse();
}
export function findGroup(layers, item) {
  return item?.group ? layers.filter(l => l.group === item.group && !l.hidden) : item ? [item] : [];
}

// Work from the snapshot at pointerdown. Incremental deltas cause drift
// when the pointer leaves a snap guide or crosses a rotation boundary.
export function snapMove(box, dx, dy, size, others, threshold, marks) {
  const rect = outerBounds(box),
    guides = [];
  const sides = (start, len) => [start + len / 2, start, start + len];
  function snap(value, axis, length, max) {
    const from = sides(rect[axis] + value, rect[length]);
    const targets = [
      ...(marks?.[axis] || []),
      max / 2,
      0,
      max,
      ...others.flatMap(o => sides(o[axis], o[length]))
    ];
    let best = threshold,
      delta = 0,
      guide;
    for (const to of targets) {
      if (to < 0 || to > max) continue;
      for (const start of from)
        if (Math.abs(to - start) < best) {
          best = Math.abs(to - start);
          delta = to - start;
          guide = to;
        }
    }
    const spacing = spacingSnap({...rect, x: rect.x + dx, y: rect.y + dy}, others, axis, threshold);
    if (spacing && Math.abs(spacing.delta) <= best) {
      guides.push(spacing);
      return value + spacing.delta;
    }
    if (guide !== undefined) guides.push({axis, value: guide});
    return value + delta;
  }
  const visible = Math.min(shorter(size) * 0.035, rect.w * 0.5, rect.h * 0.5);
  const x = clamp(snap(dx, 'x', 'w', size.width), visible - rect.w - rect.x, size.width - visible - rect.x);
  const y = clamp(snap(dy, 'y', 'h', size.height), visible - rect.h - rect.y, size.height - visible - rect.y);
  return {x, y, guides};
}
export function resizeBox(box, handle, from, to, proportional, min) {
  const pivot = center(box),
    start = rotate(from, pivot, -box.angle),
    end = rotate(to, pivot, -box.angle);
  const signX = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
  const signY = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  let w = Math.max(min, box.w + signX * (end.x - start.x));
  let h = Math.max(min, box.h + signY * (end.y - start.y));
  if (!signX) w = box.w;
  if (!signY) h = box.h;
  if (proportional) {
    const ratio =
      signX && signY ? (w * box.w + h * box.h) / (box.w ** 2 + box.h ** 2) : signX ? w / box.w : h / box.h;
    const k = clamp(ratio, min / Math.min(box.w, box.h), 16384 / Math.max(box.w, box.h));
    w = box.w * k;
    h = box.h * k;
  }
  const c = rotate(
    {x: pivot.x + (signX * (w - box.w)) / 2, y: pivot.y + (signY * (h - box.h)) / 2},
    pivot,
    box.angle
  );
  return {x: c.x - w / 2, y: c.y - h / 2, w, h, angle: box.angle};
}

export function scaleItems(items, start, end, scaleText = true) {
  const sx = end.w / start.w,
    sy = end.h / start.h;
  return items.map(item => {
    const changed = {
      ...item,
      x: end.x + (item.x - start.x) * sx,
      y: end.y + (item.y - start.y) * sy,
      w: item.w * sx,
      h: item.h * sy
    };
    if (scaleText && item.type === 'text') changed.size = item.size * Math.min(sx, sy);
    return normalizeLayer(changed);
  });
}
export function rotateItems(items, pivot, delta) {
  return items.map(item => {
    const c = rotate(center(item), pivot, delta);
    return normalizeLayer({...item, x: c.x - item.w / 2, y: c.y - item.h / 2, angle: item.angle + delta});
  });
}
// Preserve the stock color reference across insert, copy and paste.
// Each copy gets a fresh UUID. Never carry the previous UUID forward.
export function artKey(item) {
  if (item.shape !== 'vector') return '';
  return /^(art-[a-z0-9]{1,32}-[0-9]{1,2})(?:-[a-f0-9-]{36})?$/.exec(item.id)?.[1] || '';
}
export function copies(items, offset) {
  const groups = new Map();
  const grids = new Map();
  return items.map(item => {
    const copy = structuredClone(item);
    const master = artKey(item);
    copy.id = master ? master + '-' + uid() : uid();
    if (copy.grid) {
      const {id} = copy.grid;
      if (items.filter(l => l.grid?.id === id).length < 2) delete copy.grid;
      else {
        if (!grids.has(id)) grids.set(id, uid());
        copy.grid.id = grids.get(id);
      }
    }
    if (copy.group) {
      if (!groups.has(copy.group)) groups.set(copy.group, uid());
      copy.group = groups.get(copy.group);
    }
    copy.x += offset;
    copy.y += offset;
    return normalizeLayer(copy);
  });
}
export function orderLayers(layers, ids, how) {
  const chosen = new Set(ids);
  if (how === 'up' || how === 'down') {
    const result = layers.slice(),
      step = how === 'up' ? 1 : -1;
    for (let i = step === 1 ? layers.length - 2 : 1; i >= 0 && i < layers.length; i -= step) {
      if (chosen.has(result[i].id) && !chosen.has(result[i + step].id)) {
        [result[i], result[i + step]] = [result[i + step], result[i]];
      }
    }
    return result;
  }
  const inside = layers.filter(l => chosen.has(l.id)),
    outside = layers.filter(l => !chosen.has(l.id));
  return how === 'front' ? outside.concat(inside) : inside.concat(outside);
}
export function alignItems(items, edge, size) {
  const x = ['left', 'center', 'right', 'spread-x'].includes(edge);
  const axis = x ? 'x' : 'y',
    length = x ? 'w' : 'h';
  const frame = {x: 0, y: 0, w: size.width, h: size.height};
  const groups = new Map();
  for (const item of items) {
    const key = item.group || item.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const batches = [...groups.values()].map(layers => ({layers, box: union(layers)}));
  const box = batches.length === 1 ? frame : union(items);
  const distribute = edge.startsWith('spread-');
  if (distribute && batches.length < 3) return;
  const anchor = ['center', 'middle'].includes(edge) ? 0.5 : ['right', 'bottom'].includes(edge) ? 1 : 0;
  const gap = (box[length] - batches.reduce((n, g) => n + g.box[length], 0)) / (batches.length - 1);
  let cursor = box[axis];
  batches.sort((a, b) => a.box[axis] - b.box[axis]);
  for (const group of batches) {
    const delta =
      (distribute ? cursor : box[axis] + anchor * (box[length] - group.box[length])) - group.box[axis];
    for (const item of group.layers) {
      item[axis] += delta;
      normalizeLayer(item);
    }
    cursor += gap + group.box[length];
  }
}
