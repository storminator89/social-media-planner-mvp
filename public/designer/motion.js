import {drawingTracks, drawPose, animatedIllustrations} from './motion-drawings.js';
import {applyKeys} from './keyframes.js';
import {campaignMotion} from './motion-campaigns.js';
import {alongPath, travelTable} from './travel.js';
import {union, clamp, containsPoint} from './layers.js';

export const fps = 25;
export const pageMotion = page =>
  page.motion || {look: 'still', frames: 100, transition: 'cut', overlay: 'none'};
export const itemMotion = layer => layer.motion || {effect: 'auto', start: 0, end: 1000, exit: 'none'};
// A mixed carousel can contain photographs and manually animated pages.
// Applying the drawing look preserves the settings of unrelated pages.
export function spreadMotion(pages, current) {
  const settings = pageMotion(current);
  const eligible = pages.filter(
    page => settings.look !== 'illustration' || animatedIllustrations(page).length
  );
  for (const page of eligible) page.motion = {...settings};
  return eligible.length;
}
export function timeline(pages) {
  let position = 0;
  const tracks = pages.map((page, index) => {
    const motion = pageMotion(page);
    const start = position;
    position += motion.frames;
    return {index, start, end: position, ...motion};
  });
  return {tracks, frames: position};
}
export function frameAt({tracks, frames}, step) {
  const frame = clamp(Math.round(step), 0, frames - 1);
  const track = tracks.find(t => t.end > frame);
  const local = frame - track.start;
  const span = Math.min(12, Math.floor(track.frames * 0.32));
  const entering = track.index > 0 && track.transition !== 'cut' && local < span;
  const mix = entering ? local / span : 1;
  return {track, local, frame, mix: mix * mix * (3 - 2 * mix), t: local / (track.frames - 1)};
}
export function clock(frame) {
  const time = Math.round((frame * 10) / fps);
  return (
    Math.floor(time / 600) + ':' + String(Math.floor(time / 10) % 60).padStart(2, '0') + ',' + (time % 10)
  );
}
export function rangeFor(length, value) {
  return {
    first: Math.min(length - 1, Math.floor((value.start * length) / 1000)),
    last: Math.max(1, Math.ceil((value.end * length) / 1000)) - 1
  };
}
export function timed(value, key, position) {
  const t = clamp(Math.round(position), 0, 1000);
  return {...value, [key]: key === 'start' ? Math.min(value.end - 50, t) : Math.max(value.start + 50, t)};
}
export function isVisible(layer) {
  return !!layer.opacity && !layer.hidden && layer.type !== 'blank';
}
const ink = l => l.type === 'shape' && l.shape === 'ink';
function automatic(look, l, i) {
  if (look === 'still') return 'still';
  if (look === 'sketch' && ink(l)) return 'trace';
  if (l.locked) return 'still';
  const text = l.type === 'text',
    photo = l.type === 'photo';
  switch (look) {
    case 'editorial':
      return text ? 'lift' : photo ? 'fade' : 'still';
    case 'burst':
      return text ? 'pop' : photo ? 'lift' : 'stamp';
    case 'flow':
      return i % 2 ? 'left' : 'right';
    case 'launch':
      return text ? 'stamp' : photo ? 'pop' : 'lift';
    case 'reveal':
      return 'wipe';
    case 'story':
      return text ? 'type' : photo ? 'fade' : 'still';
    case 'sketch':
      return text ? 'wipe' : 'fade';
    default:
      return 'still';
  }
}
// Keep a group's center, delay and entrance in sync without changing paint order.
export function motionPlan(page, size) {
  const {frames, look} = pageMotion(page);
  const drawings = look === 'illustration' ? drawingTracks(page, size) : null;
  const groups = new Map();
  const visible = page.layers.filter(isVisible);
  for (const l of visible) {
    const key = l.group ? 'g:' + l.group : 'l:' + l.id;
    const group = groups.get(key) || {layers: [], index: groups.size};
    group.layers.push(l);
    groups.set(key, group);
  }
  // Keep the main artwork legible in the first frame used as the feed cover.
  // An explicit layer effect or a deliberate delay always takes priority.
  const text = visible.filter(l => l.type === 'text' && l.text.trim());
  const title = text.find(l => l.id === 'title') || text.sort((a, b) => b.size - a.size)[0];
  const photo = visible.filter(l => l.type === 'photo').sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const layers = new Map();
  for (const {layers: items, index} of groups.values()) {
    const leader = items.find(l => l.type === 'photo') || items.find(l => l.type === 'text') || items[0];
    const box = union(items);
    const full = box.w >= size.width * 0.97 && box.h >= size.height * 0.97;
    const preset = campaignMotion(look, items, box, size, photo);
    const groupOverride = items.some(
      l =>
        l.motion?.path ||
        l.motion?.keys ||
        itemMotion(l).effect !== 'auto' ||
        itemMotion(l).start !== 0 ||
        itemMotion(l).end !== 1000 ||
        itemMotion(l).exit !== 'none'
    );
    const linked = items.filter(l => l.motion?.keys?.group).map(l => rangeFor(frames, l.motion));
    for (const l of items) {
      const control = itemMotion(l),
        auto = control.effect === 'auto';
      const movement = control.path || (!groupOverride && preset?.path);
      const path = movement ? travelTable(movement, size) : null;
      let effect = auto
        ? path || control.keys
          ? 'still'
          : (preset?.effect ?? automatic(look, leader, index))
        : control.effect;
      if (auto && (full || items.some(x => x.locked))) effect = 'still';
      if (auto && items.length > 1 && (effect === 'type' || effect === 'trace')) effect = 'fade';
      const hero =
        auto &&
        !control.start &&
        (items.includes(title) || items.includes(photo) || (!title && !photo && index === 0));
      if (hero && ['wipe', 'type', 'trace'].includes(effect)) effect = 'fade';
      const gap = auto && !control.start && !hero && effect !== 'still';
      const {first, last} = rangeFor(frames, control);
      const delay = gap
        ? Math.min(Math.round(index * 2), Math.floor((last - first) * 0.23), Math.round(frames * 0.18))
        : 0;
      const begin = first + delay,
        duration = last - begin + 1;
      const expressive = effect === 'trace' || effect === 'type';
      const intro =
        effect === 'still'
          ? 0
          : Math.min(
              expressive ? 60 : 14,
              Math.max(1, Math.floor((duration - 1) * (expressive ? 0.72 : 0.51)))
            );
      const outro = control.exit === 'none' ? 0 : Math.min(10, Math.floor((duration - 1) * 0.25));
      const pivot = (effect === 'settle' || (path && !movement.group)) && items.length > 1 ? union([l]) : box;
      let keys;
      if (control.keys) {
        const {points, group} = control.keys;
        const center = group ? box : union([l]);
        keys = {
          points,
          width: size.width,
          height: size.height,
          cx: center.x + center.w / 2,
          cy: center.y + center.h / 2,
          first: group ? Math.min(...linked.map(q => q.first)) : first,
          last: group ? Math.max(...linked.map(q => q.last)) : last
        };
      }
      const part = drawings?.get(l);
      layers.set(l, {
        layer: l,
        keys,
        part,
        box: part?.box ?? pivot,
        hero,
        effect,
        begin,
        last,
        intro,
        outro,
        exit: control.exit,
        path
      });
    }
  }
  return visible.map(l => layers.get(l));
}
const smooth = t => 1 - (1 - t) ** 3;
const back = t => 1 + 2.25 * (t - 1) ** 3 + 1.25 * (t - 1) ** 2;
export function pose(plan, frame) {
  const {effect, begin, last, box, intro, outro, exit} = plan;
  if (frame < begin || frame > last) return null;
  const t = intro ? Math.min(1, (frame - begin) / intro) : 1;
  const leave = outro ? Math.max(0, 1 - (last - frame) / outro) : 0;
  const inverse = 1 - smooth(t);
  const loop = (frame - begin) / Math.max(1, last - begin);
  const value = {x: 0, y: 0, turn: 0, scale: 1, alpha: 1 - leave, portion: 1};
  if (effect === 'settle') value.scale = 1 + 0.075 * (1 - Math.min(1, loop * 2.7)) ** 3;
  else if (effect === 'pulse') value.scale = 1 + 0.055 * Math.sin(2 * Math.PI * loop) ** 4;
  else if (effect === 'swing') value.turn = 0.085 * Math.sin(4 * Math.PI * loop);
  else if (effect === 'strike') {
    const stroke = clamp((t - 0.18) / 0.82, 0, 1);
    value.portion = stroke * stroke * (3 - 2 * stroke);
  } else if (t < 1) {
    value.alpha *= Math.min(1, t * 3);
    switch (effect) {
      case 'fade':
        value.alpha = 0.24 + 0.76 * smooth(t);
        break;
      case 'left':
      case 'right':
        value.x = (effect === 'left' ? -1 : 1) * box.w * 0.5 * inverse;
        break;
      case 'lift':
        value.y = Math.min(box.h * 0.55, Math.max(36, box.w * 0.15)) * inverse;
        break;
      case 'pop':
        value.scale = 0.35 + 0.65 * back(t);
        break;
      case 'stamp':
        value.scale = 1 + 0.47 * (1 - back(t));
        value.turn = -0.21 * inverse;
        break;
      case 'turn':
        value.turn = -Math.PI * 0.52 * inverse;
        value.scale = 1 - 0.5 * inverse;
        break;
      case 'wipe':
        value.portion = t * t * (3 - 2 * t);
        break;
      case 'type':
      case 'trace':
        value.portion = t;
        break;
    }
  }
  if (plan.hero && t < 1) {
    value.scale = 1 + (value.scale - 1) * 0.18;
    value.x *= 0.125;
    value.y *= 0.18;
    value.turn *= 0.12;
    value.alpha = 1 - 0.12 * inverse;
  }
  if (plan.path) {
    const travel = alongPath(plan.path, loop);
    value.x += travel.x;
    value.y += travel.y;
    value.turn += travel.turn;
    value.scale *= travel.scale;
  }
  if (exit === 'lift') value.y -= box.h * 0.32 * leave ** 2;
  if (exit === 'shrink') value.scale *= 1 - 0.37 * leave ** 2;
  if (plan.part) drawPose(value, plan.part, loop);
  applyKeys(value, plan, frame);
  return value;
}
// Undo the exact canvas transform when picking a moving item. Hidden
// layers and the unrevealed part of a wipe must not steal a click.
export function sceneHit(page, size, frame, point) {
  const plans = motionPlan(page, size);
  for (const plan of plans.reverse()) {
    if (plan.layer.locked) continue;
    const value = pose(plan, frame);
    if (!value || value.alpha <= 0 || value.scale <= 0 || (value.portion <= 0 && plan.effect !== 'strike'))
      continue;
    const {box, layer} = plan;
    const mx = box.x + box.w / 2,
      my = box.y + box.h / 2;
    const x = (point.x - mx - value.x) / value.scale,
      y = (point.y - my - value.y) / value.scale;
    const c = Math.cos(value.turn),
      s = Math.sin(value.turn);
    const p = {x: mx + x * c + y * s, y: my + y * c - x * s};
    if (plan.effect === 'wipe') {
      const pad = Math.max(box.w, box.h) * 0.1;
      if (p.x > box.x - pad + (box.w + 2 * pad) * value.portion) continue;
    }
    if (containsPoint(layer, p)) return layer;
  }
}
export function videoSize({width, height}, hd = false) {
  const scale = Math.min(
    1,
    (hd ? 1920 : 1280) / Math.max(width, height),
    Math.sqrt((hd ? 1920 * 1080 : 1280 * 720) / (width * height))
  );
  // Preserve common aspect ratios exactly when the encoder needs even dimensions.
  let a = width,
    b = height;
  while (b) [a, b] = [b, a % b];
  const multiple = Math.floor((a * scale) / 2 + 0.000001) * 2;
  if (multiple >= a * scale * 0.983) return {width: (width / a) * multiple, height: (height / a) * multiple};
  const even = n => Math.max(2, Math.floor((n * scale) / 2 + 0.000001) * 2);
  return {width: even(width), height: even(height)};
}
