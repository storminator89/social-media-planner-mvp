import {dueBatch} from '../automation/due-batch.mjs';
import {heartbeatAge,cloudTarget,cloudMinutes} from '../automation/cloud-config.mjs';
import {coversVideo} from '../automation/site-wakeups.mjs';
import {metaGrantTable} from '../instagram/direct-config.mjs';
import {timezone as validateTimezone} from '../data/domain.mjs';
import {metaPublicationState} from './publication-history.mjs';

export const nativeFacebookMode = row => row?.warning==='FACEBOOK_NATIVE' || row?.warning==='FACEBOOK_NATIVE_REEL';
export const facebookReelMode = row => row?.warning==='FACEBOOK_REEL' || row?.warning==='FACEBOOK_NATIVE_REEL';
const facebookLeadMs = 11 * 60 * 1000; // One minute of margin for the upload and Graph request.
const minLeadMs = 60 * 1000;
const maxLeadMs = 30 * 24 * 60 * 60 * 1000;
const immediateWindowMs = 2 * minLeadMs;
const graceMs = 2 * 60 * 60 * 1000;

const listLimit = 200;
const dueLimit = 5;
const reasonPattern = /^[A-Z][A-Z0-9_]{0,63}$/;
const milliseconds = value => Number.isSafeInteger(value) && value >= 0;
const iso = value => milliseconds(value) ? new Date(value).toJSON() : null;
const stmt = (db, sql, ...values) => db.prepare(sql).bind(...values);

// Every scheduling decision uses the saved variant, parent and channel that were
// approved, together with the text and media snapshot held in the existing review.
function savedVariantJoin(review) {
  return `JOIN planner_variants AS v ON v.owner_id=${review}.owner_id AND v.id=${review}.source_variant_id
    AND v.post_id=${review}.source_post_id AND v.channel_id=${review}.source_channel_id
    JOIN planner_posts AS p ON p.owner_id=v.owner_id AND p.id=v.post_id
    JOIN planner_channels AS c ON c.owner_id=v.owner_id AND c.id=v.channel_id`;
}

function matchesContent(review) {
  return `v.format='post' AND c.platform=${review}.provider
    AND (CASE WHEN v.inherits_body=1 THEN p.body ELSE v.body END)=${review}.post_text
    AND v.media_ids_json=(CASE WHEN ${review}.media_id IS NULL THEN '[]' ELSE json_array(${review}.media_id) END)`;
}

function matchesReview(review) {
  return `p.stage='planned' AND v.status='planned' AND ${matchesContent(review)}`;
}

function noManualReceipt(review) {
  return `NOT EXISTS (SELECT 1 FROM planner_manual_publications AS receipt WHERE receipt.owner_id=${review}.owner_id
    AND receipt.post_id=${review}.source_post_id AND receipt.variant_id=${review}.source_variant_id
    AND receipt.channel_id=${review}.source_channel_id)`;
}

function confirmedMetaReceiptExists(review) {
  return `EXISTS (SELECT 1 FROM meta_publications AS confirmed WHERE confirmed.id<>${review}.id
    AND confirmed.owner_id=${review}.owner_id AND confirmed.site_origin=${review}.site_origin
    AND confirmed.source_variant_id=${review}.source_variant_id AND confirmed.provider=${review}.provider
    AND confirmed.target_id=${review}.target_id AND confirmed.fingerprint=${review}.fingerprint
    AND confirmed.status='published' AND confirmed.remote_id IS NOT NULL)`;
}

// Unlike an armed schedule, every interactive write requires the exact
// planner revision the user reviewed, including Instagram's final publish.
export const immediateSourceGuard = `EXISTS (
    SELECT 1 FROM planner_profiles AS profile ${savedVariantJoin('meta_publications')}
    WHERE profile.owner_id=meta_publications.owner_id AND profile.revision=meta_publications.source_revision
      AND c.enabled=1 AND p.cover IS NULL AND v.published_at IS NULL AND v.published_url IS NULL
      AND ((p.stage='draft' AND v.status IN ('draft','ready') AND p.scheduled_at IS NULL AND v.scheduled_at IS NULL)
        OR (p.stage='planned' AND v.status='planned'))
      AND ${matchesContent('meta_publications')})
    AND ${noManualReceipt('meta_publications')} AND NOT ${confirmedMetaReceiptExists('meta_publications')}`;

