import {sourceBox} from './photo-paint.js';
import {panPhoto, zoomPhoto} from './photo-geometry.js';
import {clamp} from './layers.js';

// Pointer, pinch, wheel and keyboard feed the same virtual full-width crop.
// Snapshots are taken at gesture start to avoid cumulative rounding errors.
export function panoramaGesture(stage, size, read, change) {
  const {port, rail, editing} = stage;
  const points = new Map();
  let start;
  function projection() {
    const current = read();
    if (!current || !editing()) return;
    const {scene, image} = current,
      layer = scene.photos[0];
    const rect = rail.getBoundingClientRect();
    const item = {...layer, x: 0, y: 0, w: layer.w * scene.count, angle: 0};
    delete item.panorama;
    const point = ({clientX, clientY}) => ({
      x: ((clientX - rect.x) * size.width * scene.count) / rect.width - layer.x,
      y: ((clientY - rect.y) * size.height) / rect.height - layer.y
    });
    return {item, point, box: sourceBox(image, layer.source)};
  }
  function chord(proj) {
    const [a, b] = Array.from(points.values(), proj.point);
    if (!b) return {mid: a, length: 0};
    return {mid: {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, length: Math.hypot(a.x - b.x, a.y - b.y)};
  }
  function prime() {
    const p = projection();
    start = p && points.size ? {...p, ...chord(p)} : null;
  }
  port.addEventListener('pointerdown', e => {
    if (e.button || !editing() || !read() || points.size >= 2) return;
    e.preventDefault();
    port.focus({preventScroll: true});
    port.setPointerCapture(e.pointerId);
    points.set(e.pointerId, e);
    prime();
  });
  port.addEventListener('pointermove', e => {
    if (!start || !points.has(e.pointerId) || !editing()) return;
    points.set(e.pointerId, e);
    const {mid, length} = chord(start);
    const photo = start.length
      ? zoomPhoto(start.item, start.box, (start.item.zoom * length) / start.length, start.mid)
      : start.item;
    change(panPhoto(photo, start.box, start.mid, mid));
  });
  port.addEventListener('lostpointercapture', e => {
    if (points.delete(e.pointerId)) prime();
  });
  function zoom(p, amount, anchor) {
    change(zoomPhoto(p.item, p.box, clamp(amount, 1, 5), anchor));
  }
  port.addEventListener(
    'wheel',
    e => {
      const p = projection();
      if (!p || e.ctrlKey || e.metaKey || !e.deltaY) return;
      e.preventDefault();
      zoom(p, p.item.zoom * Math.exp(-e.deltaY * 0.0015), p.point(e));
    },
    {passive: false}
  );
  port.addEventListener('keydown', e => {
    const p = projection();
    if (!p) return;
    if (['+', '=', '-'].includes(e.key)) {
      e.preventDefault();
      zoom(p, p.item.zoom + (e.key === '-' ? -0.1 : 0.1));
      return;
    }
    const step = e.shiftKey ? 0.12 : 0.02;
    const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    if (!delta) return;
    e.preventDefault();
    change(
      panPhoto(
        p.item,
        p.box,
        {x: 0, y: 0},
        {x: delta[0] * size.width * step, y: delta[1] * size.height * step}
      )
    );
  });
  return value => {
    const p = projection();
    if (p) zoom(p, value);
  };
}
