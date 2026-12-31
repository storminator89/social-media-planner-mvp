import {clamp} from './layers.js';
import {
  restingKey,
  keyAtFrame,
  frameForKey,
  replaceKey,
  moveKey,
  reverseKeys,
  editableKey
} from './keyframes.js';
import {keyframeLimit} from '../workflows/design-model.mjs';

export const keyPresets = Object.freeze({
  float: 'Schweben',
  stomp: 'Aufstampfen',
  rotate: 'Drehen',
  hop: 'Springen',
  zoom: 'Heranzoomen',
  pulse: 'Pulsieren',
  switch: 'Aufblitzen',
  slide: 'Hereingleiten'
});
export function presetKeys(id) {
  const cue = (percent, values = {}) => ({...restingKey, at: percent * 100, ...values});
  switch (id) {
    case 'float':
      return [cue(0), cue(30, {angle: -3, y: -390}), cue(66, {angle: 3, y: -150}), cue(100)];
    case 'stomp':
      return [
        cue(0, {scale: 160, angle: -12, opacity: 0, ease: 'out'}),
        cue(18, {scale: 93, angle: 2}),
        cue(31, {scale: 105, angle: -2}),
        cue(45),
        cue(100)
      ];
    case 'rotate':
      return [cue(0, {ease: 'even'}), cue(100, {angle: 360})];
    case 'hop':
      return [
        cue(0, {ease: 'out'}),
        cue(25, {y: -1050, angle: 7, ease: 'in'}),
        cue(50, {ease: 'out'}),
        cue(70, {y: -510, angle: -4, ease: 'in'}),
        cue(90),
        cue(100)
      ];
    case 'zoom':
      return [cue(0), cue(100, {scale: 120})];
    case 'pulse':
      return [cue(0), cue(25, {scale: 113}), cue(50), cue(75, {scale: 113}), cue(100)];
    case 'switch':
      return [cue(0, {opacity: 0, ease: 'hold'}), cue(16), cue(65), cue(92, {opacity: 0})];
    case 'slide':
      return [cue(0, {x: -3000, opacity: 0, ease: 'bounce'}), cue(38), cue(100)];
    default:
      return [];
  }
}
// Keys are relative to the visible span. Preserve their precision when a
// page changes duration, even if the new clip is shorter than the old one.
export function keySession(seed, first, last, initial) {
  let points = seed.slice(),
    at = initial ?? points[0]?.at ?? 0;
  let past = [],
    future = [],
    batch = null,
    previous = '',
    until = 0;
  const keyIndex = () => points.findIndex(p => p.at === at);
  const position = t => frameForKey(t, first, last);
  const nearest = frame => {
    const f = clamp(frame, first, last);
    return points.find(p => position(p.at) === f)?.at ?? keyAtFrame(f, first, last);
  };
  const state = () => ({at, points});
  function record(before, merge = '') {
    if (JSON.stringify(before.points) === JSON.stringify(points)) return false;
    if (!merge || merge !== previous || Date.now() > until) {
      past.push(before);
      if (past.length > 64) past.shift();
    }
    previous = merge;
    until = Date.now() + 520;
    future = [];
    return true;
  }
  function apply(newPoints, newAt = at, merge = '') {
    const before = state();
    points = newPoints;
    at = newAt;
    if (!batch) record(before, merge);
  }
  function patch(changes, merge = '') {
    const item = {...editableKey(points, at), ...changes, at};
    const base = points.length || !at ? points : [{...restingKey}];
    const next = replaceKey(base, item);
    if (next === base) return false;
    apply(next, at, merge);
    return true;
  }
  function shift(index, frame) {
    const source = batch?.points ?? points;
    if (!source[index]) return;
    const min = index ? position(source[index - 1].at) + 1 : first;
    const max = index + 1 < source.length ? position(source[index + 1].at) - 1 : last;
    if (min > max) return;
    const t = keyAtFrame(clamp(frame, min, max), first, last);
    const next = moveKey(source, index, t);
    apply(next, next[index].at, 'time-' + index);
  }
  function restore(redo) {
    const from = redo ? future : past,
      to = redo ? past : future;
    if (!from.length) return;
    to.push(state());
    const next = from.pop();
    points = next.points;
    at = next.at;
    previous = '';
  }
  function begin() {
    if (!batch) batch = state();
  }
  function finish(cancel = false) {
    if (!batch) return;
    if (cancel) {
      at = batch.at;
      points = batch.points;
    } else record(batch);
    batch = null;
  }
  function go(value) {
    at = clamp(value, 0, 10000);
    previous = '';
  }
  function step(direction) {
    const t =
      direction < 0 ? (points.findLast(p => p.at < at)?.at ?? 0) : (points.find(p => p.at > at)?.at ?? 10000);
    go(t);
  }
  return {
    apply,
    begin,
    finish,
    patch,
    shift,
    restore,
    step,
    go,
    nearest,
    position,
    seek(frame) {
      go(nearest(frame));
    },
    clear() {
      apply([], 0);
    },
    loop() {
      if (!points.length) return;
      const end = {...points[0], at: 10000};
      const next = replaceKey(points, end);
      if (next !== points) apply(next, 10000);
    },
    remove() {
      apply(points.filter(p => p.at !== at));
    },
    reverse() {
      apply(reverseKeys(points), 10000 - at);
    },
    preset(id) {
      const next = presetKeys(id);
      if (next.length) apply(next, next[0].at);
    },
    get undo() {
      return !!past.length;
    },
    get redo() {
      return !!future.length;
    },
    get index() {
      return keyIndex();
    },
    get full() {
      return points.length >= keyframeLimit && keyIndex() < 0;
    },
    get active() {
      return !!batch;
    },
    get points() {
      return points;
    },
    get frame() {
      return position(at);
    },
    get at() {
      return at;
    },
    get value() {
      return editableKey(points, at);
    }
  };
}
