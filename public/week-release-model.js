import {addDays, dateKey, startOfWeek, zonedNow} from './model.js';
import {calendarTime} from './calendar-model.js';
import {proposalTime} from './plan-proposals.js';
import {calendarBatch} from './campaign-core.js';
import {effectiveMediaItems} from './workflows/media-items.mjs';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';
import {effectiveText} from './variants.js';
import {createWeekCandidateReader} from './queue-batch-candidates.js';
import {latestDeliveries} from './queue-delivery.js';
import {
  canCheckDue,
  publicationRecordHref,
  publicationRecords,
  publicationVariantKey
} from './publication-records.js';
import {scheduleIssueMessage, scheduleTooSoon} from './schedule-feedback.js';

const automatic = new Set(['facebook', 'instagram', 'linkedin', 'threads', 'pinterest']);
const terminal = {
  rejected: 'Versand abgelehnt.',
  blocked: 'Versand blockiert.',
  expired: 'Versandfrist abgelaufen.'
};

export function releaseWeek(anchor) {
  const first = startOfWeek(anchor);
  const last = addDays(first, 6);
  return {first, last, start: dateKey(first), end: dateKey(last)};
}

// Use civil days in the planner zone, including on 167/169-hour weeks. The
// native appointment (instant and source zone) remains untouched for approval.
export function weekEntries(plan, week, zone) {
  const entries = [];
  for (const post of plan.posts) {
    const time = post.status === 'draft' ? proposalTime(post, zone) : calendarTime(post, zone);
    const day = time?.local.slice(0, 10);
    if (day && day >= week.start && day <= week.end) entries.push({post, time, day});
  }
  return entries.sort(
    (a, b) => a.time.instant.localeCompare(b.time.instant) || a.post.id.localeCompare(b.post.id)
  );
}

export function upcomingWeek(plan, zone, now = new Date()) {
  let next;
  for (const post of plan.posts) {
    const time = post.status === 'draft' ? proposalTime(post, zone) : calendarTime(post, zone);
    if (time && Date.parse(time.instant) > now.getTime() && (!next || time.instant < next.instant)) next = time;
  }
  return releaseWeek(next ? new Date(next.local.slice(0, 10) + 'T12:00') : zonedNow(zone, now));
}

export function entryProviders(entries, channels) {
  const byId = new Map(channels.map(c => [c.id, c.platform ?? c.id]));
  return [...new Set(entries.flatMap(({post}) => post.channels.map(id => byId.get(id))))].filter(Boolean);
}

// Validate all future suggestions using the same collision rules as the
// editorial plan. No write is allowed on opening the review.
export function weekProposals(plan, entries, now = new Date()) {
  const ids = entries
    .filter(({post, time}) => post.status === 'draft' && Date.parse(time.instant) > now.getTime())
    .map(({post}) => post.id);
  if (!ids.length) return null;
  try {
    calendarBatch(plan.posts, plan.channels, ids, now);
    return {ids};
  } catch (error) {
    return {ids: [], message: error?.message || 'Terminvorschläge prüfen.'};
  }
}

function receiptStatus(row, provider, post) {
  if (!row) return;
  const targetLabel = row.targetLabel || row.boardName || '';
  const base = {href: publicationRecordHref(row), targetLabel, action: 'queue'};
  const problem = message => ({...base, state: 'blocked', message});
  if (row.provider && row.provider !== provider) return problem('Kanalzuordnung im Verlauf prüfen.');
  if (row.state === 'published') {
    if (row.sourceMatches === false || (row.scheduledAt && row.scheduledAt !== post.scheduledInstant))
      return problem('Eine frühere Fassung wurde veröffentlicht.');
    return {...base, state: 'published', message: row.source === 'manual' ? 'Manuell bestätigt.' : ''};
  }
  if (row.state === 'scheduled') {
    if (row.scheduledAt !== post.scheduledInstant || row.sourceMatches === false)
      return problem('Eine andere Fassung ist bereits freigegeben.');
    return {...base, state: 'scheduled'};
  }
  if (['processing', 'unconfirmed', 'uploaded', 'inbox'].includes(row.state))
    return {
      ...base,
      state: 'pending',
      message:
        row.state === 'unconfirmed'
          ? 'Versand unklar. Beleg prüfen.'
          : 'Bereits übergeben. Status im Verlauf prüfen.'
    };
  if (Object.hasOwn(terminal, row.state)) return problem(terminal[row.state]);
  if (row.state === 'cancelled')
    return {...base, state: 'cancelled', message: 'Storniert. Bei Bedarf einzeln neu freigeben.'};
}

const blocked = (message, action = 'edit') => ({state: 'blocked', message, action});

