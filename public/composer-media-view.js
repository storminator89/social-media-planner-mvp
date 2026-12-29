import {escapeText as esc} from './html.js';
import {actionIcon as icon} from './takt-icons.js';
import {isVideoMedia} from './composer-video.js';
import {imageAltIsReadOnly} from './post-labels.js';

export function renderImageReorderControls(count, index) {
  if (count < 2) return '';
  return `<div class="media-reorder" role="group" aria-label="Bildreihenfolge"><button type="button" class="icon-button" data-action="move-media-left" aria-label="Bild nach links verschieben" title="Bild nach links verschieben" ${index === 0 ? 'disabled' : ''}>${icon('chevron-left')}</button><button type="button" class="icon-button" data-action="move-media-right" aria-label="Bild nach rechts verschieben" title="Bild nach rechts verschieben" ${index === count - 1 ? 'disabled' : ''}>${icon('chevron-right')}</button></div>`;
}

function renderVideo($, m, mediaSource, preservedOriginalLink) {
  const mp4 = m.type === 'video/mp4';
  $('#media-strip').innerHTML = '';
  $('#media-total').textContent = '1 Video';
  const media = $('#media-editor');
  media.hidden = false;
  media.className = 'media-editor video-attachment';
  media.innerHTML = `
   <div class="video-file-name">${icon('video')}<strong><bdi>${esc(m.name)}</bdi></strong>
     <button type="button" class="icon-button" data-action="remove-media" aria-label="Video entfernen" title="Video entfernen">${icon('x')}</button>
   </div>
   <div class="media-alt">
     ${
       m.id
         ? `<span class="video-description-label">Beschreibung ${icon('lock')}<span class="sr-only">(schreibgeschützt)</span></span>
       <p id="media-alt" tabindex="-1">${esc(m.alt || 'Keine Beschreibung hinterlegt.')}</p>`
         : `<label for="media-alt">Beschreibung</label><textarea id="media-alt" rows="3" maxlength="2000" placeholder="Was ist im Video zu sehen?">${esc(m.alt || '')}</textarea>`
     }
   </div>
   <details class="ui-disclosure composer-video-tools">
     <summary>Video bearbeiten${icon('chevron-down')}</summary>
     <div class="video-tool-group" role="group" aria-labelledby="video-backup-label">
       <strong id="video-backup-label">Original sichern</strong>
       <div class="video-tool-actions">
         <a class="button subtle" href="${esc(mediaSource(m))}" download="${esc(m.name)}">${icon('download')}Original herunterladen</a>
         <button type="button" class="button subtle" data-action="preserve-video-original" aria-describedby="preserve-original-status">${icon('copy')}Als Entwurf sichern</button>
       </div>
       <div id="preserve-original-status" role="status" class="field-hint">${m.id ? 'Speichere offene Änderungen, bevor du das Original als Entwurf sicherst.' : 'Für eine Kopie als Entwurf speichere den Beitrag und öffne ihn erneut.'}${preservedOriginalLink()}</div>
     </div>
     <div class="video-tool-group" role="group" aria-labelledby="video-trim-label">
       <strong id="video-trim-label">${mp4 ? 'MP4' : 'WebM'} kürzen</strong>
       <div class="video-tool-actions">
         ${mp4 ? `<button type="button" class="button subtle" data-action="trim-video-start">${icon('scissors')}Anfang kürzen (ohne Ton)</button>` : ''}
         <button type="button" class="button subtle" data-action="trim-video-tail">${icon('scissors')}Ende kürzen</button>
       </div>
     </div>
   </details>`;
}

function renderImage($, image, images, mediaSource) {
  const media = $('#media-editor');
  media.hidden = false;
  media.className = 'media-editor';
  const readOnly = imageAltIsReadOnly(image);
  const thumbnail=`<img class="media-thumbnail" src="${esc(mediaSource(image))}" alt="${esc(image.alt)}">`;
  const visual = readOnly && image.id
    ? `<button type="button" class="design-thumbnail" data-open-designer data-designer-replace data-design-image="${esc(image.id)}" title="Im Designer öffnen" aria-label="Bild im Designer öffnen">${thumbnail}<span>${icon('edit')}</span></button>`
    : thumbnail;
  media.innerHTML = `${visual}<div class="media-alt"><label for="media-alt">Alternativtext${readOnly ? ' (schreibgeschützt)' : ''}</label><input id="media-alt" maxlength="${readOnly ? 2000 : 500}" ${readOnly ? 'readonly' : ''} placeholder="Was ist auf dem Bild zu sehen?" value="${esc(image.alt || '')}"></div>${readOnly ? `<button type="button" class="button subtle" data-action="edit-saved-alt">${icon('edit')}Beschreibung ändern</button>` : ''}<button type="button" class="button subtle media-edit-action" data-action="edit-image">${icon('crop')}Bild bearbeiten / ersetzen</button>${renderImageReorderControls(images.length, images.index)}<button type="button" class="icon-button" data-action="remove-media" aria-label="Bild entfernen">${icon('x')}</button>`;
}

function renderDemo(media, cover) {
  media.hidden = false;
  media.className = 'media-editor';
  media.innerHTML = `<div class="cover cover-${esc(cover)}" data-demo-cover role="img" aria-label="Demo-Illustration"></div><div class="media-alt"><label>Demo-Illustration</label><span class="field-hint">Abstraktes Beispielbild</span></div><button type="button" class="icon-button" data-action="remove-media" aria-label="Demo-Illustration entfernen">${icon('x')}</button>`;
}

function renderStrip($, images, mediaSource) {
  const strip = $('#media-strip');
  strip.innerHTML = images.rows
    .map(
      (row, index) =>
        `<button type="button" class="carousel-thumb" data-media-key="${esc(row.key)}" aria-label="Bild ${index + 1} auswählen" aria-pressed="${row.key === images.selectedKey}"><img src="${esc(mediaSource(row.media))}" alt=""><span>${index + 1}</span></button>`
    )
    .join('');
  $('#media-total').textContent = `${images.length} / 10 Bilder`;
}

export function renderMediaPanel({
  query: $,
  images,
  cover,
  channelMedia,
  draft,
  saving,
  mediaSource,
  videoURLs,
  preservedOriginalLink
}) {
  const rich = !!channelMedia;
  $('#media-total').hidden = rich || !images.length;
  for (const id of ['add-media', 'add-video', 'add-media-batch', 'choose-saved-image', 'generate-post-image','design-post-image']) {
    const el = $('#' + id);
    if (el) el.disabled = rich || saving;
  }
  const lock = $('#channel-media-lock');
  if (lock) {
    lock.hidden = !rich;
    lock.textContent = draft
      ? 'Medien je Kanal · unter „Weitere Optionen“ bearbeiten.'
      : 'Medien je Kanal · Vorschau wechseln.';
  }
  const drop = $('#composer-file-drop');
  if (drop) drop.hidden = rich;
  if (rich) {
    $('#media-strip').innerHTML = '';
    $('#media-total').textContent = '';
    $('#media-editor').hidden = true;
    return;
  }
  const image = images.selected;
  if (isVideoMedia(image)) return renderVideo($, image, mediaSource, preservedOriginalLink);
  videoURLs.clear();
  renderStrip($, images, mediaSource);
  if (image) return renderImage($, image, images, mediaSource);
  const media = $('#media-editor');
  if (cover) return renderDemo(media, cover);
  media.hidden = true;
  media.innerHTML = '';
}
