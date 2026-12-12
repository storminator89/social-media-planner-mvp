import {timezone} from '../data/domain.mjs';
import {randomBrowserBinding} from '../oauth/http-primitives.mjs';

export const reviewTTL = 300000;
export const lateWindow = 7200000;
const statement = (db,sql,...args) => db.prepare(sql).bind(...args);
const minute = 60000;
const day = minute*1440;
const iso = ms => new Date(ms).toISOString();
const changed = result => {
  if (result?.success===false || ![0,1].includes(result?.meta?.changes)) throw Error('WRITE_UNKNOWN');
  return result.meta.changes===1;
};

export function getPublication(db,{owner,siteOrigin,provider,siteId},id) {
  return statement(db,`SELECT * FROM social_publications WHERE site_origin=? AND owner_id=? AND provider=? AND site_id=? AND id=?`,
    siteOrigin,owner,provider,siteId,id).first();
}

const variantText = '(CASE WHEN v.inherits_body=1 THEN p.body ELSE v.body END)';
const variantJoin = `FROM planner_variants AS v
  JOIN planner_posts AS p ON p.owner_id=v.owner_id AND p.id=v.post_id
  JOIN planner_channels AS c ON c.owner_id=v.owner_id AND c.id=v.channel_id`;
const eligible = `p.stage IN ('planned','draft') AND p.cover IS NULL AND c.enabled=1 AND v.format='post'
  AND v.status IN ('planned','draft','ready') AND v.media_ids_json='[]'`;

export function savedVariant(db,{owner,provider},source) {
  return statement(db,`SELECT v.id,${variantText} AS text,v.scheduled_at,v.timezone,v.status,p.stage
    ${variantJoin} JOIN planner_profiles AS a ON a.owner_id=v.owner_id
    WHERE v.owner_id=? AND c.platform=? AND p.id=? AND c.id=? AND a.revision=? AND ${eligible}`,
    owner,provider,source.postId,source.channelId,source.revision).first();
}

// All conditions refer to the same persisted review r. A schedule survives unrelated planner edits,
// but any change to the approved account, effective text, media or slot prevents publication.
const matchesContent = `${variantJoin} WHERE v.owner_id=r.owner_id AND v.id=r.source_variant_id
  AND v.post_id=r.source_post_id AND v.channel_id=r.source_channel_id AND c.platform=r.provider
  AND ${eligible} AND ${variantText}=r.post_text`;
const matchesSlot = `p.stage='planned' AND v.status='planned' AND v.scheduled_at=r.scheduled_at AND v.timezone=r.timezone`;
const noManual = `NOT EXISTS (SELECT 1 FROM planner_manual_publications AS m
  WHERE m.owner_id=r.owner_id AND m.post_id=r.source_post_id AND m.channel_id=r.source_channel_id)`;
const duplicate = `EXISTS (SELECT 1 FROM social_publications AS other
  WHERE other.site_origin=r.site_origin AND other.site_id=r.site_id AND other.owner_id=r.owner_id AND other.provider=r.provider AND other.id<>r.id
  AND ((other.state IN ('scheduled','sending','unconfirmed') AND
        (other.source_variant_id=r.source_variant_id OR (other.target_subject=r.target_subject AND other.post_text=r.post_text)))
    OR (other.state='published' AND other.target_subject=r.target_subject AND other.post_text=r.post_text
      AND (other.source_variant_id=r.source_variant_id OR other.recorded_at_ms>?))))`;

export function canSchedule(db,row,now,expiresAtMs) {
  if (row.due_at_ms==null || row.due_at_ms<now+minute || row.due_at_ms>now+30*day ||
      expiresAtMs<=row.due_at_ms) return false;
  return scheduleFresh(db,row.site_origin,row.site_id,row.provider,now);
}

export function scheduleFresh(db,siteOrigin,siteId,provider,now) {
  return statement(db,`SELECT 1 FROM social_schedule_heartbeats WHERE site_origin=? AND site_id=? AND provider=?
    AND last_seen_at_ms BETWEEN ? AND ?`,siteOrigin,siteId,provider,now-reviewTTL,now).first().then(Boolean);
}

function slot(variant) {
  if (variant?.stage!=='planned' || variant.status!=='planned') return null;
  const time=Date.parse(variant.scheduled_at);
  if (!Number.isSafeInteger(time) || iso(time)!==variant.scheduled_at) return null;
  try { return {time,zone:timezone(variant.timezone)}; } catch { return null; }
}

export async function insertReview(db,scope,target,label,text,source,variant,now) {
  const {provider,siteOrigin,owner}=scope;
  const id=randomBrowserBinding();
  const due=slot(variant);
  await statement(db,`DELETE FROM social_publications WHERE site_origin=? AND owner_id=? AND site_id=? AND state='review' AND review_until_ms<=?`,
    siteOrigin,owner,target.siteId,now).run();
  const inserted=await statement(db,`INSERT INTO social_publications
      (id,provider,site_origin,site_id,owner_id,connection_id,connection_revision,target_subject,target_label,
       post_text,source_post_id,source_channel_id,source_variant_id,source_revision,state,
       recorded_at_ms,review_until_ms,due_at_ms,scheduled_at,timezone)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,'review',?,?,?,?,?
    WHERE (SELECT COUNT(*) FROM social_publications WHERE site_origin=? AND owner_id=? AND site_id=? AND state='review')<30`,
    id,provider,siteOrigin,target.siteId,owner,target.connectionId,target.revision,target.subject,label,text,
    source?.postId??null,source?.channelId??null,variant?.id??null,source?.revision??null,
    now,Math.min(now+reviewTTL,target.expiresAtMs),due?.time??null,due?iso(due.time):null,due?.zone??null,
    siteOrigin,owner,target.siteId).run();
  return changed(inserted)?getPublication(db,scope,id):null;
}

