import {boundedRequest} from './request-deadline.js';
import {
  readMetaHistory,
  readMetaSchedule,
  readMastodonHistory,
  readSocialHistory,
  readBlueskyHistory,
  readYouTubeHistory,
  socialProviders
} from './publication-receipts.js';
const metaPath = '/api/providers/meta/publishing/';
const blueskyPath = '/api/providers/bluesky/publishing/';
const requestOptions = {
  credentials: 'same-origin',
  cache: 'no-store',
  redirect: 'error',
  headers: {Accept: 'application/json', 'X-Planner-Request': '1'}
};

// Only the week review may replace a truncated account feed with a scoped
// one. Never infer completeness from a missing row on the first page.
async function scopedHistory(source, scope, signal) {
  const {revision, posts} = scope;
  if (!Number.isSafeInteger(revision) || revision < 0 || !posts.length || posts.length > 64 ||
      posts.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) ||
      new Set(posts).size !== posts.length) throw Error();
  const [path, decode] = {
    meta: [metaPath + 'history', readMetaHistory],
    schedule: [metaPath + 'schedule', readMetaSchedule],
    social: ['/api/providers/social/publishing/history', readSocialHistory]
  }[source];
  const query = new URLSearchParams({revision, posts: posts.join(',')});
  const {response, value} = await boundedRequest(path + '?' + query, {...requestOptions, signal});
  if (response.status !== 200 || response.redirected ||
      !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '') ||
      value?.scope?.revision !== revision || JSON.stringify(value.scope.posts) !== JSON.stringify(posts))
    throw Error();
  const page = decode(value);
  if (page.hasMore || (page.jobs ?? page.receipts).some(row => !posts.includes(row.postId))) throw Error();
  return page;
}

// Providers retain their distinct status and content-type contracts. Every
// successful payload still passes through its channel-specific decoder.
export async function loadMetaHistory({signal} = {}) {
  const {response, value} = await boundedRequest(metaPath + 'history', {...requestOptions, signal});
  if (!response.ok) throw Error('Der Meta-Verlauf konnte nicht geladen werden.');
  return readMetaHistory(value);
}

export async function loadBlueskyHistory({signal} = {}) {
  const {response, value} = await boundedRequest(blueskyPath + 'history', {...requestOptions, signal});
  if (!response.ok) throw Error('Der Bluesky-Verlauf konnte nicht geladen werden.');
  return readBlueskyHistory(value);
}

async function loadMastodonPage(path, {signal} = {}) {
  const {response, value} = await boundedRequest('/api/providers/mastodon/publishing/' + path, {
    ...requestOptions,
    signal,
    method: 'GET'
  });
  if (
    response.status !== 200 ||
    response.redirected ||
    !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')
  ) {
    throw Error('Der Mastodon-Verlauf konnte nicht geladen werden.');
  }
  return readMastodonHistory(value);
}

export async function loadMastodonHistory(revision, {signal} = {}) {
  const history = await loadMastodonPage('history', {signal});
  if (!history.hasMore || !Number.isSafeInteger(revision) || revision < 0) return history;
  // Only a complete, revision-bound selection can restore coverage for current
  // drafts. Keep the recent history readable even if that check fails.
  try {
    const current = await loadMastodonPage('current/' + revision, {signal});
    if (current.hasMore) return history;
    const posts = new Set();
    const recent = new Map(history.receipts.map(row => [row.id, row]));
    for (const row of current.receipts) {
      if (posts.has(row.postId) || (recent.has(row.id) && recent.get(row.id).postId !== row.postId))
        return history;
      posts.add(row.postId);
      recent.delete(row.id);
    }
    return {receipts: [...current.receipts, ...recent.values()], hasMore: true, activeComplete: true};
  } catch {
    return history;
  }
}

export async function loadYouTubeHistory({signal} = {}) {
  const {response, value} = await boundedRequest('/api/providers/youtube/planner/receipts', {
    ...requestOptions,
    signal,
    method: 'GET'
  });
  if (
    response.status !== 200 ||
    response.redirected ||
    !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')
  ) {
    throw Error('Der YouTube-Verlauf konnte nicht geladen werden.');
  }
  return readYouTubeHistory(value);
}

