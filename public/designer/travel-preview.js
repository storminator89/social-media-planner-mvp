import {motionRenderer} from './motion-render.js';
import {timeline, itemMotion, pageMotion, rangeFor, clock, fps} from './motion.js';
import {icon} from './ui.js';

export function previewPath({canvas, size, page, pictures, target, dialog}, edit, report) {
  const play = dialog.querySelector('[data-gd=travel-play]'),
    seek = dialog.querySelector('[data-travel-seek]'),
    time = dialog.querySelector('[data-travel-time]');
  const {frames} = pageMotion(page);
  const timing = itemMotion(target.layers[0]);
  const {first, last} = rangeFor(frames, timing);
  const visible = last - first;
  seek.max = String(visible);
  let renderer = null,
    frame = 0,
    request = 0,
    playing = false,
    editing = true;
  function pause() {
    cancelAnimationFrame(request);
    if (!playing) return;
    playing = false;
    play.title = 'Abspielen';
    play.setAttribute('aria-label', play.title);
    play.innerHTML = icon('play');
  }
  function sync() {
    dialog.querySelector('[data-gd=travel-edit]').setAttribute('aria-pressed', String(editing));
    canvas.dataset.edit = String(editing);
    canvas.style.cursor = editing ? 'crosshair' : 'pointer';
    seek.value = String(frame);
    seek.setAttribute('aria-valuetext', clock(frame));
    time.textContent = clock(frame) + ' / ' + clock(visible + 1);
  }
  function reset() {
    pause();
    renderer?.close();
    renderer = null;
    frame = 0;
    editing = true;
    sync();
  }
  reset();
  function prepare(path) {
    if (renderer) return;
    const layers = page.layers.map(l => {
      if (!target.layers.includes(l)) return l;
      const motion = {...itemMotion(l)};
      if (path?.points.length >= 4) {
        motion.path = path;
        motion.start = timing.start;
        motion.end = timing.end;
      } else delete motion.path;
      return {...l, motion};
    });
    const scene = {...page, layers};
    renderer = motionRenderer(canvas, size, [scene], pictures, timeline([scene]));
  }
  function render(t) {
    frame = t;
    editing = false;
    sync();
    renderer.render(t + first);
  }
  function show(t, path) {
    pause();
    prepare(path);
    render(t);
  }
  seek.oninput = () => show(Number(seek.value), edit());
  function toggle(path) {
    if (playing) {
      pause();
      return;
    }
    const begin = editing || frame >= visible ? 0 : frame;
    const origin = performance.now();
    playing = true;
    prepare(path);
    play.title = 'Pause';
    play.setAttribute('aria-label', play.title);
    play.innerHTML = icon('pause');
    render(begin);
    const tick = now => {
      if (!dialog.open || document.hidden || !playing) {
        pause();
        return;
      }
      const next = begin + Math.floor((Math.max(0, now - origin) * fps) / 1000);
      try {
        if (frame !== next) render(Math.min(visible, next));
        if (next >= visible) {
          pause();
          return;
        }
        request = requestAnimationFrame(tick);
      } catch (error) {
        pause();
        report(error.message);
      }
    };
    request = requestAnimationFrame(tick);
  }
  dialog.addEventListener(
    'close',
    () => {
      reset();
      canvas.width = canvas.height = 1;
    },
    {once: true}
  );
  return {
    reset,
    toggle,
    show,
    pause,
    get editing() {
      return editing;
    },
    get playing() {
      return playing;
    }
  };
}
