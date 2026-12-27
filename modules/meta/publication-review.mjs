import {cloudMinutes, cloudTarget} from '../automation/cloud-config.mjs';
import {coversVideo} from '../automation/site-wakeups.mjs';
import {metaGrantTable} from '../instagram/direct-config.mjs';
import {hasMetaMediaStorage} from './oauth-contract.mjs';
import {resolveMetaPublicationSource} from './publication-history.mjs';
import {
  facebookReelMode,
  nativeFacebookMode,
  armScheduleJob,
  assessSchedule,
  readScheduleJob,
  reviewSchedule,
  scheduleAvailability
} from './schedule-store.mjs';
import {
  keyPattern,
  reviewWindow,
  word,
  fail,
  randomKey,
  hash,
  publishingAvailable,
  facebookScheduling,
  schedulingEnabled,
  responseFor,
  targetInfo
} from './publication-contract.mjs';
import {reviewRow, knownScheduleConflict, transition} from './publication-records.mjs';
import {validateCompose, mediaKind, loadAsset, assetBytes} from './publication-media.mjs';
import {executePublication} from './publication-execution.mjs';

export async function readMetaPublicationReceipt(env, {siteOrigin, owner, id}) {
  const row = await reviewRow(env, siteOrigin, owner, id);
  if (!row) return fail(404, 'REVIEW_NOT_FOUND');
  const job = await readScheduleJob(env.DB, siteOrigin, owner, id);
  return row.status !== 'review' || publishingAvailable(env) || job
    ? responseFor(row, {job})
    : fail(404, 'REVIEW_NOT_FOUND');
}

async function refreshAutomationReview(env, row, body, {siteOrigin, owner, clock, loadConnection}) {
  if (!publishingAvailable(env)) return fail(503, 'META_PUBLISHING_DISABLED');
  const {connection, failure} = await liveReviewConnection(env, row, {siteOrigin, owner, clock, loadConnection});
  if (failure) return failure;
  const source = await resolveMetaPublicationSource(env.DB, owner, body);
  if (!source || source.variantId !== row.source_variant_id) return fail(409, 'META_SOURCE_CHANGED');
  const asset = row.media_id
    ? await loadAsset(
        env,
        owner,
        row.media_id,
        row.provider,
        row.media_name,
        facebookReelMode(row) ? 'reel' : (row.media_kind ?? 'image')
      )
    : null;
  const bytes = asset && (await assetBytes(env, asset));
  if (row.media_id && !bytes) return fail(400, 'META_MEDIA_UNAVAILABLE');
  const mediaHash = bytes && (await hash(bytes));
  if (mediaHash !== row.media_hash || (await hash(JSON.stringify([body.text, mediaHash]))) !== row.fingerprint) {
    return fail(409, 'META_SOURCE_CHANGED');
  }
  const now = clock();
  await env.DB.prepare(
    `UPDATE meta_publications SET source_revision=?,expires_at_ms=?
    WHERE id=? AND site_origin=? AND owner_id=? AND status='review' AND automation_review=1
      AND source_revision=? AND source_variant_id=? AND fingerprint=? AND connection_id=? AND connection_revision=?
      AND EXISTS (SELECT 1 FROM planner_profiles WHERE owner_id=? AND revision=?)
      AND EXISTS (SELECT 1 FROM ${metaGrantTable(connection)} WHERE site_id=? AND owner_id=? AND connection_id=? AND revision=? AND expires_at_ms>?)
      AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id)`
  )
    .bind(
      source.revision,
      now + reviewWindow,
      row.id,
      siteOrigin,
      owner,
      row.source_revision,
      source.variantId,
      row.fingerprint,
      row.connection_id,
      row.connection_revision,
      owner,
      source.revision,
      connection.siteId,
      owner,
      row.connection_id,
      row.connection_revision,
      now
    )
    .run();
  const latest = await reviewRow(env, siteOrigin, owner, row.id);
  if (!latest) return fail(409, 'META_SOURCE_CHANGED');
  const job = await readScheduleJob(env.DB, siteOrigin, owner, row.id);
  if (job || latest.status !== 'review') return responseFor(latest, {job});
  return latest.source_revision === source.revision && latest.expires_at_ms > now
    ? responseFor(latest)
    : fail(409, 'META_SOURCE_CHANGED');
}

