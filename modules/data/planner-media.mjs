import {PLANNER_IMAGE_BYTES} from './planner-targets.mjs';
import {allReferencedMediaItems} from '../workflows/media-items.mjs';
import {error, sameData} from './planner-receipts.mjs';

const MEDIA_PATH = /^\/api\/planner\/media\/[A-Za-z0-9_-]{1,100}$/;
function decodeMedia(media) {
  const video = media.type === 'video/mp4' || media.type === 'video/webm',
    limit = video ? 8 * 1024 * 1024 : PLANNER_IMAGE_BYTES;
  // Bound the encoded input before allocating decoded bytes, then check actual size.
  const match =
    typeof media.dataUrl === 'string' &&
    media.dataUrl.match(
      /^data:((?:image\/(?:png|jpeg|webp))|(?:video\/(?:mp4|webm)));base64,([A-Za-z0-9+/]*={0,2})$/
    );
  if (!match || match[2].length > Math.ceil(limit / 3) * 4)
    error(
      video ? 'Video größer als 8 MB oder ungültig.' : 'Bild größer als 8 MiB oder ungültig.',
      'INVALID_MEDIA'
    );
  let binary;
  try {
    binary = atob(match[2]);
  } catch {
    error('Ungültige Mediendaten.', 'INVALID_MEDIA');
  }
  if (!binary.length || binary.length > limit) error('Ungültige Mediengröße.', 'INVALID_MEDIA');
  if (media.type !== match[1]) error('Medientyp stimmt nicht mit dem Dateiinhalt überein.', 'INVALID_MEDIA');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const at = (values, offset = 0) => values.every((value, index) => bytes[offset + index] === value);
  const ascii = (value, offset = 0) =>
    at(
      [...value].map(c => c.charCodeAt(0)),
      offset
    );
  const signature =
    (media.type === 'image/png' && at([137, 80, 78, 71, 13, 10, 26, 10])) ||
    (media.type === 'image/jpeg' && at([255, 216, 255])) ||
    (media.type === 'image/webp' && ascii('RIFF') && ascii('WEBP', 8)) ||
    (media.type === 'video/mp4' && ascii('ftyp', 4)) ||
    (media.type === 'video/webm' && at([0x1a, 0x45, 0xdf, 0xa3]));
  if (!signature) error('Dateisignatur stimmt nicht mit dem Medientyp überein.', 'INVALID_MEDIA');
  return new File([bytes], media.name || (video ? 'Video' : 'Bild'), {type: match[1]});
}

async function prepareItem(item, known, uploads) {
  if (item.id) {
    const saved = known.get(item.id);
    if (!saved || !MEDIA_PATH.test(item.url) || saved.url !== item.url)
      error('Unbekanntes Cloud-Medium.', 'INVALID_MEDIA');
    if (item.alt !== saved.altText || item.name !== saved.filename || item.type !== saved.mimeType) {
      error(
        'Metadaten eines gespeicherten Bilds dürfen nur als neue Kopie geändert werden.',
        'MEDIA_METADATA_UNSUPPORTED'
      );
    }
    return {id: saved.id, identity: 'id:' + saved.id};
  }
  const file = decodeMedia(item);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  const digest = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const key = JSON.stringify([digest, item.alt, file.name, file.type]);
  const cached = uploads.get(key);
  return {file, key, alt: item.alt, id: cached?.id, identity: cached ? 'id:' + cached.id : 'upload:' + key};
}

// Validate every attachment across every row before the first upload. Preserve
// missing historical descriptions only on completely unchanged stored posts.
export async function prepareMedia(posts, confirmedPosts, snapshot, uploads) {
  const known = new Map(snapshot.media.map(m => [m.id, m]));
  const prepared = new Map();
  for (const post of posts) {
    const items = [],
      identities = new Set();
    for (const item of allReferencedMediaItems(post)) {
      if (!item.alt.trim() && !(item.id && sameData(post, confirmedPosts.get(post.id)))) {
        error('Ergänze eine Beschreibung für jedes Bild oder Video.', 'INVALID_MEDIA');
      }
      const entry = await prepareItem(item, known, uploads);
      if (identities.has(entry.identity))
        error('Ein Bild darf nicht doppelt im Beitrag vorkommen.', 'INVALID_MEDIA');
      identities.add(entry.identity);
      items.push(entry);
    }
    prepared.set(post.id, items);
  }
  return prepared;
}

export async function uploadMediaIds(items, snapshot, uploads, client) {
  const ids = [];
  for (const item of items) {
    let id = item.id ?? uploads.get(item.key)?.id;
    if (!id) {
      const media = await client.uploadMedia(item.file, item.alt);
      // A fulfilled transport does not establish that the exact file was saved.
      if (
        !media ||
        typeof media.id !== 'string' ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(media.id) ||
        media.url !== '/api/planner/media/' + media.id ||
        media.altText !== item.alt ||
        media.filename !== item.file.name ||
        media.mimeType !== item.file.type ||
        snapshot.media.some(existing => existing.id === media.id)
      ) {
        error('Bild-Upload nicht eindeutig bestätigt. Bitte neu laden.', 'INVALID_RESPONSE');
      }
      snapshot.media.push(media);
      uploads.set(item.key, media);
      id = media.id;
    }
    if (ids.includes(id)) error('Doppelte Bildreferenz in der Uploadantwort.', 'INVALID_MEDIA');
    ids.push(id);
  }
  return ids;
}

const metadata = media => [media.id, media.url, media.altText, media.filename, media.mimeType];

export function verifySavedMedia(posts, prior, saved) {
  const receipts = new Map(saved.posts.map(p => [p.id, p]));
  const before = new Map(prior.media.map(m => [m.id, m]));
  const after = new Map(saved.media.map(m => [m.id, m]));
  for (const post of posts) {
    const actual = receipts.get(post.id);
    if (
      !actual ||
      post.variants.some(
        v => !sameData(v.mediaIds, actual.variants.find(x => x.channelId === v.channelId)?.mediaIds)
      )
    ) {
      error('Bildreihenfolge nicht bestätigt. Bitte neu laden.', 'INVALID_RESPONSE');
    }
    for (const id of new Set(post.variants.flatMap(v => v.mediaIds))) {
      if (!before.has(id) || !after.has(id) || !sameData(metadata(before.get(id)), metadata(after.get(id)))) {
        error('Bildmetadaten nicht bestätigt. Bitte neu laden.', 'INVALID_RESPONSE');
      }
    }
  }
}