const reviewedSource = `FROM meta_publications AS r ${savedVariantJoin('r')}
  JOIN planner_profiles AS profile ON profile.owner_id=r.owner_id AND profile.revision=r.source_revision
  WHERE r.id=? AND r.site_origin=? AND r.owner_id=? AND r.status='review' AND r.expires_at_ms>?
  AND ${matchesReview('r')} AND ${noManualReceipt('r')} AND NOT ${confirmedMetaReceiptExists('r')}`;

const noActiveJob = `NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job
  JOIN meta_publications AS existing ON existing.id=job.id AND existing.site_origin=job.site_origin AND existing.owner_id=job.owner_id
  WHERE job.site_origin=r.site_origin AND job.owner_id=r.owner_id AND existing.source_variant_id=r.source_variant_id
  AND job.state='active' AND existing.status IN ('review','preparing','processing','sending'))`;

const reviewedCredential = connection => `FROM ${metaGrantTable(connection)} AS credential WHERE credential.site_id=?
  AND credential.owner_id=r.owner_id AND credential.connection_id=r.connection_id AND credential.revision=r.connection_revision
  AND r.target_id=(CASE WHEN r.provider='facebook' THEN credential.page_id ELSE credential.instagram_account_id END)`;

const matchesConnection = (row,connection) => connection.siteOrigin === row.site_origin &&
  connection.connectionId === row.connection_id && connection.revision === row.connection_revision;

export async function scheduleAvailability(db, siteOrigin, now, env) {
  if (!milliseconds(now)) return false;
  try {
    const row = await stmt(db, 'SELECT last_seen_at_ms FROM meta_schedule_heartbeats WHERE site_origin=?', siteOrigin).first();
    return milliseconds(row?.last_seen_at_ms) && row.last_seen_at_ms >= now - heartbeatAge(env) && row.last_seen_at_ms <= now;
  } catch {
    return false;
  }
}

export async function markScheduleHeartbeat(db, siteOrigin, now) {
  if (!milliseconds(now)) throw new Error('Invalid schedule heartbeat time');
  await stmt(db, `INSERT INTO meta_schedule_heartbeats (site_origin,last_seen_at_ms) VALUES (?,?)
    ON CONFLICT(site_origin) DO UPDATE SET last_seen_at_ms=MAX(last_seen_at_ms,excluded.last_seen_at_ms)`, siteOrigin, now).run();
}

export function readScheduleJob(db, siteOrigin, owner, id) {
  return stmt(db, 'SELECT * FROM meta_scheduled_publications WHERE site_origin=? AND owner_id=? AND id=?', siteOrigin, owner, id).first();
}

export async function hasManualScheduleReceipt(db, row) {
  if (!row?.source_variant_id) return false;
  return Boolean(await stmt(db, `SELECT 1 FROM planner_manual_publications
    WHERE owner_id=? AND post_id=? AND variant_id=? AND channel_id=?`,
    row.owner_id,row.source_post_id,row.source_variant_id,row.source_channel_id).first());
}

export async function hasConfirmedScheduleReceipt(db, row) {
  if (!row?.source_variant_id) return false;
  return Boolean(await stmt(db, `SELECT 1 FROM meta_publications AS r
    WHERE r.id=? AND r.site_origin=? AND r.owner_id=? AND ${confirmedMetaReceiptExists('r')}`,
    row.id,row.site_origin,row.owner_id).first());
}

export function scheduleReceipt(job, publication) {
  const active = job.state === 'active';
  const nativeFacebook = nativeFacebookMode(publication) && publication.provider === 'facebook';
  let state = job.state;
  if (active) {
    state = publication.status === 'review' ? 'scheduled' : metaPublicationState(publication.status);
    if (nativeFacebook) state = publication.status === 'processing' ? 'scheduled' : 'unconfirmed';
  }
  const recordedAt = Math.max(job.updated_at_ms, active ? publication.recorded_at_ms ?? 0 : 0);
  return {
    id: job.id,
    provider: publication.provider,
    state,
    scheduled: true,
    ...(nativeFacebook ? {nativeFacebook:true} : {}),
    scheduledAt: job.scheduled_at,
    timezone: job.timezone,
    postId: publication.source_post_id,
    variantId: publication.source_variant_id,
    channelId: publication.source_channel_id,
    targetLabel: publication.target_label,
    recordedAt: iso(recordedAt),
    ...(job.reason ? {reason: job.reason} : {}),
    ...(state === 'published' && publication.remote_id ? {remoteId: publication.remote_id} : {}),
    ...(state === 'published' && publication.warning ? {warning: publication.warning} : {}),
  };
}

