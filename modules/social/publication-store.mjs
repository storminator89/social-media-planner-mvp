import {heartbeatAge,cloudTarget} from '../automation/cloud-config.mjs';
import {coversVideo} from '../automation/site-wakeups.mjs';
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

// SQL identifiers are fixed here. Never derive them from a caller-supplied path.
export const publicationTable=provider=>provider==='pinterest'?'pinterest_publications':
  provider==='reddit'?'reddit_publications':provider==='tiktok'?'tiktok_publications':'social_publications';
export const heartbeatTable=provider=>provider==='pinterest'?'pinterest_schedule_heartbeats':'social_schedule_heartbeats';

export function getPublication(db,{owner,siteOrigin,provider,siteId},id) {
  return statement(db,`SELECT * FROM ${publicationTable(provider)} WHERE site_origin=? AND owner_id=? AND provider=? AND site_id=? AND id=?`,
    siteOrigin,owner,provider,siteId,id).first();
}

const variantText = '(CASE WHEN v.inherits_body=1 THEN p.body ELSE v.body END)';
const variantJoin = `FROM planner_variants AS v
  JOIN planner_posts AS p ON p.owner_id=v.owner_id AND p.id=v.post_id
  JOIN planner_channels AS c ON c.owner_id=v.owner_id AND c.id=v.channel_id`;
const eligible = `p.stage IN ('planned','draft') AND p.cover IS NULL AND c.enabled=1 AND v.format='post'
  AND v.status IN ('planned','draft','ready')`;
const eligibleMedia = provider => ['linkedin','text'].includes(provider)
  ? "(v.media_ids_json='[]' OR (c.platform='linkedin' AND json_array_length(v.media_ids_json)=1 AND json_type(v.media_ids_json,'$[0]')='text'))"
  : provider==='pinterest' || provider==='tiktok'
  ? "json_array_length(v.media_ids_json)=1 AND json_type(v.media_ids_json,'$[0]')='text'"
  : "v.media_ids_json='[]'";

export function savedVariant(db,{owner,provider},source) {
  return statement(db,`SELECT v.id,${variantText} AS text,v.scheduled_at,v.timezone,v.status,p.stage,p.title,v.media_ids_json
    ${variantJoin} JOIN planner_profiles AS a ON a.owner_id=v.owner_id
    WHERE v.owner_id=? AND c.platform=? AND p.id=? AND c.id=? AND a.revision=? AND ${eligible} AND ${eligibleMedia(provider)}`,
    owner,provider,source.postId,source.channelId,source.revision).first();
}

// All conditions refer to the same persisted review r. A schedule survives unrelated planner edits,
// but any change to the approved account, effective text, media or slot prevents publication.
const matchesContent = (provider,compareText=true) => `${variantJoin} WHERE v.owner_id=r.owner_id AND v.id=r.source_variant_id
  AND v.post_id=r.source_post_id AND v.channel_id=r.source_channel_id AND c.platform=r.provider
  AND ${eligible} ${compareText?'AND '+variantText+'=r.post_text':''} AND ${eligibleMedia(provider)}
  ${['linkedin','text'].includes(provider)?`AND ((r.media_id IS NULL AND v.media_ids_json='[]') OR
    (r.provider='linkedin' AND v.media_ids_json=json_array(r.media_id) AND ${matchesImage}))`:''}
  ${provider==='reddit'?'AND p.title=r.source_title':''}
  ${provider==='tiktok'?'AND v.media_ids_json=json_array(r.media_id)':''}
  ${provider==='pinterest'?"AND p.title=r.source_title AND v.media_ids_json=json_array(r.media_id)":''}`;
const matchesImage = `EXISTS (SELECT 1 FROM planner_media AS img
  WHERE img.owner_id=r.owner_id AND img.id=r.media_id AND img.mime_type=r.media_type
    AND img.byte_size=r.media_size AND img.alt_text=r.source_alt)`;
const matchesVideo = `EXISTS (SELECT 1 FROM planner_media AS vid
  WHERE vid.owner_id=r.owner_id AND vid.id=r.media_id AND vid.mime_type=r.media_type
    AND vid.byte_size=r.media_size AND vid.filename=r.media_name)`;
