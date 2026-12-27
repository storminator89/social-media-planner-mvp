import {stack, dateLabel, postLabels} from './planner-presentation.js';
import {escapeText as esc} from './html.js';
import {storageSummary, archiveNavigation} from './planner-storage.js';
import {LIMITS as plannerLimits} from './data-client/domain.mjs';
import {actionIcon as icon} from './takt-icons.js';
import {renderDraftGroups} from './draft-groups.js';
import {filterIdeas} from './workflows/ideas.mjs';
import {ideaTitle} from './ideas.js';
import {displayTitle, filterPosts} from './model.js';
import {archiveControls} from './archive-controls.js';

export function renderIdeaLibrary({state, query}, {ideaTag, emptyState, canReuse}, controls = archiveControls) {
  const all = state.posts.filter(p => p.status === 'idea');
  const labels = [...new Set(all.flatMap(p => p.tags))].sort((a, b) => a.localeCompare(b, 'de'));
  const ideas = filterIdeas(all, {query, tag: ideaTag});
  const toolbar = `<label class="idea-label-filter"><span class="sr-only">Ideen nach Label filtern</span><select id="idea-label-filter"><option value="">Alle Labels</option>${labels.map(tag => `<option value="${esc(JSON.stringify(tag))}" ${tag === ideaTag ? 'selected' : ''}>${esc(tag)}</option>`).join('')}</select></label>`;
  if (!ideas.length)
    return (
      toolbar +
      emptyState(
        query || ideaTag !== '' ? 'Keine passenden Ideen' : 'Noch keine Ideen.',
        query || ideaTag !== '' ? 'clear-idea-filters' : 'new-idea',
        query || ideaTag !== '' ? 'Filter zurücksetzen' : 'Erste Idee festhalten'
      )
    );
  const atLimit = state.posts.length >= plannerLimits.posts;
  const copyTitle = atLimit ? 'Aktive Planung voll. Bitte Beiträge archivieren.' : 'Als neuen Entwurf verwenden';
  return (
    toolbar +
    `<div class="ideas-grid">${ideas
      .map(idea => {
        const title = ideaTitle(idea),
          text = idea.text.trim(),
          firstLine = text.split('\n', 1)[0];
        const preview = firstLine.trim() === title ? text.slice(firstLine.length).trim() : text;
        return `<article class="idea-card">
      <button class="idea-card-main" data-idea-id="${esc(idea.id)}" aria-label="Idee bearbeiten: ${esc(title)}">
        <span class="idea-card-meta">${dateLabel(new Date(idea.updatedAt), {day: 'numeric', month: 'short'})}</span>
        <h3>${esc(title)}</h3>${preview ? `<p>${esc(preview)}</p>` : ''}
      </button>
      ${idea.tags.length ? `<div class="idea-labels" aria-label="Labels">${idea.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="idea-card-footer">
        <button class="button subtle" data-prepare-idea="${esc(idea.id)}">${icon('file')}Als Beitrag vorbereiten</button><button type="button" class="button subtle" ${controls.reuse}="${esc(idea.id)}" ${canReuse || !controls.writable ? '' : 'disabled'} title="${copyTitle}" aria-label="Als neuen Entwurf verwenden">${icon('copy')}</button>
        <a class="icon-button" href="./studio.html?idea=${esc(encodeURIComponent(idea.id))}" aria-label="Short aus dieser Idee erstellen" title="Short aus Idee">${icon('sparkles')}</a>
      </div>
    </article>`;
      })
      .join('')}</div>`
  );
}

export function renderDraftLibrary(
  {zone},
  {posts, filtered, series, draftGrouping, actionsExpanded, postCard, emptyState},
  controls = archiveControls
) {
  if (!posts.length) {
    return emptyState(
      filtered ? 'Keine passenden Entwürfe' : 'Noch keine Entwürfe.',
      filtered ? 'clear-filters' : 'new-draft',
      filtered ? 'Filter zurücksetzen' : 'Entwurf erstellen'
    );
  }
  const editedAt = new Intl.DateTimeFormat('de-DE', {
    timeZone: zone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
  const renderDraft = (post, occurrence) => `<article class="draft-tile">
        ${postCard(post, occurrence, editedAt)}
        <button type="button" class="tile-preview" data-watch="${esc(post.id)}" aria-label="Vorschau · ${esc(displayTitle(post))}">${icon('eye')} Vorschau</button>
      </article>`;
  const recent = [...posts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const cards =
    draftGrouping === 'labels'
      ? renderDraftGroups(recent, renderDraft)
      : `<div class="draft-grid">${recent.map(renderDraft).join('')}</div>`;

  const archiveAction = controls.writable
    ? `<button type="button" class="button subtle" data-action="archive-drafts">${icon('archive')}Entwürfe archivieren</button>`
    : '';
  return `<div class="draft-section-head"><span>${posts.length} ${posts.length === 1 ? 'Entwurf' : 'Entwürfe'}</span>${series}<details class="ui-disclosure" data-ui-actions="drafts" ${actionsExpanded ? 'open' : ''}><summary>Mehrere bearbeiten</summary><div class="ui-disclosure-body"><button type="button" class="button subtle" data-action="batch-drafts">${icon('calendar')}Entwürfe einplanen</button><button type="button" class="button subtle" data-action="replace-drafts">${icon('edit')}Text ersetzen</button><button type="button" class="button subtle" data-action="label-drafts">${icon('tag')}Labels bearbeiten</button>${archiveAction}</div></details></div>${cards}`;
}

export function renderArchivePage(
  {state, zone, query, channel, postTag, plannerLoaded},
  {root, store, archiveBrowser, cover, emptyState, renderPostLabelFilter},
  controls = archiveControls
) {
  if (!plannerLoaded) {
    root.innerHTML = '<p class="home-unavailable" role="status">Planung nicht verfügbar.</p>';
    return;
  }

  const formatter = new Intl.DateTimeFormat('de-DE', {
    timeZone: zone,
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const archiveCard = post => {
    const title = post.title?.trim() || displayTitle(post);
    const text = post.text?.trim() || '';
    const firstLine = text.split('\n', 1)[0];
    const body = firstLine.trim() === title ? text.slice(firstLine.length).trim() : text;
    const updated = Number.isFinite(Date.parse(post.updatedAt)) ? formatter.format(new Date(post.updatedAt)) : '';
    return `<article class="post-card archive-card">
        <div class="post-card-head">
          <span class="post-time" title="Zuletzt bearbeitet · ${esc(zone)}">${icon('archive')}${esc(updated)}</span>
          ${stack(post.channels)}
        </div>
        ${cover(post)}
        <strong>${esc(title)}</strong>
        ${body ? `<p class="post-card-text">${esc(body)}</p>` : ''}
        ${postLabels(post)}
        <button type="button" class="button subtle" ${controls.copy} data-archive-id="${esc(post.id)}">${icon('copy')}Als neuen Entwurf übernehmen</button>
      </article>`;
  };
  function list(archived) {
    return archived.length
      ? `<div class="draft-grid">${archived.map(archiveCard).join('')}</div>`
      : query || channel !== 'all' || postTag !== ''
        ? emptyState('Keine passenden Beiträge', 'clear-filters', 'Filter zurücksetzen')
        : emptyState('Archiv leer', null);
  }
  if (Number.isSafeInteger(store.archiveCount)) {
    archiveBrowser.show({
      store,
      state,
      channel,
      query,
      tag: postTag,
      root,
      onPage: page => {
        renderPostLabelFilter();
        root.innerHTML = storageSummary(store.usage, 'archive') + archiveNavigation(page) + list(page.posts);
      },
      onError: error => {
        root.innerHTML =
          '<p role="status" class="archive-empty">' +
          esc(
            error?.code === 'REVISION_CONFLICT'
              ? 'Planung geändert. Bitte neu laden.'
              : 'Archiv konnte nicht geladen werden.'
          ) +
          ' <button type="button" class="button subtle" data-archive-retry>Erneut versuchen</button></p>';
      }
    });
  } else {
    const archived = filterPosts(state.posts, {channel, query, tag: postTag, status: 'archived'}).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    root.innerHTML = list(archived);
  }
}
