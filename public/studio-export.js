import {renderShort} from './short-renderer.js';

// The exported movie has a different lifetime from the scene preview.
// Keep a single URL for playback, download and the subsequent draft.
export function createStudioExport({byId, renderer = renderShort, urls = URL}) {
  let rendered = null,
    automaticAlt = '';
  const value = id => byId(id).value;
  function clear() {
    if (rendered) {
      const video = byId('studio-video');
      video.pause();
      video.removeAttribute('src');
      video.load();
      urls.revokeObjectURL(rendered.url);
      rendered = null;
    }
    byId('studio-video').hidden = true;
    byId('studio-download').hidden = true;
    byId('studio-download').removeAttribute('href');
    byId('studio-save-options').hidden = true;
    byId('studio-render-note').textContent = '';
  }
  function showMovie(result, draft) {
    const button = byId('studio-render');
    const document = button.ownerDocument;
    const renderBox = button.getBoundingClientRect();
    const watching = !document.hidden && renderBox.height && renderBox.bottom > 0 && renderBox.top < innerHeight;
    const url = urls.createObjectURL(result.file);
    rendered = {...result, url};
    byId('studio-video').src = url;
    byId('studio-video').hidden = false;
    const download = byId('studio-download');
    download.href = url;
    download.download = result.file.name;
    download.hidden = false;
    byId('studio-save-options').hidden = false;
    const duration = result.duration.toLocaleString('de-DE', {maximumFractionDigits: 1});
    byId('studio-render-note').textContent =
      duration + ' Sek. · ' + (result.file.type === 'video/mp4' ? 'MP4' : 'WebM');
    if (!value('studio-alt').trim() || value('studio-alt') === automaticAlt) {
      automaticAlt = [draft.title, ...draft.scenes.flatMap(({heading, text}) => [heading, text])]
        .filter(Boolean)
        .join('. ')
        .slice(0, 2000)
        .toWellFormed();
      byId('studio-alt').value = automaticAlt;
    }
    // Short screens may lose the top of the player when the export form
    // appears. Keep it in sight only while the user is still watching.
    if (watching)
      requestAnimationFrame(() => {
        if (rendered?.url !== url || document.hidden) return;
        const preview = byId('studio-preview');
        const bounds = preview.getBoundingClientRect();
        const top = document.querySelector('.sky-bar')?.getBoundingClientRect().bottom || 0;
        if (bounds.height && (bounds.top < top || bounds.bottom > innerHeight))
          preview.scrollIntoView({
            block: 'start',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
          });
      });
  }
  async function render(draft, {images, audio, brandColor, signal}) {
    byId('studio-progress-box').hidden = false;
    byId('studio-progress').value = 0;
    byId('studio-render-note').textContent = 'Video wird gerendert …';

    try {
      signal.throwIfAborted();
      const result = await renderer(draft, {
        images,
        audio,
        brandColor,
        signal,
        onProgress: progress => {
          if (!signal.aborted) byId('studio-progress').value = progress * 100;
        }
      });
      signal.throwIfAborted();
      showMovie(result, draft);
    } catch (error) {
      byId('studio-render-note').textContent = signal.aborted ? 'Rendern abgebrochen.' : error.message;
    } finally {
      byId('studio-progress-box').hidden = true;
    }
  }
  return {
    get current() {
      return rendered;
    },
    clear,
    render
  };
}
