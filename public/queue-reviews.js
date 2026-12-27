import {
  batchCandidates,
  createBatchCandidateReader,
  batchConnections,
  createBatchConnectionsReader,
  immediateCandidates,
  createImmediateReader
} from './queue-batch-candidates.js';
import {batchConnectionsButton, openBatchConnections} from './queue-batch-connections.js';
import {startBatchConnection} from './queue-batch-login.js';
import {batchShortcut, openBatchSchedule, immediateShortcut, openBatchImmediate} from './queue-batch.js';
import {queueDeliveryRenderer} from './queue-delivery.js';

// A consent belongs to the exact plan and completed history read that were
// displayed. A retained, still-loading history may be shown, but not approved.
export function queueBatchCurrent(live, plan, snapshot, revision) {
  return (
    live.view === 'queue' &&
    live.queueMode === 'plan' &&
    live.channel === 'all' &&
    !live.saving &&
    !live.accountsBusy &&
    live.hosted &&
    live.plannerLoaded &&
    plan === live.state &&
    snapshot === live.journal &&
    snapshot.phase === 'ready' &&
    snapshot.plannerState === plan &&
    snapshot.batchLoaded === true &&
    revision === String(plan.revision) &&
    !live.store.mutationRequiresReload
  );
}

export function createQueueReviews({
  session,
  query: $,
  queryAll: $$,
  renderQueueDeliveryChange,
  refreshJournal,
  notify,
  browser = window,
  documentTarget = document
}) {
  function currentQueueDeliveryRenderer() {
    const {state, channel, hosted, journal, store} = session();
    const single = queueDeliveryRenderer(state, {
      channel,
      hosted,
      journal: journal.plannerState === state ? journal : undefined,
      getStoredMediaSize: store.getStoredMediaSize
    });
    if (
      !hosted ||
      journal.phase !== 'ready' ||
      !journal.batchLoaded ||
      channel !== 'all' ||
      journal.plannerState !== state
    )
      return single;
    const options = {getStoredMediaSize: store.getStoredMediaSize};
    const candidates = createBatchCandidateReader(state, journal, options);
    const accounts = createBatchConnectionsReader(state, journal, options);
    const immediate = createImmediateReader(state, journal, options);
    return post => {
      const buttons = single(post);
      if (!buttons || post.channels.length < 2) return buttons;
      if (post.status === 'draft' && !store.mutationRequiresReload)
        return immediateShortcut(immediate(post.id)) + buttons;
      if (post.status !== 'scheduled') return buttons;
      const ready = candidates(post.id);
      const connect =
        ready.length === post.channels.length || browser.opener || store.mutationRequiresReload
          ? ''
          : batchConnectionsButton(accounts(post.id));
      return connect + batchShortcut(ready) + buttons;
    };
  }

  function connectBatchPost(postId, revision, returning = null) {
    const {state: plan, journal: original, store} = session();
    const dialog = $('#batch-connections');
    const current = () =>
      queueBatchCurrent(session(), plan, original, revision) &&
      !browser.opener &&
      !documentTarget.hidden &&
      !documentTarget.querySelector('dialog[open]:not(#batch-connections)');
    if (!current() || dialog.open) return;
    const getRows = () => batchConnections(plan, original, postId, {getStoredMediaSize: store.getStoredMediaSize});
    const rows = getRows();
    const target =
      returning && rows.find(row => row.channelId === returning.channelId && row.provider === returning.provider);
    if (!rows.length || (returning && !target)) {
      renderQueueDeliveryChange();
      return notify('Prüfe Termin, Konten und Versandverlauf.');
    }
    const group = $$('[data-queue-delivery-post]').find(node => node.dataset.queueDeliveryPost === postId);
    if (!group) return;
    const focus = () =>
      group
        .querySelector('[data-queue-accounts],[data-queue-batch],.queue-delivery-action')
        ?.focus({preventScroll: true});
    if (returning) {
      focus();
      group.scrollIntoView({block: 'center', behavior: 'instant'});
    }
    if (rows.every(row => row.route === 'linked')) {
      // A successful login can open the joint preview only for the complete
      // original appointment. A cancellation must never lead to a preview.
      if (returning?.outcome === 'linked') return reviewBatchPost(postId, revision, rows.length);
      return notify('Konten aktualisiert. Prüfe den Termin in der Queue.');
    }
    const key = JSON.stringify(rows);
    const valid = () => current() && JSON.stringify(getRows()) === key;
    openBatchConnections(dialog, rows, {
      returning:
        target && target.route !== 'linked' && returning.outcome === 'linked'
          ? {...returning, outcome: 'failed'}
          : returning,
      current: valid,
      onLogin: (row, {signal}) =>
        startBatchConnection(row, {
          signal,
          current: item => dialog.open && item.route !== 'linked' && rows.includes(item) && valid()
        }),
      onClose: () => {
        if (current()) focus();
      }
    });
  }

  function reviewBatch(button) {
    if (!button.isConnected) return;
    const {queueBatch: postId, revision} = button.dataset;
    reviewBatchPost(postId, revision);
  }

  function reviewBatchPost(postId, revision, expectedCount = null, mode = 'schedule') {
    const {state: plan, journal: original, store} = session();
    const immediate = mode === 'immediate';
    const read = immediate ? immediateCandidates : batchCandidates;
    const current = () => queueBatchCurrent(session(), plan, original, revision);
    if (!current() || documentTarget.querySelector('dialog[open]')) return;
    const candidates = () => read(plan, original, postId, {getStoredMediaSize: store.getStoredMediaSize});
    const items = candidates();
    if (expectedCount !== null && items.length !== expectedCount) return;
    if (items.length < 2) {
      renderQueueDeliveryChange();
      return notify(
        immediate ? 'Prüfe den Entwurf und die einzelnen Kanäle.' : 'Prüfe den Termin und die einzelnen Kanäle.'
      );
    }
    const key = JSON.stringify(items);
    const show = immediate ? openBatchImmediate : openBatchSchedule;
    show($('#batch-schedule'), items, {
      current: () => current() && JSON.stringify(candidates()) === key,
      onClose: changed => {
        if (changed) void refreshJournal({keepKnown: true});
        const {view, queueMode} = session();
        if (view === 'queue' && queueMode === 'plan') {
          const group = $$('[data-queue-delivery-post]').find(node => node.dataset.queueDeliveryPost === postId);
          const focus =
            group?.querySelector(
              changed ? '.queue-delivery-action' : immediate ? '[data-queue-now]' : '[data-queue-batch]'
            ) ?? group?.querySelector('.queue-delivery-action');
          focus?.focus({preventScroll: true});
        }
      }
    });
  }

  return {currentQueueDeliveryRenderer, connectBatchPost, reviewBatch, reviewBatchPost};
}