const matchesSlot = `p.stage='planned' AND v.status='planned' AND v.scheduled_at=r.scheduled_at AND v.timezone=r.timezone`;
const noManual = `NOT EXISTS (SELECT 1 FROM planner_manual_publications AS m
  WHERE m.owner_id=r.owner_id AND m.post_id=r.source_post_id AND m.channel_id=r.source_channel_id)`;
const samePost = provider => provider==='pinterest' ? `other.board_id=r.board_id AND other.media_digest=r.media_digest`
  : provider==='tiktok' ? 'other.media_digest=r.media_digest'
  : provider==='reddit' ? 'other.post_digest=r.post_digest' : 'other.post_text=r.post_text';
// Keep this guard in the same SQL claim as duplicate detection. Parallel approvals
// must not overrun the provider budget while another request is in flight.
const videoBudget = `(SELECT COUNT(*)<6 FROM tiktok_publications AS recent
    WHERE recent.site_origin=r.site_origin AND recent.site_id=r.site_id AND recent.owner_id=r.owner_id
      AND recent.target_subject=r.target_subject AND recent.started_at_ms>?)
  AND (SELECT COUNT(*)<5 FROM tiktok_publications AS pending
    WHERE pending.site_origin=r.site_origin AND pending.site_id=r.site_id AND pending.owner_id=r.owner_id
      AND pending.target_subject=r.target_subject AND pending.started_at_ms>?
      AND pending.state IN ('sending','processing','inbox','unconfirmed'))`;

export async function videoLimitReached(db,row,now) {
  return !!await statement(db,`SELECT 1 FROM tiktok_publications AS r WHERE r.id=? AND NOT (${videoBudget})`,
    row.id,now-minute,now-day).first();
}

const duplicate = (provider,cutoff='?') => `EXISTS (SELECT 1 FROM ${publicationTable(provider)} AS other
  WHERE other.site_origin=r.site_origin AND other.site_id=r.site_id AND other.owner_id=r.owner_id AND other.provider=r.provider AND other.id<>r.id
  AND ((other.state IN ('scheduled','sending','unconfirmed','processing','inbox') AND
        (other.source_variant_id=r.source_variant_id OR (other.target_subject=r.target_subject AND ${samePost(provider)})))
    OR (other.state='published' AND other.target_subject=r.target_subject AND ${samePost(provider)}
      AND (other.source_variant_id=r.source_variant_id OR other.recorded_at_ms>${cutoff}))))`;

const currentRevision = '(r.source_revision IS NULL OR r.source_revision=(SELECT revision FROM planner_profiles WHERE owner_id=r.owner_id))';
const validSource = (provider,immediate,cutoff) => {
  const content=immediate?`(r.source_variant_id IS NULL OR EXISTS (SELECT 1 ${matchesContent(provider)}))`:
    `EXISTS (SELECT 1 ${matchesContent(provider)} AND ${matchesSlot})`;
  return `${content} ${provider==='pinterest'?'AND '+matchesImage:''} AND ${noManual} AND NOT ${duplicate(provider,cutoff)}`;
};
// Read-only preflight uses the same publication guard. Evaluate the recent
// duplicate window at the earliest actual dispatch, never at an earlier poll.
export function scheduledSourceGuard(provider){
  return validSource(provider,false,'(MAX(?,r.due_at_ms)-?)');
}
const heartbeat = provider => `SELECT 1 FROM ${heartbeatTable(provider)} WHERE site_origin=? AND site_id=? AND provider=?
  AND last_seen_at_ms BETWEEN ? AND ?`;

function windowIssue(row,now,expiresAtMs) {
  if (!Number.isSafeInteger(row.due_at_ms) || !Number.isSafeInteger(now) || !Number.isSafeInteger(expiresAtMs) ||
      Date.parse(row.scheduled_at)!==row.due_at_ms) return 'unavailable';
  if (row.due_at_ms<now+minute) return 'too_soon';
  if (row.due_at_ms>now+30*day) return 'too_late';
  if (expiresAtMs<=row.due_at_ms) return 'access_expires';
  return null;
}

