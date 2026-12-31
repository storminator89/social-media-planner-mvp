import {fps, timeline} from './motion.js';
import {motionRenderer} from './motion-render.js';

// Keep the renderer in the lazy editor chunk. Paint just the selected
// thumbnail and restore the exact feed cover on stop, cancellation or end.
export function drawClip(canvas, {pages, size}, pictures, signal, end) {
  const line = timeline(pages);
  const scene = motionRenderer(canvas, size, pages, pictures, line);
  let frame = -1,
    next,
    start;
  function tick(now) {
    if (!canvas.isConnected || document.hidden) return end();
    start ??= now;
    const at = Math.floor(((now - start) * fps) / 1000);
    if (at >= line.frames) return end();
    if (frame !== at) {
      frame = at;
      try {
        scene.render(at);
      } catch {
        return end(true);
      }
    }
    next = requestAnimationFrame(tick);
  }
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(next);
      try {
        if (canvas.isConnected) scene.render(0);
      } finally {
        scene.close();
      }
    },
    {once: true}
  );
  next = requestAnimationFrame(tick);
}
