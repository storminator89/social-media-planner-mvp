import {escapeText as escape} from './html.js';
import {addDays, dateKey, displayTitle, zonedNow, normalizeMediaItems} from './model.js';
import {calendarSlots} from './calendar-appointments.js';
import {calendarPosts, periodSummary} from './calendar-model.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';
import {withCivilTimeCache} from './workflows/workflows.mjs';
import {savedImageCatalog} from './saved-images.js';
import {actionIcon, channelIconName} from './takt-icons.js';
import {editorialMatchContext, editorialSearchWords, foldSearchText} from './editorial-search-context.js';


export function editorialMedia(state, {available = true} = {}) {
  const images = savedImageCatalog(state, {available});
  if (!available) return [];
  for(const media of state.galleryImages??[]){
    if(!media.alt&&media.url==='/api/planner/media/'+media.id&&media.type==='image/png')
      images.items.push({id:media.id,media,usageCount:0,sourceTitles:[]});
  }
  const videos = new Map();
  for (const post of state.posts) {
    const attached = [...(post.mediaItems ?? []), ...Object.values(post.channelMediaItems ?? {}).flat()];
    for (const source of attached) {
      if(!source || !['video/mp4','video/webm'].includes(source.type) || Object.hasOwn(source,'dataUrl')) continue;
      let media;
      try{[media]=normalizeMediaItems([source])}catch{continue}
      const title = post.title?.trim() || displayTitle(post);
      const entry = videos.get(media.id);
      if (entry) {
        if(entry.media.type!==media.type||entry.media.alt!==media.alt||entry.media.name!==media.name)
          entry.canPlan=false;
        entry.postIds.add(post.id);
        entry.sourceTitles.add(title);
      } else {
        videos.set(media.id, {id: media.id, kind: 'video', media, canPlan:!!media.alt.trim(), postIds: new Set([post.id]), sourceTitles: new Set([title])});
      }
    }
  }
  for(const entry of state.galleryVideos??[]){
    if(videos.has(entry.id))continue;
    let media;
    try{[media]=normalizeMediaItems([entry]);}catch{continue;}
    if(!media.type.startsWith('video/')||!media.id)continue;
    videos.set(media.id,{id:media.id,kind:'video',media,canPlan:!!media.alt.trim(),postIds:new Set(),sourceTitles:new Set()});
  }
  return [
    ...images.items.map(item => ({...item, kind: 'image', canPlan:true})),
    ...[...videos.values()].map(item => ({...item, usageCount: item.postIds.size, sourceTitles: [...item.sourceTitles]}))
  ].sort((a, b) => Number(!!a.usageCount)-Number(!!b.usageCount) || a.media.name.localeCompare(b.media.name, 'de') || a.id.localeCompare(b.id));
}

// A single previous destination can be suggested. When the same clip was
// used on several networks the user chooses the targets for the new post.
export function videoDraftChannels(state, media) {
  const available = new Set(state.channels.filter(c => c.enabled).map(c => c.id));
  const candidates = new Set();
  for (const post of state.posts) {
    for (const target of post.channels) {
      if (!available.has(target)) continue;
      if (target !== 'youtube' && target !== 'tiktok' && !(target === 'instagram' && media.type === 'video/mp4')) continue;
      const items = post.channelMediaItems ? post.channelMediaItems[target] : post.mediaItems;
      if (items?.some(item => item.id === media.id && item.type === media.type)) candidates.add(target);
    }
  }
  return candidates.size === 1 ? [...candidates] : [];
}