// Check the saved variant and receipts in the same read as the scheduler heartbeat.
// The preview is advisory. Only the conditional update below may reserve a slot.
export async function scheduleIssue(db,row,now,expiresAtMs,env) {
  if(!cloudTarget(env,row))return 'unavailable';
  const issue=windowIssue(row,now,expiresAtMs);
  if (issue) return issue;
  const result=await statement(db,`SELECT EXISTS (${heartbeat(row.provider)}) AS online,
      ${currentRevision} AND ${validSource(row.provider,false)} AS eligible
    FROM ${publicationTable(row.provider)} AS r WHERE r.id=? AND r.state='review'`,
    row.site_origin,row.site_id,row.provider,now-heartbeatAge(env),now,now-reviewTTL,row.id).first();
  if (result?.online===0 && !coversVideo(env,row)) return 'offline';
  return result?.eligible===1?null:'unavailable';
}

export function canSchedule(db,row,now,expiresAtMs,env) {
  if (!cloudTarget(env,row) || windowIssue(row,now,expiresAtMs)) return false;
  return coversVideo(env,row) || scheduleFresh(db,row.site_origin,row.site_id,row.provider,now,env);
}

export function scheduleFresh(db,siteOrigin,siteId,provider,now,env) {
  return statement(db,heartbeat(provider),siteOrigin,siteId,provider,now-heartbeatAge(env),now).first().then(Boolean);
}

function slot(variant) {
  if (variant?.stage!=='planned' || variant.status!=='planned') return null;
  const time=Date.parse(variant.scheduled_at);
  if (!Number.isSafeInteger(time) || iso(time)!==variant.scheduled_at) return null;
  try { return {time,zone:timezone(variant.timezone)}; } catch { return null; }
}

export async function insertReview(db,scope,target,label,text,source,variant,now,detail=null) {
  const {provider,siteOrigin,owner}=scope;
  const id=randomBrowserBinding();
  const image=provider==='linkedin'?detail:null;
  const pin=provider==='pinterest'?detail:null;
  const reddit=provider==='reddit'?detail:null;
  const video=provider==='tiktok'?detail:null;
  const due=reddit||video?null:slot(variant);
  const table=publicationTable(provider);
  const columns=image?',media_id,media_type,media_size,media_digest,source_alt':pin?',board_id,board_name,pin_title,pin_link,pin_alt,media_id,media_type,media_size,media_digest,source_alt,source_title':
    reddit?',post_title,community,flair_id,flair_text,nsfw,spoiler,policy_id,post_digest,source_title':
    video?',media_id,media_name,media_type,media_size,media_digest,media_origin':'';
  const fields=image?[image.id,image.type,image.size,image.digest,image.alt]:pin?[pin.boardId,pin.boardName,pin.title,pin.link,pin.alt,pin.image.id,pin.image.type,pin.image.size,
    pin.digest,pin.image.alt,variant?.title??null]:
    reddit?[reddit.title,reddit.community,reddit.flairId,reddit.flairText,Number(reddit.nsfw),Number(reddit.spoiler),
      reddit.policyId,reddit.postDigest,variant?.title??null]:
    video?[video.id,video.name,video.type,video.size,video.digest,video.origin]:[];
  await statement(db,`DELETE FROM ${table} WHERE site_origin=? AND owner_id=? AND site_id=? AND state='review' AND review_until_ms<=?`,
    siteOrigin,owner,target.siteId,now).run();
  const inserted=await statement(db,`INSERT INTO ${table}
      (id,provider,site_origin,site_id,owner_id,connection_id,connection_revision,target_subject,target_label,
       post_text,source_post_id,source_channel_id,source_variant_id,source_revision,state,
       recorded_at_ms,review_until_ms,due_at_ms,scheduled_at,timezone${columns})
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,'review',?,?,?,?,?${',?'.repeat(fields.length)}
    WHERE (SELECT COUNT(*) FROM ${table} WHERE site_origin=? AND owner_id=? AND site_id=? AND state='review')<30`,
    id,provider,siteOrigin,target.siteId,owner,target.connectionId,target.revision,target.subject,label,text,
    source?.postId??null,source?.channelId??null,variant?.id??null,source?.revision??null,
    now,Math.min(now+reviewTTL,target.expiresAtMs),due?.time??null,due?iso(due.time):null,due?.zone??null,...fields,
    siteOrigin,owner,target.siteId).run();
  return changed(inserted)?getPublication(db,scope,id):null;
}

export function sameGrant(row,target) {
  return !!target && target.siteId===row.site_id && target.subject===row.target_subject &&
    target.connectionId===row.connection_id && target.revision===row.connection_revision;
}

