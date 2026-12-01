import {calendarTime} from './calendar-model.js';
import {CHANNELS,displayTitle} from './model.js';
import {effectiveText} from './variants.js';
import {boundedMastodonRequest as boundedRequest} from './mastodon-request.js';
import {manualPublicationURL} from './manual-publication.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';

export const JOURNAL_FILTERS = Object.freeze({all:'Alle',waiting:'Zur Übergabe',processing:'In Verarbeitung',published:'Veröffentlicht',attention:'Zu prüfen'});
const metaStates = ['processing','published','rejected','unconfirmed'];
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const receiptPattern = /^[a-f0-9]{64}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const variantKey = (postId,channelId) => `${postId}/${channelId}`;
const isId = value => typeof value === 'string' && idPattern.test(value);
const isInstant = value => typeof value === 'string' && datePattern.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const metaPath = '/api/providers/meta/publishing/';

export function readMetaHistory(input) {
  if (!Array.isArray(input?.receipts) || input.receipts.length > 200 || typeof input.hasMore !== 'boolean') throw Error('Ungültiger Meta-Verlauf.');
  const ids = new Set();
  const receipts = input.receipts.map(row => {
    if (!row || typeof row.id !== 'string' || !receiptPattern.test(row.id) || ids.has(row.id) ||
      !['facebook','instagram'].includes(row.provider) || !metaStates.includes(row.state) ||
      (row.recordedAt !== null && !isInstant(row.recordedAt)) || typeof row.targetLabel !== 'string' ||
      !row.targetLabel.trim() || row.targetLabel.length > 255) throw Error('Ungültiger Meta-Beleg.');
    const {id,provider,state,postId,variantId,channelId,recordedAt,remoteId,targetLabel,sourceMatches} = row;
    if (postId === null ? variantId !== null || channelId !== null || sourceMatches !== null :
      !isId(postId) || !isId(variantId) || !isId(channelId) || typeof sourceMatches !== 'boolean') throw Error('Ungültiger Bezug zum Planer.');
    if (state === 'published' ? typeof remoteId !== 'string' || !(provider === 'facebook' ? /^\d{1,40}_\d{1,40}$/ : /^\d{1,40}$/).test(remoteId) :
      remoteId !== null) throw Error('Ungültige Meta-Beitrags-ID.');
    ids.add(id);
    return {id,provider,state,postId,variantId,channelId,recordedAt,remoteId,targetLabel,sourceMatches};
  });
  return {receipts,hasMore:input.hasMore};
}

export async function loadMetaHistory() {
  const {response,value} = await boundedRequest(metaPath + 'history',{
    credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Planner-Request':'1'}
  });
  if (!response.ok) throw Error('Der Meta-Verlauf konnte nicht geladen werden.');
  return readMetaHistory(value);
}

export function journalRows(state,{manual = [],meta = [],dueAvailable = true,channel = 'all',tag = '',query = '',now = Date.now()} = {}) {
  const posts = new Map(state.posts.map(post => [post.id,post]));
  const channels = new Map(state.channels.map(item => [item.id,item]));
  const rows = [];
  const tracked = new Set();
  for (const receipt of manual) {
    tracked.add(variantKey(receipt.postId,receipt.channelId));
    rows.push({...receipt,source:'manual',state:'published',recordedAt:receipt.confirmedAt});
  }
  for (const receipt of meta) {
    if (receipt.postId) tracked.add(variantKey(receipt.postId,receipt.channelId));
    rows.push({...receipt,source:'meta'});
  }
  if (dueAvailable) {
    for (const post of state.posts) {
      if (post.status !== 'scheduled' || post.scheduleBinding && inspectScheduleBinding(post,state.channels).state === 'needs_review') continue;
      const timing = calendarTime(post,state.settings.timezone);
      if (!timing || Date.parse(timing.instant) > now) continue;
      for (const channelId of post.channels) {
        if (!tracked.has(variantKey(post.id,channelId))) rows.push({
          postId:post.id,channelId,source:'planner',state:'waiting',recordedAt:timing.instant
        });
      }
    }
  }
  const terms = query.trim().toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean);
  const visible = rows.map(row => {
    const post = posts.get(row.postId);
    const channelId = row.channelId ?? row.provider;
    const name = channels.get(channelId)?.name ?? CHANNELS.find(item => item.id === channelId)?.name ?? channelId;
    const fallbackTitle = row.postId ? 'Entfernter Planungsbeitrag' : row.targetLabel;
    const title = post ? post.title?.trim() || displayTitle(post) : fallbackTitle;
    return {...row,post,channelId,channelName:name,title};
  }).filter(row => {
    if (channel !== 'all' && channel !== row.channelId || tag && !row.post?.tags.includes(tag)) return false;
    const haystack = [row.title,row.channelName,row.targetLabel,row.remoteId,...(row.post?.tags ?? []),row.post && effectiveText(row.post,row.channelId)]
      .join(' ').toLocaleLowerCase('de-DE');
    return terms.every(term => haystack.includes(term));
  }).sort((a,b) => (b.recordedAt ?? '').localeCompare(a.recordedAt ?? '') || a.title.localeCompare(b.title,'de-DE'));
  const matches = (filter,row) => filter === 'all' || (filter === 'attention' ? ['rejected','unconfirmed'].includes(row.state) : row.state === filter);
  const counts = Object.fromEntries(Object.keys(JOURNAL_FILTERS).map(key => [key,visible.filter(row => matches(key,row)).length]));
  return {visible,counts,matches};
}