export async function prepareMetaPublicationReview(
  env,
  {siteOrigin, owner, body, clock, loadConnection, publicationId = null}
) {
  if (
    !validateCompose(body) ||
    (publicationId !== null && (!keyPattern.test(word(publicationId)) || !body.source))
  ) {
    return fail(400, 'INVALID_POST');
  }
  const exactSource = row =>
    row.automation_review === 1 &&
    row.provider === body.provider &&
    row.post_text === body.text &&
    row.media_id === body.mediaId &&
    row.source_post_id === body.source.postId &&
    row.source_channel_id === body.source.channelId;
  async function existingReceipt(row) {
    if (!exactSource(row)) return fail(409, 'META_AUTOMATION_CONFLICT');
    const job = await readScheduleJob(env.DB, siteOrigin, owner, row.id);
    if (
      job ||
      row.status !== 'review' ||
      (row.source_revision === body.source.revision && row.expires_at_ms > clock())
    ) {
      return responseFor(row, {job});
    }
    return refreshAutomationReview(env, row, body, {siteOrigin, owner, clock, loadConnection});
  }
  if (publicationId !== null) {
    const previous = await reviewRow(env, siteOrigin, owner, publicationId);
    if (previous) return existingReceipt(previous);
  }
  if (!publishingAvailable(env)) return fail(503, 'META_PUBLISHING_DISABLED');
  const connection = await loadConnection(env, {owner, siteOrigin, clock, provider: body.provider});
  if (!connection) return fail(409, 'META_CONNECTION_REQUIRED');
  if (body.provider === 'instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true')
    return fail(503, 'META_INSTAGRAM_MEDIA_DISABLED');
  const target = targetInfo(connection, body.provider);
  if (!target.id) return fail(409, 'META_TARGET_UNAVAILABLE');
  const asset = body.mediaId ? await loadAsset(env, owner, body.mediaId, body.provider) : null;
  const bytes = asset && (await assetBytes(env, asset));
  if (body.mediaId && !bytes) return fail(400, 'META_MEDIA_UNAVAILABLE');
  const source = body.source ? await resolveMetaPublicationSource(env.DB, owner, body) : null;
  if (body.source && !source) return fail(409, 'META_SOURCE_CHANGED');
  const id = publicationId ?? randomKey();
  const mediaHash = bytes && (await hash(bytes));
  const fingerprint = await hash(JSON.stringify([body.text, mediaHash]));
  const expiresAt = clock() + reviewWindow;
  await env.DB.prepare(
    "DELETE FROM meta_publications WHERE owner_id=? AND site_origin=? AND status='review' AND automation_review=0 AND expires_at_ms<=? " +
      'AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id)'
  )
    .bind(owner, siteOrigin, clock())
    .run();
  // The planner revision also guards insertion against a concurrent full snapshot write.
  const sourceGuard = source
    ? 'WHERE EXISTS (SELECT 1 FROM planner_profiles WHERE owner_id=? AND revision=?)'
    : '';
  // The legacy media_kind CHECK reserves 'reel' for Instagram. Keep the
  // Facebook dispatch mode in the same column as FACEBOOK_NATIVE.
  const fbReel = body.provider === 'facebook' && mediaKind(asset) === 'reel';
  if (fbReel && publicationId !== null) return fail(400, 'META_MEDIA_UNAVAILABLE');
  const native =
    (!fbReel || cloudMinutes(env) > 0) &&
    source &&
    publicationId === null &&
    body.provider === 'facebook' &&
    facebookScheduling(env);
  const automationColumn = publicationId === null ? '' : ',automation_review';
  const automationValue = publicationId === null ? '' : ',1';
  const reel = !fbReel && mediaKind(asset) === 'reel';
  const inserted = await env.DB.prepare(
    'INSERT INTO meta_publications(id,owner_id,site_origin,provider,connection_id,connection_revision,target_id,target_label,post_text,media_id,media_name,media_hash,fingerprint,expires_at_ms,status,warning,source_post_id,source_variant_id,source_channel_id,source_revision' +
      automationColumn +
      (reel ? ',media_kind)' : ')') +
      ' ' +
      "SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,'review',?,?,?,?,?" +
      automationValue +
      (reel ? ",'reel' " : ' ') +
      sourceGuard +
      (publicationId === null ? '' : ' ON CONFLICT(id) DO NOTHING')
  )
    .bind(
      id,
      owner,
      siteOrigin,
      body.provider,
      connection.connectionId,
      connection.revision,
      target.id,
      target.label,
      body.text,
      body.mediaId,
      asset?.filename ?? null,
      mediaHash,
      fingerprint,
      expiresAt,
      fbReel ? (native ? 'FACEBOOK_NATIVE_REEL' : 'FACEBOOK_REEL') : native ? 'FACEBOOK_NATIVE' : null,
      source?.postId ?? null,
      source?.variantId ?? null,
      source?.channelId ?? null,
      source?.revision ?? null,
      ...(source ? [owner, source.revision] : [])
    )
    .run();
  const row = await reviewRow(env, siteOrigin, owner, id);
  if (source && inserted?.meta?.changes === 0) {
    return publicationId !== null && row ? existingReceipt(row) : fail(409, 'META_SOURCE_CHANGED');
  }
  const timing =
    publicationId === null && source
      ? await reviewSchedule(env.DB, row, {enabled: native || schedulingEnabled(env), connection, clock, env})
      : {};
  return responseFor(row, timing);
}

