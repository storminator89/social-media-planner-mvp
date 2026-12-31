import {paint, drawLayer} from './render.js';
import {imageSource} from './photo-fill.js';
import {clamp} from './layers.js';
import {pathBounds} from './vector-geometry.js';
import {penCount, penLayer, penPoint, segment, distance} from './pen-geometry.js';

function trace(c, k, closed, xy) {
  if (!k.length) return;
  const start = xy(penPoint(k, 0));
  c.moveTo(start.x, start.y);
  for (let i = 6; i < k.length + (closed ? 6 : 0); i += 6) {
    const j = i % k.length,
      a = xy(penPoint(k, i - 2)),
      b = xy(penPoint(k, j + 2)),
      end = xy(penPoint(k, j));
    c.bezierCurveTo(a.x, a.y, b.x, b.y, end.x, end.y);
  }
}
function dot(c, p, {radius = 4, fill = 'white', border = '#6444e2', box = false} = {}) {
  c.fillStyle = fill;
  c.strokeStyle = border;
  c.lineWidth = 1.6;
  c.beginPath();
  if (box) c.roundRect(p.x - radius, p.y - radius, 2 * radius, 2 * radius, 2);
  else c.arc(p.x, p.y, radius, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}
export function penOverlay(session, at) {
  const hits = [];
  const count = penCount(session.data.paths);
  session.data.paths.forEach((path, index) => {
    const k = path.knots;
    for (let i = 0; i < k.length; i += 6) {
      const p = at(penPoint(k, i)),
        active = session.index === index && session.point === i;
      if (!active && (p.x < -24 || p.y < -24)) continue;
      hits.push({kind: 'point', index, i, p, active});
      if ((path.closed || i + 6 < k.length) && (count < 120 || active)) {
        const middle = at(segment(k, i).point),
          next = at(penPoint(k, (i + 6) % k.length));
        if (Math.min(distance(middle, p), distance(middle, next)) > 15)
          hits.push({kind: 'split', index, i, p: middle});
      }
      if (!active) continue;
      for (const side of [2, 4]) {
        const h = at(penPoint(k, i + side));
        if (distance(h, p) > 5) hits.push({kind: 'control', index, i, p: h, pivot: p, side});
      }
    }
  });
  return hits;
}

export function penView(canvas, ctx, session, item) {
  const {s, pictures} = ctx,
    size = s.size,
    page = s.page;
  const at = item ? page.layers.indexOf(item) : page.layers.length;
  const base = document.createElement('canvas'),
    top = document.createElement('canvas');
  const c = canvas.getContext('2d');
  let w = 1,
    h = 1,
    dpr = 1,
    scale = 1,
    ox = 0,
    oy = 0,
    initial = true,
    bounds = null,
    hits = [];
  let zoomBase = 1;
  function background() {
    paint(base, {...page, layers: page.layers.slice(0, at)}, size, pictures, {maxSide: 1800});
    if (item && at + 1 < page.layers.length)
      paint(top, {background: 'transparent', layers: page.layers.slice(at + 1)}, size, pictures, {
        maxSide: 1800
      });
    else top.width = 0;
  }
  const toView = ({x, y}) => ({x: x * scale + ox, y: y * scale + oy});
  const toDocument = ({x, y}) => ({x: (x - ox) / scale, y: (y - oy) / scale});
  function position(e) {
    const b = canvas.getBoundingClientRect();
    return {x: e.clientX - b.left, y: e.clientY - b.top};
  }
  const canvasSize = () => ({w, h});
  function fit(detail) {
    let rect = {x: 0, y: 0, w: size.width, h: size.height};
    if (detail && session.valid) rect = pathBounds(session.data.paths, session.data.weight);
    const factor = detail ? 0.73 : 0.918;
    scale = clamp(
      Math.min(w / Math.max(rect.w, 1), h / Math.max(rect.h, 1)) * factor,
      zoomBase * 0.35,
      zoomBase * 30
    );
    ox = w / 2 - (rect.x + rect.w / 2) * scale;
    oy = h / 2 - (rect.y + rect.h / 2) * scale;
  }
  function resize() {
    const center = toDocument({x: w / 2, y: h / 2});
    const zoom = scale / zoomBase;
    w = Math.max(1, canvas.clientWidth);
    h = Math.max(1, canvas.clientHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1, 2600 / Math.max(w, h));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    zoomBase = Math.min(w / size.width, h / size.height) * 0.918;
    if (initial) {
      fit(!!item);
      initial = false;
    } else {
      scale = zoomBase * zoom;
      ox = w / 2 - center.x * scale;
      oy = h / 2 - center.y * scale;
    }
  }
  function zoom(factor, p = {x: w / 2, y: h / 2}) {
    const hold = toDocument(p);
    scale = clamp(scale * factor, zoomBase * 0.35, zoomBase * 30);
    ox = p.x - hold.x * scale;
    oy = p.y - hold.y * scale;
  }
  function pan(dx, dy) {
    ox += dx;
    oy += dy;
  }
  function render({clean = false, hover = null, mode = 'edit'} = {}) {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const a = size.width * scale,
      b = size.height * scale;
    c.save();
    c.shadowColor = '#22144b21';
    c.shadowBlur = 14;
    c.fillStyle = 'white';
    c.fillRect(ox, oy, a, b);
    c.restore();
    c.save();
    c.translate(ox, oy);
    c.scale(scale, scale);
    c.beginPath();
    c.rect(0, 0, size.width, size.height);
    c.clip();
    c.drawImage(base, 0, 0, size.width, size.height);
    let candidate = null;
    const valid = session.valid
      ? session.data
      : {...session.data, paths: session.data.paths.filter(p => p.knots.length >= 12)};
    if (valid.paths.length) {
      try {
        candidate = penLayer(valid, item, session.id);
      } catch {
        candidate = null;
      }
    }
    if (candidate) {
      const source = imageSource(candidate);
      drawLayer(c, candidate, source ? pictures.get(source) : null);
    }
    if (top.width) c.drawImage(top, 0, 0, size.width, size.height);
    c.restore();
    bounds = candidate;
    hits = clean ? [] : penOverlay(session, toView);
    if (clean) return;
    c.beginPath();
    for (const p of session.data.paths) trace(c, p.knots, p.closed, toView);
    c.lineWidth = 2.6;
    c.strokeStyle = '#ffffffaf';
    c.stroke();
    c.lineWidth = 1.15;
    c.strokeStyle = '#634be0';
    c.stroke();
    if (mode === 'pen' && hover && session.path && !session.path.closed && session.selected) {
      const k = session.path.knots,
        i = session.point,
        from = toView(penPoint(k, i)),
        ctrl = toView(penPoint(k, i + (i === 0 && k.length > 6 ? 2 : 4)));
      c.beginPath();
      c.moveTo(from.x, from.y);
      c.bezierCurveTo(ctrl.x, ctrl.y, hover.x, hover.y, hover.x, hover.y);
      c.setLineDash([4, 3]);
      c.stroke();
      c.setLineDash([]);
    }
    for (const hit of hits) {
      if (hit.kind === 'split') {
        dot(c, hit.p, {radius: 5, fill: '#fff', border: '#9886f6'});
        c.beginPath();
        c.moveTo(hit.p.x - 2.5, hit.p.y);
        c.lineTo(hit.p.x + 2.5, hit.p.y);
        c.moveTo(hit.p.x, hit.p.y - 2.5);
        c.lineTo(hit.p.x, hit.p.y + 2.5);
        c.lineWidth = 1.1;
        c.strokeStyle = '#5940d0';
        c.stroke();
      } else if (hit.kind === 'control') {
        c.beginPath();
        c.moveTo(hit.pivot.x, hit.pivot.y);
        c.lineTo(hit.p.x, hit.p.y);
        c.lineWidth = 1.4;
        c.strokeStyle = '#4f36cf';
        c.stroke();
        dot(c, hit.p, {radius: 4.7, fill: '#fbd396', border: '#322071'});
      }
    }
    const dense = hits.length > 130;
    for (const {kind, active, p} of hits) {
      if (kind !== 'point') continue;
      if (active) dot(c, p, {radius: 8.5, fill: '#8a76ff50', border: 'transparent'});
      dot(c, p, {
        box: true,
        radius: active ? 5.4 : dense ? 2.8 : 4.5,
        fill: active ? '#5837ce' : '#fff',
        border: active ? '#fff' : '#5740ce'
      });
    }
  }
  function hitTest(p, touch) {
    let result = null,
      dist = touch ? 15 : 9;
    for (const hit of hits) {
      const d = distance(hit.p, p);
      if (d <= dist) {
        result = hit;
        dist = d;
      }
    }
    return result;
  }
  return {
    resize,
    fit,
    zoom,
    pan,
    render,
    background,
    toView,
    toDocument,
    position,
    hitTest,
    canvasSize,
    get percent() {
      return Math.round((scale / zoomBase) * 100);
    },
    get drawable() {
      return !!bounds;
    },
    close() {
      base.width = top.width = canvas.width = 0;
    }
  };
}
