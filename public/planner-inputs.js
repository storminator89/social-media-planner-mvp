import {QUEUE_STATUSES} from './channel-queue.js';
import {JOURNAL_FILTERS} from './publication-records.js';
import {dateKey} from './model.js';
import {plannerKey} from './planner-keys.js';

function labelValue(value) {
  if (!value) return '';
  try {
    const label = JSON.parse(value);
    return typeof label === 'string' ? label : null;
  } catch {
    return null;
  }
}

// These selectors are replaced by rendering. Resolve the focus target again
// after updating state instead of trying to focus a detached select.
export function bindDynamicFilters({document, query, read, change}) {
  document.addEventListener('change', ({target}) => {
    const {name, id, checked, tagName, value} = target;
    if (name === 'queue-status' && (checked || tagName === 'SELECT') && Object.hasOwn(QUEUE_STATUSES, value)) {
      change.queueStatus(value);
      query('#queue-status')?.focus();
    } else if (id === 'journal-filter') {
      const {view, queueMode} = read();
      if (view !== 'queue' || queueMode !== 'journal' || !Object.hasOwn(JOURNAL_FILTERS, value)) return;
      change.journalFilter(value);
      query('#journal-filter')?.focus();
    } else if (id === 'idea-label-filter') {
      const tag = labelValue(value);
      if (tag === null) return;
      change.ideaTag(tag);
      query('#idea-label-filter')?.focus();
    }
  });
}

export function bindDraftGrouping({query, read, change}) {
  query('#draft-grouping').addEventListener('change', ({target: {value}}) => {
    if (read().view !== 'drafts' || !['none', 'labels'].includes(value)) return;
    change.draftGrouping(value);
    query('#draft-grouping').focus();
  });
}

export function bindPlannerFilters({document, query, read, change}) {
  query('#search').addEventListener('input', ({target}) => change.search(target.value));
  query('#post-label-filter').addEventListener('change', ({target}) => {
    const tag = labelValue(target.value);
    if (tag !== null) change.postTag(tag);
  });
  query('#channel-filter').addEventListener('change', ({target}) => change.channel(target.value));
  query('#calendar-status').addEventListener('change', ({target}) => change.calendarStatus(target.value));
  bindDraftGrouping({query, read, change});
  bindDynamicFilters({document, query, read, change});
}

export function bindCalendarNavigation({query, now, go, step}) {
  query('#jump-date').addEventListener('change', ({target: {value}}) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const day = new Date(value + 'T12:00');
    if (Number.isFinite(day.getTime()) && dateKey(day) === value) go(day);
  });
  query('#today').addEventListener('click', () => go(now()));
  query('#previous').addEventListener('click', () => step(-1));
  query('#next').addEventListener('click', () => step(1));
}

export function bindPlannerInputs({document, query, read, change, calendar, idea, openComposer, takeUndo}) {
  bindPlannerFilters({document, query, read, change});
  bindCalendarNavigation({query, ...calendar});
  query('#toast-close').addEventListener('click', () => takeUndo());
  query('#toast-undo').addEventListener('click', async () => {
    // Clear the pending action synchronously so a double click cannot run it twice.
    const action = takeUndo();
    if (action) await action();
  });
  query('#idea-form').addEventListener('submit', event => {
    event.preventDefault();
    void idea.save();
  });
  query('#prepare-idea').addEventListener('click', () => idea.save(true));
  query('#idea-dialog').addEventListener('cancel', event => {
    event.preventDefault();
    idea.discard();
  });
  document.addEventListener('keydown', event => plannerKey(event, document, read().view, openComposer, idea.open));
}

export function hasPendingPlannerWork({splitPending, imageStudio, postingTimesUI, channelMediaUI, ideaReuseUI}) {
  return !!(
    splitPending ||
    imageStudio?.hasPendingWork ||
    postingTimesUI?.dirty ||
    channelMediaUI?.hasUnsavedInput ||
    ideaReuseUI?.pending
  );
}

// Closed editors can still have a stale snapshot. Compare only open ones,
// and skip snapshot serialization when a pending write already requires a warning.
export function bindPlannerUnload({window, query, read}) {
  window.addEventListener('beforeunload', event => {
    const state = read();
    if (
      !(
        hasPendingPlannerWork(state) ||
        (query('#composer').open &&
          (state.workspaceUI?.hasUnsavedLocalInput || state.initialEditor !== state.editorSnapshot())) ||
        (query('#idea-dialog').open && state.initialIdeaEditor !== state.ideaEditorSnapshot())
      )
    )
      return;
    event.preventDefault();
    event.returnValue = '';
  });
}
