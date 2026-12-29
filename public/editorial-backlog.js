import {archiveControls} from './archive-controls.js';
import {escapeText as esc} from './html.js';
import {calendarTime, planningStatus} from './calendar-model.js';
import {displayTitle, filterPosts} from './model.js';
import {actionIcon} from './takt-icons.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';
import {editorialMatchContext, editorialSearchWords, foldSearchText} from './editorial-search-context.js';

export const backlogStages = Object.freeze({
  all: 'Aktiv', idea: 'Ideen', draft: 'Entwürfe', scheduled: 'Eingeplant', archived: 'Archiv'
});

const emptyStages = {
  all: 'Noch keine Inhalte', idea: 'Noch keine Ideen', draft: 'Noch keine Entwürfe',
  scheduled: 'Keine geplanten Beiträge', archived: 'Keine archivierten Beiträge'
};


export function backlogRecords(state, {channel = 'all', tag = '', query = '', stage = 'all'} = {}) {
  const tokens = editorialSearchWords(query);
  const channelNames = new Map(state.channels.map(item => [item.id, item.name]));
  const matches = filterPosts(state.posts, {channel, tag}).filter(post => {
    if (!tokens.length) return true;
    const text = foldSearchText([post.title, post.text, ...post.tags, ...Object.values(post.variantTexts ?? {}),
      ...post.channels.map(id => channelNames.get(id) ?? id)].join(' '));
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
  controls = archiveControls, formatChannel = (_, name) => `<span>${esc(name)}</span>`
} = {}) {
  if (!available) return '<p class="archive-empty" role="status">Die Inhaltsübersicht konnte nicht geladen werden.</p>';
  const {posts, counts} = backlogRecords(state, {channel, tag, query, stage});
  const words = editorialSearchWords(query);
  const day = new Intl.DateTimeFormat('de-DE', {
    timeZone: state.settings.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
  const channelNames = new Map(state.channels.map(item => [item.id, item.name]));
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
    const preview = !explicitTitle || firstLine.trim() === title ? text.slice(firstLine.length).trim() : text;
    const channelLabels = post.channels.map(id => channelNames.get(id) ?? id);
    const match = words.length ? editorialMatchContext(words, [title, ...post.tags, ...channelLabels], [
      {label: 'Beitragstext', text},
      ...Object.entries(post.variantTexts ?? {}).map(([id, text]) => ({label: channelNames.get(id) ?? id, text})),
    ]) : null;
    const archive = post.status === 'archived';
    const open = post.status === 'idea' ? `data-idea-id="${esc(post.id)}"` : `data-post-id="${esc(post.id)}"`;
    const openLabel = post.status === 'draft' ? 'Weiterbearbeiten' : 'Öffnen';
    const media = [...post.mediaItems, ...Object.values(post.channelMediaItems ?? {}).flat()]
      .find(item => /^[A-Za-z0-9_-]+$/.test(item.id ?? '') && item.url === '/api/planner/media/' + item.id);
    const picture = media?.type.startsWith('image/')
      ? `<img src="${esc(media.url)}" alt="" loading="lazy" decoding="async">`
      : media ? `${actionIcon('video')}<span class="sr-only">Video</span>` : '';
    const canShare = post.channels.length && ['scheduled', 'draft'].includes(post.status);
    return `<li class="backlog-entry">
      ${picture ? `<div class="backlog-preview"${media.type.startsWith('video/')?` data-poster-src="${esc(media.url)}"`:''}>${picture}</div>` : ''}
      <div class="backlog-copy">
        <h2>${archive ? esc(title) : `<button type="button" class="backlog-open" ${open} aria-label="${esc(openLabel + ': ' + title)}">${esc(title)}</button>`}</h2>
        ${match ? `<p class="editorial-match"><strong>${esc(match.label)}</strong> · ${esc(match.text)}</p>` : preview ? `<p>${esc(preview)}</p>` : ''}
        <div class="backlog-context">
          <span class="backlog-state backlog-state-${status.kind}">${esc(status.label)}</span>
          ${timing ? `<time datetime="${esc(timing.instant)}">${esc(day.format(new Date(timing.instant)))}</time>` : ''}
          ${post.channels.length ? `<span class="backlog-channels">${post.channels.map(id => formatChannel(id, channelNames.get(id) ?? id)).join('')}</span>` : post.status === 'draft' ? '<span>Ohne Kanal</span>' : ''}
          ${post.tags.length ? `<ul class="backlog-tags" role="list" aria-label="Labels">${post.tags.map(tag => `<li>${esc(tag)}</li>`).join('')}</ul>` : ''}
        </div>
        ${archive ? `<div class="backlog-actions backlog-archive-action"><button type="button" class="button subtle" ${controls.copy} data-archive-id="${esc(post.id)}" aria-label="${esc('Als Entwurf übernehmen: ' + title)}">${actionIcon('copy')}Als Entwurf übernehmen</button></div>` : ''}
        ${canShare ? `<details class="backlog-actions backlog-disclosure">
          <summary class="icon-button" aria-label="${esc('Weitere Aktionen: ' + title)}" title="Weitere Aktionen">${actionIcon('more')}</summary>
          <div class="backlog-action-menu">
            ${post.status === 'draft' ? `<button type="button" class="button subtle" data-backlog-plan="${esc(post.id)}">${actionIcon('calendar')}Termin wählen</button>` : ''}
            <button type="button" class="button subtle" data-backlog-handoff="${esc(post.id)}">${actionIcon('send')}Übergabe öffnen</button>
          </div>
        </details>` : ''}
      </div>
    </li>`;
  };
  const hasFilters = !!(query.trim() || channel !== 'all' || tag);
  const emptyAction = hasFilters ? ['clear-filters', 'Filter zurücksetzen', 'refresh']
    : stage === 'draft' ? ['new-draft', 'Entwurf erstellen', 'plus']
    : stage === 'scheduled' ? ['new-post', 'Beitrag erstellen', 'plus']
    : stage === 'archived' ? null : ['new-idea', 'Idee festhalten', 'plus'];
  return `<div class="backlog-toolbar"${state.posts.length || stage !== 'all' || hasFilters ? '' : ' hidden'}>
    <select id="backlog-status" aria-label="Inhaltsstatus">
      ${Object.entries(backlogStages).map(([key,title]) =>
        `<option value="${key}"${stage===key?' selected':''}>${title} · ${counts[key]}</option>`).join('')}
    </select>
    <div class="backlog-stages" role="group" aria-label="Inhaltsstatus">
      ${Object.entries(backlogStages).map(([key, title]) => `<button type="button" class="button" data-backlog-stage="${key}" aria-pressed="${key === stage}">${title}${counts[key] ? `<span>${counts[key]}</span>` : ''}</button>`).join('')}
    </div>
    <div class="backlog-layout" role="group" aria-label="Darstellung"${posts.length ? '' : ' hidden'}>
      <button type="button" class="button" data-backlog-layout="list" aria-pressed="${layout === 'list'}">${actionIcon('list')}Liste</button>
      <button type="button" class="button" data-backlog-layout="grid" aria-pressed="${layout === 'grid'}">${actionIcon('grid')}Karten</button>
    </div>
  </div>
  ${posts.length ? `<ul class="backlog-items backlog-${layout === 'grid' ? 'grid' : 'list'}" role="list">${posts.map(entry).join('')}</ul>` :
    `<div class="editorial-empty editorial-empty--backlog${hasFilters ? ' editorial-empty-filtered' : ''}">
      <h2>${hasFilters ? 'Keine passenden Inhalte' : emptyStages[stage] ?? emptyStages.all}</h2>
      ${emptyAction ? `<button type="button" class="button ${hasFilters ? 'subtle' : 'primary'}" data-action="${emptyAction[0]}">${actionIcon(emptyAction[2])}${emptyAction[1]}</button>` : ''}
    </div>`}`;
}
