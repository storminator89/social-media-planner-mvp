import {dateLabel} from './planner-presentation.js';
import {renderMonth, renderWeek} from './planner-calendar.js';
import {escapeText as esc} from './html.js';
import {proposalTime} from './plan-proposals.js';
import {proposalLabel} from './workflows/ai-week.mjs';
import {calendarActivity} from './calendar-activity.js';
import {actionIcon as icon} from './takt-icons.js';
import {calendarSlots, renderDayPlan} from './calendar-appointments.js';
import {renderPublicationJournal, renderQueueModes} from './publication-journal.js';
import {draftShelf} from './calendar-drafts.js';
import {renderChannelQueue} from './channel-queue.js';
import {dateKey} from './model.js';

// The queue and the calendar use the same post cards. Only the calendar
// contains suggested drafts. They should never be part of an export.
export function renderPlanningQueue(
  {state, channel, query, postTag, plannerLoaded},
  {queueMode, queueStatus, journal, journalFilter, renderAgenda, renderDelivery, actionsExpanded, weekAction}
) {
  const modeControls = plannerLoaded ? renderQueueModes(queueMode) : '';
  return queueMode === 'journal' && plannerLoaded
    ? renderPublicationJournal(state, {
        ...(journal.plannerState === state ? journal : {phase: 'loading'}),
        channel,
        query,
        tag: postTag,
        filter: journalFilter,
        modeControls
      })
    : renderChannelQueue(state, {
        channel,
        query,
        tag: postTag,
        status: queueStatus,
        journal,
        available: plannerLoaded,
        renderAgenda,
        renderDelivery,
        weekAction,
        actionsExpanded,
        modeControls
      });
}
function renderSuggestions(suggestions, displayPeriod, period) {
  if (!suggestions.length || displayPeriod.some(p => p.suggested)) return '';
  const lastDay = dateKey(period.end);
  let upcoming;
  for (const suggestion of suggestions) {
    const day = suggestion.calendarTime.local.slice(0, 10);
    if (day > lastDay && (!upcoming || day < upcoming)) upcoming = day;
  }
  return upcoming
    ? `<button class="button subtle rp-jump" data-jump-proposal="${esc(upcoming)}">${icon('calendar')}Nächster Entwurf · ${dateLabel(new Date(upcoming + 'T12:00'), {day: 'numeric', month: 'short'})}${icon('arrow-right')}</button>`
    : '';
}
export function renderSchedule(
  {state, channel, query, postTag, calendarStatus, zone, view, plannerLoaded},
  {
    anchor,
    range,
    period: p,
    plans,
    matchingDrafts,
    activitySnapshot,
    cover,
    series,
    filtered,
    renderSlotButton,
    renderCalendarSummary,
    periodPosts,
    cards
  }
) {
  const {postCard, monthCard, renderAgenda} = cards;
  const posts = calendarActivity(state, activitySnapshot, plans, {
    zone: zone,
    channel,
    query,
    tag: postTag,
    status: calendarStatus
  });
  const suggestions =
    calendarStatus === 'all'
      ? matchingDrafts
          .map(p => ({...p, suggested: true, calendarTime: proposalTime(p, zone)}))
          .filter(p => p.calendarTime)
      : [];
  const displayPosts = suggestions.length
    ? [...posts, ...suggestions].sort((a, b) => a.calendarTime.local.localeCompare(b.calendarTime.local))
    : posts;

  const visiblePosts = periodPosts(posts);
  const displayPeriod = displayPosts === posts ? visiblePosts : periodPosts(displayPosts);
  const summary = renderCalendarSummary(visiblePosts);
  const count = displayPeriod.length;
  const canExport = plannerLoaded && visiblePosts.some(p => p.status === 'scheduled');
  if (view === 'list') return {html: summary + renderAgenda(displayPeriod), count, canExport};
  const jumpSuggestion = renderSuggestions(suggestions, displayPeriod, p);
  const slots =
    range !== 'month' && state.channels.some(c => c.postingSchedule?.slots?.length)
      ? calendarSlots(state, p, {channel})
      : [];

  const grid = {anchor, zone: zone, renderSlotButton, postCard, monthCard, renderAgenda};
  const calendar =
    range === 'day'
      ? renderDayPlan(displayPeriod, slots, {
          day: dateKey(anchor),
          zone: zone,
          renderPost: postCard,
          renderSlot: renderSlotButton
        })
      : range === 'month'
        ? renderMonth(displayPosts, grid)
        : renderWeek(displayPosts, slots, grid);
  const shelf =
    plannerLoaded && !filtered
      ? draftShelf(
          state.posts.filter(p => !p.tags?.some(proposalLabel)),
          cover,
          series
        )
      : '';
  return {html: summary + jumpSuggestion + calendar + shelf, count, canExport};
}
