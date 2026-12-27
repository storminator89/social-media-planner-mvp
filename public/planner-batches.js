import {createDraftLabelsUI} from './draft-labels-ui.js';
import {createDraftReplaceUI} from './draft-replace-ui.js';
import {createReturnDraftsUI} from './return-drafts-ui.js';
import {createDraftBatchUI} from './draft-batch-ui.js';
import {createArchiveDraftsUI} from './archive-drafts-ui.js';
import {createDateShiftUI} from './date-shift-ui.js';
import {createQueueSwapUI} from './queue-swap-ui.js';
import {createQueuePriorityUI} from './queue-priority-ui.js';
import {createQueueReflowUI} from './queue-reflow-ui.js';

// The preview and write methods must always refer to the same operation.
// Read the live selection for every check, including the final confirmation.
export function plannerBatchBindings({
  store,
  query,
  read,
  getState,
  getZone,
  getAnchor,
  setSaving,
  onSaved,
  onArchiveFence
}) {
  const selection = ({view, channel, query, postTag}) => ({view, channel, query, postTag});
  const drafts = p => ({...selection(p), revision: store.plannerRevision});
  const queue = p => ({...selection(p), queueStatus: p.queueStatus, zone: getZone()});
  const draftView = p => p.view === 'drafts';
  const queueChannel = p => !p.batchPending && p.view === 'queue' && p.channel !== 'all';
  const schedule = p => p.view === 'calendar' || p.view === 'list';

  function bind({
    id,
    context = drafts,
    available = draftView,
    prepare,
    save,
    cancel,
    keepOpen = false,
    focus = [],
    onError
  }) {
    const dialogId = '#' + id + '-dialog';
    const conflict = keepOpen ? 'dialog[open]:not(' + dialogId + ')' : 'dialog[open]';
    return {
      dialog: query(dialogId),
      getState,
      getContext: () => context(read()),
      canOpen() {
        const p = read();
        if (
          !p.plannerLoaded ||
          p.localFallback ||
          p.saving ||
          p.workspacePlannerReading ||
          p.workspaceRestoring ||
          p.mediaLoading ||
          p.splitPending
        )
          return false;
        return (
          available(p) &&
          !query(conflict) &&
          typeof store[prepare] === 'function' &&
          typeof store[save] === 'function' &&
          (!cancel || typeof store[cancel] === 'function')
        );
      },
      prepare: (ui, options) => store[prepare](ui, options),
      ...(cancel ? {cancel: preview => store[cancel](preview)} : {}),
      async save(ui, preview) {
        if (read().saving) throw Error('Speicherung läuft.');
        setSaving(true);
        try {
          return await store[save](ui, preview);
        } catch (error) {
          onError?.();
          throw error;
        } finally {
          setSaving(false);
        }
      },
      onSaved,
      fallbackFocus() {
        for (const selector of focus) {
          const target = query(selector);
          if (target) return target;
        }
        return query('#main');
      }
    };
  }
  return {
    archiveDraftsUI: bind({
      id: 'archive-drafts',
      available: p => draftView(p) && !p.workspacePending,
      prepare: 'previewArchiveDrafts',
      save: 'archiveDrafts',
      cancel: 'cancelArchiveDrafts',
      onError() {
        if (store.mutationRequiresReload) onArchiveFence();
      },
      focus: ['#content [data-action="archive-drafts"]']
    }),
    draftBatchUI: bind({
      id: 'draft-batch',
      available: p =>
        !p.workspacePending && (draftView(p) || schedule(p) || (p.view === 'queue' && p.queueMode === 'plan')),
      prepare: 'previewDraftBatch',
      save: 'scheduleDraftBatch',
      focus: ['#content [data-action="batch-drafts"], #content [data-action="fill-draft-slots"]']
    }),
    queueSwapUI: bind({
      id: 'queue-swap',
      context: queue,
      available: queueChannel,
      keepOpen: true,
      prepare: 'previewQueueSwap',
      save: 'swapQueue',
      cancel: 'cancelQueueSwap',
      focus: ['#queue-status']
    }),
    queueReflowUI: bind({
      id: 'queue-reflow',
      context: queue,
      available: p => queueChannel(p) && !p.priorityPending,
      keepOpen: true,
      prepare: 'previewQueueReflow',
      save: 'reflowQueue',
      cancel: 'cancelQueueReflow',
      focus: ['#content [data-action="queue-reflow"]', '#queue-status']
    }),
    queuePriorityUI: bind({
      id: 'queue-priority',
      context: queue,
      available: queueChannel,
      keepOpen: true,
      prepare: 'previewQueuePriority',
      save: 'prioritizeQueue',
      cancel: 'cancelQueuePriority',
      focus: ['#queue-status']
    }),
    returnDraftsUI: bind({
      id: 'return-drafts',
      context: p => ({...selection(p), queueStatus: p.queueStatus, revision: store.plannerRevision}),
      available: p => p.view === 'queue',
      prepare: 'previewReturnDrafts',
      save: 'returnDrafts',
      cancel: 'cancelReturnDrafts',
      focus: ['#content [data-action="return-drafts"]', '#queue-status']
    }),
    draftLabelsUI: bind({
      id: 'draft-labels',
      prepare: 'previewDraftLabels',
      save: 'applyDraftLabels',
      cancel: 'cancelDraftLabels',
      focus: ['#content [data-action="label-drafts"]']
    }),
    draftReplaceUI: bind({
      id: 'draft-replace',
      prepare: 'previewDraftReplace',
      save: 'applyDraftReplace',
      cancel: 'cancelDraftReplace',
      focus: ['#content [data-action="replace-drafts"]']
    }),
    dateShiftUI: bind({
      id: 'date-shift',
      available: schedule,
      keepOpen: true,
      context: p => ({
        ...selection(p),
        calendarStatus: p.calendarStatus,
        range: p.range,
        anchor: getAnchor(),
        zone: getZone()
      }),
      prepare: 'previewDateShift',
      save: 'shiftDates',
      cancel: 'cancelDateShift',
      focus: ['#content [data-action="date-shift"]']
    })
  };
}

export function protectBatchWrites(controllers, browser) {
  const dialogs = Object.values(controllers);
  browser.addEventListener('beforeunload', event => {
    if (!dialogs.some(dialog => dialog.pending)) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

export function mountPlannerBatches(options, browser = window) {
  const bindings = plannerBatchBindings(options);
  const controllers = {
    archiveDraftsUI: createArchiveDraftsUI(bindings.archiveDraftsUI),
    draftBatchUI: createDraftBatchUI(bindings.draftBatchUI),
    queueSwapUI: createQueueSwapUI(bindings.queueSwapUI),
    queueReflowUI: createQueueReflowUI(bindings.queueReflowUI),
    queuePriorityUI: createQueuePriorityUI(bindings.queuePriorityUI),
    returnDraftsUI: createReturnDraftsUI(bindings.returnDraftsUI),
    draftLabelsUI: createDraftLabelsUI(bindings.draftLabelsUI),
    draftReplaceUI: createDraftReplaceUI(bindings.draftReplaceUI),
    dateShiftUI: createDateShiftUI(bindings.dateShiftUI)
  };
  protectBatchWrites(controllers, browser);
  return controllers;
}
