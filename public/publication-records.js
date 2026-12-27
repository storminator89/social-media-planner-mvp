import {socialPublishPaths} from './social-text.js';
import {calendarTime} from './calendar-model.js';
import {CHANNELS, displayTitle} from './model.js';
import {effectiveText} from './variants.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';

import {opaqueReceiptId, publicationDestination, receiptPattern, socialProviders} from './publication-receipts.js';
export const JOURNAL_FILTERS = Object.freeze({
  all: 'Alle',
  scheduled: 'Geplant',
  waiting: 'Zur Übergabe',
  processing: 'In Verarbeitung',
  uploaded: 'Hochgeladen',
  published: 'Veröffentlicht',
  attention: 'Zu prüfen'
});
const attentionStates = ['rejected', 'unconfirmed', 'expired', 'blocked'];
const awaitingUser = row => row.state === 'waiting' || row.state === 'inbox';
const journalPriority = row => (awaitingUser(row) ? 0 : attentionStates.includes(row.state) ? 1 : 2);
export const publicationVariantKey = (postId, channelId) => `${postId}/${channelId}`;
const statusLabels = {
  inbox: 'Im TikTok-Postfach',
  uploaded: 'Hochgeladen',
  waiting: 'Übergabe offen',
  scheduled: 'Versand geplant',
  processing: 'In Verarbeitung',
  published: 'Veröffentlicht',
  unconfirmed: 'Ausgang offen',
  rejected: 'Versand abgelehnt',
  cancelled: 'Versand storniert',
  expired: 'Versandfrist abgelaufen',
  blocked: 'Versand blockiert'
};

export function publicationRecords({
  manual = [],
  meta = [],
  bluesky = [],
  mastodon = [],
  social = [],
  youtube = [],
  schedule = null
} = {}) {
  const jobs = schedule?.jobs ?? [];
  const jobIds = new Set(jobs.map(job => job.id));
  const receiptsById = new Map(meta.map(receipt => [receipt.id, receipt]));
  return [
    ...manual.map(receipt => ({
      ...receipt,
      source: 'manual',
      state: 'published',
      recordedAt: receipt.confirmedAt
    })),
    ...bluesky.map(receipt => ({...receipt, source: 'bluesky'})),
    ...mastodon.map(receipt => ({...receipt, source: 'mastodon'})),
    ...social.map(receipt => ({...receipt, source: 'social'})),
    ...youtube.map(receipt => ({...receipt, source: 'youtube'})),
    ...meta.filter(receipt => !jobIds.has(receipt.id)).map(receipt => ({...receipt, source: 'meta'})),
    ...jobs.map(job => {
      const receipt = receiptsById.get(job.id);
      const result =
        receipt?.state === 'published' && job.state !== 'published'
          ? {
              state: receipt.state,
              remoteId: receipt.remoteId,
              recordedAt: receipt.recordedAt
            }
          : {};
      return {...job, ...result, source: 'schedule', sourceMatches: receipt?.sourceMatches};
    })
  ];
}

// A receipt covers one unchanged channel, never a later appointment for the
// same text. Direct sends have no slot and only settle an already due plan.
export function appointmentDeliveries(records) {
  const confirmed = new Map();
  for (const row of records) {
    if (
      row.state !== 'published' ||
      row.sourceMatches !== true ||
      !row.postId ||
      !row.channelId ||
      !row.recordedAt
    )
      continue;
    const key = publicationVariantKey(row.postId, row.channelId);
    const group = confirmed.get(key) ?? {slots: new Set(), direct: -Infinity};
    if (row.scheduledAt) group.slots.add(Date.parse(row.scheduledAt));
    else group.direct = Math.max(group.direct, Date.parse(row.recordedAt));
    confirmed.set(key, group);
  }
  return (postId, channelId, instant) => {
    const record = confirmed.get(publicationVariantKey(postId, channelId));
    return !!record && Number.isFinite(instant) && (record.slots.has(instant) || record.direct >= instant);
  };
}

export function publicationRecordHref(row) {
  if (row.provider === 'mastodon') {
    return row.source === 'mastodon' &&
      row.channelId === 'mastodon' &&
      typeof row.id === 'string' &&
      receiptPattern.test(row.id)
      ? '/mastodon-publish.html#receipt=' + row.id
      : null;
  }
  if (
    row.source === 'youtube' &&
    row.provider === 'youtube' &&
    typeof row.id === 'string' &&
    opaqueReceiptId.test(row.id)
  ) {
    return '#youtube-upload=' + row.id;
  }
  if (
    (row.source === 'meta' || row.source === 'schedule') &&
    typeof row.id === 'string' &&
    receiptPattern.test(row.id)
  ) {
    return `/meta.html#receipt=${row.id}`;
  }
  if (row.source === 'bluesky' && typeof row.id === 'string' && opaqueReceiptId.test(row.id)) {
    return `/bluesky-publish.html#receipt=${row.id}`;
  }
  if (
    row.source === 'social' &&
    socialProviders.includes(row.provider) &&
    typeof row.id === 'string' &&
    opaqueReceiptId.test(row.id)
  ) {
    return socialPublishPaths[row.provider] + '#receipt=' + row.id;
  }
  return null;
}

