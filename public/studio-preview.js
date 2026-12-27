import {scenePlayer} from './scene-player.js';
import {shortPreviewPainter} from './short-renderer.js';

export const maxMediaSize = 20 * 1024 * 1024;
const sceneAssetTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']);

export const acceptsSceneAsset = file =>
  file instanceof Blob && sceneAssetTypes.has(file.type) && file.size > 0 && file.size <= maxMediaSize;

// Only the current scene may own a decoded preview. Late load, seek and
// play events from a revoked URL must never repaint a replacement scene.
export function createSceneMedia({document, repaint, urls = URL}) {
  let previewAsset = null;
  function showPreviewAsset(file) {
    if (previewAsset && previewAsset.file === file) return previewAsset.ready ? previewAsset.element : undefined;
    if (previewAsset) {
      const previous = previewAsset;
      previewAsset = null;
      previous.element.pause?.();
      previous.element.removeAttribute('src');
      previous.element.load?.();
      urls.revokeObjectURL(previous.url);
    }
    if (!acceptsSceneAsset(file)) return;
    const video = file.type.startsWith('video/');
    const element = document.createElement(video ? 'video' : 'img');
    if (video) {
      element.muted = true;
      element.playsInline = true;
      element.preload = 'auto';
    }
    // The display URL always belongs to a media-only Blob. Keep the original
    // File only for identity checks and export, never as a URL or markup.
    const media = new Blob([file], {type: file.type});
    const asset = {file, element, url: urls.createObjectURL(media), ready: false};
    previewAsset = asset;
    element.addEventListener(
      video ? 'loadeddata' : 'load',
      () => {
        if (previewAsset !== asset) return;
        asset.ready = true;
        repaint();
      },
      {once: true}
    );
    if (video)
      element.addEventListener('seeked', () => {
        if (previewAsset === asset && element.paused) repaint();
      });
    element.src = asset.url;
  }

  function at(file, local, playing) {
    const image = showPreviewAsset(file);
    if (image?.tagName === 'VIDEO') {
      // Match the export, including the last frame of footage shorter than a scene.
      const seek = Math.min(local, Math.max(0, image.duration - 0.04));
      if (!playing) image.pause();
      if (Number.isFinite(seek) && Math.abs(image.currentTime - seek) > (playing ? 0.25 : 0.04)) {
        image.currentTime = seek;
      }
      if (playing && image.paused && local < image.duration && !previewAsset.blocked) {
        const current = previewAsset;
        image.play().catch(() => {
          if (current === previewAsset && image.paused) current.blocked = true;
        });
      }
    }

    return image;
  }
  return {at, clear: () => showPreviewAsset(null)};
}

export function createStudioPreview({byId, onScene}) {
  const canvas = byId('studio-canvas');
  let drawPreview,
    scenes = [];
  const media = createSceneMedia({document: canvas.ownerDocument, repaint: () => player.repaint()});
  const player = scenePlayer(byId('studio-player'), {
    onScene,
    paint({index, local, progress}, playing) {
      const image = media.at(scenes[index]?.image, local, playing);
      drawPreview(index, image, progress);
    }
  });
  function reset({items, sceneIndex, title, color, rendered}) {
    scenes = items;
    byId('studio-cover').hidden = scenes.length !== 0;
    canvas.hidden = !scenes.length || Boolean(rendered);
    if (canvas.hidden) {
      player.reset([]);
      media.clear();
      drawPreview = null;
      return;
    }
    drawPreview = shortPreviewPainter(
      canvas,
      {
        title: title.trim() || 'Short',
        scenes: scenes.map(({heading, text}, index) => ({
          heading: heading.trim() || (text.trim() ? '' : 'Szene ' + (index + 1)),
          text: text.trim(),
          seconds: 1
        }))
      },
      color
    );
    player.reset(scenes, sceneIndex);
  }

  return {
    reset,
    pause: player.pause,
    repaint: player.repaint,
    release() {
      player.pause();
      media.clear();
    }
  };
}

export function sceneButton(scene, index, selected, document) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button studio-scene-tab';
  button.dataset.scene = index;
  const title = document.createElement('span'),
    duration = document.createElement('small');
  const label = 'Szene ' + (index + 1),
    heading = scene.heading.trim();
  title.textContent = heading || label;
  duration.textContent = scene.seconds + ' s';
  button.append(title, duration);
  button.setAttribute('aria-pressed', String(selected));
  button.setAttribute('aria-label', [label, heading, duration.textContent].filter(Boolean).join(', '));
  return button;
}
