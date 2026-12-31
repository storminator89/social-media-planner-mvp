import {paint} from './render.js';

export function thumbnails(pictures, root = null, parallel = Infinity) {
  let queue = [],
    running = 0;
  function pump() {
    while (queue.length && running < parallel) {
      const canvas = queue.shift();
      if (!canvas.isConnected || !pending.has(canvas)) continue;
      observer.unobserve(canvas);
      running++;
      void draw(canvas, pending.get(canvas)).finally(() => {
        running--;
        pump();
      });
    }
  }
  const pending = new WeakMap();
  const observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        const canvas = entry.target;
        if (!entry.isIntersecting) {
          queue = queue.filter(node => node !== canvas);
        } else if (!queue.includes(canvas)) queue.push(canvas);
      }
      // Render the visible covers before secondary carousel previews.
      if (Number.isFinite(parallel))
        queue.sort((a, b) => Number(!!a.dataset.extraPage) - Number(!!b.dataset.extraPage));
      pump();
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
      queue = [];
      observer.disconnect();
    }
  };
}
