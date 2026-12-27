import assert from 'node:assert/strict';
import test from 'node:test';
import {plannerBatchBindings, protectBatchWrites} from '../../public/planner-batches.js';

const cases = [
  ['draftBatchUI', 'draft-batch', 'drafts', 'previewDraftBatch', 'scheduleDraftBatch'],
  ['draftLabelsUI', 'draft-labels', 'drafts', 'previewDraftLabels', 'applyDraftLabels', 'cancelDraftLabels'],
  ['draftReplaceUI', 'draft-replace', 'drafts', 'previewDraftReplace', 'applyDraftReplace', 'cancelDraftReplace'],
  ['archiveDraftsUI', 'archive-drafts', 'drafts', 'previewArchiveDrafts', 'archiveDrafts', 'cancelArchiveDrafts'],
  ['queuePriorityUI', 'queue-priority', 'queue', 'previewQueuePriority', 'prioritizeQueue', 'cancelQueuePriority'],
  ['queueReflowUI', 'queue-reflow', 'queue', 'previewQueueReflow', 'reflowQueue', 'cancelQueueReflow'],
  ['queueSwapUI', 'queue-swap', 'queue', 'previewQueueSwap', 'swapQueue', 'cancelQueueSwap'],
  ['returnDraftsUI', 'return-drafts', 'queue', 'previewReturnDrafts', 'returnDrafts', 'cancelReturnDrafts'],
  ['dateShiftUI', 'date-shift', 'calendar', 'previewDateShift', 'shiftDates', 'cancelDateShift']
];
function fixture(t, view) {
  const flags = {
    view,
    channel: 'facebook',
    query: 'kurs',
    postTag: 'ai',
    queueStatus: 'future',
    queueMode: 'plan',
    calendarStatus: 'planned',
    range: 'week',
    plannerLoaded: true,
    saving: false
  };
  const source = {revision: 8},
    saved = {revision: 9},
    store = {plannerRevision: 8};
  const onSaved = t.mock.fn(),
    onArchiveFence = t.mock.fn();
  const selectors = [];
  const bindings = plannerBatchBindings({
    store,
    read: () => flags,
    query: selector => {
      selectors.push(selector);
      return selector.startsWith('#') ? {selector} : null;
    },
    getState: () => source,
    getZone: () => 'Europe/Berlin',
    getAnchor: () => '2026-03-08',
    setSaving: value => {
      flags.saving = value;
    },
    onSaved,
    onArchiveFence
  });
  return {flags, source, saved, store, onSaved, onArchiveFence, selectors, bindings};
}

for (const [name, id, view, preview, commit, cancel] of cases) {
  test(name + ' uses its own preview, cancellation and exclusive write, including error cleanup', async t => {
    const {flags, source, saved, store, onSaved, onArchiveFence, selectors, bindings} = fixture(t, view);
    const action = bindings[name],
      proposed = {ids: ['one']},
      receipt = {token: 'preview'};
    assert.equal(action.dialog.selector, '#' + id + '-dialog');
    assert.equal(action.getState(), source);
    assert.equal(action.canOpen(), false);
    const pending = Promise.withResolvers();
    store[preview] = t.mock.fn(() => receipt);
    if (cancel) store[cancel] = t.mock.fn();
    store[commit] = t.mock.fn(() => pending.promise);
    assert.equal(action.canOpen(), true);
    const own = ['dateShiftUI', 'queueSwapUI', 'queuePriorityUI', 'queueReflowUI'].includes(name);
    assert.equal(selectors.at(-1), own ? 'dialog[open]:not(#' + id + '-dialog)' : 'dialog[open]');
    for (const field of [
      'localFallback',
      'workspacePlannerReading',
      'workspaceRestoring',
      'splitPending',
      'mediaLoading',
      'saving'
    ]) {
      flags[field] = true;
      assert.equal(action.canOpen(), false, field);
      flags[field] = false;
    }
    const token = action.prepare(source, proposed);
    assert.equal(token, receipt);
    assert.deepEqual(store[preview].mock.calls[0].arguments, [source, proposed]);
    if (cancel) {
      action.cancel(token);
      assert.deepEqual(store[cancel].mock.calls[0].arguments, [token]);
      delete store[cancel];
      assert.equal(action.canOpen(), false);
      store[cancel] = t.mock.fn();
    }
    const next = action.prepare(source, proposed);
    const writing = action.save(source, next);
    assert.equal(flags.saving, true);
    assert.equal(action.canOpen(), false);
    await assert.rejects(action.save(source, next), /Speicherung läuft/);
    assert.equal(store[commit].mock.callCount(), 1);
    assert.deepEqual(store[commit].mock.calls[0].arguments, [source, next]);
    pending.resolve(saved);
    const result = await writing;
    assert.equal(result, saved);
    assert.equal(flags.saving, false);
    action.onSaved(result);
    assert.deepEqual(onSaved.mock.calls[0].arguments, [saved]);
    store[commit] = () => {
      throw Error('offline');
    };
    await assert.rejects(action.save(source, next), /offline/);
    assert.equal(onArchiveFence.mock.callCount(), 0);
    store.mutationRequiresReload = true;
    await assert.rejects(action.save(source, next), /offline/);
    assert.equal(onArchiveFence.mock.callCount(), name === 'archiveDraftsUI' ? 1 : 0);
    assert.equal(flags.saving, false);
  });
}