export function renderMediaLibrary(state, {available = true, query = '', kind = 'all'} = {}) {
  if (!available) return '<p class="archive-empty" role="status">Die Medienbibliothek konnte nicht geladen werden.</p>';
  const items = editorialMedia(state);
  const words = editorialSearchWords(query);
  const filtered = items.filter(item => {
    if (kind !== 'all' && kind !== item.kind) return false;
    if (!words.length) return true;
    const searchable = foldSearchText([item.media.name, item.media.alt, ...item.sourceTitles].join(' '));
    return words.every(word => searchable.includes(word));
  });
  const kinds = {
    all: {label: 'Alle', icon: 'folder'},
    image: {label: 'Bilder', icon: 'image'},
    video: {label: 'Videos', icon: 'video'},
  };
  const cards = filtered.map(({id, media, kind, usageCount, sourceTitles, canPlan}) => {
    const generated=media.name.startsWith('Takt-KI-')&&media.type==='image/png';
    const title=generated?(media.alt.trim()||'KI-Bild'):media.name;
    const match = words.length ? editorialMatchContext(words, [media.name], [
      {label: 'Beschreibung', text: media.alt},
      ...sourceTitles.map(text => ({label: 'Beitrag', text})),
    ]) : null;
    return `<article class="library-media-card">
    <button type="button" class="library-media-preview${kind === 'video' ? ' library-media-video' : ''}" ${kind==='video'?`data-poster-src="${escape(media.url)}"`:''} data-library-preview="${escape(id)}" aria-label="${escape(media.name)} ansehen">
      ${kind === 'image' ? `<img src="${escape(media.url)}" alt="" loading="lazy" decoding="async">` : actionIcon('play')}
    </button>
    <div class="library-media-meta">
      <div class="library-media-title">
        <h2 title="${escape(title)}">${escape(title.length>45?title.slice(0,44).toWellFormed()+'…':title)}</h2>
        <small title="${escape(sourceTitles.join(' · '))}">${usageCount ? usageCount+(usageCount===1?' Beitrag':' Beiträge') : 'In der Mediathek'}</small>
      </div>
      ${match ? `<p class="editorial-match"><strong>${escape(match.label)}</strong> · ${escape(match.text)}</p>` : ''}
      ${canPlan ? `<div class="library-media-actions"><button type="button" class="button subtle" aria-label="Beitrag planen mit ${escape(media.name)}" data-library-copy="${escape(id)}">${actionIcon('plus')}Beitrag planen</button>
        ${kind==='image'?`<button type="button" class="icon-button" data-open-designer data-design-image="${escape(id)}" aria-label="Im Designer öffnen, ${escape(media.name)}" title="Im Designer öffnen" aria-haspopup="dialog">${actionIcon('layers')}</button>`:''}</div>` : ''}
    </div>
  </article>`;
  });
  const canReset = Boolean(items.length || words.length || kind !== 'all');
  return `<div class="library-media-toolbar"${canReset ? '' : ' hidden'}>
    <div class="segmented" role="group" aria-label="Medientyp">
      ${Object.entries(kinds).map(([key, item]) => `<button type="button" data-library-kind="${key}" aria-pressed="${kind === key}" class="button${kind === key ? ' selected' : ''}">${actionIcon(item.icon)}${item.label}</button>`).join('')}
    </div>
    <button class="button subtle" type="button" data-open-designer aria-haspopup="dialog">${actionIcon('layers')}Designer</button>
    <button class="button subtle" type="button" data-new-ai-image>${actionIcon('sparkles')}KI-Bild erstellen</button>
    <p role="status"${filtered.length ? '' : ' class="sr-only"'}>${filtered.length} ${filtered.length === 1 ? 'Datei' : 'Dateien'}</p>
  </div>${cards.length ? `<div class="library-media-grid">${cards.join('')}</div>` :
    `<div class="editorial-empty editorial-empty--media${canReset ? ' editorial-empty-filtered' : ''}">
      <h2>${canReset ? 'Keine passenden Medien' : 'Noch keine gespeicherten Medien'}</h2>
      <button type="button" class="button ${canReset ? 'subtle' : 'primary'}" data-action="${canReset ? 'library-reset' : 'new-post'}">${actionIcon(canReset ? 'refresh' : 'plus')}${canReset ? 'Filter zurücksetzen' : 'Beitrag erstellen'}</button>
      ${canReset?'':'<button class="button subtle" type="button" data-open-designer aria-haspopup="dialog">'+actionIcon('layers')+'Designer</button><button class="button subtle" type="button" data-new-ai-image>'+actionIcon('sparkles')+'KI-Bild erstellen</button>'}
    </div>`}`;
}

