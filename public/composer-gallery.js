import {copySavedImage} from './saved-alt-copy.js';
import {resolveSavedImage, decodeSavedImage} from './saved-images.js';
import {imageAltIsReadOnly} from './post-labels.js';

// The gallery may change in a second tab while the user is decoding a
// selection. Resolve every ID from the catalogue again at commit time.
export function createComposerGallery({
  images,
  read,
  query,
  document,
  picker,
  notify,
  transaction,
  targets,
  readMedia,
  activity,
  renderEditor,
  prepare = transaction.prepare,
  resolve = resolveSavedImage,
  decodeSaved = decodeSavedImage,
  copy = copySavedImage,
  isSaved = imageAltIsReadOnly
}) {
  function canChooseSavedImage() {
    const {channelMedia, saving, loading, workspaceReading} = read();
    return (
      !channelMedia &&
      !targets.savedAltEdit &&
      !saving &&
      !loading &&
      !workspaceReading &&
      query('#composer').open &&
      !document.querySelector('dialog[open]:not(#composer):not(#saved-image-picker):not(.ai-desk)')
    );
  }

  function openSavedImages(selection = null, intent = 'add') {
    if (!canChooseSavedImage() || picker()?.isOpen) return;
    const {generation, media, cover, missing} = read();
    const ticket = images.ticket(intent);
    targets.savedImageTarget = {ticket, generation, media, mediaState: media ? {...media} : null, cover, missing};
    if (selection) return applySavedImage(selection);
    picker().open({intent: ticket.intent, remaining: 10 - images.length});
  }

  function unchanged(origin) {
    const {generation, media, cover, missing} = read();
    return (
      targets.savedImageTarget === origin &&
      images.current(origin.ticket) &&
      origin.generation === generation &&
      media === origin.media &&
      cover === origin.cover &&
      missing === origin.missing &&
      Object.keys(media ?? {}).length === Object.keys(origin.mediaState ?? {}).length &&
      Object.entries(origin.mediaState ?? {}).every(([key, value]) => media?.[key] === value)
    );
  }
  function resolveAll(selection, ticket) {
    const existing = new Set(
      images.rows
        .filter(row => ticket.intent !== 'replace' || row.key !== ticket.target)
        .map(row => row.media?.id)
        .filter(id => typeof id === 'string')
    );
    if (selection.some(item => existing.has(item.id)))
      throw Error('Dieses Bild ist bereits im Beitrag enthalten.');
    const {available, planner, gallery} = read();
    return selection.map(item => resolve({...planner, galleryImages: gallery}, item, {available}));
  }
  async function applySavedImage(selected, {signal} = {}) {
    const origin = targets.savedImageTarget;
    if (!read().available || !canChooseSavedImage() || !origin || signal?.aborted)
      throw Error('Der Editor ist nicht mehr für diese Bildauswahl verfügbar. Öffne die Auswahl erneut.');
    if (!unchanged(origin))
      throw Error('Der Beitrag oder sein Bild wurde inzwischen geändert. Öffne die Auswahl erneut.');
    const {ticket} = origin;
    const selection = (Array.isArray(selected) ? selected : [selected]).map(item => ({...item}));
    if (
      !selection.length ||
      selection.length > (ticket.intent === 'add' ? 10 - images.length : 1) ||
      new Set(selection.map(item => item.id)).size !== selection.length
    )
      throw Error('Ungültige Bildauswahl.');
    const media = resolveAll(selection, ticket);
    const before = transaction.checkpoint();
    const job = transaction.start('gallery', signal);
    const check = () => {
      if (!job.live() || signal?.aborted || !unchanged(origin) || read().saving)
        throw Error('Die Bildauswahl wurde inzwischen geändert.');
      return resolveAll(selection, ticket);
    };
    try {
      for (const item of media) {
        check();
        await decodeSaved(item, {signal: job.signal});
        check();
      }
      await prepare(ticket);
      const items = check();
      transaction.apply(before, () =>
        ticket.intent === 'add' ? images.commitMany(ticket, items) : images.commit(ticket, items[0])
      );
      notify('Gespeichertes Bild übernommen. Speichere den Beitrag, um die Auswahl zu behalten.');
      return true;
    } catch {
      throw Error(
        'Das Bild konnte nicht übernommen werden. Die bisherige Auswahl bleibt erhalten. Öffne die Auswahl bei Bedarf erneut.'
      );
    } finally {
      job.finish();
    }
  }

  function cancelSavedAlt(render = true) {
    const edit = targets.savedAltEdit;
    if (!edit) return;
    targets.savedAltEdit = null;
    edit.controller.abort();
    transaction.cancel();
    activity(false);
    if (render) {
      renderEditor();
      query('#media-alt')?.focus();
    }
  }
  function openSavedAlt() {
    const {channelMedia, saving, loading, media, generation} = read();
    if (channelMedia) return false;
    if (targets.savedAltEdit || saving || loading || !query('#composer').open || !isSaved(media)) return;
    targets.savedAltEdit = {
      ticket: images.ticket('replace'),
      media,
      identity: JSON.stringify(media),
      session: generation,
      controller: new AbortController(),
      pending: false
    };
    const field = query('#media-alt');
    field.parentElement.querySelector('label').textContent = 'Alternativtext';
    field.readOnly = false;
    field.maxLength = 500;
    field.setAttribute('aria-label', 'Bildbeschreibung ändern');
    const actions = document.createElement('div');
    actions.id = 'saved-alt-actions';
    actions.innerHTML =
      '<button type="button" class="button subtle" data-action="cancel-saved-alt">Abbrechen</button><button type="button" class="button primary" data-action="apply-saved-alt">Übernehmen</button><span id="saved-alt-error" role="alert"></span>';
    field.parentElement.append(actions);
    query('#media-editor [data-action="edit-saved-alt"]').hidden = true;
    activity(false);
    field.focus();
  }

  async function applySavedAlt() {
    const {channelMedia, saving, loading} = read();
    if (channelMedia) return false;
    const edit = targets.savedAltEdit;
    if (!edit || edit.pending || saving || loading) return;
    const alt = query('#media-alt').value;
    if (alt === edit.media.alt) {
      cancelSavedAlt();
      return;
    }
    const current = () => {
      const {media, generation} = read();
      return (
        images.current(edit.ticket) &&
        targets.savedAltEdit === edit &&
        generation === edit.session &&
        media === edit.media &&
        JSON.stringify(media) === edit.identity &&
        query('#composer').open &&
        !edit.controller.signal.aborted
      );
    };
    if (!current()) {
      cancelSavedAlt();
      return;
    }
    edit.pending = true;
    activity(true);
    query('#media-alt').readOnly = true;
    query('#saved-alt-actions [data-action="apply-saved-alt"]').disabled = true;
    try {
      const file = await copy(edit.media, alt, {signal: edit.controller.signal});
      if (!current()) return;
      if (!(await readMedia(file, alt, current, edit.ticket)))
        throw Error('Die Beschreibung konnte nicht übernommen werden.');
      if (targets.savedAltEdit === edit) cancelSavedAlt(false);
    } catch (error) {
      const message = query('#saved-alt-error');
      if (current() && message)
        message.textContent = error.message || 'Die Beschreibung konnte nicht übernommen werden.';
    } finally {
      if (targets.savedAltEdit === edit) {
        edit.pending = false;
        activity(false);
        query('#media-alt').readOnly = false;
        const button = query('#saved-alt-actions [data-action="apply-saved-alt"]');
        if (button) button.disabled = false;
      }
    }
  }
  return {canChooseSavedImage, openSavedImages, applySavedImage, cancelSavedAlt, openSavedAlt, applySavedAlt};
}
