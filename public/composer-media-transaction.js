// The carousel owns its data and revision. This adapter additionally owns
// the cover, missing-media warning, preview and asynchronous read lifetime.
export function createMediaTransaction({
  images,
  read,
  query,
  select,
  activity,
  renderEditor,
  renderPreview,
  capture
}) {
  let pending;

  function cancel(replacing = false) {
    const previous = pending;
    pending = null;
    previous?.unlink();
    previous?.controller.abort();
    if (previous && !replacing) activity(false, previous.split);
  }

  function start(kind, signal) {
    cancel(true);
    const generation = read().generation;
    const controller = new AbortController();
    const split = kind === 'batch' || kind === 'video';
    const abort = () => controller.abort();
    const unlink = () => signal?.removeEventListener('abort', abort);
    const job = (pending = {kind, controller, split, unlink});
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, {once: true});
    const owns = () => pending === job && generation === read().generation;
    const live = () => owns() && query('#composer').open && !controller.signal.aborted;
    activity(true, split);
    function finish() {
      unlink();
      if (!owns()) return;
      pending = null;
      activity(false, split);
    }
    return {live, owns, finish, signal: controller.signal};
  }

  function checkpoint() {
    const {generation, cover, missing} = read();
    return {generation, cover, missing, collection: images.checkpoint({retainMedia: true})};
  }

  function publish(cover, missing) {
    select({media: images.selected, cover, missing});
    query('#workspace-missing-media').hidden = !missing;
  }

  // Every mutation increments the revision once. If a render hook edits
  // the carousel again, rollback is no longer safe and must leave it alone.
  function apply(before, mutate, {preserve = false, focus = false, onRollback} = {}) {
    mutate();
    try {
      publish(preserve ? before.cover : null, preserve ? before.missing : false);
      renderEditor();
      renderPreview();
      capture();
      if (focus) query('#media-alt')?.focus();
    } catch (error) {
      if (read().generation === before.generation && images.rollback(before.collection)) {
        publish(before.cover, before.missing);
        onRollback?.();
        // Keep the original error even if the damaged view still cannot paint.
        for (const refresh of [renderEditor, renderPreview, capture]) {
          try {
            refresh();
          } catch {
            /* Recovery is best effort. */
          }
        }
      }
      throw error;
    }
  }

  async function prepare(ticket) {
    if (!images.current(ticket)) throw Error('Die Bildauswahl wurde inzwischen geändert.');
    if (ticket.intent === 'add' && images.length >= 10) throw Error('Ein Beitrag erlaubt höchstens 10 Bilder.');
  }

  return {
    start,
    cancel,
    checkpoint,
    apply,
    prepare,
    get batch() {
      return pending?.kind === 'batch' ? pending.controller : null;
    },
    get video() {
      return pending?.kind === 'video' ? pending.controller : null;
    },
    invalidatePendingImageBatch() {
      if (pending?.kind !== 'batch') return;
      cancel();
    }
  };
}
