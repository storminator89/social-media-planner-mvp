import {motionRenderer} from './motion-render.js';
import {timeline, itemMotion, motionPlan, pose} from './motion.js';
import {union} from './layers.js';

export function keyStage(dialog, {page, size, pictures, target}, session) {
  const q = k => dialog.querySelector(k);
  const surface = q('.gd-key-stage'),
    frame = q('.gd-key-canvas'),
    canvas = q('[data-key-image]');
  const outline = q('.gd-key-outline');
  const scale = Math.min(1, 1050 / Math.max(size.width, size.height));
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  const copy = structuredClone(page);
  const ids = new Set(target.layers.map(l => l.id));
  const layers = copy.layers.filter(l => ids.has(l.id));
  const group = layers.length > 1;
  const line = timeline([copy]);
  let renderer, plans;
  function refresh() {
    for (const l of layers) {
      const next = {...itemMotion(l)};
      if (session.points.length) next.keys = {points: session.points, group};
      else delete next.keys;
      l.motion = next;
    }
    renderer?.close();
    renderer = motionRenderer(canvas, size, [copy], pictures, line);
    plans = motionPlan(copy, size).filter(p => ids.has(p.layer.id));
  }
  function fit() {
    const factor = Math.min(surface.clientWidth / size.width, surface.clientHeight / size.height);
    frame.style.width = size.width * factor + 'px';
    frame.style.height = size.height * factor + 'px';
  }
  const observer = new ResizeObserver(fit);
  observer.observe(surface);
  function paint(f, playing = false) {
    renderer.render(f);
    outline.hidden = playing;
    if (playing) return;
    const boxes = [];
    for (const plan of plans) {
      const value = pose(plan, f);
      if (!value) continue;
      const {layer: l, box} = plan;
      const cx = box.x + box.w / 2,
        cy = box.y + box.h / 2;
      const x = l.x + l.w / 2 - cx,
        y = l.y + l.h / 2 - cy;
      const co = Math.cos(value.turn) * value.scale,
        si = Math.sin(value.turn) * value.scale;
      const w = l.w * value.scale,
        h = l.h * value.scale;
      boxes.push({
        x: cx + value.x + x * co - y * si - w / 2,
        y: cy + value.y + x * si + y * co - h / 2,
        w,
        h,
        angle: (l.angle || 0) + (value.turn * 180) / Math.PI
      });
    }
    const box = boxes.length === 1 ? boxes[0] : union(boxes.length ? boxes : layers);
    outline.style.left = (box.x * 100) / size.width + '%';
    outline.style.top = (box.y * 100) / size.height + '%';
    outline.style.width = (box.w * 100) / size.width + '%';
    outline.style.height = (box.h * 100) / size.height + '%';
    outline.style.transform = 'rotate(' + box.angle + 'deg)';
  }
  function guides(x, y) {
    q('[data-key-guide=x]').hidden = !x;
    q('[data-key-guide=y]').hidden = !y;
  }
  function close() {
    observer.disconnect();
    renderer?.close();
    canvas.width = canvas.height = 1;
  }
  fit();
  refresh();
  return {canvas, refresh, paint, guides, close};
}
