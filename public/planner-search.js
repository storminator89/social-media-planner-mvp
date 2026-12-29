import {CHANNELS,displayTitle} from './model.js';
import {foldSearchText} from './editorial-search-context.js';
import {editorialMedia} from './editorial-dashboard.js';
import {channelIconName,createActionIcon} from './takt-icons.js';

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

const channelAliases = new Map([
  ['instagram', ['ig']],
  ['facebook', ['fb']],
  ['x', ['twitter']],
  ['tiktok', ['tik tok']],
  ['youtube', ['yt','youtube shorts']]
]);

const accountWords = ['verbinden','anmelden','konto','login','verbindung','konto verbinden','konto offnen','einrichten'];
const composeWords = ['beitrag','beitrag erstellen','planen','post','schreiben','neu','neuer beitrag'];
const providers = new Set(CHANNELS.map(channel=>channel.id));

// Exact phrases only. A passing mention in post text must never select an account.
function channelShortcuts(channel,platform,aliases,phrase,hosted) {
  const names = [normalizedPhrase(channel.name),platform,...aliases];
  const exact = names.includes(phrase);
  const matches = words => names.some(name=>words.some(word=>phrase===name+' '+word || phrase===word+' '+name));
  const actions = [];
  if (channel.enabled !== false && (exact || matches(composeWords))) {
    actions.push({kind:'channel-post',id:channel.id,title:channel.name+' · Beitrag erstellen',detail:'Entwurf'});
  }
  if (hosted && providers.has(platform) && (exact || matches(accountWords) ||
      names.some(name=>phrase==='mit '+name+' verbinden'||phrase==='bei '+name+' anmelden'))) {
    actions.push({kind:'channel-account',id:channel.id,title:channel.name+' · Konto öffnen',detail:'Verbindungen'});
  }
  return actions.map(item=>({item,rank:exact?4:6}));
}

const pages = Object.freeze({
  designer: {href:'/#designer',title:'Designer',keywords:'Grafik gestalten Text Foto Formate Wochenangebote Prospekt Karussell Preis'},
  automation: {href:'/automation.html',title:'MCP & API',keywords:'Automation Integration OpenAPI Beiträge per API Shorts ChatGPT Codex'},
  performance: {href:'/performance.html',title:'Beitragsleistung',keywords:'Statistik Meta Likes Reichweite Analytics'},
  comments: {href:'/comments.html',title:'Kommentare',keywords:'Postfach Antworten Meta'},
  meta: {href:'/meta.html',title:'Facebook & Instagram',keywords:'Meta Konto verbinden Reels veröffentlichen'},
  bluesky: {href:'/bluesky-publish.html',title:'Bluesky veröffentlichen',keywords:'Bluesky Konto verbinden Beitrag senden'},
  status: {href:'/post-groups.html',title:'Kanalstatus',keywords:'Status offene Ziele Übergaben'},
  linkedin: {href:'/social-publish.html?provider=linkedin',title:'LinkedIn veröffentlichen',keywords:'Versand schreiben Beitrag senden'},
  company: {href:'/linkedin.html',title:'LinkedIn-Konten',keywords:'Unternehmensseite Profil Einrichtung verwalten'},
  mastodon: {href:'/mastodon-publish.html',title:'Mastodon veröffentlichen',keywords:'Versand Beitrag senden'},
  instance: {href:'/mastodon.html',title:'Mastodon einrichten',keywords:'Instanz Server Zugang'},
  pinterest: {href:'/pinterest-publish.html',title:'Pinterest veröffentlichen',keywords:'Pin Pinnwand Versand'},
  reddit: {href:'/reddit-publish.html',title:'Reddit veröffentlichen',keywords:'Subreddit Community Versand'},
  threads: {href:'/social-publish.html?provider=threads',title:'Threads veröffentlichen',keywords:'Versand Beitrag senden'},
  tiktok: {href:'/tiktok-upload.html',title:'TikTok-Upload',keywords:'Tik Tok Video Postfach Entwurf hochladen'},
});

const viewIcons = {home:'grid',calendar:'calendar',list:'list',queue:'layers',backlog:'copy',
  ideas:'edit',drafts:'file',media:'image',archive:'archive',insights:'chart',connections:'link'};
const pageIcons = {status:'layers',automation:'settings',performance:'heart',comments:'inbox',
  company:'linkedin',instance:'mastodon'};
const commandIcons = {'new-post':'plus','new-idea':'edit',studio:'sparkles',filter:'filter',post:'file',idea:'edit'};

function resultIcon(item) {
  if(item.kind==='view')return viewIcons[item.view];
  if(item.kind==='page')return pageIcons[item.page]??item.page;
  if(item.kind==='media')return item.detail==='Video'?'video':'image';
  return commandIcons[item.kind]??'file';
}

export const plannerSearchPage = id => Object.hasOwn(pages,id) ? pages[id].href : null;

function normalizedPhrase(value) {
  return foldSearchText(value).trim().replace(/\s+/g, ' ');
}