export function renderQueueModes(mode) {
  return `<div class="queue-modes" role="group" aria-label="Queue-Ansicht">
    <button type="button" data-queue-mode="plan" aria-pressed="${mode === 'plan'}">Planung</button>
    <button type="button" data-queue-mode="journal" aria-pressed="${mode === 'journal'}">Versandverlauf</button>
  </div>`;
}

const statusLabels = {waiting:'Übergabe offen',processing:'In Verarbeitung',published:'Veröffentlicht',unconfirmed:'Ausgang offen',rejected:'Versand abgelehnt'};
const notes = {processing:'Meta verarbeitet den Beitrag.',unconfirmed:'Plattform prüfen, bevor du den Beitrag erneut sendest.',rejected:'Verbindung und Beitrag prüfen.'};

export function renderPublicationJournal(state,{filter = 'all',phase = 'idle',manual = [],meta = [],errors = [],historyPartial = false,...options} = {}) {
  const dueAvailable = phase === 'ready' && !errors.length && !historyPartial;
  const {visible,counts,matches} = journalRows(state,{...options,manual,meta,dueAvailable});
  const rows = visible.filter(row => matches(filter,row));
  const format = new Intl.DateTimeFormat('de-DE',{timeZone:state.settings.timezone,dateStyle:'medium',timeStyle:'short'});
  const rowMarkup = row => {
    const handoff = row.source === 'planner' || row.source === 'manual' && ['draft','scheduled'].includes(row.post?.status) && row.post?.channels.includes(row.channelId);
    let original = null;
    if (row.source === 'manual' && row.url) {
      try { original = manualPublicationURL(row.url); } catch { /* The raw value is never rendered. */ }
    }
    const previous = row.sourceMatches === false;
    const annotation = row.source === 'manual' ? 'Manuell bestätigt' : row.source === 'meta' ? 'Meta' : 'Plantermin';
    const label = row.state === 'published' && previous ? 'Frühere Fassung veröffentlicht' : statusLabels[row.state];
    return `<li class="journal-row">
      <div class="journal-copy"><h3>${esc(row.title)}</h3><div class="journal-details"><span>${esc(row.channelName)}</span>
        <span>${esc(annotation)}</span>${isInstant(row.recordedAt) ? `<time datetime="${esc(row.recordedAt)}">${esc(format.format(Date.parse(row.recordedAt)))}</time>` : ''}</div>
        ${notes[row.state] ? `<p>${notes[row.state]}</p>` : ''}${previous && row.state !== 'published' ? '<p>Bezieht sich auf eine frühere Fassung.</p>' : ''}
      </div>
      <span class="journal-state journal-state-${row.state}">${esc(label)}</span>
      <div class="journal-actions">
        ${handoff ? `<button type="button" class="button subtle" data-journal-handoff="${esc(row.postId)}" data-journal-channel="${esc(row.channelId)}">${row.source === 'planner' ? 'Übergabe öffnen' : 'Bestätigung ansehen'}</button>` : ''}
        ${row.source === 'meta' ? `<a class="button subtle" href="/meta.html#receipt=${esc(row.id)}">Meta-Beleg öffnen</a>` : ''}
        ${original ? `<a class="button subtle" href="${esc(original)}" target="_blank" rel="noopener noreferrer">Original öffnen</a>` : ''}
      </div>
    </li>`;
  };
  const loading = phase === 'loading' || phase === 'idle';
  return `<section class="publication-journal" aria-labelledby="journal-title" aria-busy="${loading}">
    <header class="journal-header"><div><h2 id="journal-title">Versandverlauf</h2><p>Fällige Übergaben und gespeicherte Ergebnisse pro Kanal.</p></div>
      <button type="button" class="button subtle" data-journal-refresh ${loading ? 'disabled' : ''}>Aktualisieren</button>
    </header>
    <div class="journal-filters" role="group" aria-label="Versandstatus">
      ${Object.entries(JOURNAL_FILTERS).map(([key,label]) => `<button type="button" data-journal-filter="${key}" aria-pressed="${key === filter}">${label}${loading || key === 'waiting' && !dueAvailable ? '' : ` <span>${counts[key]}</span>`}</button>`).join('')}
    </div>
    <div class="journal-feedback" role="status">${loading ? '<p>Versandverlauf wird geladen …</p>' : errors.map(source => `<p>${esc(source)} konnte nicht geladen werden. Aktualisiere den Verlauf.</p>`).join('')}${historyPartial ? '<p>Die letzten 200 Meta-Versuche werden angezeigt. Fällige Übergaben bleiben bei diesem Ausschnitt ausgeblendet.</p>' : ''}</div>
    ${rows.length ? `<ul class="journal-list">${rows.map(rowMarkup).join('')}</ul>` : !loading && !errors.length && (filter !== 'waiting' || dueAvailable) ? '<p class="journal-empty">Keine passenden Übergaben oder Versandbelege.</p>' : ''}
  </section>`;
}
