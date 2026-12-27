import {copySavedImage} from './saved-alt-copy.js';
import {imageAltIsReadOnly} from './post-labels.js';
import {isVideoMedia} from './composer-video.js';

const changed = 'Der Beitrag oder sein Bild wurde inzwischen geändert. Öffne den Bildeditor erneut.';

export function createComposerMediaEdits({
  images,
  read,
  query,
  queryAll,
  document,
  targets,
  transaction,
  studio,
  trimmer,
  notify,
  readMedia,
  isSaved = imageAltIsReadOnly,
  copy = copySavedImage
}) {
  // Read-only snapshots never renew a ticket. An outside edit invalidates
  // an open studio even if the carousel later returns to its former index.
  function imageStudioSnapshot() {
    const {generation, media} = read();
    if (
      targets.imageStudioGeneration !== generation ||
      !query('#composer').open ||
      !images.current(targets.imageStudioTicket) ||
      media !== targets.imageStudioTarget
    )
      return null;
    return {items: images.rows, key: images.selectedKey};
  }

  function renew() {
    targets.imageStudioTicket = images.ticket('replace');
    targets.imageStudioTarget = read().media;
  }

  function selectStudioImage(key) {
    const {saving, loading} = read();
    if (saving || loading || !imageStudioSnapshot() || !images.rows.some(row => row.key === key)) return false;
    if (key === images.selectedKey) return true;
    try {
      transaction.apply(transaction.checkpoint(), () => images.select(key), {preserve: true, onRollback: renew});
      renew();
      return true;
    } catch {
      return false;
    }
  }

  function openImageStudio(edit = false) {
    const {channelMedia, saving, loading, generation, media} = read();
    if (channelMedia) return false;
    if (targets.savedAltEdit || saving || loading || !query('#composer').open) return;
    if (images.rows.some(row => isVideoMedia(row.media))) {
      notify('Entferne zuerst das Video, bevor du Bilder hinzufügst.');
      return;
    }
    targets.imageStudioTicket = images.ticket(edit ? 'replace' : 'add');
    targets.imageStudioTarget = media;
    targets.imageStudioGeneration = generation;
    return studio().open(edit ? media : null, {carousel: edit});
  }

  async function applyEditedImage(file, alt, options = {}) {
    const {channelMedia, saving, loading} = read();
    if (channelMedia) return false;
    const {imageStudioTicket: ticket, imageStudioTarget: target, imageStudioGeneration: generation} = targets;
    const owns = () => targets.imageStudioTicket === ticket && generation === read().generation;
    const current = () => owns() && images.current(ticket) && read().media === target && query('#composer').open;
    const rolledBack = () => {
      if (owns() && read().media === target) renew();
    };
    if (saving || loading || !current()) throw Error(changed);
    if (options.unchanged && ticket.intent === 'replace' && target) {
      if (alt === target.alt) return;
      if (typeof alt !== 'string' || alt.length > 500)
        throw Error('Die Bildbeschreibung darf höchstens 500 Zeichen haben.');
      if (!isSaved(target)) {
        transaction.apply(transaction.checkpoint(), () => images.commit(ticket, {...target, alt}), {
          preserve: true,
          onRollback: rolledBack
        });
        if (owns()) renew();
        return;
      }
      // A gallery image may be shared by other posts. Work on a local copy.
      const job = transaction.start('copy');
      try {
        file = await copy(target, alt, {signal: job.signal});
        if (!current() || !job.live()) throw Error(changed);
      } finally {
        job.finish();
      }
    }
    if (!current() || !(await readMedia(file, alt, current, ticket, rolledBack)))
      throw Error('Das Bild konnte nicht übernommen werden. Die bisherige Auswahl bleibt unverändert.');
    if (owns()) renew();
  }

  function validVideoTarget(target) {
    return (
      !!target &&
      targets.videoTailTarget === target &&
      target.generation === read().generation &&
      query('#composer').open &&
      images.current(target.ticket) &&
      JSON.stringify(images.comparisonItems[0]) === target.identity
    );
  }

  function openVideoTail(mode = 'tail') {
    const {channelMedia, saving, loading, media} = read();
    if (channelMedia) return false;
    if (
      saving ||
      loading ||
      targets.savedAltEdit ||
      !query('#composer').open ||
      images.length !== 1 ||
      !isVideoMedia(media) ||
      document.querySelector('dialog[open]:not(#composer)')
    )
      return;
    if (mode === 'start' && media.type !== 'video/mp4') return;
    const target = {
      ...transaction.checkpoint(),
      ticket: images.ticket('replace'),
      identity: JSON.stringify(images.comparisonItems[0])
    };
    targets.videoTailTarget = target;
    for (const video of queryAll('#composer video')) video.pause();
    const editor = trimmer();
    const options = {isCurrent: () => validVideoTarget(target)};
    if (mode === 'start') void editor.openStart(media, options);
    else void editor.open(media, options);
  }

  function applyVideoTail(media) {
    const {channelMedia, saving} = read();
    if (channelMedia) return false;
    const target = targets.videoTailTarget;
    if (saving || !validVideoTarget(target))
      throw Error('Der ursprüngliche Videostand wurde geändert. Bitte erneut öffnen.');
    transaction.apply(target, () => images.commit(target.ticket, media));
    targets.videoTailTarget = null;
  }

  return {
    imageStudioSnapshot,
    selectStudioImage,
    openImageStudio,
    applyEditedImage,
    openVideoTail,
    applyVideoTail
  };
}
