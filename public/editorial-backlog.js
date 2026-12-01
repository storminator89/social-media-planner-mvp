import {calendarTime, planningStatus} from './calendar-model.js';
import {displayTitle, filterPosts} from './model.js';
import {actionIcon} from './takt-icons.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';

export const backlogStages = Object.freeze({
  all: 'Aktiv', idea: 'Ideen', draft: 'Entwürfe', scheduled: 'Eingeplant', archived: 'Archiv'
});

const emptyStages = {
  all: 'Noch keine Inhalte', idea: 'Noch keine Ideen', draft: 'Noch keine Entwürfe',
  scheduled: 'Keine geplanten Beiträge', archived: 'Keine archivierten Beiträge'
};

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

export function backlogRecords(state, {channel = 'all', tag = '', query = '', stage = 'all'} = {}) {
  const tokens = query.trim().toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean);
  const channelNames = new Map(state.channels.map(item => [item.id, item.name]));
  const matches = filterPosts(state.posts, {channel, tag}).filter(post => {
    const text = [post.title, post.text, ...post.tags, ...Object.values(post.variantTexts ?? {}),
      ...post.channels.map(id => channelNames.get(id) ?? id)].join(' ').toLocaleLowerCase('de-DE');
    return tokens.every(token => text.includes(token));
  });
  const counts = Object.fromEntries(Object.keys(backlogStages).map(key => [
    key, matches.filter(post => key === 'all' ? post.status !== 'archived' : post.status === key).length
  ]));
  const posts = matches.filter(post => stage === 'all' ? post.status !== 'archived' : post.status === stage);
  posts.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') || a.id.localeCompare(b.id));
  return {posts, counts};
}

export function renderBacklog(state, {
  channel = 'all', tag = '', query = '', stage = 'all', layout = 'list', available = true,
  formatChannel = (_, name) => esc(name)
} = {}) {
  if (!available) return '<p class="archive-empty" role="status">Die Inhaltsübersicht konnte nicht geladen werden.</p>';
  const {posts, counts} = backlogRecords(state, {channel, tag, query, stage});
  const day = new Intl.DateTimeFormat('de-DE', {
    timeZone: state.settings.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
  const now = new Date();
  const statusOf = post => {
    if (post.status === 'scheduled') {
      return planningStatus(post, {now, needsReview: inspectScheduleBinding(post,state.channels).state === 'needs_review'});
    }
    return {kind: post.status, label: {idea: 'Idee', draft: 'Entwurf', archived: 'Archiviert'}[post.status]};
  };
  const entry = post => {
    const status = statusOf(post), timing = calendarTime(post, state.settings.timezone);
    const text = post.text.trim();
    const explicitTitle = post.title?.trim();
    const title = explicitTitle || displayTitle(post);
    const firstLine = text.split('\n', 1)[0];
    const preview = explicitTitle ? (text !== title ? text : '') : text.slice(firstLine.length).trim();
    const action = post.status === 'archived'
      ? `data-action="copy-archive" data-archive-id="${esc(post.id)}"`
      : post.status === 'idea' ? `data-idea-id="${esc(post.id)}"` : `data-post-id="${esc(post.id)}"`;
    const actionLabel = post.status === 'archived' ? 'Als Entwurf übernehmen' : post.status === 'draft' ? 'Weiterbearbeiten' : 'Öffnen';
    const actionGlyph = post.status === 'archived' ? 'copy' : post.status === 'scheduled' ? 'file' : 'edit';
    const media = [...post.mediaItems, ...Object.values(post.channelMediaItems ?? {}).flat()]
      .find(item => /^[A-Za-z0-9_-]+$/.test(item.id ?? '') && item.url === '/api/planner/media/' + item.id);
    const picture = media?.type.startsWith('image/')
      ? `<img src="${esc(media.url)}" alt="" loading="lazy" decoding="async">`
      : media ? '<span>Video</span>' : '';
    const canShare = post.channels.length && ['scheduled', 'draft'].includes(post.status);
    return `<li class="backlog-entry">
      ${picture ? `<div class="backlog-preview">${picture}</div>` : ''}
      <div class="backlog-copy"><h2>${esc(title)}</h2>${preview ? `<p>${esc(preview)}</p>` : ''}
        ${post.tags.length ? `<ul class="backlog-tags" role="list" aria-label="Labels">${post.tags.map(tag => `<li>${esc(tag)}</li>`).join('')}</ul>` : ''}
      </div>
      <div class="backlog-context">
        <span class="backlog-state backlog-state-${status.kind}">${esc(status.label)}</span>
        ${timing ? `<time datetime="${esc(timing.instant)}">${esc(day.format(new Date(timing.instant)))}</time>` : ''}
        <div class="backlog-channels">${post.channels.map(id => formatChannel(id, state.channels.find(chan => chan.id === id)?.name ?? id)).join('') || '<span>Ohne Kanal</span>'}</div>
      </div>
      <div class="backlog-actions">
        <button type="button" class="button subtle backlog-open" ${action} aria-label="${esc(actionLabel + ': ' + title)}">${actionIcon(actionGlyph)}${actionLabel}</button>
        ${canShare && post.status==='draft' ? `<button type="button" class="button subtle" data-backlog-plan="${esc(post.id)}">${actionIcon('calendar')}Termin wählen</button>` : ''}
        ${canShare ? `<button type="button" class="button subtle" data-backlog-handoff="${esc(post.id)}">${actionIcon('send')}Übergabe öffnen</button>` : ''}
      </div>
    </li>`;
  };
  const hasFilters = !!(query.trim() || channel !== 'all' || tag);
  return `<div class="backlog-toolbar">
    <div class="backlog-stages" role="group" aria-label="Inhaltsstatus">
      ${Object.entries(backlogStages).map(([key, title]) => `<button type="button" class="button" data-backlog-stage="${key}" aria-pressed="${key === stage}">${title}<span>${counts[key]}</span></button>`).join('')}
    </div>
    <div class="backlog-layout" role="group" aria-label="Darstellung">
      <button type="button" class="button" data-backlog-layout="list" aria-pressed="${layout === 'list'}">${actionIcon('list')}Liste</button>
      <button type="button" class="button" data-backlog-layout="grid" aria-pressed="${layout === 'grid'}">${actionIcon('grid')}Karten</button>
    </div>
  </div>
  ${posts.length ? `<ul class="backlog-items backlog-${layout === 'grid' ? 'grid' : 'list'}" role="list">${posts.map(entry).join('')}</ul>` :
    `<div class="editorial-empty${hasFilters ? ' editorial-empty-filtered' : ''}">
      ${!hasFilters && stage === 'all' ? '<span class="takt-art takt-art--flow" aria-hidden="true"></span>' : ''}
      <h2>${hasFilters ? 'Keine passenden Inhalte' : emptyStages[stage] ?? emptyStages.all}</h2>
      <button type="button" class="button ${hasFilters ? 'subtle' : 'primary'}" data-action="${hasFilters ? 'clear-filters' : 'new-idea'}">${actionIcon(hasFilters ? 'refresh' : 'plus')}${hasFilters ? 'Filter zurücksetzen' : 'Idee festhalten'}</button>
    </div>`}`;
}
