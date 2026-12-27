import {escapeText as esc} from './html.js';
import {facebookPostUrl} from './data-client/planner-targets.mjs';
import {CHANNELS} from './model.js';
import {mastodonOriginal} from './mastodon-receipt.js';
import {manualPublicationURL} from './manual-publication.js';
import {actionIcon, channelIconName} from './takt-icons.js';

import {blueskyURL, isInstant, isSocialOriginal, publicationDestination} from './publication-receipts.js';
import {
  JOURNAL_FILTERS,
  journalPriority,
  journalRows,
  publicationRecordHref,
  statusLabels
} from './publication-records.js';

// Preserve the public journal interface for existing screens.
export {
  readMetaHistory,
  readMetaSchedule,
  readMastodonHistory,
  readSocialHistory,
  readBlueskyHistory,
  readYouTubeHistory,
  socialProviders,
  renewalProviders,
  publicationDestination
} from './publication-receipts.js';
export {
  loadMetaHistory,
  loadMetaSchedule,
  loadMastodonHistory,
  loadSocialHistory,
  loadBlueskyHistory,
  loadYouTubeHistory
} from './publication-history.js';
export {
  JOURNAL_FILTERS,
  publicationVariantKey,
  publicationRecords,
  appointmentDeliveries,
  publicationRecordHref,
  canCheckDue,
  journalRows
} from './publication-records.js';

export function renderQueueModes(mode) {
  return `<div class="queue-modes" role="group" aria-label="Queue-Ansicht">
    <button type="button" data-queue-mode="plan" aria-pressed="${mode === 'plan'}">${actionIcon('calendar')}Planung</button>
    <button type="button" data-queue-mode="journal" aria-pressed="${mode === 'journal'}">${actionIcon('list')}Versandverlauf</button>
  </div>`;
}

const statusIcons = {
  inbox: 'inbox',
  uploaded: 'video',
  waiting: 'send',
  scheduled: 'calendar',
  processing: 'clock',
  published: 'circle-check',
  unconfirmed: 'eye',
  rejected: 'x',
  cancelled: 'x',
  expired: 'clock',
  blocked: 'alert'
};
const emptyLabels = {
  all: 'Keine Versandeinträge.',
  scheduled: 'Keine geplanten Sendungen.',
  waiting: 'Keine offenen Übergaben.',
  processing: 'Keine Beiträge in Verarbeitung.',
  uploaded: 'Keine bestätigten Uploads.',
  published: 'Keine bestätigten Veröffentlichungen.',
  attention: 'Keine Einträge zur Prüfung.'
};
const jobNotes = {
  META_SCHEDULE_SOURCE_CHANGED: 'Beitrag oder Termin geändert.',
  META_CONNECTION_CHANGED: 'Meta-Verbindung geändert oder abgelaufen.',
  META_INSTAGRAM_MEDIA_DISABLED: 'Instagram-Bildabruf deaktiviert.',
  META_MEDIA_UNAVAILABLE: 'Gespeichertes Bild fehlt.',
  META_DUPLICATE: 'Ein Versandeintrag liegt bereits vor.',
  META_ALREADY_MANUALLY_PUBLISHED: 'Für diesen Kanal manuell bestätigt.',
  META_INSTAGRAM_PROCESSING_TIMEOUT: 'Zeitlimit der Bildverarbeitung erreicht.'
};
const jobWarnings = {
  CAPTION_NOT_ATTACHED: 'Bildunterschrift fehlt laut Meta.',
  USER_TAGGING_FAILURE: 'Kontomarkierung fehlgeschlagen.'
};

