import {plannerViews} from './planner-search.js';
import {escapeText as esc} from './html.js';
import {channelName, dateLabel, platform} from './planner-presentation.js';

// One definition owns each view's header, toolbar and search behavior.
// Search labels remain explicit even when the displayed placeholder is shorter.
const search = {
  calendar: ['Suchen', 'Beiträge durchsuchen'],
  list: ['Suchen', 'Beiträge durchsuchen'],
  drafts: ['Entwürfe durchsuchen'],
  ideas: ['Ideen suchen', 'Ideen durchsuchen'],
  archive: ['Archiv durchsuchen'],
  media: ['Dateiname, Beschreibung oder Beitrag', 'Medien durchsuchen'],
  backlog: ['Inhalte durchsuchen', 'Inhaltsübersicht durchsuchen'],
  queue: ['Queue durchsuchen']
};
const creations = {
  ideas: ['new-idea', 'Idee festhalten'],
  drafts: ['new-draft', 'Entwurf erstellen']
};
const defaultCreation = ['new-post', 'Beitrag erstellen'];

function header($, view, query) {
  $('#page-title').textContent = view === 'calendar' ? 'Planung' : plannerViews[view];
  const create = $('.create-post');
  create.hidden = ['connections', 'media', 'insights', 'archive'].includes(view);
  const [action, label] = creations[view] ?? defaultCreation;
  create.dataset.action = action;
  $('.create-post span:last-child').textContent = label;
  const input = $('#search');
  if (input.value !== query) input.value = query;
  const [placeholder, accessible = placeholder] = search[view] ?? search.calendar;
  input.placeholder = placeholder;
  input.setAttribute('aria-label', accessible);
}

function counters($, posts) {
  let ideas = 0,
    drafts = 0,
    planned = 0;
  for (const {status} of posts) {
    if (status === 'idea') ideas++;
    else if (status === 'draft') drafts++;
    else if (status === 'scheduled') planned++;
  }
  $('#idea-count').textContent = ideas;
  $('#idea-count').hidden = ideas === 0;
  $('#draft-count').textContent = drafts;
  $('#draft-count').hidden = drafts === 0;
  $('#draft-tab-count').textContent = drafts;
  $('#draft-stat').textContent = drafts;
  $('#planned-stat').textContent = planned;
}

export function renderPlannerShell(
  {$, $$, state, view, query, channel, postTag, calendarStatus, plannerLoaded},
  {body, ideaTag, draftGrouping, searchValue, matchingDrafts}
) {
  const calendarView = view === 'calendar' || view === 'list';
  const connections = view === 'connections';
  body.dataset.plannerView = view;
  body.dataset.editorialView = ['ideas', 'drafts'].includes(view) ? view : '';
  header($, view, searchValue);
  counters($, state.posts);
  $('#idea-label-filter-wrap').hidden = view !== 'ideas';
  $('#draft-grouping-wrap').hidden = view !== 'drafts';
  $('#draft-grouping').value = draftGrouping;
  $('#draft-grouping-status').hidden = view !== 'drafts' || draftGrouping !== 'labels';
  const calendarFill = $('#fill-calendar-slots');
  if (calendarFill) calendarFill.hidden = !calendarView || !plannerLoaded || !matchingDrafts.length;
  $('#calendar-status-wrap').hidden = !calendarView;
  $('#calendar-toolbar').hidden = !calendarView;
  $('#channel-filter-wrap').hidden = view === 'ideas';
  $('#post-filter-summary').hidden = true;
  $('#planning-filters').hidden = view === 'media';
  $('#ai-plan').hidden = !plannerLoaded || !['home', 'drafts', 'calendar', 'list'].includes(view);
  $('.overview').hidden = true;
  $('.view-tabs').hidden = !calendarView;
  $('.view-toolbar').hidden = connections || view === 'home' || view === 'insights';
  $('.planner-panel').hidden = connections;
  $$('[data-view]').forEach(button => {
    const active =
      button.dataset.view === view ||
      (view === 'list' && button.dataset.view === 'calendar' && !button.classList.contains('view-tab'));
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
  $('#sidebar-channels').innerHTML = state.channels
    .map(
      c =>
        `<button class="channel-row ${channel === c.id ? 'active' : ''}" data-channel="${esc(c.id)}" aria-pressed="${channel === c.id}">${platform(c.id)}<strong>${esc(c.name)}</strong></button>`
    )
    .join('');

  const filterCount =
    view === 'ideas'
      ? Number(ideaTag !== '')
      : Number(channel !== 'all') + Number(postTag !== '') + Number(calendarView && calendarStatus !== 'all');
  $('#active-filter-count').textContent = String(filterCount);
  $('#active-filter-count').hidden = filterCount === 0;
  $('#reset-view-filters').hidden = filterCount === 0 && !query;
  $('#reset-view-filters').dataset.action = view === 'ideas' ? 'clear-idea-filters' : 'clear-filters';
}

export function renderPeriod({$, $$, zone, channel, calendarStatus, view}, {anchor, range, period: p}) {
  const periodName = {day: 'Tag', week: 'Woche', month: 'Monat'}[range];
  $('#calendar-mode').textContent = view === 'list' ? 'Liste · ' + periodName : periodName;
  $('#calendar-status').value = calendarStatus;
  $('#channel-filter').value = channel;
  $('#timezone').textContent = zone;
  $('#timezone').title =
    'Alle Kalenderzeiten in dieser Zeitzone. Die ursprünglichen Beitragstermine bleiben erhalten.';

  const weekStart =
    p.start.getMonth() === p.end.getMonth()
      ? `${p.start.getDate()}.`
      : dateLabel(p.start, {day: 'numeric', month: 'short'});
  $('#period-title').textContent =
    range === 'day'
      ? dateLabel(anchor, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'})
      : range === 'month'
        ? dateLabel(anchor, {month: 'long', year: 'numeric'})
        : `${weekStart} – ${dateLabel(p.end, {day: 'numeric', month: 'short', year: 'numeric'})}`;
  $$('[data-range]').forEach(b => {
    b.classList.toggle('selected', b.dataset.range === range);
    b.setAttribute('aria-pressed', String(b.dataset.range === range));
  });
}

export function updateResultCount({$, view, postTag, channel, calendarStatus}, count, filtered) {
  $('#post-filter-summary').hidden = !filtered || (view === 'drafts' && count === 0);
  const status = (view === 'calendar' || view === 'list') && calendarStatus !== 'all'
    ? $('#calendar-status').selectedOptions?.[0]?.label : null;
  $('#post-filter-result').textContent = [`${count} Treffer`,channel && channel !== 'all' && channelName(channel),status,postTag]
    .filter(Boolean).join(' · ');
}
