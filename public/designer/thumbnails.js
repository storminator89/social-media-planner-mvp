import {paint} from './render.js';

export function thumbnails(pictures, root = null) {
  const pending = new WeakMap();
  const observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        const canvas = entry.target;
        if (entry.isIntersecting) {
          observer.unobserve(canvas);
          void draw(canvas, pending.get(canvas));
        }
      }
    },
    // Inside a scroll port the document viewport's margin is clipped.
    // Prefetch a little below the visible row without drawing every tile.
    {root, rootMargin: '240px 50px'}
  );
  async function draw(canvas, job) {
    if (!canvas.isConnected || !job) return;
    try {
      const data = await job.page();
      if (!canvas.isConnected || pending.get(canvas) !== job) return;
      await pictures.page(data);
      if (!canvas.isConnected || pending.get(canvas) !== job) return;
      paint(canvas, data, job.size, pictures, {maxSide: job.max, region: job.region});
      canvas.dataset.ready = 'true';
    } catch {
      if (canvas.isConnected && pending.get(canvas) === job) {
        const note = document.createElement('span');
        note.className = 'gd-no-cover';
        note.textContent = 'Vorschau fehlt';
        canvas.replaceWith(note);
      }
    }
  }
  return {
    add(canvas, page, size, max = 480, region) {
      const view = region || size;
      canvas.style.aspectRatio = view.width + ' / ' + view.height;
      pending.set(canvas, {page, size, max, region});
      observer.observe(canvas);
    },
    clear() {
      observer.disconnect();
    }
  };
}