// Dragging or shifting an appointment only changes the planner. A live
// provider reservation must first be reviewed on its own receipt.
export function heldAppointments(plan, journal) {
  if (journal?.phase !== 'ready' || journal.plannerState !== plan) return new Set();
  return new Set(
    publicationRecords(journal)
      .filter(row => row.postId && ['scheduled', 'processing', 'unconfirmed'].includes(row.state))
      .map(row => row.postId)
  );
}

// The calendar and the dialog share the same receipt precedence. A calendar
// label is informational, never a permission to call a provider.
export function createDeliveryStatus(plan, journal, now = Date.now()) {
  const latest = latestDeliveries(journal);
  const channels = new Map(plan.channels.map(c => [c.id, c]));
  const valid = journal?.phase === 'ready' && journal.plannerState === plan;
  return (post, id) => {
    const channel = channels.get(id);
    const provider = channel?.platform ?? id;
    const variant = {provider, name: channel?.name || id, channelId: id};
    const classify = () => {
      if (post.status === 'draft')
        return {state: 'draft', action: 'edit', message: 'Erst einen Termin speichern.'};
      if (!valid || (journal.weekPosts && !journal.weekPosts.includes(post.id)))
        return blocked('Verlauf nicht verfügbar. Bitte erneut prüfen.', 'refresh');
      const history = receiptStatus(latest.get(publicationVariantKey(post.id, id))?.row, provider, post);
      if (history) return history;
      if (!channel || channel.enabled === false) return blocked('Kanal deaktiviert.', 'connections');
      if (!journal.historyCoverage || canCheckDue(provider, journal.historyCoverage, journal.youtube) !== true)
        return blocked('Verlauf unvollständig. Vor dem Versand prüfen.', 'queue');
      if (
        post.planningStatus?.kind === 'review' ||
        (post.scheduleBinding && inspectScheduleBinding(post, plan.channels).state !== 'current')
      )
        return blocked('Posting-Zeit geändert. Bitte Termin bestätigen.');
      const due = Date.parse(post.scheduledInstant);
      if (!Number.isFinite(due)) return blocked('Termin nicht eindeutig.');
      if (due <= now) return blocked('Termin vergangen. Neue Zeit wählen.');
      if (!automatic.has(provider))
        return {state: 'manual', action: 'queue', message: 'Über die Queue übergeben.'};
      const meta = provider === 'facebook' || provider === 'instagram';
      const native = provider === 'facebook' && journal.schedule?.nativeFacebook === true;
      if (scheduleTooSoon(post.scheduledInstant, now, native))
        return blocked(scheduleIssueMessage(native ? 'facebook_too_soon' : 'too_soon'));
      if (due > now + 30 * 86400000) return blocked(scheduleIssueMessage('too_late'));
      if (meta && !native) {
        if (!journal.schedule?.enabled) return blocked(scheduleIssueMessage('disabled'), 'connections');
        if (!journal.schedule.runnerReady) return blocked(scheduleIssueMessage('offline'), 'refresh');
      }
      if (journal.renewableProviders?.some(item => item.provider === provider))
        return blocked('Kontofreigabe erneuern.', 'connections');
      if (
        meta
          ? journal.loginRoutes && journal.loginRoutes[provider] !== 'linked'
          : !journal.readyProviders?.includes(provider)
      )
        return blocked('Konto für den Versand verbinden.', 'connections');
      return {state: 'waiting'};
    };
    return {...variant, ...classify()};
  };
}

function mediaProblem(provider, media) {
  if (media.length > 1) return 'Mehrere Medien einzeln in der Queue prüfen.';
  if (provider === 'instagram') return 'Instagram braucht ein gespeichertes JPG oder MP4.';
  if (provider === 'pinterest') return 'Bild, Titel und Pin-Beschreibung prüfen.';
  if (provider === 'threads' && media.length) return 'Für den Terminversand auf Threads nur Text verwenden.';
  return 'Kanaltext, Medien und Termin prüfen.';
}

export function releaseRows(plan, entries, journal, {now = Date.now(), getStoredMediaSize} = {}) {
  const status = createDeliveryStatus(plan, journal, now);
  const candidates = createWeekCandidateReader(plan, journal, {now, getStoredMediaSize});
  const rows = [];
  for (const {post, time, day} of entries) {
    const eligible = new Map(candidates(post.id).map(item => [item.channelId, item]));
    for (const id of post.channels) {
      const entry = status(post, id);
      const media = effectiveMediaItems(post, id);
      const row = {
        ...entry,
        key: publicationVariantKey(post.id, id),
        postId: post.id,
        day,
        local: time.local,
        instant: time.instant,
        title: post.title || '',
        text: effectiveText(post, id),
        media,
        selected: false
      };
      if (row.state === 'waiting') {
        const item = eligible.get(id);
        if (!item) Object.assign(row, blocked(mediaProblem(entry.provider, media)));
        else {
          if (item.media) Object.freeze(item.media);
          row.item = Object.freeze(item);
          row.state = 'loading';
        }
      }
      rows.push(row);
    }
  }
  return rows;
}
