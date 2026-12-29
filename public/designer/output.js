import {checkCodes} from './qr-paint.js';
import {BLUESKY_MAX_IMAGE_BYTES, PINTEREST_MAX_IMAGE_BYTES} from '../data-client/planner-targets.mjs';
import {isSavedImage} from '../saved-images.js';
import {exportImage} from './render.js';

import {zipFiles as pictureArchive} from './archive.js';
export {pictureArchive};
export function exportName(name) {
  return (
    name
      .replace(/[^\p{L}\p{N} ()_-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 81)
      .toWellFormed() || 'Takt Design'
  );
}
export function downloadFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function maxFileBytes(channels) {
  return channels.includes('bluesky')
    ? BLUESKY_MAX_IMAGE_BYTES
    : channels.includes('pinterest')
      ? PINTEREST_MAX_IMAGE_BYTES
      : 8 * 1024 * 1024;
}
export function existingOutput({library, host}, entry, page, type, alt) {
  const saved = library.index.outputs.filter(
    x => x.designId === entry.id && x.version === entry.version && x.page === page
  );
  const byId = new Set(saved.map(o => o.mediaId));
  return host
    .images()
    .find(image => isSavedImage(image) && byId.has(image.id) && image.type === type && image.alt === alt);
}
export async function createOutputs(ctx, options, progress) {
  const {s, library, host, pictures} = ctx;
  const {type, indices, alts, download, channels} = options;
  const {id, version, data} = s.entry;
  const extension = type === 'image/png' ? 'png' : 'jpg';
  const base = exportName(data.name);
  const maxBytes = download ? 20 * 1024 * 1024 : maxFileBytes(channels);
  const result = [];
  // Preflight every page before storing the first image to avoid partial
  // carousels when a source has gone missing.
  for (const index of indices) checkCodes(data.pages[index], index);
  for (const index of indices) await pictures.page(data.pages[index]);
  for (const index of indices) {
    const page = data.pages[index],
      alt = alts[index];
    progress(result.length + 1, indices.length);
    const existing = !download && existingOutput(ctx, s.entry, index, type, alt);
    if (existing) {
      result.push(existing);
      continue;
    }
    const blob = await exportImage(page, data.size, pictures, {type, maxBytes});
    const number = data.pages.length > 1 ? '-' + String(index + 1).padStart(2, '0') : '';
    const file = new File([blob], base + number + '.' + extension, {type});
    if (download) result.push(file);
    else {
      const image = await library.upload(file, alt);
      // Link each confirmed image immediately, so retries after an interrupted
      // batch can safely reuse already saved pages.
      await library.associate(id, version, [{mediaId: image.id, page: index}]);
      result.push(image);
    }
  }
  if (download) {
    if (result.length === 1) downloadFile(result[0], result[0].name);
    else downloadFile(await pictureArchive(result), base + '.zip');
  }
  return result;
}
