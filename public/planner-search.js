import {displayTitle} from './model.js';

export const plannerViews = Object.freeze({
  home: 'Übersicht',
  calendar: 'Kalender',
  list: 'Beitragsliste',
  queue: 'Queue',
  backlog: 'Inhaltsübersicht',
  ideas: 'Ideen',
  drafts: 'Entwürfe',
  media: 'Medienbibliothek',
  archive: 'Archiv',
  insights: 'Planungsstatistik',
  connections: 'Verbindungen'
});

const viewKeywords = {
  calendar: 'Planung Termine Tag Woche Monat',
  queue: 'Warteschlange Planung Termine',
  backlog: 'Backlog Redaktion Beiträge Inhalte',
  ideas: 'Backlog Notizen Inhalte',
  drafts: 'Backlog Inhalte Status',
  media: 'Backlog Bilder Fotos Inhalte',
  insights: 'Bericht Analytics Auswertung'
};

const commands = [
  {kind: 'new-post', title: 'Beitrag erstellen', keywords: 'neu schreiben planen post'},
  {kind: 'new-idea', title: 'Idee festhalten', keywords: 'neu notiz'}
];

function fold(value) {
  return String(value ?? '').toLocaleLowerCase('de-DE').normalize('NFD').replace(/\p{M}/gu, '');
}

export function searchPlanner(state, query, {available = true} = {}) {
  const tokens = fold(query).trim().split(/\s+/).filter(Boolean);
  const matches = text => {
    const haystack = fold(text);
    return tokens.every(token => haystack.includes(token));
  };
  const views = Object.entries(plannerViews).map(([view, title]) => ({
    kind: 'view', view, title, detail: 'Ansicht', keywords: viewKeywords[view] || ''
  }));
  const actions = (available ? commands : []).concat(views).filter(item => matches(item.title + ' ' + item.keywords));
  if (!tokens.length) return actions;
  const posts = [];
  if (available) {
    for (const post of state.posts ?? []) {
      if (!['idea', 'draft', 'scheduled'].includes(post.status)) continue;
      const title = post.title?.trim() || displayTitle(post);
      const channels = post.channels.map(id => state.channels.find(channel => channel.id === id)?.name || id).join(' · ');
      if (!matches([title, post.text, ...Object.values(post.variantTexts ?? {}), ...post.tags, channels].join(' '))) continue;
      const stage = {idea: 'Idee', draft: 'Entwurf', scheduled: 'Eingeplant'}[post.status];
      posts.push({kind: post.status === 'idea' ? 'idea' : 'post', id: post.id, title, detail: channels ? stage + ' · ' + channels : stage});
      if (posts.length === 8) break;
    }
  }
  return [
    ...actions.slice(0, 6), ...posts,
    ...['backlog', 'queue', 'media'].map(view => ({
      kind: 'filter', view, query: query.trim(), title: '„' + query.trim() + '“ suchen', detail: plannerViews[view]
    }))
  ];
}

export function createPlannerSearch({dialog, launcher, getState, isAvailable, onChoose}) {
  const input = dialog.querySelector('input');
  const menu = dialog.querySelector('[role="listbox"]');
  const status = dialog.querySelector('[role="status"]');
  const closeButton = dialog.querySelector('[data-search-close]');
  let results = [], active = 0, returnFocus = null;

  function setActive(next, scroll = false) {
    if (!results.length) return;
    active = (next + results.length) % results.length;
    for (const [index, option] of Array.from(menu.children).entries()) {
      option.setAttribute('aria-selected', String(index === active));
    }
    const option = menu.children[active];
    input.setAttribute('aria-activedescendant', option.id);
    if (scroll) option.scrollIntoView({block: 'nearest'});
  }

  function render() {
    results = searchPlanner(getState(), input.value, {available: isAvailable()});
    const options = results.map((item, index) => {
      const row = document.createElement('li');
      const title = document.createElement('span');
      const detail = document.createElement('small');
      row.id = 'planner-search-result-' + index;
      row.setAttribute('role', 'option');
      row.dataset.resultIndex = String(index);
      title.textContent = item.title;
      detail.textContent = item.detail ?? 'Aktion';
      row.append(title, detail);
      return row;
    });
    input.removeAttribute('aria-activedescendant');
    menu.replaceChildren(...options);
    menu.scrollTop = 0;
    setActive(0);
    status.textContent = results.length ? results.length + ' Vorschläge' : 'Keine Treffer';
  }

  function open() {
    if (dialog.open || document.querySelector('dialog[open]')) return false;
    returnFocus = document.activeElement;
    input.value = '';
    dialog.showModal();
    render();
    input.focus();
    return true;
  }

  function choose(index) {
    const item = results[index];
    if (!item) return;
    returnFocus = null;
    dialog.close();
    onChoose(item);
  }

  launcher.addEventListener('click', open);
  closeButton.addEventListener('click', () => dialog.close());
  input.addEventListener('input', render);
  input.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(active + (event.key === 'ArrowDown' ? 1 : -1), true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(active);
    }
  });
  menu.addEventListener('click', event => {
    const option = event.target.closest('[data-result-index]');
    if (option && menu.contains(option)) choose(Number(option.dataset.resultIndex));
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (returnFocus?.isConnected) returnFocus.focus();
    returnFocus = null;
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k' && open()) {
      event.preventDefault();
    }
  });
}
