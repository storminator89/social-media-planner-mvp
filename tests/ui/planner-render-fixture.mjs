import {createLatestRead} from '../../public/latest-read.js';
import {attachJournalController} from './journal-controller.mjs';
import {archiveControls} from '../../public/archive-controls.js';
import {renderPlannerShell, renderPeriod, updateResultCount} from '../../public/planner-shell.js';
import {renderArchivePage, renderDraftLibrary, renderIdeaLibrary} from '../../public/planner-library.js';
import {renderPlanningQueue, renderSchedule} from '../../public/planner-schedule.js';
import {mountHomeReviews} from '../../public/planner-home.js';
import {createPostCards} from '../../public/planner-cards.js';
import {renderMonth, renderWeek} from '../../public/planner-calendar.js';
import {postLabels} from '../../public/planner-presentation.js';
import {calendarDeliveryBadges, weekReviewButton} from '../../public/week-release-view.js';
import {heldAppointments} from '../../public/week-release-model.js';

// Exercise the same modules the app imports, including the real escaping, dates,
// channel icons, time-zone conversion and keyboard actions.
export function cardsFor(ctx = {}) {
  return createPostCards({
    state: ctx.state ?? {channels: [], posts: []},
    view: ctx.view ?? 'calendar',
    zone: ctx.currentZone?.() ?? 'UTC',
    channel: ctx.channel,
    query: ctx.query,
    postTag: ctx.postTag,
    calendarStatus: ctx.calendarStatus,
    isPreservedOriginalCopy: ctx.isPreservedOriginalCopy,
    cover: ctx.cover ?? (() => ''),
    scheduleNeedsReview: ctx.scheduleNeedsReview ?? (() => false),
    emptyState: ctx.emptyState ?? (title => title)
  });
}

// Some controller harnesses still run the app shell in an isolated VM. Bind
// only its imported views and read the current selection on each redraw.
export function attachPlannerViews(ctx) {
  const grid = () => ({
    anchor: ctx.anchor,
    zone: ctx.currentZone?.() ?? 'UTC',
    renderSlotButton: ctx.renderSlotButton,
    ...cardsFor(ctx)
  });
  Object.assign(ctx, {
    weekReviewButton,
    heldAppointments,
    calendarDeliveryBadges,
    weekReleaseAvailable: () => ctx.plannerLoaded && !ctx.localFallback &&
      ctx.config?.storageMode === 'server' && ctx.config.enableHostedProviderCallbacks === true,
    archiveControls,
    renderPlannerShell,
    renderPeriod,
    updateResultCount,
    renderArchivePage,
    renderDraftLibrary,
    renderIdeaLibrary,
    renderPlanningQueue,
    renderSchedule,
    mountHomeReviews
  });
  ctx.activityReads ??= createLatestRead();
  if (!ctx.resetJournal) attachJournalController(ctx);
  ctx.currentZone ??= () => 'UTC';
  ctx.ideaTag ??= '';
  ctx.ideaReuseUI ??= null;
  ctx.journalFilter ??= 'all';
  ctx.calendarStatus ??= 'all';
  ctx.createPostCards = createPostCards;
  ctx.postLabels = postLabels;
  ctx.cover ??= () => '';
  ctx.emptyState ??= title => title;
  ctx.isPreservedOriginalCopy ??= () => false;
  ctx.scheduleNeedsReview ??= () => false;
  ctx.renderSlotButton ??= () => '';
  ctx.postCard = (...args) => cardsFor(ctx).postCard(...args);
  ctx.renderAgenda = (...args) => cardsFor(ctx).renderAgenda(...args);
  ctx.renderWeek = (rows, slots, options) => renderWeek(rows, slots, options ?? grid());
  ctx.renderMonth = (rows, options) => renderMonth(rows, options ?? grid());
  ctx.renderMobileWeek = (rows, anchor, slots) =>
    renderWeek(rows, slots, {...grid(), anchor})
      .split('<div class="mobile-agenda">')[1]
      .slice(0, -6);
  return ctx;
}

// Run the production shell against cheap field doubles. The controller handles
// persistent state and view transitions separately.
export function shellFor(options = {}) {
  const fields = new Map();
  const $ = key => {
    if (!fields.has(key)) fields.set(key, {dataset: {}, setAttribute() {}});
    return fields.get(key);
  };
  const body = {dataset: {}};
  const model = {
    $,
    $$: () => [],
    state: {posts: [], channels: []},
    view: 'calendar',
    channel: 'all',
    query: '',
    postTag: '',
    calendarStatus: 'all',
    plannerLoaded: true,
    ...options
  };
  renderPlannerShell(model, {
    body,
    ideaTag: options.ideaTag ?? '',
    draftGrouping: 'none',
    searchValue: model.query,
    matchingDrafts: []
  });
  return {...model, body};
}
