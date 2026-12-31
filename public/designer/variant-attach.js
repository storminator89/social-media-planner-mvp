import {normalizeChannelMediaItems} from '../workflows/media-items.mjs';
import {isSavedImage, savedImageIdentity, decodeSavedImage} from '../saved-images.js';

// Verify again at the handoff boundary. The gallery can change during an upload
// or a long sequential decode even when the editor itself stayed untouched.
export function channelImages(value, media, enabled, fixed, images) {
  const targets = Object.keys(value);
  if (
    !targets.length ||
    targets.length > 8 ||
    targets.some(id => !enabled.includes(id)) ||
    (fixed.length && JSON.stringify(fixed) !== JSON.stringify(targets))
  )
    throw Error('Kanäle geändert. Bitte den Beitrag prüfen.');
  const map = normalizeChannelMediaItems(value, targets, media);
  const known = new Set(images.filter(isSavedImage).map(savedImageIdentity));
  for (const list of Object.values(map)) {
    if (
      !list.length ||
      list.some(item => !isSavedImage(item) || !item.alt.trim() || !known.has(savedImageIdentity(item)))
    )
      throw Error('Bilder geändert. Bitte die Mediathek prüfen.');
  }
  return {targets, map};
}
export async function inspectImages(byChannel, host, decode = decodeSavedImage) {
  const first = Object.keys(byChannel)[0];
  const {map} = channelImages(
    byChannel,
    byChannel[first],
    host.postingChannels,
    host.inEditor ? host.channels : [],
    host.images()
  );
  for (const image of Object.values(map).flat()) await decode(image);
}
