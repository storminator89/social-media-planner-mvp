import {safeArea} from '../workflows/design-formats.mjs';
import {shopInfo, captionOffer} from './market.js';
import {icon, esc, channelName, network} from './ui.js';
import {presentationFor} from './post-layout.js';

const row = names => names.split(' ').map(icon).join('');
function person(name, platform) {
  return `<div class="gd-post-author" aria-hidden="true"><span>${esc(Array.from(name)[0].toLocaleUpperCase('de-DE'))}</span><b>${esc(name)}</b>${network(platform)}</div>`;
}
function insideFrame(view, author, caption, parts) {
  if (view === 'story')
    return `<div aria-hidden="true" class="gd-post-story"><div>${parts.map((_, i) => `<i data-progress="${i}"></i>`).join('')}</div>${author}<div><em>Nachricht senden</em>${row('heart send')}</div></div>`;
  if (view === 'short')
    return `<div class="gd-post-short" aria-hidden="true"><div>${row('heart message bookmark send')}</div>${author}${caption}</div>`;
  return '';
}

export function previewCaption(ctx, doc, size) {
  const text = ctx.host.previewText?.(size.platform);
  const {matching, proposed} = captionOffer(ctx, doc);
  if (matching && proposed && text === ctx.initialCaption) return proposed;
  return text?.trim() || proposed;
}

export function postFrame(ctx, doc, size, bare) {
  const kind = presentationFor(size);
  const view = bare ? 'art' : kind;
  const company =
    shopInfo(doc.pages[0]).brand.trim() || ctx.library.index.market?.profile?.brand?.trim() || 'Dein Konto';
  const author = person(company, size.platform);
  const caption = previewCaption(ctx, doc, size);
  const line = caption ? `<div class="gd-post-line" dir="auto">${esc(caption)}</div>` : '';
  let before = '',
    after = '';
  if (view === 'feed' || view === 'image') {
    before = author + (view === 'feed' ? line : '');
    const symbols = ['x', 'threads', 'bluesky', 'mastodon'].includes(size.platform)
      ? 'message refresh heart send'
      : 'heart message send bookmark';
    after = `<div class="gd-post-reactions" aria-hidden="true">${row(symbols)}</div>${view === 'image' ? line : ''}`;
  } else if (view === 'pin' || view === 'video') after = author + line;
  else if (view === 'banner' || view === 'avatar')
    after = view === 'banner' ? author : `<strong>${esc(company)}</strong>`;
  const border = '<div aria-hidden="true" class="gd-post-limit"></div>';
  const channel = channelName(size.platform);
  const slides = doc.pages.map(
    (_, i) =>
      `<figure aria-label="Seite ${i + 1} von ${doc.pages.length}"><canvas role="img" width="1" height="1" aria-label="${esc([channel, size.name, 'Seite ' + (i + 1)].filter(Boolean).join(' · '))}"></canvas></figure>`
  );
  const frame = `<div class="gd-post-viewport"><div class="gd-post-track" role="group" aria-label="Motiv" tabindex="0">${slides.join('')}</div>${insideFrame(view, author, line, slides)}${border}</div>`;
  return `<div class="gd-post-card" data-view="${view}">${before}${frame}${after}</div>`;
}

// Size the artwork itself. Captions and platform decoration always occupy
// real space outside the art, except on fullscreen stories and clips.
export function fitFrame(area, size) {
  const card = area.firstElementChild,
    viewport = card.querySelector('.gd-post-viewport');
  const a = safeArea(size);
  Object.assign(card.querySelector('.gd-post-limit').style, {
    left: a.x * 100 + '%',
    top: a.y * 100 + '%',
    width: a.w * 100 + '%',
    height: a.h * 100 + '%',
    borderRadius: a.circle ? '50%' : '0'
  });
  const view = card.dataset.view;
  const wide = ['art', 'banner', 'video'].includes(view),
    full = ['art', 'short', 'story'].includes(view);
  const max = wide ? Infinity : view === 'avatar' ? 210 : full ? 430 : 452;
  const w = Math.min(area.clientWidth - 4, max);
  if (w <= 0) return;
  // Reading height before setting a new width would keep an old caption wrap.
  card.style.width = w + 'px';
  const room = area.clientHeight - 4 - (card.offsetHeight - viewport.offsetHeight);
  const width = Math.max(1, Math.min(w, (Math.max(58, room) * size.width) / size.height));
  card.style.width = width + 'px';
  viewport.style.width = width + 'px';
  viewport.style.height = (width * size.height) / size.width + 'px';
}

export function swipeFrame(track, length, update) {
  let drag = null,
    index = 0;
  const place = (i, smooth = false) => {
    if (!track.isConnected) return;
    index = i;
    track.scrollTo({
      left: track.clientWidth * i,
      behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant'
    });
  };
  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / (track.clientWidth || 1));
    if (!drag && i >= 0 && i < length && index !== i) {
      index = i;
      update(i);
    }
  });
  if (length === 1) return place;
  track.onpointerdown = e => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || drag) return;
    track.setPointerCapture(e.pointerId);
    drag = {id: e.pointerId, x: e.clientX, left: track.scrollLeft};
    track.style.scrollSnapType = 'none';
  };
  track.onpointermove = e => {
    if (e.pointerId === drag?.id) track.scrollLeft = drag.left + drag.x - e.clientX;
  };
  track.onlostpointercapture = e => {
    if (e.pointerId !== drag?.id) return;
    const delta = (track.scrollLeft - drag.left) / track.clientWidth;
    drag = null;
    track.style.scrollSnapType = '';
    const next = Math.max(0, Math.min(length - 1, index + (Math.abs(delta) > 0.18 ? Math.sign(delta) : 0)));
    place(next, true);
    update(next);
  };
  return place;
}