export async function listScheduleJobs(db, siteOrigin, owner, scope = null) {
  const {results} = await stmt(db, `SELECT job.*,r.provider,r.status,r.source_post_id,r.source_variant_id,
      r.source_channel_id,r.target_label,r.recorded_at_ms,r.remote_id,r.warning
    FROM meta_scheduled_publications AS job
    JOIN meta_publications AS r ON r.id=job.id AND r.site_origin=job.site_origin AND r.owner_id=job.owner_id
    WHERE job.site_origin=? AND job.owner_id=?
      ${scope ? 'AND r.source_post_id IN (SELECT value FROM json_each(?))' : ''}
    ORDER BY CASE WHEN job.state='active' AND r.status IN ('review','processing') THEN job.scheduled_at_ms END ASC NULLS LAST,
      MAX(job.updated_at_ms,COALESCE(r.recorded_at_ms,0)) DESC, job.id
    LIMIT ?`, siteOrigin, owner, ...(scope ? [JSON.stringify(scope.posts)] : []), listLimit + 1).all();
  return {jobs: results.slice(0,listLimit).map(row => scheduleReceipt(row,row)), hasMore: results.length > listLimit};
}

export async function assessSchedule(db, row, now, {immediate = false, connection = null, preview = false} = {}) {
  const unavailable = {scheduleIssue:'unavailable'};
  if (!row?.source_variant_id || !milliseconds(now) || (connection && !matchesConnection(row,connection))) return unavailable;
  const access = connection ? `,(SELECT credential.expires_at_ms ${reviewedCredential(connection)}) AS grant_expiry` : '';
  const source = await stmt(db, `SELECT v.scheduled_at,v.timezone${access} ${reviewedSource}${preview ? ' AND '+noActiveJob : ''}`,
    ...(connection ? [connection.siteId] : []),
    row.id, row.site_origin, row.owner_id, now).first();
  if (!source) return unavailable;
  const due = Date.parse(source.scheduled_at);
  const earliest = immediate ? now - immediateWindowMs : now + minLeadMs;
  const latest = immediate ? now : now + maxLeadMs;
  if (iso(due) !== source.scheduled_at || !milliseconds(due)) return unavailable;
  try {
    validateTimezone(source.timezone);
  } catch {
    return unavailable;
  }
  const native = nativeFacebookMode(row);
  if (row.warning==='FACEBOOK_NATIVE_REEL' && due>now+29*86400000) return {scheduleIssue:'reel_too_far'};
  if (native && due < now + facebookLeadMs) return {scheduleIssue:'facebook_too_soon'};
  if (due < earliest) return {scheduleIssue:'too_soon'};
  if (due > latest) return {scheduleIssue:'too_late'};
  if (connection) {
    const expiresAt = connection.expiresAtMs ?? source.grant_expiry;
    if (!milliseconds(source.grant_expiry) || !milliseconds(expiresAt)) return unavailable;
    if (Math.min(source.grant_expiry,expiresAt) <= due) return {scheduleIssue:'access_expires'};
  }
  return {schedule:{...(native ? {nativeFacebook:true} : {}),scheduledAt:source.scheduled_at, timezone:source.timezone}};
}

export async function scheduleCandidate(db, row, now, options) {
  return (await assessSchedule(db,row,now,options)).schedule ?? null;
}

export async function reviewSchedule(db, row, {enabled, connection, clock, env}) {
  const planned = await stmt(db, `SELECT v.scheduled_at FROM meta_publications AS r ${savedVariantJoin('r')}
    WHERE r.id=? AND r.site_origin=? AND r.owner_id=? AND p.stage='planned' AND v.status='planned'`,
    row.id,row.site_origin,row.owner_id).first();
  if (!planned) return {};
  if (!enabled) return {scheduleIssue:'disabled'};
  if (!nativeFacebookMode(row) && (!cloudTarget(env,row) || (!coversVideo(env,row,planned.scheduled_at) && !await scheduleAvailability(db,row.site_origin,clock(),env)))) return {scheduleIssue:'offline'};
  const result=await assessSchedule(db,row,clock(),{connection,preview:true});
  if (result.schedule && !result.schedule.nativeFacebook && cloudMinutes(env)===60) result.schedule.hourly=true;
  return result;
}