export async function loadSocialHistory({signal} = {}) {
  const {response, value} = await boundedRequest('/api/providers/social/publishing/history', {
    ...requestOptions,
    signal
  });
  if (
    !response.ok ||
    response.redirected ||
    !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')
  ) {
    throw Error('Der Verlauf für LinkedIn, Threads, Pinterest, Reddit und TikTok konnte nicht geladen werden.');
  }
  return readSocialHistory(value);
}

export async function loadMetaSchedule({signal} = {}) {
  const {response, value} = await boundedRequest(metaPath + 'schedule', {...requestOptions, signal});
  if (!response.ok) throw Error('Die Meta-Versandtermine konnten nicht geladen werden.');
  return readMetaSchedule(value);
}

const readers = {
  meta: loadMetaHistory,
  schedule: loadMetaSchedule,
  bluesky: loadBlueskyHistory,
  mastodon: loadMastodonHistory,
  youtube: loadYouTubeHistory,
  social: loadSocialHistory
};

const errors = {
  manual: 'Manuelle Veröffentlichungen',
  meta: 'Meta-Verlauf',
  schedule: 'Geplanter Meta-Versand',
  bluesky: 'Bluesky-Verlauf',
  mastodon: 'Mastodon-Verlauf',
  youtube: 'YouTube-Uploads',
  social: 'Verlauf für LinkedIn, Threads, Pinterest, Reddit und TikTok'
};

// One read per required backend, even when several channels share it. A
// filtered read for the home page is never a guarantee about other channels.
function sources(plannerState, {hosted, manual, providers, load, signal}) {
  const requests = {manual: () => manual.list({signal})};
  if (!hosted) return requests;
  const needs = id => !providers || providers.includes(id);
  const options = {signal};
  if (needs('facebook') || needs('instagram')) {
    requests.meta = () => load.meta(options);
    requests.schedule = () => load.schedule(options);
  }
  if (needs('bluesky')) requests.bluesky = () => load.bluesky(options);
  if (!providers || socialProviders.some(needs)) requests.social = () => load.social(options);
  if (needs('youtube')) requests.youtube = () => load.youtube(options);
  if (needs('mastodon')) requests.mastodon = () => load.mastodon(plannerState?.revision, options);
  return requests;
}

export async function readPublicationSnapshot(
  plannerState,
  {hosted, manual, providers = null, signal, load = readers, weekPosts = null}
) {
  const requests = sources(plannerState, {hosted, manual, providers, load, signal});
  const entries = Object.entries(requests);
  const scope = weekPosts && {revision: plannerState.revision, posts: [...weekPosts]};
  const results = await Promise.allSettled(entries.map(async ([source, read]) => {
    const first = await read();
    if (!scope || !first?.hasMore || !['meta','schedule','social'].includes(source)) return first;
    try { return await scopedHistory(source, scope, signal); }
    catch { return first; } // Keep known receipts and leave the incomplete source blocked.
  }));
  if (signal?.aborted) throw Object.assign(Error('Anfrage abgebrochen.'), {name: 'AbortError'});
  const historyCoverage = {};
  const data = {};
  const failed = [];
  let historyPartial = false;
  const bySource = new Map(entries.map(([name], index) => [name, results[index]]));
  for (const [source, label] of Object.entries(errors)) {
    const result = bySource.get(source);
    if (!result) {
      // Local installations have no connected histories to check.
      historyCoverage[source] = !hosted;
      continue;
    }
    if (result.status === 'rejected') {
      failed.push(label);
      historyCoverage[source] = false;
      continue;
    }
    const value = (data[source] = result.value);
    historyCoverage[source] =
      source === 'manual' || !value?.hasMore || (source === 'mastodon' && value.activeComplete === true);
    if (source !== 'schedule' && value?.hasMore === true) historyPartial = true;
  }
  return {
    phase: 'ready',
    plannerState,
    ...(scope && {weekPosts: scope.posts}),
    manual: data.manual ?? [],
    meta: data.meta?.receipts ?? [],
    bluesky: data.bluesky?.receipts ?? [],
    schedule: data.schedule ?? null,
    youtube: data.youtube?.receipts ?? [],
    mastodon: data.mastodon?.receipts ?? [],
    social: data.social?.receipts ?? [],
    readyProviders: data.social?.readyProviders ?? [],
    renewableProviders: data.social?.renewableProviders ?? [],
    historyPartial,
    historyCoverage,
    errors: failed
  };
}