export const insightPeriods = [7, 30, 90];

function postingTimeCoverage(state, scheduled, period, now) {
  const rows = new Map(state.channels.map(channel => {
    const schedule = channel.postingSchedule;
    const status = !channel.enabled ? 'disabled' : schedule?.paused ? 'paused' : !schedule?.slots?.length ? 'empty' : 'active';
    return [channel.id, {name: channel.name, status, offered: 0, covered: 0, free: 0, blocked: 0, next: []}];
  }));
  const slotKey = (channel, instant) => `${channel}:${Date.parse(instant)}`;
  const planned = new Set(scheduled.flatMap(post => post.calendarTime
    ? post.channels.map(channel => slotKey(channel, post.calendarTime.instant))
    : []));

  // Both projections use the same gap rules, DST policy and display date as the calendar.
  const options = {now};
  const [offered, free] = withCivilTimeCache(() => {
    const offered = calendarSlots({...state, posts: []}, period, options);
    return [offered, planned.size ? calendarSlots(state, period, options) : offered];
  });
  const available = new Set(free.map(({target, candidate}) => slotKey(target.id, candidate.instant)));
  for (const {target, candidate} of offered) {
    const row = rows.get(target.id);
    const key = slotKey(target.id, candidate.instant);
    row.offered++;
    if (planned.has(key)) {
      row.covered++;
    } else if (available.has(key)) {
      row.free++;
      if (row.next.length < 3) row.next.push({instant: candidate.instant, day: candidate.local.slice(0, 10)});
    } else {
      row.blocked++;
    }
  }
  return [...rows.values()];
}

export function planningInsights(state, days, now = new Date()) {
  const zone = state.settings.timezone;
  const today = zonedNow(zone, now);
  const lastDay = addDays(today, days - 1);
  const start = dateKey(today), end = dateKey(lastDay);
  const scheduled = calendarPosts(state.posts.filter(post => post.status === 'scheduled'), zone);
  const rows = scheduled.filter(post => {
    const day = post.calendarTime?.local.slice(0, 10);
    return day >= start && day <= end && Date.parse(post.calendarTime.instant) > now.getTime();
  });
  const summary = periodSummary(rows, start, end);
  const review = rows.filter(post => inspectScheduleBinding(post,state.channels).state === 'needs_review').length;
  const dailyCounts = new Map();
  for (const post of rows) {
    const key = post.calendarTime.local.slice(0, 10);
    dailyCounts.set(key, (dailyCounts.get(key) || 0) + 1);
  }
  const timeline = Array.from({length: days}, (_, offset) => {
    const date = addDays(today, offset), day = dateKey(date);
    return {day, date, count: dailyCounts.get(day) || 0};
  });
  return {
    ...summary, review, zone,
    drafts: state.posts.filter(post => post.status === 'draft').length,
    coverage: postingTimeCoverage(state, scheduled, {start: today, end: lastDay}, now),
    channels: state.channels.map(channel => ({
      name: channel.name, count: rows.filter(post => post.channels.includes(channel.id)).length
    })),
    timeline,
    busiest: timeline.filter(row => row.count).sort((a, b) => b.count - a.count || a.day.localeCompare(b.day)).slice(0, 5)
  };
}