export async function armScheduleJob(db, {row, connection, now, immediate = false}) {
  if (!row || !connection || !matchesConnection(row,connection)) return null;
  const candidate = await scheduleCandidate(db,row,now,{immediate,connection:immediate ? null : connection});
  if (!candidate) return null;
  const due = Date.parse(candidate.scheduledAt);
  const dispatchColumn = immediate ? ',dispatch_immediate' : '';
  const dispatchValue = immediate ? ',1' : '';
  const result = await stmt(db, `INSERT INTO meta_scheduled_publications
    (id,site_origin,owner_id,scheduled_at,scheduled_at_ms,deadline_at_ms,timezone,state,created_at_ms,updated_at_ms${dispatchColumn})
    SELECT r.id,r.site_origin,r.owner_id,v.scheduled_at,?,?,v.timezone,'active',?,?${dispatchValue} ${reviewedSource}
    AND v.scheduled_at=? AND v.timezone=? AND r.connection_id=? AND r.connection_revision=?
    AND EXISTS (SELECT 1 ${reviewedCredential(connection)} AND credential.expires_at_ms>?)
    AND ${noActiveJob}
    ON CONFLICT(id) DO NOTHING`, due, due + graceMs, now, now, row.id,row.site_origin,row.owner_id,now,
    candidate.scheduledAt,candidate.timezone,connection.connectionId,connection.revision,connection.siteId,Math.max(now,due)).run();
  if (result?.success === false || ![0,1].includes(result?.meta?.changes)) throw new Error('Unconfirmed schedule creation');
  const current = await readScheduleJob(db, row.site_origin, row.owner_id, row.id);
  if (current?.state === 'active' && current.scheduled_at_ms === due) return current;
  return null;
}

export async function listDueScheduleJobs(db, siteOrigin, now, owner) {
  if (!milliseconds(now)) return [];
  return dueBatch(async (liveOnly,limit)=>{
    const {results} = await stmt(db, `SELECT job.* FROM meta_scheduled_publications AS job
      JOIN meta_publications AS r ON r.id=job.id AND r.site_origin=job.site_origin AND r.owner_id=job.owner_id
      WHERE job.site_origin=? ${owner?'AND job.owner_id=?':''} AND job.state='active' AND job.scheduled_at_ms<=?
      ${liveOnly?'AND job.deadline_at_ms>?':''}
      AND COALESCE(r.warning,'') NOT IN ('FACEBOOK_NATIVE','FACEBOOK_NATIVE_REEL') AND r.status IN ('review','processing')
      AND (r.status='review' OR MAX(job.updated_at_ms,r.recorded_at_ms)<=? OR job.deadline_at_ms<=?)
      ORDER BY CASE WHEN job.deadline_at_ms<=? THEN 0 ELSE 1 END,
        MAX(job.scheduled_at_ms,job.updated_at_ms),job.id LIMIT ?`,siteOrigin,...(owner?[owner]:[]),
        now,...(liveOnly?[now]:[]),now-minLeadMs,now,now,limit).all();
    return results;
  },job=>job.deadline_at_ms<=now,dueLimit);
}

export async function reserveSchedulePoll(db, job, now) {
  if (!milliseconds(now)) return false;
  const readySince = now - minLeadMs;
  const result = await stmt(db, `UPDATE meta_scheduled_publications SET updated_at_ms=?
    WHERE site_origin=? AND owner_id=? AND id=? AND state='active' AND updated_at_ms<=?
      AND scheduled_at_ms<=? AND deadline_at_ms>?
      AND EXISTS (SELECT 1 FROM meta_publications AS r WHERE r.id=meta_scheduled_publications.id
        AND r.site_origin=meta_scheduled_publications.site_origin AND r.owner_id=meta_scheduled_publications.owner_id
        AND r.status='processing' AND r.recorded_at_ms<=?)`, now,job.site_origin,job.owner_id,job.id,readySince,now,now,readySince).run();
  return result?.meta?.changes === 1;
}

