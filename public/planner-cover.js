import {escapeText as esc} from './html.js';
import {actionIcon as icon} from './takt-icons.js';
import {isVideoMedia} from './composer-video.js';

export function renderPostCover(post, {extra = '', playable = false, channel = 'all', mediaSource}) {
  const selected = channel === 'all' ? (post.calendarChannels ?? post.channels)?.[0] : channel;
  const items = post.channelMediaItems?.[selected] || post.mediaItems || [];
  const first = items[0];
  const src = mediaSource(first);
  if (src && isVideoMedia(first) && !playable && extra === 'agenda-cover')
    return `<div class="cover agenda-cover agenda-video" data-poster-src="${esc(src)}" role="img" aria-label="${esc(first.alt || first.name)}" title="Video · ${esc(first.name)}">${icon('video')}</div>`;
  if (src && isVideoMedia(first) && !playable)
    return `<div class="cover ${esc(extra)}" data-poster-src="${esc(src)}" role="img" aria-label="${esc(first.alt || first.name)}"><span class="video-card-label">▶ Video · ${esc(first.name)}</span></div>`;
  if (src && isVideoMedia(first))
    return `<div class="cover ${esc(extra)}"><video class="cover-image" src="${esc(src)}" controls playsinline preload="metadata" aria-label="${esc(first.alt || first.name)}"></video></div>`;
  if (src)
    return `<div class="cover ${esc(extra)}"><img class="cover-image" src="${esc(src)}" alt="${esc(first.alt)}" loading="lazy">${items.length > 1 ? `<span class="media-count">${items.length} Bilder</span>` : ''}</div>`;
  return post.cover && !post.channelMediaItems
    ? `<div class="cover cover-${esc(post.cover)} ${esc(extra)}" role="img" aria-label="Abstrakte Demo-Illustration"></div>`
    : '';
}
