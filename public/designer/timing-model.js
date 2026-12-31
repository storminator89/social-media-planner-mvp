import {itemMotion, rangeFor, isVisible} from './motion.js';
import {clamp} from './layers.js';

// Bars run between frame boundaries. The trailing edge is exclusive. Never
// quantize stored fractions merely because a clip was opened or selected.
export function spanOf(controls, frames) {
  const ranges = controls.map(control => rangeFor(frames, control));
  return {start: Math.min(...ranges.map(r => r.first)), end: Math.max(...ranges.map(r => r.last)) + 1};
}
export function timeMarks(controls, frames) {
  const marks = new Set([0, frames]);
  for (const control of controls) {
    const {first, last} = rangeFor(frames, control);
    marks.add(first);
    marks.add(last + 1);
  }
  return [...marks].sort((a, b) => a - b);
}
export function snapFrame(edges, delta, marks, tolerance) {
  let shift = 0,
    distance = Infinity,
    mark;
  for (const edge of edges)
    for (const value of marks) {
      const correction = value - edge - delta;
      if (Math.abs(correction) <= tolerance && Math.abs(correction) < distance) {
        shift = correction;
        distance = Math.abs(correction);
        mark = value;
      }
    }
  return {delta: Math.round(delta + shift), mark};
}

export function retime(controls, frames, mode, delta) {
  const {start, end} = spanOf(controls, frames);
  const a = Math.min(...controls.map(c => c.start)),
    b = Math.max(...controls.map(c => c.end));
  const move = Math.round(delta);
  if (!move) return controls;
  if (mode === 'move') {
    // A single translation preserves the distance between cues in a group.
    const d = clamp(Math.round((move * 1000) / frames), -a, 1000 - b);
    return controls.map(c => ({...c, start: c.start + d, end: c.end + d}));
  }
  const first = mode === 'start' ? clamp(Math.ceil(((start + move) * 1000) / frames), 0, b - 50) : a;
  const last = mode === 'end' ? clamp(Math.floor(((end + move) * 1000) / frames), a + 50, 1000) : b;
  const map = t => Math.round(first + ((t - a) * (last - first)) / (b - a));
  return controls.map(c => {
    const x = map(c.start),
      y = map(c.end);
    if (y - x >= 50) return {...c, start: x, end: y};
    const left = clamp(Math.round((x + y - 50) / 2), first, last - 50);
    return {...c, start: left, end: left + 50};
  });
}
export function timingSnapshot(pages) {
  return JSON.stringify(pages.map(page => [page.motion, ...page.layers.map(l => l.motion)]));
}
export function restoreTiming(pages, snapshot) {
  const list = JSON.parse(snapshot);
  pages.forEach((page, i) => {
    [page, ...page.layers].forEach((item, j) => {
      const value = list[i][j];
      if (value) item.motion = value;
      else delete item.motion;
    });
  });
}
export function timingHistory(pages) {
  const snapshots = [timingSnapshot(pages)];
  let cursor = 0,
    last = '',
    until = 0;
  function record(key = '', now = Date.now()) {
    const snapshot = timingSnapshot(pages);
    if (snapshots[cursor] === snapshot) return false;
    snapshots.length = cursor + 1;
    if (key && last === key && now < until && cursor > 0) snapshots[cursor] = snapshot;
    else {
      snapshots.push(snapshot);
      cursor++;
    }
    last = key;
    until = now + 600;
    let length = 0;
    for (let i = cursor; i > 0; i--) {
      length += snapshots[i].length;
      if (length > 2000000 || cursor - i >= 47) {
        snapshots.splice(0, i);
        cursor -= i;
        break;
      }
    }
    return true;
  }
  function step(delta) {
    const value = snapshots[cursor + delta];
    if (!value) return false;
    cursor += delta;
    last = '';
    restoreTiming(pages, value);
    return true;
  }
  return {
    step,
    record,
    get undo() {
      return cursor > 0;
    },
    get redo() {
      return cursor < snapshots.length - 1;
    }
  };
}

export const hasOffer = page =>
  page.layers.some(l => isVisible(l) && !l.locked && /^item\d+-price$/.test(l.id));
function offerTiming(l) {
  const found = /^item(\d+)-([a-z]+)$/.exec(l.id);
  if (!found) return;
  const cue = {
    card: [0, 'still'],
    glow: [0, 'still'],
    photo: [0, 'settle'],
    name: [60, 'lift'],
    unit: [60, 'lift'],
    old: [195, 'strike'],
    was: [195, 'fade'],
    ticket: [385, 'fade'],
    price: [385, 'pop'],
    base: [385, 'fade'],
    now: [385, 'fade'],
    tag: [510, 'stamp'],
    seal: [510, 'stamp'],
    saving: [510, 'stamp']
  }[found[2]];
  if (!Array.isArray(cue)) return;
  const [offset, effect] = cue;
  return {
    start: offset + Math.min(5, Number(found[1])) * 38,
    effect: effect === 'strike' && l.type !== 'text' ? 'fade' : effect
  };
}
export function arrangeTiming(page, deal = hasOffer(page)) {
  const items = page.layers.filter(l => !l.locked && isVisible(l) && !(l.type === 'text' && !l.text.trim()));
  const group = l => (l.group ? 'g:' + l.group : 'l:' + l.id);
  const order = [...new Set(items.map(group))];
  const changed = [];
  for (const l of items) {
    const cue = deal
      ? offerTiming(l)
      : {
          start: Math.round(order.indexOf(group(l)) * Math.min(90, 600 / Math.max(1, order.length - 1))),
          effect: l.type === 'text' && !l.group ? 'lift' : 'fade'
        };
    if (!cue) continue;
    l.motion = {...itemMotion(l), ...cue, end: 1000, exit: 'none'};
    changed.push(l);
  }
  return changed;
}