export async function conflicts(db,row,now) {
  return !!await statement(db,`SELECT 1 FROM ${publicationTable(row.provider)} AS r WHERE r.id=? AND (${duplicate(row.provider)} OR NOT ${noManual})`,
    row.id,now-reviewTTL).first();
}

// One compare-and-set statement is the last operation before an external write. A timeout after
// acquiring this claim leaves the state at 'sending' (shown as unconfirmed), never retryable by cron.
export async function claim(db,row,target,now,action,ticketHash=null,env) {
  const scheduled = row.state==='scheduled';
  const arm = action==='schedule';
  const immediate = !arm && !scheduled;
  if (!sameGrant(row,target) || (arm && scheduled) || !['review','scheduled'].includes(row.state)) return false;
  if (row.provider==='reddit' && (!immediate || action!=='publish')) return false;
  const upload=row.provider==='tiktok';
  if (upload && (!immediate || action!=='upload' || !/^[a-f0-9]{64}$/.test(ticketHash))) return false;
  if (arm && (!cloudTarget(env,row) || windowIssue(row,now,target.expiresAtMs))) return false;
  const org=row.provider==='linkedin'&&row.target_subject.startsWith('urn:li:organization:');
  const identity=org?`g.site_id=? AND g.subject=? AND EXISTS (
    SELECT 1 FROM planner_provider_credentials AS m WHERE m.site_id=r.site_id AND m.provider=g.provider
    AND m.owner_id=g.owner_id AND m.lifecycle='active' AND m.subject=? AND m.expires_at_ms>?)`:
    'g.site_id=r.site_id AND g.subject=r.target_subject';
  const grant = row.provider==='linkedin' ? "planner_provider_credentials AS g WHERE g.lifecycle='active'" :
    'planner_social_credentials AS g WHERE g.connection_id IS NOT NULL';
  const timing=scheduled?'r.due_at_ms<=? AND r.due_at_ms>?':`r.review_until_ms>? AND ${currentRevision}`;
  const wake=arm && coversVideo(env,row);
  const online=wake?"r.provider='linkedin' AND r.source_post_id=? AND r.media_id=? AND r.target_subject=? AND r.media_type='video/mp4'":
    `EXISTS (${heartbeat(row.provider)})`;
  const reservation=arm?`AND r.due_at_ms=? AND r.scheduled_at=? AND ${online}`:'';
  const result=await statement(db,`UPDATE ${publicationTable(row.provider)} AS r SET state=?,recorded_at_ms=?
    ${immediate?',scheduled_at=NULL,due_at_ms=NULL,timezone=NULL':''}
    ${row.provider==='reddit'?",post_title='',flair_id=NULL,flair_text=NULL,post_text=CASE WHEN source_variant_id IS NULL THEN '' ELSE post_text END":''}
    ${upload?',ticket_hash=?,ticket_until_ms=?,started_at_ms=?':''}
    WHERE r.id=? AND r.site_origin=? AND r.owner_id=? AND r.state=? AND ${timing} ${reservation}
    AND ${validSource(row.provider,immediate)}
    ${upload?'AND '+matchesVideo+' AND '+videoBudget:''}
    AND EXISTS (SELECT 1 FROM ${grant} AND ${identity} AND g.owner_id=r.owner_id AND g.provider=r.provider
      AND g.connection_id=r.connection_id AND g.revision=r.connection_revision AND g.expires_at_ms>?)`,
    arm?'scheduled':'sending',now,...(upload?[ticketHash,now+60*minute,now]:[]),
    row.id,row.site_origin,row.owner_id,row.state,now,...(scheduled?[now-lateWindow]:[]),
    ...(arm?[row.due_at_ms,row.scheduled_at,...(wake?[row.source_post_id,row.media_id,row.target_subject]:[row.site_origin,row.site_id,row.provider,now-heartbeatAge(env),now])]:[]),
    now-reviewTTL,...(upload?[now-minute,now-day]:[]),...(org?[target.pageSite,target.pageSubject,target.memberSubject,arm?row.due_at_ms:now]:[]),arm?row.due_at_ms:now).run();
  return changed(result);
}