export function sameGrant(row,target) {
  return !!target && target.siteId===row.site_id && target.subject===row.target_subject &&
    target.connectionId===row.connection_id && target.revision===row.connection_revision;
}

export async function conflicts(db,row,now) {
  return !!await statement(db,`SELECT 1 FROM social_publications AS r WHERE r.id=? AND (${duplicate} OR NOT ${noManual})`,
    row.id,now-reviewTTL).first();
}

// One compare-and-set statement is the last operation before an external write. A timeout after
// acquiring this claim leaves the state at 'sending' (shown as unconfirmed), never retryable by cron.
export async function claim(db,row,target,now,action) {
  const scheduled = row.state==='scheduled';
  const arm = action==='schedule';
  const immediate = !arm && !scheduled;
  if (!sameGrant(row,target) || (arm && scheduled) || !['review','scheduled'].includes(row.state)) return false;
  const grant = row.provider==='linkedin' ? "planner_provider_credentials AS g WHERE g.lifecycle='active'" :
    'planner_social_credentials AS g WHERE g.connection_id IS NOT NULL';
  const timing=scheduled?'r.due_at_ms<=? AND r.due_at_ms>?':`r.review_until_ms>?
    AND (r.source_revision IS NULL OR r.source_revision=(SELECT revision FROM planner_profiles WHERE owner_id=r.owner_id))`;
  const source=immediate?`(r.source_variant_id IS NULL OR EXISTS (SELECT 1 ${matchesContent}))`:
    `EXISTS (SELECT 1 ${matchesContent} AND ${matchesSlot})`;
  const result=await statement(db,`UPDATE social_publications AS r SET state=?,recorded_at_ms=?
    ${immediate?',scheduled_at=NULL,due_at_ms=NULL,timezone=NULL':''}
    WHERE r.id=? AND r.site_origin=? AND r.owner_id=? AND r.state=? AND ${timing}
    AND ${source} AND ${noManual} AND NOT ${duplicate}
    AND EXISTS (SELECT 1 FROM ${grant} AND g.site_id=r.site_id AND g.owner_id=r.owner_id AND g.provider=r.provider
      AND g.connection_id=r.connection_id AND g.revision=r.connection_revision AND g.subject=r.target_subject AND g.expires_at_ms>?)`,
    arm?'scheduled':'sending',now,row.id,row.site_origin,row.owner_id,row.state,now,...(scheduled?[now-lateWindow]:[]),
    now-reviewTTL,arm?row.due_at_ms:now).run();
  return changed(result);
}

export async function finish(db,row,from,state,now,remoteId=null) {
  return changed(await statement(db,`UPDATE social_publications SET state=?,recorded_at_ms=?,remote_id=?
    WHERE id=? AND site_origin=? AND owner_id=? AND state=?`,
    state,now,remoteId,row.id,row.site_origin,row.owner_id,from).run());
}

export function receipt(row) {
  const url=row.provider==='linkedin' && row.state==='published' && /^urn:li:(?:share|ugcPost):[1-9][0-9]{0,19}$/.test(row.remote_id)
    ? 'https://www.linkedin.com/feed/update/'+row.remote_id+'/' : null;
  return {id:row.id,provider:row.provider,state:row.state==='sending'?'unconfirmed':row.state,
    recordedAt:iso(row.recorded_at_ms),targetLabel:row.target_label,postId:row.source_post_id,channelId:row.source_channel_id,
    scheduledAt:row.scheduled_at,timezone:row.timezone,remoteUrl:url,
    ...(Object.hasOwn(row,'source_matches')?{sourceMatches:row.source_matches===null?null:row.source_matches===1}:{})};
}

export async function history(db,{siteOrigin,owner,sites}) {
  const {results}=await statement(db,`SELECT r.*,
    CASE WHEN r.source_variant_id IS NULL THEN NULL WHEN EXISTS (SELECT 1 ${matchesContent}) THEN 1 ELSE 0 END AS source_matches
    FROM social_publications AS r WHERE r.site_origin=? AND r.owner_id=? AND r.state<>'review'
      AND ((r.provider='linkedin' AND r.site_id=?) OR (r.provider='threads' AND r.site_id=?))
    ORDER BY CASE WHEN r.state='scheduled' THEN r.due_at_ms END ASC NULLS LAST,r.recorded_at_ms DESC,r.id LIMIT 201`,
    siteOrigin,owner,sites.linkedin,sites.threads).all();
  return {receipts:results.slice(0,200).map(receipt),hasMore:results.length>200};
}
