import {dateKey, zonedNow} from './model.js';
import {actionIcon} from './takt-icons.js';
import {findNextPostingSlots, selectPostingSlot} from './workflows/posting-schedules.mjs';

const dayMs = 86400000;
const calendarRanges = ['day', 'week', 'month'];
const rangePreference = 'takt.calendar-range';

// The calendar uses civil days in the display zone. Search far enough around
// those days to include posting schedules on either side of the date line.
export function calendarSlots(state, {start, end}, {channel = 'all', now = new Date()} = {}) {
  const firstDay = dateKey(start), lastDay = dateKey(end);
  const firstUtc = Date.parse(firstDay + 'T00:00:00Z');
  const lastUtc = Date.parse(lastDay + 'T00:00:00Z');
  if (now.getTime() >= lastUtc + 2 * dayMs) return [];
  const initialAfter = new Date(Math.max(now.getTime(), firstUtc - 30 * 60 * 60 * 1000)).toISOString();
  const horizonDays = Math.round((lastUtc - firstUtc) / dayMs) + 6;
  const postIds = new Set(state.posts.map(post => post.id));
  let suffix = 0;
  while (postIds.has('calendar-preview-' + suffix)) suffix++;
  const postId = 'calendar-preview-' + suffix;
  const slots = [];
  for (const target of state.channels) {
    if ((channel !== 'all' && channel !== target.id) ||
        !target.enabled || target.postingSchedule?.paused || !target.postingSchedule?.slots?.length) continue;
    try {
      let after = initialAfter;
      while (true) {
        const proposal = findNextPostingSlots(state, {
          postId,
          channelIds: [target.id],
          displayTimezone: state.settings.timezone,
          after, horizonDays, limit: 100
        });
        for (const candidate of proposal.suggestions) {
          const day = candidate.local.slice(0, 10);
          if (day >= firstDay && day <= lastDay) slots.push({target, candidate, proposal});
        }
        const last = proposal.suggestions.at(-1);
        if (proposal.suggestions.length < 100 || last.local.slice(0,10) > lastDay) break;
        after = last.instant;
      }
    } catch {
      // Invalid or unconfirmed planning must not advertise free time for this channel.
    }
  }
  return slots.sort((a, b) => a.candidate.instant.localeCompare(b.candidate.instant) || a.target.id.localeCompare(b.target.id));
}

export function selectCalendarSlot(state, period, {channel, instant}, now = new Date()) {
  const match = calendarSlots(state, period, {channel, now}).find(slot => slot.candidate.instant === instant);
  if (!match) throw Error('Dieser Posting-Termin ist nicht mehr frei. Wähle eine andere Zeit.');
  return selectPostingSlot(state, match.proposal, match.candidate, {now: now.toISOString()});
}

export function renderCalendarEntries(posts, slots, renderPost, renderSlot) {
  const entries = [
    ...posts.map(post => ({when: post.calendarTime.instant || post.calendarTime.local, html: renderPost(post)})),
    ...slots.map(slot => ({when: slot.candidate.instant || slot.candidate.local, html: renderSlot(slot)}))
  ];
  return entries.sort((a, b) => a.when.localeCompare(b.when)).map(item => item.html).join('');
}

export function renderDayPlan(posts, slots, {day, zone, renderPost, renderSlot, now = new Date()}) {
  const localNow = zonedNow(zone, now), today = dateKey(localNow);
  const currentHour = localNow.getHours();
  if (day < today && !posts.length) return '<p class="archive-empty">Keine geplanten Beiträge.</p>';
  const initialHour = day === today ? Math.max(0, currentHour - 1) : 7;
  const start = Math.min(initialHour, ...posts.map(post => Number(post.calendarTime.local.slice(11, 13))),
    ...slots.map(slot => Number(slot.candidate.local.slice(11, 13))));
  const lastHour = day === today ? Math.max(21, currentHour) : 21;
  const end = Math.max(lastHour, ...posts.map(post => Number(post.calendarTime.local.slice(11, 13))),
    ...slots.map(slot => Number(slot.candidate.local.slice(11, 13))));
  const rows = [];
  let emptyHours = [];
  const flushEmptyHours = () => {
    if (!emptyHours.length) return;
    rows.push(`<li class="day-plan-gap"><div role="group" aria-label="Uhrzeit für neuen Beitrag">${emptyHours.join('')}</div></li>`);
    emptyHours = [];
  };
  for (let hour = start; hour <= end; hour++) {
    const prefix = day + 'T' + String(hour).padStart(2, '0');
    const time = prefix.slice(11) + ':00';
    const entries = posts.filter(post => post.calendarTime.local.startsWith(prefix));
    const openSlots = slots.filter(slot => slot.candidate.local.startsWith(prefix));
    const future = day > today || (day === today && hour > currentHour);
    const current = day === today && hour === currentHour;
    const dropTarget = future ? ` data-calendar-day="${day}" data-calendar-time="${time}"` : '';
    const createLabel = `aria-label="Beitrag um ${time} Uhr erstellen"`;
    if (!entries.length && !openSlots.length && !current) {
      if (future) emptyHours.push(`<button type="button" class="button subtle day-plan-hour-choice" data-calendar-hour="${time}"${dropTarget} ${createLabel}>${time}</button>`);
      continue;
    }
    flushEmptyHours();
    rows.push(`<li class="day-plan-row${current ? ' day-plan-current' : ''}"${dropTarget}>
      <span class="day-plan-hour"${current ? ' aria-current="time"' : ''}>${time}</span>
      <div class="day-plan-content">
        ${renderCalendarEntries(entries, openSlots, renderPost, renderSlot)}
      </div>
      ${future ? `<button type="button" class="icon-button day-plan-add" data-calendar-hour="${time}" ${createLabel}>${actionIcon('plus')}</button>` : ''}
    </li>`);
  }
  flushEmptyHours();
  return `<ol class="day-plan" aria-label="Tagesplanung">${rows.join('')}</ol>`;
}

export function loadCalendarRange(browser = window) {
  try {
    const saved = browser.localStorage.getItem(rangePreference);
    if (calendarRanges.includes(saved)) return saved;
  } catch {
    // The calendar also works if browser preferences are blocked.
  }
  return browser.matchMedia('(max-width: 760px)').matches ? 'day' : 'week';
}

export function rememberCalendarRange(range, browser = window) {
  if (!calendarRanges.includes(range)) return;
  try {
    browser.localStorage.setItem(rangePreference, range);
  } catch {
    // The current selection still applies until the tab is closed.
  }
}