export async function liveReviewConnection(env, row, {siteOrigin, owner, clock, loadConnection}) {
  const connection = await loadConnection(env, {owner, siteOrigin, clock, provider: row.provider});
  if (!connection) return {failure: fail(409, 'META_CONNECTION_REQUIRED')};
  if (row.provider === 'instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true')
    return {failure: fail(503, 'META_INSTAGRAM_MEDIA_DISABLED')};
  const currentTarget = targetInfo(connection, row.provider);
  if (
    connection.connectionId !== row.connection_id ||
    connection.revision !== row.connection_revision ||
    currentTarget.id !== row.target_id
  )
    return {failure: fail(409, 'META_CONNECTION_CHANGED')};
  return {connection};
}

const timingErrors = {
  facebook_too_soon: 'META_FACEBOOK_TOO_SOON',
  reel_too_far: 'META_FACEBOOK_REEL_TOO_FAR',
  too_soon: 'META_SCHEDULE_TOO_SOON',
  too_late: 'META_SCHEDULE_TOO_FAR',
  access_expires: 'META_SCHEDULE_ACCESS_EXPIRES'
};

export async function scheduleMetaPublicationReview(
  env,
  {siteOrigin, owner, id, clock, loadConnection, transport, immediate = false, automation = false}
) {
  const row = await reviewRow(env, siteOrigin, owner, id);
  if (!row) return fail(404, 'REVIEW_NOT_FOUND');
  const job = await readScheduleJob(env.DB, siteOrigin, owner, id);
  if (job) return responseFor(row, {job});
  if (facebookReelMode(row) && (automation || immediate)) return fail(409, 'META_SCHEDULE_CONFLICT');
  if ((row.automation_review === 1) !== automation) return fail(409, 'META_AUTOMATION_CONFLICT');
  const {connection, failure} = await liveReviewConnection(env, row, {siteOrigin, owner, clock, loadConnection});
  if (failure) return failure;
  const now = clock();
  const native = nativeFacebookMode(row);
  if (
    native
      ? automation || immediate || row.provider !== 'facebook' || !facebookScheduling(env)
      : !schedulingEnabled(env)
  )
    return fail(503, 'META_SCHEDULING_UNAVAILABLE');
  if (row.status !== 'review') return fail(409, 'META_SCHEDULE_CONFLICT');
  if (row.expires_at_ms <= now) return fail(409, 'META_REVIEW_EXPIRED');
  if (row.media_id && !hasMetaMediaStorage(env)) return fail(400, 'META_MEDIA_UNAVAILABLE');
  const conflict = await knownScheduleConflict(env.DB, row);
  if (conflict) return fail(409, conflict);
  const interactive = !automation && !immediate;
  const checkedAt = interactive ? clock() : now;
  const timing = await assessSchedule(env.DB, row, checkedAt, {
    immediate,
    connection: interactive ? connection : null
  });
  if (!timing.schedule)
    return fail(409, (interactive && timingErrors[timing.scheduleIssue]) || 'META_SCHEDULE_SOURCE_CHANGED');
  if (
    !native &&
    (!cloudTarget(env, row) ||
      (!coversVideo(env, row, timing.schedule.scheduledAt) &&
        !(await scheduleAvailability(env.DB, siteOrigin, clock(), env))))
  )
    return fail(503, 'META_SCHEDULING_UNAVAILABLE');
  const armed = await armScheduleJob(env.DB, {row, connection, now: interactive ? clock() : now, immediate});
  if (armed && native) {
    // Only the winner of the guarded review -> sending transition contacts Meta.
    const effect = await executePublication(env, row, connection, {
      action: 'schedule',
      transport,
      clock,
      job: armed
    });
    if (effect.code || effect.claimFailed) {
      await transition(env, row, 'review', 'rejected', {now: clock()});
    }
  }
  const existing = armed ?? (await readScheduleJob(env.DB, siteOrigin, owner, row.id));
  if (existing) return responseFor(await reviewRow(env, siteOrigin, owner, row.id), {job: existing});
  // The transactional grant/time check may have lost a race after the preview.
  if (interactive) {
    const retry = await assessSchedule(env.DB, row, clock(), {connection});
    if (timingErrors[retry.scheduleIssue]) return fail(409, timingErrors[retry.scheduleIssue]);
  }
  return fail(409, 'META_SCHEDULE_CONFLICT');
}
