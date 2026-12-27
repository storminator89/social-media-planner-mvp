import {facebookPostUrl, metaMediaSupported} from './data-client/planner-targets.mjs';
import {PUBLISHING, PLATFORM, ID, ACCOUNT_ID, string, invalid, request} from './meta-api.js';
import {createPublishedComments} from './meta-comments.js';
import {createFacebookEdit} from './meta-edit.js';

export function setMedia(figure, image, video, media) {
  figure.hidden = !media;
  const reel = media?.type === 'video/mp4';
  image.hidden = !media || reel;
  image.alt = !media || reel ? '' : media.alt || '';
  if (image.hidden) image.removeAttribute('src');
  else if (image.getAttribute('src') !== media.url) image.src = media.url;
  video.hidden = !reel;
  if (reel) {
    video.setAttribute('aria-label', media.alt || media.name);
    if (video.getAttribute('src') !== media.url) video.src = media.url;
  } else if (video.hasAttribute('src')) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}

export function createPublishedView({ui, documentTarget, browser, getReceiptId, isPending, readyToPublish}) {
  let active;
  const publishedMedia = [ui['published-media'], ui['published-image'], ui['published-video']];
  function mediaError() {
    if (this.hidden || !this.hasAttribute('src')) return;
    setMedia(...publishedMedia, null);
    ui['published-note'].textContent =
      this.dataset.preview === 'link' ? 'Keine Linkvorschau verfügbar.' : 'Medium nicht mehr verfügbar.';
  }
  ui['published-image'].onerror = ui['published-video'].onerror = mediaError;

  const editor = createFacebookEdit({
    ui,
    getReceiptId,
    isPending,
    updatePreview(post) {
      if (ui['published-image'].dataset.preview === 'link') {
        setMedia(...publishedMedia, null);
        ui['published-note'].textContent = '';
      }
      if (ui['published-media'].hidden && /https?:\/\//i.test(post.text)) showLink(post.remoteId);
    }
  });
  const showComments = createPublishedComments({ui, documentTarget, browser});
  function showLink(remoteId) {
    ui['published-image'].dataset.preview = 'link';
    setMedia(...publishedMedia, {
      type: 'image/jpeg',
      url: '/api/providers/meta/comments/picture?provider=facebook&postId=' + encodeURIComponent(remoteId),
      alt: 'Vorschaubild des Facebook-Beitrags'
    });
    ui['published-note'].textContent = 'Linkvorschau';
  }
  async function loadPublished(id, remoteId, provider, signal) {
    const note = ui['published-note'];
    note.textContent = 'Beitrag wird geladen …';
    try {
      const data = await request(PUBLISHING + 'published?id=' + id, undefined, {signal});
      if (signal.aborted) return;
      if (
        data?.id !== id ||
        data.remoteId !== remoteId ||
        data.provider !== provider ||
        typeof data.text !== 'string' ||
        typeof data.target !== 'string'
      )
        throw invalid();
      ui['published-name'].textContent = data.target;
      const date = data.recordedAt && new Date(data.recordedAt);
      ui['published-date'].textContent =
        PLATFORM[provider] +
        (date && Number.isFinite(date.getTime())
          ? ' · ' + date.toLocaleString('de-DE', {dateStyle: 'medium', timeStyle: 'short'})
          : '');
      ui['published-text'].textContent = data.text;
      const media = data.media;
      note.textContent = data.mediaMissing ? 'Medium nicht mehr verfügbar.' : '';
      delete ui['published-image'].dataset.preview;
      if (!media && provider === 'facebook' && (/https?:\/\//i.test(data.text) || data.mediaMissing)) {
        showLink(remoteId);
      } else if (media && string(media.id, ID) && metaMediaSupported(provider, media.type)) {
        setMedia(...publishedMedia, {...media, url: '/api/planner/media/' + media.id});
      }
      if (provider === 'facebook') {
        ui['live-status'].textContent = 'Gespeicherter Versandstand';
        if (!readyToPublish()) return;
        try {
          const post = await request(PUBLISHING + 'current?id=' + id, undefined, {signal});
          if (signal.aborted) return;
          editor.show(post, id, remoteId);
          if (!media && post.text !== data.text) {
            setMedia(...publishedMedia, null);
            note.textContent = '';
            if (/https?:\/\//i.test(post.text)) showLink(remoteId);
          }
        } catch {
          if (!signal.aborted)
            ui['live-status'].textContent = 'Gespeicherter Versandstand · Facebook-Text nicht abrufbar.';
        }
      }
    } catch {
      if (!signal.aborted) note.textContent = 'Vorschau nicht verfügbar. Bitte Status erneut abrufen.';
    }
  }

  return function showPublished(id, remoteId, warning) {
    active?.abort();
    editor.clear();
    const fbReel = warning === 'FACEBOOK_REEL' && string(remoteId, ACCOUNT_ID);
    const href = fbReel ? 'https://www.facebook.com/reel/' + remoteId + '/' : facebookPostUrl(remoteId);
    const provider = href ? 'facebook' : 'instagram';

    const comments = {provider, remoteId, href, reel: fbReel};
    ui.original.hidden = !href;
    ui.published.hidden = !remoteId;
    ui.original.removeAttribute('href');
    setMedia(...publishedMedia, null);
    for (const field of ['name', 'date', 'text', 'note']) ui['published-' + field].textContent = '';
    if (!remoteId) return showComments(comments);

    ui['published-icon'].setAttribute('href', './takt-icons.svg#' + provider);
    if (href) ui.original.href = href;
    active = new AbortController();
    void loadPublished(id, remoteId, provider, active.signal);
    showComments(comments);
  };
}
