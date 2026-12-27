import {actionIcon as icon} from './takt-icons.js';
import {renderCalendarEntries} from './calendar-appointments.js';
import {dateKey, addDays, startOfWeek, zonedNow} from './model.js';
import {byLocalDay, days, dateLabel} from './planner-presentation.js';

// One time-zone snapshot and one index for each data source. Both layouts
// use the exact same card markup, including time slots and activity receipts.
export function renderWeek(posts, slots = [], {anchor, zone, renderSlotButton, postCard, now}) {
  const start = startOfWeek(anchor);
  const today = dateKey(zonedNow(zone, now));
  const postsByDay = byLocalDay(posts);
  const slotsByDay = byLocalDay(slots, slot => slot.candidate.local);
  const week = Array.from({length: 7}, (_, i) => {
    const day = addDays(start, i),
      key = dateKey(day);
    const entries = postsByDay.get(key) ?? [];
    const offered = slotsByDay.get(key) ?? [];
    const cards = offered.length
      ? renderCalendarEntries(entries, offered, postCard, renderSlotButton)
      : entries.map(postCard).join('');
    return {day, key, cards};
  });
  const columns = week
    .map(({day, key, cards}, i) => {
      const isToday = key === today;
      return `<section class="day-column ${i > 4 ? 'weekend' : ''} ${isToday ? 'is-today' : ''}" aria-label="${dateLabel(day, {weekday: 'long', day: 'numeric', month: 'long'})}" data-calendar-day="${key}">
      <div class="day-heading">
        <button type="button" class="day-date" data-open-day="${key}" aria-label="${dateLabel(day, {weekday: 'long', day: 'numeric', month: 'long'})} öffnen"${isToday ? ' aria-current="date"' : ''}><span class="day-name">${days[i].slice(0, 2)}</span><span class="day-number">${day.getDate()}</span></button>
        ${key < today ? '' : `<button type="button" class="icon-button day-create" data-new-date="${key}" aria-label="Beitrag für ${dateLabel(day, {day: 'numeric', month: 'long'})} erstellen">${icon('plus')}</button>`}
      </div>
      <div class="day-cards">${cards}</div>
    </section>`;
    })
    .join('');

  const mobile = week
    .map(({day, key, cards}) => {
      return `<section class="mobile-plan-day">
      <div class="mobile-plan-heading">
        <h3><button type="button" data-open-day="${key}"${key === today ? ' aria-current="date"' : ''}>${dateLabel(day, {weekday: 'short', day: 'numeric', month: 'short'})}${key === today ? ' <span>Heute</span>' : ''}</button></h3>
        ${key < today ? '' : `<button type="button" class="icon-button" data-new-date="${key}" aria-label="Beitrag für ${dateLabel(day, {day: 'numeric', month: 'long'})} erstellen">${icon('plus')}</button>`}
      </div>
      ${cards}
    </section>`;
    })
    .join('');

  return `<div class="week-grid desktop-week">${columns}</div><div class="mobile-agenda">${mobile}</div>`;
}

export function renderMonth(posts, {anchor, zone, monthCard, renderAgenda, now}) {
  const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1),
    start = startOfWeek(monthStart);
  const monthEnd = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const cells = Math.ceil((((monthStart.getDay() + 6) % 7) + monthEnd.getDate()) / 7) * 7;
  const today = dateKey(zonedNow(zone, now));
  const headings = days.map(d => `<div class="month-weekday">${d.slice(0, 2)}</div>`).join('');

  const byDay = byLocalDay(posts);
  const compact = [];
  const grid = Array.from({length: cells}, (_, i) => {
    const day = addDays(start, i),
      key = dateKey(day),
      entries = byDay.get(key) || [];
    const outside = day.getMonth() !== anchor.getMonth(),
      label = dateLabel(day, {day: 'numeric', month: 'long'});
    const total = entries.length;
    const hint = total ? ` · ${total} ${total === 1 ? 'Eintrag' : 'Einträge'}` : '';
    const dayAction = `data-open-day="${key}" aria-label="${label} öffnen${hint}"${key === today ? ' aria-current="date"' : ''}`;
    compact.push(
      outside
        ? '<span aria-hidden="true"></span>'
        : `<button type="button" class="month-tap" ${dayAction}>${day.getDate()}${total ? '<i aria-hidden="true"></i>' : ''}</button>`
    );
    return `<section class="month-cell ${outside ? 'muted' : ''} ${key === today ? 'is-today' : ''}" aria-label="${label}" data-calendar-day="${key}">
      <button type="button" class="month-day-number" ${dayAction}>${day.getDate()}</button>
      ${key < today ? '' : `<button type="button" class="icon-button month-add" data-new-date="${key}" aria-label="Beitrag für ${label} erstellen">${icon('plus')}</button>`}
      ${entries.map(monthCard).join('')}
    </section>`;
  }).join('');

  const month = dateKey(monthStart).slice(0, 7);
  const agenda = posts.filter(p => p.calendarTime?.local.startsWith(month + '-'));
  return `<div class="desktop-month"><div class="month-grid" aria-label="Monatsübersicht">${headings}${grid}</div></div>
    <div class="mobile-month">
      <div class="month-touch-grid" role="group" aria-label="Monatsübersicht">${headings}${compact.join('')}</div>
      ${agenda.length ? renderAgenda(agenda) : '<p class="archive-empty">Keine Einträge im Monat</p>'}
    </div>`;
}