export function canCheckDue(provider, coverage, youtube) {
  if (!coverage.manual) return false;
  // Manual-only installations have no upload history. Once present it must be complete.
  if (provider === 'youtube' && (youtube !== undefined || Object.hasOwn(coverage, 'youtube')))
    return coverage.youtube === true;
  if (['instagram', 'facebook'].includes(provider)) return coverage.meta && coverage.schedule;
  if (provider === 'bluesky') return coverage.bluesky;
  if (provider === 'mastodon') return coverage.mastodon === true;
  if (socialProviders.includes(provider)) return coverage.social;
  return true;
}

export function journalRows(
  state,
  {
    manual = [],
    meta = [],
    bluesky = [],
    mastodon = [],
    social = [],
    youtube,
    schedule = null,
    dueAvailable = true,
    historyCoverage = null,
    channel = 'all',
    tag = '',
    query = '',
    now = Date.now()
  } = {}
) {
  const posts = new Map(state.posts.map(post => [post.id, post]));
  const channels = new Map(state.channels.map(item => [item.id, item]));
  const rows = publicationRecords({manual, meta, bluesky, mastodon, social, youtube, schedule});
  const tracked = new Set(
    rows
      .filter(row => {
        if (!row.postId) return false;
        // A definitive outcome belongs to its original variant. Pending or
        // uncertain attempts still prevent duplicate handoffs after an edit.
        if (row.source === 'youtube') return row.state !== 'uploaded' || row.sourceMatches !== false;
        if (row.state === 'published' || row.state === 'rejected') return row.sourceMatches !== false;
        return ['scheduled', 'processing', 'inbox', 'unconfirmed'].includes(row.state);
      })
      .map(row => publicationVariantKey(row.postId, row.channelId))
  );
  if (dueAvailable && (historyCoverage || !schedule?.hasMore)) {
    for (const post of state.posts) {
      if (
        post.status !== 'scheduled' ||
        (post.scheduleBinding && inspectScheduleBinding(post, state.channels).state === 'needs_review')
      )
        continue;
      const timing = calendarTime(post, state.settings.timezone);
      if (!timing || Date.parse(timing.instant) > now) continue;
      for (const channelId of post.channels) {
        const provider = channels.get(channelId)?.platform ?? channelId;
        if (historyCoverage && !canCheckDue(provider, historyCoverage, youtube)) continue;
        if (!tracked.has(publicationVariantKey(post.id, channelId)))
          rows.push({
            postId: post.id,
            channelId,
            source: 'planner',
            state: 'waiting',
            recordedAt: timing.instant
          });
      }
    }
  }
  const terms = query.trim().toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean);
  const visible = rows
    .map(row => {
      const post = posts.get(row.postId);
      const channelId = row.channelId ?? row.provider;
      const name =
        channels.get(channelId)?.name ?? CHANNELS.find(item => item.id === channelId)?.name ?? channelId;
      const fallbackTitle = row.postId ? 'Entfernter Planungsbeitrag' : row.targetLabel || name;
      const title = post ? post.title?.trim() || displayTitle(post) : fallbackTitle;
      return {...row, post, channelId, channelName: name, title};
    })
    .filter(row => {
      if ((channel !== 'all' && channel !== row.channelId) || (tag && !row.post?.tags.includes(tag))) return false;
      const media = row.post?.channelMediaItems?.[row.channelId] ?? row.post?.mediaItems;
      const video =
        ['tiktok', 'youtube'].includes(row.provider) &&
        Array.isArray(media) &&
        media.find(item => item.type.startsWith('video/'));
      const haystack = [
        row.title,
        row.channelName,
        row.targetLabel,
        publicationDestination(row),
        row.remoteId,
        statusLabels[row.state],
        video?.name,
        ...(row.post?.tags ?? []),
        row.post && effectiveText(row.post, row.channelId)
      ]
        .join(' ')
        .toLocaleLowerCase('de-DE');
      return terms.every(term => haystack.includes(term));
    })
    .sort(
      (a, b) => (b.recordedAt ?? '').localeCompare(a.recordedAt ?? '') || a.title.localeCompare(b.title, 'de-DE')
    );
  const matches = (filter, row) =>
    filter === 'all' ||
    (filter === 'attention'
      ? attentionStates.includes(row.state)
      : filter === 'waiting'
        ? awaitingUser(row)
        : row.state === filter);
  const filters = Object.keys(JOURNAL_FILTERS).filter(key => key !== 'uploaded' || youtube !== undefined);
  const counts = Object.fromEntries(filters.map(key => [key, visible.filter(row => matches(key, row)).length]));
  return {visible, counts, matches};
}

export {journalPriority, statusLabels};
export {socialProviders, renewalProviders, publicationDestination} from './publication-receipts.js';