// The Meta ledger owns publication phases. Cancellation and terminal scheduler
// decisions win only before the ledger reserves a mutating provider request.
const untouchedLedger = `EXISTS (SELECT 1 FROM meta_publications AS r WHERE r.id=meta_scheduled_publications.id
  AND r.site_origin=meta_scheduled_publications.site_origin AND r.owner_id=meta_scheduled_publications.owner_id
  AND COALESCE(r.warning,'') NOT IN ('FACEBOOK_NATIVE','FACEBOOK_NATIVE_REEL') AND (r.status='review' OR (r.status='processing' AND COALESCE(r.warning,'')<>'FACEBOOK_REEL')))`;

export async function cancelScheduleJob(db, {siteOrigin, owner, id, now}) {
  if (!milliseconds(now)) return false;
  const result = await stmt(db, `UPDATE meta_scheduled_publications SET state='cancelled',reason='CANCELLED_BY_USER',updated_at_ms=MAX(updated_at_ms,?)
    WHERE site_origin=? AND owner_id=? AND id=? AND state='active' AND ${untouchedLedger}`, now,siteOrigin,owner,id).run();
  return result?.meta?.changes === 1;
}

export async function finishScheduleJob(db, job, {state, reason, now}) {
  if (!['expired','blocked'].includes(state) || typeof reason !== 'string' || !reasonPattern.test(reason) || !milliseconds(now)) return false;
  const timing = state === 'expired' ? 'deadline_at_ms<=?' : 'scheduled_at_ms<=? AND deadline_at_ms>?';
  const times = state === 'expired' ? [now] : [now,now];
  const result = await stmt(db, `UPDATE meta_scheduled_publications SET state=?,reason=?,updated_at_ms=MAX(updated_at_ms,?)
    WHERE site_origin=? AND owner_id=? AND id=? AND state='active' AND ${timing} AND ${untouchedLedger}`,
    state,reason,now,job.site_origin,job.owner_id,job.id,...times).run();
  return result?.meta?.changes === 1;
}

// The alert check and the write must agree on what was approved.
function scheduledMetaSource(review,job){
  return `${matchesReview(review)}
      AND (COALESCE(${review}.warning,'') NOT IN ('FACEBOOK_REEL','FACEBOOK_NATIVE_REEL') OR
        (c.enabled=1 AND p.cover IS NULL AND v.published_at IS NULL AND v.published_url IS NULL))
      AND ${noManualReceipt(review)} AND NOT ${confirmedMetaReceiptExists(review)}
      AND v.scheduled_at=${job}.scheduled_at AND v.timezone=${job}.timezone`;
}

export function scheduledMetaPreflight(){
  return `EXISTS (SELECT 1 FROM planner_variants AS v
    JOIN planner_posts AS p ON p.owner_id=v.owner_id AND p.id=v.post_id
    JOIN planner_channels AS c ON c.owner_id=v.owner_id AND c.id=v.channel_id
    WHERE v.owner_id=r.owner_id AND v.id=r.source_variant_id AND v.post_id=r.source_post_id
      AND v.channel_id=r.source_channel_id AND ${scheduledMetaSource('r','j')})`;
}

// Append to an UPDATE of the authoritative Meta ledger. The caller separately
// fences the expected ledger phase and the live credential revision.
export function scheduleClaimGuard(job, now, native = false) {
  return {
    sql: ` AND EXISTS (SELECT 1 FROM meta_scheduled_publications AS job ${savedVariantJoin('meta_publications')}
      WHERE job.id=meta_publications.id AND job.site_origin=meta_publications.site_origin AND job.owner_id=meta_publications.owner_id
      AND job.id=? AND job.site_origin=? AND job.owner_id=? AND job.state='active'
      AND ${native ? "meta_publications.provider='facebook' AND meta_publications.warning IN ('FACEBOOK_NATIVE','FACEBOOK_NATIVE_REEL') AND job.scheduled_at_ms>=?" :
        "COALESCE(meta_publications.warning,'') NOT IN ('FACEBOOK_NATIVE','FACEBOOK_NATIVE_REEL') AND job.scheduled_at_ms<=?"}
      AND job.deadline_at_ms>? AND ${scheduledMetaSource('meta_publications','job')})`,
    values: [job.id,job.site_origin,job.owner_id,native ? now+facebookLeadMs : now,now],
  };
}
