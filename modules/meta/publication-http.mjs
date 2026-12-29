import {cloudMinutes} from '../automation/cloud-config.mjs';
import {boundedJSON, trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {getMetaConnection} from './oauth-store.mjs';
import {readMetaPublicationHistory} from './publication-history.mjs';
import {receiptScope} from '../providers/receipt-scope.mjs';
import {
  facebookReelMode,
  cancelScheduleJob,
  listScheduleJobs,
  readScheduleJob,
  scheduleAvailability
} from './schedule-store.mjs';
import {
  keyPattern,
  mediaIdPattern,
  word,
  json,
  fail,
  publishingAvailable,
  facebookScheduling,
  responseFor,
  targetInfo,
  schedulingEnabled
} from './publication-contract.mjs';
import {reviewRow, plannerSource, currentSource, sourceRefusal} from './publication-records.mjs';
import {
  loadAsset,
  META_MEDIA_PREFIX,
  validateCompose,
  metaAutomationMediaOrigin,
  handleMetaMedia
} from './publication-media.mjs';
import {executePublication, runScheduledPublicationAttempt} from './publication-execution.mjs';
import {
  liveReviewConnection,
  readMetaPublicationReceipt,
  prepareMetaPublicationReview,
  scheduleMetaPublicationReview
} from './publication-review.mjs';
import {reconcileFacebook, facebookMessage} from './facebook-posts.mjs';

// Keep the API shared with existing callers while the scheduler and media
// endpoint import only the modules they use.
export {
  META_MEDIA_PREFIX,
  schedulingEnabled,
  validateCompose,
  metaAutomationMediaOrigin,
  handleMetaMedia,
  runScheduledPublicationAttempt,
  readMetaPublicationReceipt,
  prepareMetaPublicationReview,
  scheduleMetaPublicationReview
};

const route = '/api/providers/meta/publishing/';
const actions = new Set([
  'preview',
  'submit',
  'advance',
  'status',
  'published',
  'current',
  'update',
  'history',
  'schedule',
  'cancel'
]);

async function publishedSnapshot(env, owner, siteOrigin, id) {
  // Use the immutable send record even after edits, disconnects or a new Page selection.
  const row = await reviewRow(env, siteOrigin, owner, id);
  if (row?.status !== 'published' || !row.remote_id) return fail(404, 'REVIEW_NOT_FOUND');
  const media =
    row.media_id && mediaIdPattern.test(row.media_id)
      ? await loadAsset(
          env,
          owner,
          row.media_id,
          row.provider,
          row.media_name,
          facebookReelMode(row) ? 'reel' : (row.media_kind ?? 'image')
        ).catch(() => null)
      : null;
  return json({
    id,
    provider: row.provider,
    remoteId: row.remote_id,
    target: row.target_label,
    recordedAt: row.recorded_at_ms || null,
    text: row.warning === 'CAPTION_NOT_ATTACHED' ? '' : row.post_text,
    media: media ? {id: media.id, type: media.mime_type, name: media.filename, alt: media.alt_text} : null,
    mediaMissing: !!row.media_id && !media
  });
}

async function readPublication({env, request, url, owner, action, clock, loadConnection, transport, publishingEnabled}) {
  let scope = null;
  if (url.search && (action === 'history' || action === 'schedule')) {
    scope = await receiptScope(request, env.DB, owner);
    if (!scope) return fail(400, 'INVALID_REQUEST');
  }
  if (action === 'history') {
    const history = await readMetaPublicationHistory(env.DB, url.origin, owner, scope);
    return json(scope ? {...history, scope} : history);
  }

  if (action === 'schedule') {
    const enabled = schedulingEnabled(env);
    let history = await listScheduleJobs(env.DB, url.origin, owner, scope);
    const due = history.jobs.filter(
      job =>
        job.provider === 'facebook' &&
        (job.state === 'processing' || (job.nativeFacebook && job.state === 'scheduled')) &&
        Date.parse(job.scheduledAt) <= clock()
    );
    if (publishingEnabled && due.length) {
      await Promise.all(
        due
          .slice(0, 4)
          .map(job =>
            reconcileFacebook(env, {owner, siteOrigin: url.origin, clock}, job.id, loadConnection, transport)
          )
      );
      history = await listScheduleJobs(env.DB, url.origin, owner, scope);
    }
    return json({
      enabled,
      ...(enabled && cloudMinutes(env)
        ? {cloudMinutes: cloudMinutes(env)}
        : enabled && env.TAKT_SITE_WAKEUPS
          ? {siteWakeups: true}
          : {}),
      ...(facebookScheduling(env) ? {nativeFacebook: true} : {}),
      runnerReady: enabled && (await scheduleAvailability(env.DB, url.origin, clock(), env)),
      ...(scope && {scope}),
      ...history
    });
  }

  const id = url.searchParams.get('id');
  if ([...url.searchParams].length !== 1 || !keyPattern.test(word(id))) return fail(400, 'INVALID_REVIEW');
  if (action === 'current') {
    if (!publishingEnabled) return fail(503, 'META_PUBLISHING_DISABLED');
    return await facebookMessage(env, {
      scope: {owner, siteOrigin: url.origin, clock, provider: 'facebook'},
      id,
      loadConnection,
      transport
    });
  }

  if (action === 'published') return publishedSnapshot(env, owner, url.origin, id);
  if (publishingEnabled)
    await reconcileFacebook(env, {owner, siteOrigin: url.origin, clock}, id, loadConnection, transport);
  return await readMetaPublicationReceipt(env, {siteOrigin: url.origin, owner, id});
}

async function cancelJob(env, siteOrigin, owner, row, job, clock) {
  if (!job) return fail(404, 'REVIEW_NOT_FOUND');
  if (job.state !== 'cancelled') await cancelScheduleJob(env.DB, {siteOrigin, owner, id: row.id, now: clock()});
  const latest = await readScheduleJob(env.DB, siteOrigin, owner, row.id);
  if (latest?.state !== 'cancelled') return fail(409, 'META_SCHEDULE_CONFLICT');
  return responseFor(await reviewRow(env, siteOrigin, owner, row.id), {job: latest});
}

// The row we read before dispatch may no longer be current. All status
// transitions still happen in the guarded DB claim. Re-read the receipt on
// conflict instead of retrying an ambiguous network operation.
async function advanceReview({env, owner, url, action, clock, loadConnection, transport}, id) {
  const row = await reviewRow(env, url.origin, owner, id);
  if (!row) return fail(404, 'REVIEW_NOT_FOUND');
  const job = await readScheduleJob(env.DB, url.origin, owner, row.id);

  if (action === 'cancel') return cancelJob(env, url.origin, owner, row, job, clock);
  if (job) return responseFor(row, {job});
  if (row.automation_review === 1) return fail(409, 'META_AUTOMATION_CONFLICT');
  const {connection, failure} = await liveReviewConnection(env, row, {
    siteOrigin: url.origin,
    owner,
    clock,
    loadConnection
  });
  if (failure) return failure;
  if ((action === 'submit' && row.status !== 'review') || (action === 'advance' && row.status !== 'processing'))
    return responseFor(row);
  if (action === 'advance' && row.provider === 'facebook') {
    await reconcileFacebook(env, {owner, siteOrigin: url.origin, clock}, row.id, loadConnection, transport);
    return await readMetaPublicationReceipt(env, {siteOrigin: url.origin, owner, id: row.id});
  }
  if (action === 'submit' && row.expires_at_ms <= clock()) return fail(409, 'META_REVIEW_EXPIRED');

  const ready = !plannerSource(row) || (await currentSource(env.DB, row));
  const effect = ready
    ? await executePublication(env, row, connection, {action, transport, clock})
    : {claimFailed: true};
  if (effect.code) return fail(effect.status, effect.code);
  const current = await reviewRow(env, url.origin, owner, row.id);
  if (!current) return fail(404, 'REVIEW_NOT_FOUND');
  const armed = await readScheduleJob(env.DB, url.origin, owner, row.id);
  if (armed) return responseFor(current, {job: armed});
  if (!effect.claimFailed || current.status !== row.status) return responseFor(current);
  if (!ready || (plannerSource(row) && !(await currentSource(env.DB, row))))
    return await sourceRefusal(env, row, clock());
  const live = await loadConnection(env, {owner, siteOrigin: url.origin, clock, provider: row.provider});
  if (
    !live ||
    live.connectionId !== row.connection_id ||
    live.revision !== row.connection_revision ||
    targetInfo(live, row.provider).id !== row.target_id ||
    action === 'advance'
  ) {
    return fail(409, 'META_CONNECTION_CHANGED');
  }
  return clock() >= current.expires_at_ms ? fail(409, 'META_REVIEW_EXPIRED') : fail(409, 'META_DUPLICATE');
}

async function writePublication(scope) {
  const {request, action, env, url, owner, clock, transport, loadConnection} = scope;
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') ?? '')) {
    return fail(415, 'JSON_REQUIRED');
  }
  let body;
  try {
    body = await boundedJSON(request, 24 * 1024);
  } catch (error) {
    return fail(error.status || 400, 'INVALID_REQUEST');
  }
  if (action === 'update') {
    if (
      !body ||
      Object.keys(body).sort().join(',') !== 'confirm,id,text,version' ||
      body.confirm !== true ||
      typeof body.id !== 'string' ||
      !keyPattern.test(body.id) ||
      typeof body.version !== 'string' ||
      !keyPattern.test(body.version) ||
      typeof body.text !== 'string' ||
      !body.text.trim() ||
      !body.text.isWellFormed() ||
      !validateCompose({provider: 'facebook', text: body.text, mediaId: null})
    )
      return fail(400, 'INVALID_CONFIRMATION');
    return await facebookMessage(env, {
      scope: {owner, siteOrigin: url.origin, clock, provider: 'facebook'},
      id: body.id,
      body,
      loadConnection,
      transport
    });
  }
  if (action === 'preview')
    return await prepareMetaPublicationReview(env, {siteOrigin: url.origin, owner, body, clock, loadConnection});

  if (
    !body ||
    Object.keys(body).sort().join(',') !== 'confirm,id' ||
    body.confirm !== true ||
    typeof body.id !== 'string' ||
    !keyPattern.test(body.id)
  )
    return fail(400, 'INVALID_CONFIRMATION');
  if (action === 'schedule')
    return await scheduleMetaPublicationReview(env, {
      siteOrigin: url.origin,
      owner,
      id: body.id,
      clock,
      loadConnection,
      transport
    });

  return advanceReview(scope, body.id);
}