function renderPostingTimeCoverage({coverage, zone}, channels) {
  const configured = coverage.filter(row => row.status !== 'empty');
  const unconfigured = channels.filter((_, index) => coverage[index].status === 'empty');
  const formatTime = new Intl.DateTimeFormat('de-DE', {
    timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
  const statusLabels = {
    disabled: 'Kanal deaktiviert',
    paused: 'Posting-Zeiten pausiert',
    active: 'Keine zukünftigen Posting-Zeiten im Zeitraum'
  };
  return `<details class="insights-coverage" ${coverage.some(row => row.offered) ? 'open' : ''}>
    <summary><span>Belegung der Posting-Zeiten</span>${actionIcon('chevron-down')}</summary>
    ${configured.length ? `<ul class="insights-coverage-channels" role="list">
      ${configured.map(row => `<li>
        <h3>${escape(row.name)}</h3>
        ${row.offered ? `<dl>
          <div><dt>Zeiten</dt><dd>${row.offered}</dd></div>
          <div><dt>Belegt</dt><dd>${row.covered}</dd></div>
          <div><dt>Frei</dt><dd>${row.free}</dd></div>
          <div><dt title="Durch den Mindestabstand blockiert">Blockiert</dt><dd>${row.blocked}</dd></div>
        </dl>
        ${row.next.length ? `<ul class="insights-days" role="list" aria-label="Nächste freie Zeiten">
            ${row.next.map(slot => {
              const label = escape(formatTime.format(new Date(slot.instant)));
              return `<li><button type="button" class="button subtle" data-insight-day="${slot.day}" aria-label="${label} für ${escape(row.name)} im Kalender öffnen">${actionIcon('calendar')}<time datetime="${slot.instant}">${label}</time></button></li>`;
            }).join('')}
          </ul>` : ''}` : `<p>${statusLabels[row.status]}</p>`}
      </li>`).join('')}
    </ul>` : ''}
    ${unconfigured.length ? `<div class="insights-times-setup">
      <p>${configured.length ? 'Ohne Wochenzeiten: ' + unconfigured.map(channel => escape(channel.name)).join(', ') : 'Noch keine Wochenzeiten'}</p>
      <button type="button" class="button subtle" data-action="review-posting-times" data-review-channel="${escape(unconfigured[0].id)}">${actionIcon('clock')}Posting-Zeiten einrichten</button>
    </div>` : ''}
    ${coverage.length ? '' : '<p>Keine Kanäle eingerichtet.</p>'}
  </details>`;
}

function renderTimeline({timeline, busiest}) {
  const format = new Intl.DateTimeFormat('de-DE',{weekday:'short',day:'numeric',month:'short'});
  const peak = busiest[0]?.count || 1;
  const caption = item => format.format(item.date) + ' · ' +
    (item.count ? item.count + (item.count === 1 ? ' Termin' : ' Termine') : 'Keine Termine');
  return `<section class="plan-timeline" aria-labelledby="timeline-title">
    <header>
      <h2 id="timeline-title">Termine pro Tag</h2>
      <span data-day-caption>${escape(caption(timeline[0]))}</span>
      <div class="timeline-pager" hidden>
        <button type="button" data-pan="-1" aria-label="Frühere Tage">${actionIcon('chevron-left')}</button>
        <button type="button" data-pan="1" aria-label="Spätere Tage">${actionIcon('chevron-right')}</button>
      </div>
    </header>
    <div class="daily-counts" role="group" aria-labelledby="timeline-title">
      ${timeline.map((item, index) => {
        const label = escape(caption(item));
        const short = timeline.length === 7 ? format.format(item.date) : item.date.getDate()+'.';
        return `<button type="button" data-insight-day="${item.day}" data-caption="${label}"
          aria-label="${label}, im Kalender öffnen" tabindex="${index ? -1 : 0}"
          class="${item.count ? 'has-plan' : 'free-day'}${[0,6].includes(item.date.getDay())?' rest-day':''}"
          data-level="${100 * item.count / peak}">
          <span class="day-total">${item.count||''}</span><span class="day-bar"></span>
          <span class="day-tick">${escape(short)}</span>
        </button>`;
      }).join('')}
    </div>
  </section>`;
}

export function renderPlanningInsights(state, {days = 30, available = true, now = new Date()} = {}) {
  if (!available) return '<p class="archive-empty" role="status">Die Planungsstatistik konnte nicht geladen werden.</p>';
  const model = planningInsights(state, days, now);
  const analysisContext = [
    `Planungszahlen für die nächsten ${days} Tage (${model.zone})`,
    `Geplante Termine: ${model.count}. Tage mit Terminen: ${model.days}. Zur Prüfung: ${model.review}. Entwürfe gesamt: ${model.drafts}.`,
    ...model.channels.map(item => `${item.name}: ${item.count}`)
  ].join('\n').slice(0, 2000).toWellFormed();
  const rankedChannels = model.channels
    .map((channel, index) => ({...channel, id: state.channels[index].id}))
    .filter(channel => channel.count > 0)
    .sort((a, b) => b.count - a.count);
  const headline = (icon, label, value, total = null) => `<div><dt>${actionIcon(icon)}${label}</dt><dd>${value}${total === null ? '' : `<small> / ${total}</small>`}</dd></div>`;
  const formatDay = new Intl.DateTimeFormat('de-DE', {weekday: 'short', day: 'numeric', month: 'short'});
  return `<div class="planning-insights">
    <div class="insights-toolbar">
      <div class="insights-period"><label class="sr-only" for="insights-period">Zeitraum</label>
        <select id="insights-period">${insightPeriods.map(period => `<option value="${period}" ${period === days ? 'selected' : ''}>Nächste ${period} Tage</option>`).join('')}</select>
        <span>${escape(model.zone)}</span>
      </div>
      <div class="insights-tools">
        <a href="/performance.html" class="button subtle">${actionIcon('chart')}Beitragsleistung</a>
        <a href="/comments.html" class="button subtle">${actionIcon('inbox')}Kommentare</a>
        <a href="/studio.html#analysis" class="button subtle" data-studio-analysis="${escape(analysisContext)}">${actionIcon('sparkles')}KI-Analyse</a>
      </div>
    </div>
    <dl class="insights-summary">
      ${headline('calendar', 'Geplant', model.count)}
      ${headline('clock', 'Belegte Tage', model.days, days)}
      ${headline('alert', 'Zur Prüfung', model.review)}
      ${headline('file', 'Entwürfe gesamt', model.drafts)}
    </dl>
    ${model.count ? renderTimeline(model) : ''}
    ${model.count ? `<div class="insights-columns">
      <section><h2>Kanäle</h2><ul class="insights-channels" role="list">${rankedChannels.map(item => `<li>
        <span>${actionIcon(channelIconName(item.id))}${escape(item.name)}</span>
        <meter min="0" max="${Math.max(1, model.count)}" value="${item.count}" aria-label="${escape(item.name)}, ${item.count} ${item.count===1 ? 'Termin' : 'Termine'}"></meter><strong>${item.count}</strong>
      </li>`).join('')}</ul>${rankedChannels.length ? '' : '<p class="archive-empty">Kein Kanal gewählt.</p>'}</section>
      <section><h2>Meiste Termine</h2>
        ${model.busiest.length ? `<ul class="insights-days" role="list">${model.busiest.map(day => {
          const label = escape(formatDay.format(day.date));
          const count = `${day.count} ${day.count === 1 ? 'Termin' : 'Termine'}`;
          return `<li><button type="button" class="button subtle" data-insight-day="${day.day}" aria-label="${label} im Kalender öffnen, ${count}">
            ${actionIcon('calendar')}<span>${label}</span><strong>${count}</strong>
          </button></li>`;
        }).join('')}</ul>` : '<p class="archive-empty">Keine Termine im Zeitraum.</p>'}
      </section>
    </div>` : `<div class="insights-empty">
      ${actionIcon('calendar')}
      <h2>Keine Termine im Zeitraum</h2>
      <button type="button" class="button primary" data-action="new-post">${actionIcon('plus')}Beitrag erstellen</button>
    </div>`}
    ${renderPostingTimeCoverage(model, state.channels)}
  </div>`;
}
export function stageStudioAnalysis(source) {
  try { sessionStorage.setItem('takt.studio.analysis.v1', source); }
  catch { /* The Studio also accepts pasted figures. */ }
}