test('live filters, revisions and the visible calendar period are re-read after opening', t => {
  const {bindings: b, flags, store} = fixture(t, 'calendar');
  for (const [, , , prepare, save, cancel] of cases)
    for (const method of [prepare, save, cancel].filter(Boolean)) store[method] = () => {};
  const selected = {view: 'calendar', channel: 'facebook', query: 'kurs', postTag: 'ai'};
  assert.deepEqual(b.dateShiftUI.getContext(), {
    ...selected,
    range: 'week',
    anchor: '2026-03-08',
    calendarStatus: 'planned',
    zone: 'Europe/Berlin'
  });
  assert.equal(b.dateShiftUI.canOpen(), true);
  flags.view = 'list';
  assert.equal(b.dateShiftUI.canOpen(), true);
  flags.view = 'drafts';
  assert.equal(b.dateShiftUI.canOpen(), false);
  assert.equal(b.draftBatchUI.canOpen(), true);
  flags.workspacePending = true;
  assert.equal(b.draftBatchUI.canOpen(), false);
  assert.equal(b.archiveDraftsUI.canOpen(), false);
  flags.workspacePending = false;
  store.plannerRevision++;
  assert.deepEqual(b.draftLabelsUI.getContext(), {...selected, view: 'drafts', revision: 9});
  flags.view = 'queue';
  flags.query = 'neue Auswahl';
  assert.deepEqual(b.returnDraftsUI.getContext(), {
    ...selected,
    view: 'queue',
    revision: 9,
    query: flags.query,
    queueStatus: 'future'
  });
  assert.deepEqual(b.queueSwapUI.getContext(), {
    ...selected,
    view: 'queue',
    query: flags.query,
    queueStatus: 'future',
    zone: 'Europe/Berlin'
  });
  assert.equal(b.draftBatchUI.canOpen(), true);
  flags.queueMode = 'journal';
  assert.equal(b.draftBatchUI.canOpen(), false);
  flags.channel = 'all';
  assert.equal(b.queueSwapUI.canOpen(), false);
  assert.equal(b.returnDraftsUI.canOpen(), true);
});

test('one unload listener protects all nine actions only for the lifetime of a write', () => {
  const actions = Object.fromEntries(cases.map(([key]) => [key, {pending: false}]));
  let listener;
  protectBatchWrites(actions, {
    addEventListener(type, fn) {
      assert.equal(type, 'beforeunload');
      assert.equal(listener, undefined);
      listener = fn;
    }
  });
  function leaving() {
    const event = {
      preventDefault() {
        this.cancelled = true;
      }
    };
    listener(event);
    if (event.cancelled) assert.equal(event.returnValue, '');
    return !event.cancelled;
  }
  assert.equal(leaving(), true);
  for (const controller of Object.values(actions)) {
    controller.pending = true;
    assert.equal(leaving(), false);
    controller.pending = false;
    assert.equal(leaving(), true);
  }
});
