import {validateImageFile, decodeComposerImage, prepareImageBatch} from './composer-image-batch.js';
import {prepareComposerVideo} from './composer-video.js';

export function createComposerFiles({
  images,
  read,
  query,
  notify,
  transaction,
  cancelSavedAlt,
  prepare = transaction.prepare,
  decode = decodeComposerImage,
  batch = prepareImageBatch,
  video = prepareComposerVideo
}) {
  async function readMediaBatch(files, initialAlt = '') {
    if (read().channelMedia) return false;
    const selected = Array.from(files || []);
    if (!selected.length || read().saving) return false;
    cancelSavedAlt();
    const ticket = images.ticket('add');
    const before = transaction.checkpoint();
    const job = transaction.start('batch');
    const current = () => job.live() && images.current(ticket);
    try {
      const items = await batch(selected, {count: images.length, current, signal: job.signal});
      if (!items || !current()) return false;
      if (initialAlt && items.length === 1) items[0] = {...items[0], alt: initialAlt};
      transaction.apply(before, () => images.commitMany(ticket, items), {focus: true});
      return true;
    } catch (error) {
      if (job.live()) notify(error.message || 'Die Bilder konnten nicht hinzugefügt werden.');
      return false;
    } finally {
      job.finish();
    }
  }

  async function readMedia(file, alt = '', stillCurrent = () => true, ticket = images.ticket('add'), onRollback) {
    const {channelMedia, saving} = read();
    if (channelMedia || !file || saving) return false;
    const before = transaction.checkpoint();
    const job = transaction.start('image');
    const current = () => job.live() && stillCurrent() && images.current(ticket);
    try {
      validateImageFile(file);
      if (typeof alt !== 'string' || alt.length > 500)
        throw Error('Die Bildbeschreibung darf höchstens 500 Zeichen haben.');
      const item = await decode(file, {current, signal: job.signal});
      if (!item || !current()) return false;
      await prepare(ticket);
      if (!current()) return false;
      transaction.apply(before, () => images.commit(ticket, {...item, alt}), {
        focus: true,
        onRollback
      });
      return true;
    } catch (error) {
      if (job.live()) notify(error.message || 'Dieses Bild konnte nicht geladen werden. Wähle eine andere Datei.');
      return false;
    } finally {
      if (job.owns()) query('#media-file').value = '';
      job.finish();
    }
  }

  async function readVideo(file) {
    const {channelMedia, saving, loading, editingAlt} = read();
    if (channelMedia || !file || saving || loading || editingAlt || !query('#composer').open) return false;
    if (images.length) {
      notify('Entferne zuerst die vorhandenen Medien. Ein Beitrag enthält ein Video oder Bilder.');
      return false;
    }
    const before = transaction.checkpoint();
    const ticket = images.ticket('add');
    const job = transaction.start('video');
    const current = () => job.live() && images.current(ticket);
    try {
      const item = await video(file, {current, signal: job.signal});
      if (!item || !current()) return false;
      await prepare(ticket);
      if (!current()) return false;
      transaction.apply(before, () => images.commit(ticket, item), {focus: true});
      return true;
    } catch (error) {
      if (job.live()) notify(error.message || 'Video konnte nicht geladen werden.');
      return false;
    } finally {
      if (job.owns()) query('#video-file').value = '';
      job.finish();
    }
  }
  return {readMediaBatch, readMedia, readVideo};
}