export function renderPublicationJournal(
  state,
  {
    filter = 'all',
    phase = 'idle',
    manual = [],
    meta = [],
    schedule = null,
    errors = [],
    historyPartial = false,
    historyCoverage = null,
    now = Date.now(),
    modeControls = '',
    ...options
  } = {}
) {
  const loading = phase === 'loading' || phase === 'idle';
  const partial = historyPartial || schedule?.hasMore;
  const dueAvailable = phase === 'ready' && (historyCoverage !== null || (!errors.length && !partial));
  const {visible, counts, matches} = journalRows(state, {
    ...options,
    manual,
    meta,
    schedule,
    dueAvailable,
    historyCoverage,
    now
  });
  const rows = visible.filter(
    row => (!loading || row.state === 'published' || row.state === 'uploaded') && matches(filter, row)
  );
  if (filter === 'all') rows.sort((a, b) => journalPriority(a) - journalPriority(b));
  if (filter === 'scheduled') rows.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const formats = new Map();
  const formatted = (timestamp, timeZone) => {
    if (!formats.has(timeZone))
      formats.set(timeZone, new Intl.DateTimeFormat('de-DE', {timeZone, dateStyle: 'medium', timeStyle: 'short'}));
    return formats.get(timeZone).format(Date.parse(timestamp));
  };
  const rowMarkup = row => {
    const waiting = row.source === 'planner';
    const editable = !loading && ['draft', 'scheduled'].includes(row.post?.status);
    const handoff = waiting || (row.source === 'manual' && editable && row.post.channels.includes(row.channelId));
    let original = null;
    if (['meta', 'schedule'].includes(row.source) && row.provider === 'facebook' && row.state === 'published') {
      original =
        row.warning === 'FACEBOOK_REEL' && /^\d{1,40}$/.test(row.remoteId)
          ? 'https://www.facebook.com/reel/' + row.remoteId + '/'
          : facebookPostUrl(row.remoteId);
    }
    if (row.source === 'manual' && row.url) {
      try {
        original = manualPublicationURL(row.url);
      } catch {
        /* The raw value is never rendered. */
      }
    }
    if (row.source === 'bluesky' && typeof row.remoteUrl === 'string' && blueskyURL.test(row.remoteUrl))
      original = row.remoteUrl;
    if (row.source === 'mastodon') original = mastodonOriginal(row);
    if (row.source === 'social' && isSocialOriginal(row)) original = row.remoteUrl;
    const previous = row.sourceMatches === false;
    const scheduled = row.source === 'schedule' || (row.source === 'social' && row.scheduledAt !== null);
    const timestamp = scheduled ? row.scheduledAt : row.recordedAt;
    const timeZone = scheduled ? row.timezone : state.settings.timezone;
    const label =
      row.state === 'published' && previous ? 'Frühere Fassung veröffentlicht' : statusLabels[row.state];
    const target =
      row.targetLabel && row.targetLabel !== row.title && row.targetLabel !== row.channelName
        ? row.targetLabel
        : null;
    const destination = row.provider === 'tiktok' ? null : publicationDestination(row);
    const detail =
      row.source === 'youtube' && row.state === 'unconfirmed'
        ? 'Prüfe den Upload zuerst in YouTube Studio.'
        : jobNotes[row.reason] ||
          jobWarnings[row.warning] ||
          (row.state === 'unconfirmed'
            ? 'Prüfe den Beitrag auf der Plattform, bevor du erneut sendest.'
            : scheduled && row.state === 'scheduled' && Date.parse(timestamp) <= now
              ? 'Fällig, Ausführung ausstehend.'
              : '');
    const title = editable
      ? `<button type="button" class="queue-post-title" data-post-id="${esc(row.post.id)}" aria-label="${esc(`${row.title} bearbeiten`)}"><span>${esc(row.title)}</span>${actionIcon('edit')}</button>`
      : esc(row.title);
    const receiptHref = publicationRecordHref(row);
    const platform =
      row.provider ?? state.channels.find(channel => channel.id === row.channelId)?.platform ?? row.channelId;
    const channelIcon = CHANNELS.some(channel => channel.id === platform)
      ? actionIcon(channelIconName(platform)) + ' '
      : '';
    const publishedMeta = ['meta', 'schedule'].includes(row.source) && row.state === 'published';
    const receiptLabel = publishedMeta
      ? 'Beitrag ansehen'
      : scheduled
        ? 'Versandtermin'
        : ['tiktok', 'youtube'].includes(row.provider)
          ? 'Upload-Status'
          : row.source === 'social'
            ? 'Versandbeleg'
            : row.source === 'bluesky'
              ? 'Bluesky-Beleg'
              : row.source === 'mastodon'
                ? 'Mastodon-Beleg'
                : 'Meta-Beleg';
    const actions = loading
      ? ''
      : [
          handoff
            ? `<button type="button" class="button ${waiting ? 'primary' : 'quiet'}" data-journal-handoff="${esc(row.postId)}" data-journal-channel="${esc(row.channelId)}">${actionIcon(waiting ? 'send' : 'circle-check')}${waiting ? 'Übergabe öffnen' : 'Bestätigung'}</button>`
            : '',
          receiptHref
            ? `<a class="button subtle" href="${esc(receiptHref)}">${actionIcon(publishedMeta ? 'eye' : scheduled ? 'calendar' : 'file')}${receiptLabel}</a>`
            : '',
          original
            ? `<a class="button subtle" href="${esc(original)}" target="_blank" rel="noopener noreferrer">${actionIcon('link')}Original</a>`
            : ''
        ].join('');
    return `<li class="journal-row">
      <div class="journal-copy">
        <div class="journal-row-head"><h2>${title}</h2><span class="journal-state journal-state-${row.state}">${actionIcon(statusIcons[row.state])}${esc(label)}</span></div>
        <div class="journal-details"><span>${channelIcon}${esc(row.channelName)}</span>${target ? `<span>${esc(target)}</span>` : ''}
          ${destination ? `<span>${esc(destination)}</span>` : ''}
          ${isInstant(timestamp) ? `<time datetime="${esc(timestamp)}">${esc(formatted(timestamp, timeZone))}${scheduled ? ` · ${esc(timeZone)}` : ''}</time>` : ''}
          ${row.source === 'manual' ? '<span>Manuell bestätigt</span>' : ''}${previous && row.state !== 'published' ? '<span>Frühere Fassung</span>' : ''}
        </div>${detail ? `<p>${esc(detail)}</p>` : ''}
      </div>
      ${actions ? `<div class="journal-actions">${actions}</div>` : ''}
    </li>`;
  };
  const timerNote =
    schedule?.cloudMinutes && schedule.runnerReady
      ? schedule.cloudMinutes === 1
        ? 'Cloud-Versand aktiv. Takt prüft jede Minute, welche Beiträge fällig sind.'
        : schedule.cloudMinutes === 60
          ? 'Cloud-Versand aktiv. Takt prüft zur vollen Stunde, welche freigegebenen Beiträge fällig sind.'
          : `Cloud-Versand aktiv. Takt prüft alle ${schedule.cloudMinutes} Minuten, welche freigegebenen Beiträge fällig sind.`
      : schedule?.siteWakeups && !schedule.runnerReady
        ? 'Cloud-Versand für einzeln freigegebene Videotermine.'
        : schedule?.enabled && !schedule.runnerReady
          ? 'Keine aktuelle Rückmeldung vom Meta-Zeitdienst.'
          : schedule && !schedule.enabled && !schedule.nativeFacebook && schedule.jobs.length
            ? 'Zeitgesteuerter Meta-Versand deaktiviert.'
            : '';
  const plural = errors.length > 1 || ['Manuelle Veröffentlichungen', 'YouTube-Uploads'].includes(errors[0]);
  const feedback = loading
    ? [rows.length ? 'Wird aktualisiert …' : 'Wird geladen …']
    : [
        errors.length ? `${errors.join(' · ')} ${plural ? 'konnten' : 'konnte'} nicht geladen werden.` : '',
        partial
          ? historyCoverage
            ? 'Verlauf für einzelne Kanäle gekürzt.'
            : 'Verlauf gekürzt. Fällige Übergaben sind ausgeblendet.'
          : '',
        timerNote
      ].filter(Boolean);
  const countsAvailable = !loading && !partial && !errors.length;
  return `<section class="publication-journal" aria-label="Versandverlauf" aria-busy="${loading}">
    <header class="queue-toolbar journal-controls">
      ${modeControls}
      <div class="queue-toolbar-actions">
        <select class="queue-filter-select" name="journal-filter" id="journal-filter" data-journal-filter="${esc(filter)}" aria-label="Versandstatus">
          ${Object.keys(counts)
            .map(
              key =>
                `<option value="${key}"${key === filter ? ' selected' : ''}>${JOURNAL_FILTERS[key]}${countsAvailable ? ` · ${counts[key]}` : ''}</option>`
            )
            .join('')}
        </select>
        <button type="button" class="icon-button" data-journal-refresh aria-label="Versandverlauf aktualisieren" title="Aktualisieren" aria-disabled="${loading}">${actionIcon('refresh')}</button>
      </div>
    </header>
    <div class="journal-feedback" role="status">${feedback.map(note => `<p>${actionIcon(loading ? 'clock' : 'alert')}${esc(note)}</p>`).join('')}</div>
    ${rows.length ? `<ul class="journal-list" role="list">${rows.map(rowMarkup).join('')}</ul>` : !loading && !errors.length && !partial ? `<div class="journal-empty">${actionIcon('inbox')}<p>${emptyLabels[filter] ?? emptyLabels.all}</p></div>` : ''}
  </section>`;
}