export async function handleMetaPublication(
  request,
  env,
  {transport = request => globalThis.fetch(request), clock = Date.now, loadConnection = getMetaConnection} = {}
) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(route)) return null;

  const action = url.pathname.slice(route.length);
  if (!actions.has(action)) return fail(404, 'NOT_FOUND');

  let owner;
  try {
    owner = trustedRequestOwner(request);
  } catch {
    return fail(401, 'SIGN_IN_REQUIRED');
  }
  const publishingEnabled = publishingAvailable(env);

  const read =
    action === 'current' ||
    action === 'published' ||
    action === 'status' ||
    action === 'history' ||
    (action === 'schedule' && request.method === 'GET');
  if (!read && action !== 'cancel' && !publishingEnabled) return fail(503, 'META_PUBLISHING_DISABLED');
  if (request.method !== (read ? 'GET' : 'POST')) return fail(405, 'METHOD_NOT_ALLOWED');
  if (
    request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
    (read
      ? request.headers.has('Origin') && request.headers.get('Origin') !== url.origin
      : url.search ||
        request.headers.get('Origin') !== url.origin ||
        request.headers.get('X-Planner-Request') !== '1')
  ) {
    return fail(403, 'CROSS_ORIGIN_REQUEST');
  }

  const scope = {env, owner, url, request, action, clock, loadConnection, transport, publishingEnabled};
  try {
    return read ? await readPublication(scope) : await writePublication(scope);
  } catch {
    return fail(503, 'META_REQUEST_UNCONFIRMED');
  }
}
