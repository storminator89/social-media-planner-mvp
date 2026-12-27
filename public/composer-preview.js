import {platform} from './planner-presentation.js';
import {actionIcon as icon} from './takt-icons.js';
import {imageOnlyPlanningAllowed} from './image-only-planning.js';
import {isVideoMedia} from './composer-video.js';
import {updateVisualPresentation} from './visual-editor.js';
import {effectiveText, inheritedChannels} from './variants.js';
import {CHANNELS, characterCount} from './model.js';

const channelsById = new Map(CHANNELS.map(channel => [channel.id, channel]));
const imageFrames = new WeakMap();

function previewChannel($, selected, preferredChannel, saving) {
  const choice = $('#preview-channel'),
    previous = preferredChannel || choice.value;
  const mastodonSelected = selected.includes('mastodon');
  $('#mastodon-planning-status').hidden = !mastodonSelected;
  $('#composer-mastodon-details').hidden = !mastodonSelected;
  const options =
    selected
      .map(id => channelsById.get(id))
      .filter(Boolean)
      .map(c => `<option value="${c.id}">${c.name}</option>`)
      .join('') || '<option value="">Basistext</option>';
  if (choice.innerHTML !== options) choice.innerHTML = options;
  if (!saving) choice.disabled = !selected.length;
  choice.hidden = selected.length < 2;
  if (selected.includes(previous)) choice.value = previous;

  const active = selected.includes(choice.value) && channelsById.get(choice.value);
  return active || {id: 'base', name: 'Basistext'};
}

function renderCopy($, post, active, updateSelection) {
  const text = active.id === 'base' ? post.text : effectiveText(post, active.id) || '';
  const bodyOptional = !text.trim() && imageOnlyPlanningAllowed(post, active.id);
  const titleOnly = active.id === 'reddit' && bodyOptional;
  const placeholder = !text && !bodyOptional;
  $('#preview-name').textContent = active.name;

  updateSelection?.(active.id);
  const platformMark = $('#preview-avatar');
  if (platformMark.dataset.channel !== active.id) {
    platformMark.dataset.channel = active.id;
    platformMark.innerHTML = active.id === 'base' ? '' : platform(active.id);
    platformMark.hidden = active.id === 'base';
  }
  $('#preview-text').textContent = titleOnly
    ? post.title.trim()
    : placeholder
      ? 'Noch kein Text'
      : text || (active.id === 'youtube' ? post.title : '');
  $('#preview-text').classList.toggle('placeholder', placeholder);
}

// Display order belongs to the selected channel. An empty channel gallery
// deliberately hides the common cover, even if the draft has one.
export function previewGallery({post, channelId, images, selectedMedia, channelPreviewIndex = {}}) {
  const rich = post.channelMediaItems;
  if (!rich) return {items: images.items, index: images.index, media: selectedMedia, channelSpecific: false};
  const items = rich[channelId] || [];
  const requested = channelPreviewIndex[channelId];
  const index =
    Number.isInteger(requested) && requested > 0 ? Math.min(requested, Math.max(0, items.length - 1)) : 0;
  return {items, index, media: items[index], channelSpecific: true};
}
function navigation(count, index, rich) {
  return count > 1
    ? `<div class="carousel-navigation" role="group" aria-label="Bildervorschau"><button type="button" class="icon-button" data-action="${rich ? 'previous-channel-media' : 'previous-media'}" aria-label="Vorheriges Bild" title="Vorheriges Bild" ${index === 0 ? 'disabled' : ''}>${icon('chevron-left')}</button><span aria-live="polite">${index + 1} / ${count}</span><button type="button" class="icon-button" data-action="${rich ? 'next-channel-media' : 'next-media'}" aria-label="Nächstes Bild" title="Nächstes Bild" ${index === count - 1 ? 'disabled' : ''}>${icon('chevron-right')}</button></div>`
    : '';
}

function renderCover($, gallery, coverName, cover, mediaSource) {
  const {items, index, media, channelSpecific} = gallery;
  const video = isVideoMedia(media);
  const source = media ? mediaSource(media) : '';
  const target = $('#preview-cover');
  // Text edits do not need to recreate the image or the carousel buttons.
  const frame = imageFrames.get(target);
  if (
    !video &&
    source &&
    frame?.source === source &&
    frame.index === index &&
    frame.count === items.length &&
    frame.channelSpecific === channelSpecific &&
    frame.node === target.firstElementChild
  ) {
    if (frame.alt === media.alt) return;
    const image = frame.node?.querySelector?.('img.cover-image');
    if (image) {
      // Changing the description should never send a local data URL back
      // through the HTML parser or restart the browser's image decoder.
      image.alt = media.alt ?? '';
      frame.alt = media.alt;
      return;
    }
  }

  // Keep the active player and its position while editing the caption.
  if (!video || target.dataset.videoSource !== source) {
    target.innerHTML =
      cover({mediaItems: media ? [media] : [], cover: channelSpecific ? null : coverName}, '', true) +
      navigation(items.length, index, channelSpecific);
    target.dataset.videoSource = video ? source : '';
  }
  if (!video && source) {
    imageFrames.set(target, {
      source,
      alt: media.alt,
      index,
      count: items.length,
      channelSpecific,
      node: target.firstElementChild
    });
  } else imageFrames.delete(target);
  if (video) $('#preview-cover video')?.setAttribute('aria-label', media.alt || media.name);
}

export function previewTextStats(post, activeTextTarget) {
  const text = activeTextTarget === 'base' ? post.text : effectiveText(post, activeTextTarget);
  const target = channelsById.get(activeTextTarget);
  if (target) return {count: characterCount(text), limit: target.limit};
  const limits = inheritedChannels(post)
    .map(id => channelsById.get(id)?.limit)
    .filter(Number.isFinite);
  const limit = limits.length ? Math.min(...limits) : null;
  return {count: characterCount(text), limit};
}

function renderCounter($, post, activeTextTarget) {
  const {count, limit} = previewTextStats(post, activeTextTarget);
  $('#character-counter').textContent = limit
    ? `${count.toLocaleString('de-DE')} / ${limit.toLocaleString('de-DE')} Zeichen`
    : `${count.toLocaleString('de-DE')} Zeichen`;
  $('#character-counter').classList.toggle('over-limit', limit && count > limit);
  $('#character-hint').textContent = !post.channels.length
    ? ''
    : limit && count > limit
      ? 'Zeichenlimit überschritten. Als Entwurf speicherbar.'
      : '';
}

export function renderComposerPreview({
  query: $,
  post,
  preferredChannel,
  saving,
  activeTextTarget,
  images,
  selectedMedia,
  coverName,
  channelPreviewIndex = {},
  cover,
  mediaSource,
  updateSelection
}) {
  const active = previewChannel($, post.channels, preferredChannel, saving);
  renderCopy($, post, active, updateSelection);
  const gallery = previewGallery({post, channelId: active.id, images, selectedMedia, channelPreviewIndex});
  renderCover($, gallery, coverName, cover, mediaSource);
  updateVisualPresentation({channelId: active.id, preview: $('.social-preview')});
  renderCounter($, post, activeTextTarget);
}
