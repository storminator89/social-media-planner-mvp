import {paint} from './render.js';
import {motionRenderer} from './motion-render.js';
import {clock, fps, timeline} from './motion.js';
import {seconds} from './motion-ui.js';
import {icon} from './ui.js';
import {clamp} from './layers.js';

export function motionPlayer({
  modal,
  pages,
  pictures,
  size,
  onScene,
  report,
  onFrame = () => {},
  onReset = () => {}
}) {
  const find = key => modal.querySelector(key);
  const canvas = find('[data-movie]');
  const play = find('[data-gd=motion-play]');
  const loop = find('[data-gd=motion-loop]');
  const seek = find('[data-seek]');
  const time = find('[data-time]');
  const total = find('[data-duration]');
  const thumbs = [...modal.querySelectorAll('[data-gd=motion-page]')];
  const scale = Math.min(1, 930 / Math.max(size.width, size.height));
  canvas.width = Math.max(1, Math.round(size.width * scale));
  canvas.height = Math.max(1, Math.round(size.height * scale));
  let line,
    renderer,
    frame = 0,
    index = -1,
    running = false,
    repeat = false,
    request = 0,
    ready = false;
  function playIcon() {
    play.innerHTML = icon(running ? 'pause' : 'play');
    play.title = running ? 'Pause' : 'Abspielen';
    play.setAttribute('aria-label', play.title);
  }
  function pause() {
    cancelAnimationFrame(request);
    if (!running) return;
    running = false;
    playIcon();
  }
  function draw(step = frame, preview = false) {
    const state = renderer.render(step);
    frame = state.frame;
    const track = state.track;
    if (index !== track.index) {
      index = track.index;
      thumbs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
      thumbs[index]?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    }
    if (!preview) onScene(index);
    seek.value = String(frame);
    time.textContent = clock(frame);
    seek.setAttribute('aria-valuetext', time.textContent);
    canvas.dataset.frame = String(frame);
    canvas.dataset.scene = String(index);
    onFrame(state);
  }
  function reset(position = frame) {
    line = timeline(pages);
    seek.max = String(line.frames - 1);
    total.textContent = clock(line.frames);
    thumbs.forEach((b, i) => {
      b.querySelector('small').textContent = seconds(line.tracks[i].frames);
    });
    if (!ready) return;
    pause();
    renderer?.close();
    renderer = motionRenderer(canvas, size, pages, pictures, line);
    draw(position);
    onReset();
  }
  function show(position) {
    if (!ready) return;
    pause();
    draw(position);
  }
  function start(position, stop, returnTo) {
    if (!ready) return;
    pause();
    const begin = position ?? (frame === line.frames - 1 ? 0 : frame);
    const origin = performance.now();
    const limit = stop ?? line.frames;
    const loopFrom = stop ? begin : 0;
    running = true;
    playIcon();
    // A transition preview must not switch the settings panel to another
    // page while the user is still editing the original scene.
    const preview = returnTo !== undefined;
    draw(begin, preview);
    function tick(now) {
      if (!running || !modal.open || document.hidden) {
        pause();
        return;
      }
      try {
        const next = begin + Math.floor((Math.max(0, now - origin) * fps) / 1000);
        const step = repeat ? loopFrom + ((next - loopFrom) % (limit - loopFrom)) : Math.min(limit - 1, next);
        if (step !== frame) draw(step, preview);
        if (!repeat && next >= limit) {
          pause();
          if (preview) draw(returnTo);
          return;
        }
        request = requestAnimationFrame(tick);
      } catch (error) {
        pause();
        report(error.message, true);
      }
    }
    request = requestAnimationFrame(tick);
  }
  function load(i) {
    if (!modal.open) return;
    ready = true;
    reset(line.tracks[i].start + Math.floor(line.tracks[i].frames * 0.78));
    for (const [j, b] of thumbs.entries())
      paint(b.querySelector('canvas'), pages[j], size, pictures, {maxSide: 140});
    canvas.dataset.ready = 'true';
    seek.disabled = false;
    play.disabled = false;
  }
  reset();
  play.onclick = () => (running ? pause() : start());
  loop.onclick = () => {
    repeat = !repeat;
    loop.setAttribute('aria-pressed', String(repeat));
  };
  seek.oninput = () => show(seek.valueAsNumber);
  modal.addEventListener('keydown', e => {
    if (e.target.closest('input,textarea,select,button') || e.ctrlKey || e.altKey || e.metaKey || !ready)
      return;
    if (e.key === ' ') {
      e.preventDefault();
      running ? pause() : start();
    }
    if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      e.preventDefault();
      show(clamp(frame + (e.key === 'ArrowRight' ? 1 : -1), 0, line.frames - 1));
    }
  });
  return {
    load,
    reset,
    show,
    start,
    pause,
    get running() {
      return running;
    },
    get frame() {
      return frame;
    },
    get line() {
      return line;
    },
    close() {
      pause();
      renderer?.close();
      ready = false;
      canvas.width = canvas.height = 1;
    }
  };
}