export function searchPlanner(state, query, {available = true, hosted = false} = {}) {
  const phrase = normalizedPhrase(query);
  const tokens = phrase.split(' ');
  const matchRank = (title, context) => {
    const name = normalizedPhrase(title);
    if (name === phrase) return 5;
    if (name.startsWith(phrase)) return 3;
    if (name.includes(phrase)) return 2;
    if (tokens.every(token => name.includes(token))) return 1;
    const searchable = name + ' ' + foldSearchText(context);
    return tokens.every(token => searchable.includes(token)) ? 0 : -1;
  };
  const views = Object.entries(plannerViews).map(([view, title]) => ({
    kind: 'view', view, title, detail: 'Ansicht', keywords: viewKeywords[view] || ''
  }));
  const studio = {kind: 'studio', title: 'Studio', detail: 'Ansicht', keywords: 'Shorts Video KI Storyboard'};
  const tools = Object.entries(pages).filter(([id]) => hosted || id === 'automation').map(([page, {title,keywords}]) =>
    ({kind:'page',page,title,keywords,detail:'Werkzeug'}));
  const actions = [...(available ? commands : []), studio, ...views, ...tools];
  if (!phrase) return actions;
  const rankedActions = actions.map(item => ({item, rank: matchRank(item.title,item.keywords)}))
    .filter(result => result.rank >= 0);
  const rankedPosts = [], rankedMedia = [], rankedChannels = [], shortcuts = [];
  if (available) {
    const channelNames = new Map(state.channels.map(channel => [channel.id,channel.name]));
    for (const channel of state.channels) {
      const platform = channel.platform ?? channel.id;
      const aliases = channelAliases.get(platform) ?? [];
      const rank = platform===phrase || aliases.includes(phrase) ? 5 : matchRank(channel.name,[platform,...aliases].join(' '));
      if (rank >= 0) rankedChannels.push({item:{kind:'channel',id:channel.id,title:channel.name,detail:'Kanal · Queue'},rank});
      shortcuts.push(...channelShortcuts(channel,platform,aliases,phrase,hosted));
    }
    for (const post of state.posts ?? []) {
      if (!['idea', 'draft', 'scheduled'].includes(post.status)) continue;
      const title = post.title?.trim() || displayTitle(post);
      const channels = post.channels.map(id => channelNames.get(id) || id).join(' · ');
      const rank = matchRank(title,[post.text, ...Object.values(post.variantTexts ?? {}), ...post.tags, channels].join(' '));
      if (rank < 0) continue;
      const stage = {idea: 'Idee', draft: 'Entwurf', scheduled: 'Eingeplant'}[post.status];
      const item = {kind: post.status === 'idea' ? 'idea' : 'post', id: post.id, title, detail: channels ? stage + ' · ' + channels : stage};
      rankedPosts.push({item, rank});
    }
    for (const asset of editorialMedia(state)) {
      const {id,kind,media,sourceTitles} = asset;
      const rank = matchRank(media.name,[media.alt,...sourceTitles].join(' '));
      if (rank >= 0) rankedMedia.push({item:{kind:'media',id,title:media.name,detail:kind==='video'?'Video':'Bild'},rank});
    }
  }
  const byRank = (left,right) => right.rank - left.rank;
  const direct = [...rankedChannels.sort(byRank).slice(0,3), ...shortcuts.slice(0,6),
    ...rankedActions.sort(byRank).slice(0,6), ...rankedPosts.sort(byRank).slice(0,8),
    ...rankedMedia.sort(byRank).slice(0,4)]
    .sort(byRank).map(result => result.item);
  return [
    ...direct,
    ...['backlog', 'queue', 'media'].map(view => ({
      kind:'filter',view,query:query.trim(),title:plannerViews[view] + ' durchsuchen',detail:'Suche'
    }))
  ];
}

export function createPlannerSearch({dialog, launcher, getState, isAvailable, isHosted = () => false, onChoose}) {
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
    const state = getState();
    results = searchPlanner(state, input.value, {available:isAvailable(),hosted:isHosted()});
    const options = results.map((item, index) => {
      const row = document.createElement('li');
      const title = document.createElement('span');
      const detail = document.createElement('small');
      row.id = 'planner-search-result-' + index;
      row.setAttribute('role', 'option');
      row.dataset.resultIndex = String(index);
      title.textContent = item.title;
      if (['channel','channel-post','channel-account'].includes(item.kind)) {
        const channel = state.channels.find(value => value.id === item.id);
        title.className = 'search-channel';
        title.prepend(createActionIcon(channelIconName(channel.platform ?? channel.id)));
      } else {
        title.className = 'search-choice';
        title.prepend(createActionIcon(resultIcon(item)));
      }
      row.append(title);
      if (item.detail) {
        detail.textContent = item.detail;
        row.append(detail);
      }
      return row;
    });
    input.removeAttribute('aria-activedescendant');
    menu.replaceChildren(...options);
    menu.scrollTop = 0;
    setActive(0);
    const direct = results.filter(item => item.kind !== 'filter').length;
    status.textContent = !direct ? 'Keine direkten Treffer' : direct === 1 ? '1 Vorschlag' : direct + ' Vorschläge';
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