export async function finish(db,row,from,state,now,remoteId=null,reason=null) {
  const diagnostic=row.provider==='linkedin'&&state==='rejected'&&typeof reason==='string'&&
    /^(?:(?:registration|upload|post|ranges|path|part|finalize|processing)(?:[45]\d{2})?|destination|grant|duplicate)$/.test(reason);
  return changed(await statement(db,`UPDATE ${publicationTable(row.provider)} SET state=?,recorded_at_ms=?,remote_id=?${diagnostic?',failure_reason=?':''}
    WHERE id=? AND site_origin=? AND owner_id=? AND state=?`,
    state,now,remoteId,...(diagnostic?[reason]:[]),row.id,row.site_origin,row.owner_id,from).run());
}

export function receipt(row) {
  const pin=row.provider==='pinterest';
  const reddit=row.provider==='reddit';
  const url=reddit && row.state==='published' && typeof row.remote_id==='string' && /^[a-z0-9]{1,20}$/.test(row.remote_id)
    ? 'https://www.reddit.com/comments/'+row.remote_id+'/' :
    pin && row.state==='published' && /^[1-9][0-9]{0,31}$/.test(row.remote_id)
    ? 'https://www.pinterest.com/pin/'+row.remote_id+'/' :
    row.provider==='linkedin' && row.state==='published' && /^urn:li:(?:share|ugcPost):[1-9][0-9]{0,19}$/.test(row.remote_id)
    ? 'https://www.linkedin.com/feed/update/'+row.remote_id+'/' : null;
  return {id:row.id,provider:row.provider,state:row.state==='sending'?'unconfirmed':row.state,
    recordedAt:iso(row.recorded_at_ms),targetLabel:row.target_label,postId:row.source_post_id,channelId:row.source_channel_id,
    scheduledAt:row.scheduled_at,timezone:row.timezone,remoteUrl:url,...(pin?{boardName:row.board_name}:{}),
    ...(reddit?{community:row.community}:{}),
    ...(row.provider==='linkedin'&&row.state==='rejected'&&row.failure_reason?{failureReason:row.failure_reason}:{}),
    ...(Object.hasOwn(row,'source_matches')?{sourceMatches:row.source_matches===null?null:row.source_matches===1}:{})};
}

export async function history(db,{siteOrigin,owner,sites},scope=null) {
  const part=(table,match,filter)=>`SELECT r.id,r.provider,r.state,r.recorded_at_ms,r.remote_id,r.due_at_ms,
    r.target_label,r.source_post_id,r.source_channel_id,r.scheduled_at,r.timezone,
    ${table==='pinterest_publications'?'r.board_name':'NULL'} AS board_name,
    ${table==='reddit_publications'?'r.community':'NULL'} AS community,
    CASE WHEN r.source_variant_id IS NULL THEN NULL WHEN ${match} THEN 1 ELSE 0 END AS source_matches
    FROM ${table} AS r WHERE r.site_origin=? AND r.owner_id=? AND r.state<>'review' AND ${filter}`;
  const texts=part('social_publications',`EXISTS (SELECT 1 ${matchesContent('text')})`,
    "((r.provider='linkedin' AND r.site_id=?) OR (r.provider='threads' AND r.site_id=?))");
  const pins=part('pinterest_publications',`EXISTS (SELECT 1 ${matchesContent('pinterest')}) AND ${matchesImage}`, 'r.site_id=?');
  const reddit=part('reddit_publications',`EXISTS (SELECT 1 ${matchesContent('reddit')})`,'r.site_id=?');
  // TikTok receives only the video. Editing the clipboard text later must not invite another upload.
  const videos=part('tiktok_publications',`EXISTS (SELECT 1 ${matchesContent('tiktok',false)}) AND ${matchesVideo}`,'r.site_id=?');
  const {results}=await statement(db,`SELECT * FROM (${texts} UNION ALL ${pins} UNION ALL ${reddit} UNION ALL ${videos})
    ${scope ? 'WHERE source_post_id IN (SELECT value FROM json_each(?))' : ''}
    ORDER BY CASE WHEN state='scheduled' THEN due_at_ms END ASC NULLS LAST,recorded_at_ms DESC,id LIMIT 201`,
    siteOrigin,owner,sites.linkedin,sites.threads,siteOrigin,owner,sites.pinterest,siteOrigin,owner,sites.reddit,
    siteOrigin,owner,sites.tiktok,...(scope ? [JSON.stringify(scope.posts)] : [])).all();
  return {receipts:results.slice(0,200).map(receipt),hasMore:results.length>200};
}
