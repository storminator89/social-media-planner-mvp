import {itemMotion} from './motion.js';
import {retime, spanOf, snapFrame, timeMarks} from './timing-model.js';
import {clamp} from './layers.js';

export function trackInput({panel, player, current, pick, live, release, snapping, guide, rebuild}) {
  const scroll = panel.querySelector('.gd-track-scroll');
  const ruler = panel.querySelector('[data-scrub]');
  const owner = node => Number(node.closest('[data-row]')?.dataset.row);
  let drag, request;
  function follow() {
    if (!drag) return;
    const left = scroll.getBoundingClientRect().left;
    const right = left + scroll.clientWidth - 10;
    const edge = left + panel.querySelector('.gd-track-title').offsetWidth + 10;
    const delta = drag.x > right ? drag.x - right : drag.x < edge ? drag.x - edge : 0;
    if (!delta) return;
    const before = scroll.scrollLeft;
    scroll.scrollLeft += clamp(delta, -13, 13);
    if (before === scroll.scrollLeft) return;
    apply();
    request = requestAnimationFrame(follow);
  }
  function apply() {
    const d = drag;
    const {left, width} = ruler.getBoundingClientRect();
    const {track} = current();
    if (!width || d.index !== track.index) return;
    const scale = track.frames / width;
    if (!d.row) {
      player.show(track.start + clamp(Math.round((d.x - left) * scale), 0, track.frames - 1));
      return;
    }
    const change = (d.x - left - d.position) * scale;
    const snap = snapFrame(
      d.edges,
      change,
      d.marks,
      !d.alt && snapping() ? Math.min(5 * scale, track.frames * 0.035) : -1
    );
    const delta = Math.abs(d.x - left - d.position) < 2 ? 0 : snap.delta;
    if (delta === d.last) return;
    d.last = delta;
    const values = retime(d.controls, track.frames, d.mode, delta);
    const range = spanOf(values, track.frames);
    guide(snap.mark === range.start || snap.mark === range.end ? snap.mark : undefined);
    d.row.layers.forEach((l, i) => {
      if (!delta && !d.before[i]) delete l.motion;
      else l.motion = values[i];
    });
    const frame =
      d.mode === 'end'
        ? range.end - 1
        : d.mode === 'start'
          ? range.start
          : clamp(d.frame + range.start - d.range.start, range.start, range.end - 1);
    live(d.row, track.start + frame);
  }
  function down(e) {
    if (drag || !e.isPrimary || e.button !== 0 || !e.target.closest('[data-scrub]')) return;
    const grip = e.target.closest('[data-grip]');
    const {rows, track, page} = current();
    e.preventDefault();
    player.pause();
    const x = e.clientX;
    drag = {pointer: e.pointerId, x, alt: e.altKey, index: track.index};
    if (grip) {
      const row = rows[owner(grip)],
        mode = grip.dataset.grip;
      const controls = row.layers.map(itemMotion);
      const range = spanOf(controls, track.frames);
      const position = x - ruler.getBoundingClientRect().left;
      const frame = clamp(player.frame - track.start, 0, track.frames - 1);
      const others = page.layers.filter(l => !l.hidden && l.opacity && !row.layers.includes(l));
      const marks = [...timeMarks(others.map(itemMotion), track.frames), frame, frame + 1];
      const edges = mode === 'move' ? [range.start, range.end] : [range[mode]];
      Object.assign(drag, {
        row,
        position,
        mode,
        controls,
        range,
        edges,
        marks,
        before: row.layers.map(l => l.motion),
        frame,
        last: 0
      });
      pick(row, false);
      grip.focus({preventScroll: true});
      if (mode === 'move' && (frame < range.start || frame >= range.end))
        player.show(track.start + Math.floor((range.start + range.end - 1) / 2));
    } else apply();
    scroll.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (!drag || drag.pointer !== e.pointerId) return;
    drag.x = e.clientX;
    drag.alt = e.altKey;
    apply();
    cancelAnimationFrame(request);
    request = requestAnimationFrame(follow);
  }
  function finish(cancel) {
    if (!drag) return;
    const d = drag;
    cancelAnimationFrame(request);
    if (scroll.hasPointerCapture(d.pointer)) scroll.releasePointerCapture(d.pointer);
    guide();
    drag = null;
    if (!d.row) return;
    if (cancel) {
      d.row.layers.forEach((l, i) => {
        if (d.before[i]) l.motion = d.before[i];
        else delete l.motion;
      });
      live(d.row, current().track.start + d.frame);
    } else if (d.last !== 0) release();
    rebuild();
  }
  function key(e) {
    const grip = e.target.closest('[data-grip]');
    if (!grip || drag || e.metaKey || e.ctrlKey) return;
    const {rows, track} = current();
    const row = rows[owner(grip)],
      mode = grip.dataset.grip;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      pick(row, true);
      return;
    }
    const direction = {ArrowLeft: -1, ArrowRight: 1, Home: -track.frames, End: track.frames}[e.key];
    if (!Number.isFinite(direction)) return;
    e.preventDefault();
    pick(row, false);
    const values = retime(row.layers.map(itemMotion), track.frames, mode, direction * (e.shiftKey ? 5 : 1));
    row.layers.forEach((l, i) => {
      l.motion = values[i];
    });
    const range = spanOf(values, track.frames);
    live(row, track.start + (mode === 'end' ? range.end - 1 : range.start));
    release(row.id + '-' + mode);
    rebuild();
    grip.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }
  scroll.addEventListener('keydown', key);
  scroll.addEventListener('pointerdown', down);
  scroll.addEventListener('pointermove', move);
  scroll.addEventListener('pointerup', e => {
    if (e.pointerId === drag?.pointer) {
      move(e);
      finish(false);
    }
  });
  for (const name of ['pointercancel', 'lostpointercapture'])
    scroll.addEventListener(name, e => {
      if (e.pointerId === drag?.pointer) finish(true);
    });
  return {
    cancel: () => finish(true),
    get active() {
      return !!drag;
    },
    destroy() {
      cancelAnimationFrame(request);
      drag = null;
    }
  };
}
