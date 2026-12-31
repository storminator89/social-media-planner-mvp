import {icon, small} from './ui.js';

export function clipButton(item) {
  return small('clip-preview', 'play', item.name + ' · Vorschau abspielen', item.id, 'aria-pressed="false"');
}
export function asClip(entry) {
  entry.data.pages[0].motion = {look: 'illustration', overlay: 'none', frames: 100, transition: 'cut'};
  return entry;
}

// A deliberate press previews one cycle. No hover or automatic playback,
// background video files, extra canvas per result, or drafts on disk.
export function clipPlayer(ctx) {
  let active;
  function stop() {
    active?.abort();
    active = undefined;
  }
  async function toggle(button, entry) {
    const playing = button.getAttribute('aria-pressed') === 'true';
    stop();
    if (playing) return;
    const canvas = button.closest('.gd-set-card').querySelector('canvas');
    if (!canvas) return;
    const {signal} = (active = new AbortController());
    const label = button.title;
    button.setAttribute('aria-pressed', 'true');
    button.setAttribute('aria-label', (button.title = 'Vorschau beenden'));
    button.innerHTML = icon('stop');
    signal.addEventListener(
      'abort',
      () => {
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-label', (button.title = label));
        button.innerHTML = icon('play');
      },
      {once: true}
    );
    function end(failed = false) {
      if (signal.aborted) return;
      stop();
      if (failed) ctx.notify('Die Clipvorschau konnte nicht geladen werden.', true);
    }
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) end();
      },
      {signal}
    );
    const observer = new IntersectionObserver(events => {
      if (!events.at(-1)?.isIntersecting) end();
    });
    observer.observe(canvas);
    signal.addEventListener('abort', () => observer.disconnect(), {once: true});
    try {
      const [{drawClip}] = await Promise.all([ctx.editorReady(), ctx.pictures.page(entry.data.pages[0])]);
      if (signal.aborted) return;
      if (!canvas.isConnected) return end();
      drawClip(canvas, entry.data, ctx.pictures, signal, end);
    } catch {
      end(true);
    }
  }
  return {toggle, stop};
}
