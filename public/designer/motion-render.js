import {imageSource} from './photo-fill.js';
import {drawLayer} from './render.js';
import {gradientPaint} from './gradients.js';
import {motionPlan, pose, frameAt, fps} from './motion.js';
import {overlay} from './motion-overlays.js';
import {campaigns} from './motion-campaigns.js';

const segments = new Intl.Segmenter('de', {granularity: 'grapheme'});
function pagePlan(page, size) {
  return motionPlan(page, size).map(p => {
    if (p.effect === 'type') p.breaks = Array.from(segments.segment(p.layer.text), s => s.index);
    return p;
  });
}
// Trim a drawn path by distance instead of by sample count, to avoid pauses
// where pointer events were dense. Keep the artist's original path intact.
export function inkPrefix({stroke, w, h}, portion) {
  const {points} = stroke,
    sub = points.slice(0, 2);
  const spans = [];
  let length = 0;
  for (let i = 2; i < points.length; i += 2) {
    const d = Math.hypot((points[i] - points[i - 2]) * w, (points[i + 1] - points[i - 1]) * h);
    spans.push(d);
    length += d;
  }
  let remaining = length * portion;
  for (let i = 2; i < points.length; i += 2) {
    const d = spans[i / 2 - 1];
    if (remaining >= d) {
      sub.push(points[i], points[i + 1]);
      remaining -= d;
    } else {
      const k = remaining / d;
      sub.push(points[i - 2] * (1 - k) + points[i] * k, points[i - 1] * (1 - k) + points[i + 1] * k);
      break;
    }
  }
  return {...stroke, points: sub};
}
function animatedLayer(ctx, plan, frame, pictures) {
  const value = pose(plan, frame);
  if (!value || value.alpha <= 0) return;
  const {box, layer, effect} = plan;
  const {turn, scale, alpha, portion} = value;
  const mx = box.x + box.w / 2,
    my = box.y + box.h / 2;
  const source = imageSource(layer);
  const photo = source ? pictures.get(source) : null;
  if (source && !photo) throw Error('Das Foto fehlt. Bitte ersetze es vor dem Export.');
  ctx.save();
  try {
    if (value.x || value.y || turn || scale !== 1) {
      ctx.translate(mx + value.x, my + value.y);
      ctx.rotate(turn);
      ctx.scale(scale, scale);
      ctx.translate(-mx, -my);
    }
    ctx.globalAlpha = alpha;
    if (portion < 1 && effect === 'wipe') {
      ctx.beginPath();
      const pad = Math.max(box.w, box.h) * 0.1;
      ctx.rect(box.x - pad, box.y - pad, (box.w + pad * 2) * portion, box.h + pad * 2);
      ctx.clip();
    }
    const item =
      effect === 'strike'
        ? {...layer, strikeProgress: portion}
        : effect === 'trace' && portion < 1
          ? {...layer, stroke: inkPrefix(layer, portion)}
          : layer;
    const until = plan.breaks?.[Math.floor(portion * plan.breaks.length)];
    drawLayer(ctx, item, photo, until);
  } finally {
    ctx.restore();
  }
}
function composite(ctx, a, b, t, kind) {
  const {width: w, height: h} = a;
  ctx.save();
  try {
    if (kind === 'slide' || kind === 'rise') {
      const dx = kind === 'slide' ? Math.round(w * t) : 0,
        dy = kind === 'rise' ? Math.round(h * t) : 0;
      ctx.drawImage(a, -dx, -dy);
      ctx.drawImage(b, kind === 'slide' ? w - dx : 0, kind === 'rise' ? h - dy : 0);
      return;
    }
    ctx.drawImage(a, 0, 0);
    if (kind === 'fade') ctx.globalAlpha = t;
    else {
      ctx.beginPath();
      if (kind === 'circle') ctx.arc(w / 2, h / 2, (Math.hypot(w, h) * t) / 2, 0, Math.PI * 2);
      else ctx.rect(0, 0, w * t, h);
      ctx.clip();
    }
    ctx.drawImage(b, 0, 0);
  } finally {
    ctx.restore();
  }
}
// Decorate the artwork below the foreground type and data. A QR code
// always stays above particles, including when moved within a group.
export function accentPosition(plans, track) {
  let at = plans.length;
  if (Object.hasOwn(campaigns, track.look)) {
    while (at > 0 && ['text', 'chart', 'qr'].includes(plans[at - 1].layer.type)) at--;
  }
  const qr = plans.findIndex(p => p.layer.type === 'qr');
  return qr < 0 ? at : Math.min(qr, at);
}
export function motionRenderer(canvas, size, pages, pictures, line) {
  const {width, height} = canvas;
  const target = canvas.getContext('2d', {alpha: false});
  const plans = pages.map(page => pagePlan(page, size));
  const order = plans.map((list, i) => accentPosition(list, line.tracks[i]));
  const scratch = () => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  };
  let prev,
    now,
    lastPage = -1;
  function paint(out, track, frame) {
    const page = pages[track.index],
      g = out.getContext('2d', {alpha: false});
    g.setTransform(width / size.width, 0, 0, height / size.height, 0, 0);
    g.imageSmoothingQuality = 'high';
    g.fillStyle = page.background === 'transparent' ? '#ffffff' : page.background;
    g.fillRect(0, 0, size.width, size.height);
    if (page.gradient) {
      g.fillStyle = gradientPaint(g, page.gradient, size.width, size.height);
      g.fillRect(0, 0, size.width, size.height);
    }
    const layers = plans[track.index];
    const split = order[track.index];
    for (let i = 0; i < split; i++) animatedLayer(g, layers[i], frame, pictures);
    overlay(g, track.overlay, size, frame / fps, track.index);
    for (let i = split; i < layers.length; i++) animatedLayer(g, layers[i], frame, pictures);
    g.resetTransform();
  }
  return {
    render(step) {
      const state = frameAt(line, step);
      const {track, mix, local} = state;
      if (mix >= 1) paint(canvas, track, local);
      else {
        prev ??= scratch();
        now ??= scratch();
        if (track.index !== lastPage) {
          const older = line.tracks[track.index - 1];
          paint(prev, older, older.frames - 1);
          lastPage = track.index;
        }
        paint(now, track, local);
        composite(target, prev, now, mix, track.transition);
      }
      return state;
    },
    close() {
      for (const c of [prev, now]) if (c) c.width = c.height = 1;
      prev = now = null;
    }
  };
}
