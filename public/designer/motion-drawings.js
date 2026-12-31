import {artKey, union, clamp} from './layers.js';
import {illustrations} from './illustration-index.js';
import {drawingCues} from './drawing-cues.js';

const counts = new Map(illustrations.map(art => [art.id, art.labels.length]));
// Recognize a complete, unmodified selection of stock part IDs, even
// after layer reordering or copy and paste. The displayed names are editable.
// A manual timing, path, keyframe or lock always wins over a page preset.
function drawing(items) {
  if (items.length < 2 || !items[0].group) return;
  const key = artKey(items[0]).split('-')[1];
  if (counts.get(key) !== items.length || !Object.hasOwn(drawingCues, key)) return;
  const parts = [];
  for (const layer of items) {
    const id = artKey(layer);
    const control = layer.motion;
    if (
      layer.hidden ||
      layer.locked ||
      !layer.opacity ||
      layer.group !== items[0].group ||
      !id.startsWith('art-' + key + '-')
    )
      return;
    if (
      control &&
      (control.effect !== 'auto' ||
        control.exit !== 'none' ||
        control.start !== 0 ||
        control.end !== 1000 ||
        control.keys ||
        control.path)
    )
      return;
    const index = Number(id.split('-')[2]);
    if (parts[index] || index >= items.length || id !== 'art-' + key + '-' + index) return;
    parts[index] = layer;
  }
  return {parts, cues: drawingCues[key]};
}

export function canMoveDrawing(layers) {
  return !!drawing(layers);
}

export function animatedIllustrations(page) {
  const groups = new Map();
  for (const layer of page.layers) {
    if (!layer.group) continue;
    if (!groups.has(layer.group)) groups.set(layer.group, []);
    groups.get(layer.group).push(layer);
  }
  return [...groups.values()].map(drawing).filter(Boolean);
}

export function drawingTracks(page, size) {
  const tracks = new Map();
  for (const {parts, cues} of animatedIllustrations(page)) {
    const group = union(parts);
    const unit = Math.max(group.w, group.h) / 100;
    // Limit excursions around the original drawing so it stays inside the
    // poster, away from adjacent labels. Preserve any intentional bleed.
    const left = Math.max(Math.min(0, group.x), group.x - 2 * unit);
    const top = Math.max(Math.min(0, group.y), group.y - 2 * unit);
    const right = Math.min(Math.max(size.width, group.x + group.w), group.x + group.w + 2 * unit);
    const bottom = Math.min(Math.max(size.height, group.y + group.h), group.y + group.h + 2 * unit);
    for (const cue of cues) {
      const subset = parts.slice(cue.start, cue.end + 1);
      const box = union(subset);
      const cx = box.x + box.w / 2,
        cy = box.y + box.h / 2;
      const track = {box, unit, cue, left: left - cx, top: top - cy, right: right - cx, bottom: bottom - cy};
      for (const layer of subset) tracks.set(layer, track);
    }
  }
  return tracks;
}

// The renderer and hit testing consume precisely the same rigid transform.
// Start and finish on the static design, including opacity and highlights.
export function drawPose(value, track, t) {
  if (t <= 0 || t >= 1) return;
  const {cue, box, unit, left, right, top, bottom} = track;
  const {x = 0, y = 0, angle = 0, scale = 1, alpha = 1} = cue.pose(t);
  const turn = (angle * Math.PI) / 180;
  const cos = Math.cos(turn),
    sin = Math.sin(turn);
  const halfWidth = (box.w * Math.abs(cos) + box.h * Math.abs(sin)) / 2;
  const halfHeight = (box.h * Math.abs(cos) + box.w * Math.abs(sin)) / 2;
  const ratio = Math.min(scale, (right - left) / (2 * halfWidth), (bottom - top) / (2 * halfHeight));
  const anchor = (cue.pivot - 0.5) * box.h;
  value.x = clamp(x * unit + anchor * sin * ratio, left + halfWidth * ratio, right - halfWidth * ratio);
  value.y = clamp(
    y * unit + anchor * (1 - cos * ratio),
    top + halfHeight * ratio,
    bottom - halfHeight * ratio
  );
  value.alpha *= alpha;
  value.turn = turn;
  value.scale = ratio;
}
