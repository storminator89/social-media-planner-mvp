import {addDays} from './model.js';
import {releaseWeek, weekEntries, upcomingWeek, weekProposals} from './week-release-model.js';
import {prepareWeek, approveWeekItem, previewWeekItem} from './week-release-providers.js';
import {createWeekSession} from './week-release-session.js';
import {weekFrame, weekRenderer} from './week-release-view.js';

// A review is bound to the planner snapshot, not to the current search result.
// Navigation, edits and a new review all invalidate pending asynchronous work.
export function mountWeekRelease({dialog, root, read, readHistory, onClose, goTo, scheduleDrafts, notify}) {
  let active;
  function busy(event) {
    if (!active?.session?.saving && !active?.planning) return;
    event.preventDefault();
    event.returnValue = true;
  }
  function stop() {
    if (active?.planning || (active?.session && !active.session.close())) return false;
    active?.controller.abort();
    active = null;
    return true;
  }
  function finish(action) {
    if (!active) return;
    const {button, week, changed} = active;
    if (!stop()) return;
    dialog.close();
    dialog.replaceChildren();
    window.removeEventListener('beforeunload', busy);
    onClose(changed);
    if (action) goTo(action, week);
    else (button.isConnected ? button : root.querySelector('[data-review-week]'))?.focus({preventScroll: true});
  }
  async function show(week, button = active.button, focusId = null) {
    const changed = active?.changed || false;
    const excluded = active?.excluded ?? new Set();
    for (const row of active?.rows ?? []) {
      if (row.excluded) excluded.add(row.key);
      else if (row.excluded === false) excluded.delete(row.key);
    }
    if (!stop()) return;
    const {state: plan, zone, view, available, getStoredMediaSize} = read();
    if (!available) {
      if (dialog.open) dialog.close();
      window.removeEventListener('beforeunload', busy);
      onClose(changed);
      return notify('Bitte lade die Planung neu.');
    }
    const revision = plan.revision;
    const controller = new AbortController();
    const {signal} = controller;
    active = {button, week, controller, changed, excluded};
    const current = () => {
      const live = read();
      return (
        !signal.aborted &&
        dialog.open &&
        live.available &&
        live.view === view &&
        live.zone === zone &&
        live.state === plan &&
        live.state.revision === revision
      );
    };
    const entries = weekEntries(plan, week, zone);
    const proposals = weekProposals(plan, entries);
    Object.assign(active, {proposals, current, revision, zone});
    dialog.innerHTML = weekFrame(week, zone, entries, proposals);
    dialog.dataset.phase = 'checking';
    if (!dialog.open) dialog.showModal();
    else dialog.querySelector('h2').focus();
    window.addEventListener('beforeunload', busy);
    try {
      const data = entries.length
        ? await prepareWeek(plan, entries, {readHistory, siteOrigin: location.origin, signal, getStoredMediaSize})
        : {rows: []};
      if (signal.aborted) return;
      if (!current()) throw Error();
      for (const row of data.rows) row.excluded = excluded.has(row.key);
      const session = createWeekSession(data.rows, {
        ...data,
        current,
        preview: previewWeekItem,
        approve: approveWeekItem,
        onChange: weekRenderer(dialog)
      });
      Object.assign(active, {session, rows: data.rows});
      await session.start();
      if (focusId && current()) {
        const index = data.rows.findIndex(
          row => row.postId === focusId && ['scheduled', 'pending', 'blocked'].includes(row.state)
        );
        const item = dialog.querySelector('[data-week-row="' + index + '"]');
        item?.querySelector('.wr-route :is(a,button),summary')?.focus({preventScroll: true});
        item?.scrollIntoView({block: 'center'});
      }
    } catch {
      if (signal.aborted) return;
      active.session?.close();
      active.session = null;
      dialog.dataset.phase = 'error';
      const list = dialog.querySelector('.wr-list');
      list.setAttribute('aria-busy', 'false');
      list.textContent = 'Wochenplan konnte nicht geprüft werden.';
      dialog.querySelector('.wr-footer-info strong').textContent = 'Keine Freigabe erteilt.';
      dialog.querySelector('[data-week-confirm]').hidden = true;
      dialog.querySelector('[data-week-reload]').hidden = false;
    }
  }

  async function planProposals() {
    const {proposals, week, current, revision, zone, session} = active;
    if (!proposals?.ids.length || dialog.dataset.phase !== 'ready' || !current() || !session.close()) return;
    active.planning = true;
    dialog.inert = true;
    dialog.querySelector('.wr-footer-info strong').textContent = 'Termine werden gespeichert …';
    try {
      await scheduleDrafts({ids: proposals.ids, revision, zone});
      active.changed = true;
    } catch {
      // A refused or ambiguous planner save cannot advance to a new approval.
      dialog.dataset.phase = 'error';
      active.session = null;
      dialog.querySelector('.wr-scroll').textContent = 'Termine nicht bestätigt. Bitte Kalender neu laden.';
      dialog.querySelector('.wr-footer-info strong').textContent = 'Keine Freigabe erteilt.';
      dialog.querySelector('.wr-detail').textContent = '';
      dialog.querySelector('[data-week-confirm]').hidden = true;
      dialog.querySelector('[data-week-finish]').hidden = false;
      return;
    } finally {
      dialog.inert = false;
      active.planning = false;
    }
    // Saving changed the planner revision. Discard every old approval and
    // verify the newly persisted appointments against a fresh server snapshot.
    await show(week);
  }

  root.addEventListener('click', event => {
    const button = event.target.closest('button[data-review-week],button[data-week-receipt]');
    if (!button || !button.isConnected || active || document.querySelector('dialog[open]')) return;
    const live = read();
    if (!live.available) return notify('Bitte lade die Planung neu.');
    if (button.dataset.weekReceipt) {
      const day = new Date(button.dataset.weekDay + 'T12:00');
      if (Number.isFinite(day.getTime())) void show(releaseWeek(day), button, button.dataset.weekReceipt);
      return;
    }
    const week = live.anchor ? releaseWeek(live.anchor) : upcomingWeek(live.state, live.zone);
    void show(week, button);
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finish();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) finish();
  });
  dialog.addEventListener('change', event => {
    const session = active?.session;
    if (!session) return;
    const {weekPick, weekAll, weekTarget} = event.target.dataset;
    if (weekTarget) void session.chooseTarget(weekTarget, event.target.value);
    else if (weekAll !== undefined) session.select(null, event.target.checked);
    else if (weekPick !== undefined) session.select(Number(weekPick), event.target.checked);
  });
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || !active || active.planning || active.session?.saving) return;
    const {session, rows, week} = active;
    const {
      weekClose,
      weekFinish,
      weekReload,
      weekStep,
      weekJump,
      weekAction,
      weekPlan,
      weekMore,
      weekConfirm,
      weekIssue
    } = button.dataset;
    if (weekClose !== undefined || weekFinish !== undefined) return finish();
    if (weekPlan !== undefined) return finish({action: 'plan'});
    if (weekReload !== undefined) return void show(week);
    if (weekStep) return void show(releaseWeek(addDays(week.first, weekStep === '1' ? 7 : -7)));
    if (weekJump) {
      const section = [...dialog.querySelectorAll('[data-week-day]')].find(
        item => item.dataset.weekDay === weekJump
      );
      section?.querySelector('h3').focus({preventScroll: true});
      section?.scrollIntoView({block: 'start'});
      return;
    }
    if (!session) return;
    if (button.hasAttribute('data-week-drafts')) return void planProposals();
    if (weekIssue !== undefined) {
      const issue = dialog.querySelector(
        '.wr-row:is([data-week-state=blocked],[data-week-state=pending],[data-week-state=choose],[data-week-state=draft],[data-week-state=cancelled])'
      );
      issue?.querySelector('.wr-route :is(a,button),summary')?.focus({preventScroll: true});
      issue?.scrollIntoView({block: 'center'});
      return;
    }
    if (weekMore !== undefined) return void session.moreBoards();
    if (weekConfirm !== undefined) {
      if (document.hidden || document.querySelector('dialog[open]:not(#week-release)')) return;
      void session.confirm();
      if (session.changed) active.changed = true;
      return;
    }
    const row = rows[Number(weekAction)];
    if (!row?.action) return;
    if (row.action === 'choose') dialog.querySelector('[data-week-target="' + row.provider + '"]')?.focus();
    else if (row.action === 'refresh') void show(week);
    else finish(row);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) active?.session?.recheck();
  });
}
