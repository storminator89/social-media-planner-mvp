import {metaGrantTable} from '../instagram/direct-config.mjs';
import {
  nativeFacebookMode,
  hasConfirmedScheduleReceipt,
  hasManualScheduleReceipt,
  immediateSourceGuard,
  scheduleClaimGuard
} from './schedule-store.mjs';
import {reviewWindow, fail, responseFor} from './publication-contract.mjs';

export function reviewRow(env, siteOrigin, owner, id) {
  return env.DB.prepare('SELECT * FROM meta_publications WHERE site_origin=? AND owner_id=? AND id=?')
    .bind(siteOrigin, owner, id)
    .first();
}

export async function knownScheduleConflict(db, row) {
  if (await hasManualScheduleReceipt(db, row)) return 'META_ALREADY_MANUALLY_PUBLISHED';
  if (await hasConfirmedScheduleReceipt(db, row)) return 'META_DUPLICATE';
  return null;
}

// Partial references are never standalone posts. Check before reading media
// or polling Instagram, then repeat the same predicate in the write claim.
export const plannerSource = row =>
  row.source_post_id != null ||
  row.source_variant_id != null ||
  row.source_channel_id != null ||
  row.source_revision != null;

export function currentSource(db, row) {
  return db
    .prepare(
      `SELECT 1 FROM meta_publications WHERE id=? AND site_origin=? AND owner_id=?
    AND ${immediateSourceGuard}`
    )
    .bind(row.id, row.site_origin, row.owner_id)
    .first();
}

export async function sourceRefusal(env, row, now) {
  // The Instagram container exists, but no publish claim was taken. Keep a
  // receipt and revoke the media ticket instead of trapping it in processing.
  if (row.status === 'processing') {
    const retired = await env.DB.prepare(
      `UPDATE meta_publications SET status='rejected',warning='META_SOURCE_CHANGED',
        media_ticket_hash=NULL,media_ticket_expires_at_ms=NULL,recorded_at_ms=?
      WHERE id=? AND site_origin=? AND owner_id=? AND status='processing' AND automation_review=0
        AND provider='instagram' AND NOT (${immediateSourceGuard})
        AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id)`
    )
      .bind(now, row.id, row.site_origin, row.owner_id)
      .run();
    if (retired?.success === false || retired?.meta?.changes !== 1) {
      const current = await reviewRow(env, row.site_origin, row.owner_id, row.id);
      return current && current.status !== 'processing'
        ? responseFor(current)
        : fail(503, 'META_REQUEST_UNCONFIRMED');
    }
  }
  return fail(409, (await knownScheduleConflict(env.DB, row)) ?? 'META_SOURCE_CHANGED');
}

export async function transition(
  env,
  row,
  from,
  to,
  {
    externalId = null,
    containerId = null,
    ticketHash = null,
    ticketExpiry = null,
    warning = null,
    now,
    connection = null,
    job = null
  }
) {
  const firstWrite = from === 'review';
  const freshness = firstWrite && !job ? ' AND expires_at_ms>?' : '';
  const deduplication = firstWrite
    ? ` AND NOT EXISTS (
    SELECT 1 FROM meta_publications AS existing
    WHERE existing.site_origin=? AND existing.owner_id=? AND existing.provider=? AND existing.target_id=? AND existing.fingerprint=?
      AND existing.status IN ('preparing','processing','sending','unconfirmed','published')
      AND (existing.status<>'published' OR existing.expires_at_ms>?))`
    : '';
  const checks = firstWrite
    ? [...(job ? [] : [now]), row.site_origin, row.owner_id, row.provider, row.target_id, row.fingerprint, now]
    : [];
  const savedClaim = !job && connection && (firstWrite || to === 'sending') && plannerSource(row);
  const targetCheck = savedClaim
    ? ` AND meta_publications.target_id=CASE WHEN meta_publications.provider='facebook'
    THEN credential.page_id ELSE credential.instagram_account_id END`
    : '';
  const liveCredential = connection
    ? ` AND EXISTS (SELECT 1 FROM ${metaGrantTable(connection)} AS credential
    WHERE credential.site_id=? AND credential.owner_id=? AND credential.connection_id=? AND credential.revision=?
      AND credential.expires_at_ms>?${targetCheck})`
    : '';
  const credentialChecks = connection
    ? [connection.siteId, row.owner_id, row.connection_id, row.connection_revision, now]
    : [];
  const scheduledClaim =
    job && connection ? scheduleClaimGuard(job, now, nativeFacebookMode(row)) : {sql: '', values: []};
  const sourceClaim = savedClaim ? ` AND automation_review=0 AND ${immediateSourceGuard}` : '';
  const manualClaim =
    !job && connection
      ? ` AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS scheduled
    JOIN meta_publications AS reviewed ON reviewed.id=scheduled.id
    WHERE scheduled.site_origin=meta_publications.site_origin AND scheduled.owner_id=meta_publications.owner_id
      AND (scheduled.id=meta_publications.id OR (scheduled.state='active' AND scheduled.deadline_at_ms>?
        AND reviewed.provider=meta_publications.provider AND reviewed.target_id=meta_publications.target_id
        AND reviewed.status IN ('review','preparing','processing','sending')
        AND (reviewed.fingerprint=meta_publications.fingerprint OR (reviewed.source_post_id=meta_publications.source_post_id
          AND reviewed.source_channel_id=meta_publications.source_channel_id)))))`
      : '';
  const result = await env.DB.prepare(
    'UPDATE meta_publications SET status=?, remote_id=COALESCE(?,remote_id), container_id=COALESCE(?,container_id), ' +
      'media_ticket_hash=COALESCE(?,media_ticket_hash), media_ticket_expires_at_ms=COALESCE(?,media_ticket_expires_at_ms), warning=?, recorded_at_ms=? ' +
      ', expires_at_ms=MAX(expires_at_ms,?) WHERE id=? AND site_origin=? AND owner_id=? AND status=?' +
      freshness +
      deduplication +
      liveCredential +
      scheduledClaim.sql +
      manualClaim +
      sourceClaim
  )
    .bind(
      to,
      externalId,
      containerId,
      ticketHash,
      ticketExpiry,
      warning,
      now,
      firstWrite ? now + reviewWindow : 0,
      row.id,
      row.site_origin,
      row.owner_id,
      from,
      ...checks,
      ...credentialChecks,
      ...scheduledClaim.values,
      ...(manualClaim ? [now] : [])
    )
    .run();
  return result?.success !== false && result?.meta?.changes === 1;
}
