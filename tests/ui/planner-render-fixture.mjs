import {createPostCards} from '../../public/planner-cards.js';
import {renderMonth, renderWeek} from '../../public/planner-calendar.js';
import {postLabels} from '../../public/planner-presentation.js';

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
