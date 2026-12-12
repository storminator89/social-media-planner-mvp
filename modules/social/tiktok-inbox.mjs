import {OAuthHttpError,randomBrowserBinding,hashOAuthState} from '../oauth/http-primitives.mjs';
import {TIKTOK_MEDIA_PREFIX} from './tiktok-config.mjs';
import {tiktokTarget} from './tiktok.mjs';
import {readTikTokVideo,verifiedTikTokVideo} from './tiktok-media.mjs';
import {claim,conflicts,getPublication,insertReview,receipt,sameGrant,videoLimitReached} from './publication-store.mjs';

const reject=(code,status=409)=>{throw new OAuthHttpError(status,code);};
const missing=()=>reject('SOCIAL_REVIEW_MISSING',404);
const expired=()=>reject('SOCIAL_REVIEW_EXPIRED');
const limited=()=>reject('TIKTOK_RATE_LIMIT',429);
const accountChanged=()=>reject('TIKTOK_ACCOUNT_CHANGED');
const checkable=row=>row.state==='processing'||row.state==='inbox';
const cancellable=(row,now)=>row.state==='processing' && row.cancel_requested_ms===null && row.ticket_until_ms>now;
function result(row,now) {
  return {...receipt(row),text:row.post_text,canCheck:checkable(row),canCancel:cancellable(row,now)};
}

function review(row,video,now) {
  if (row.review_until_ms<=now) expired();
  return {id:row.id,provider:'tiktok',state:'review',targetLabel:row.target_label,
    expiresAtMs:row.review_until_ms,text:row.post_text,video};
}

export async function previewTikTok(env,scope,target,body,variant) {
  const text=variant?.text??'';
  if (!text.isWellFormed() || Array.from(text).length>2200 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) reject('SOCIAL_TEXT_INVALID',400);
  const mediaId=variant?JSON.parse(variant.media_ids_json)[0]:body.mediaId;
  const {video}=await readTikTokVideo(env,scope.owner,mediaId);
  const now=scope.clock();
  if (target.expiresAtMs<=now) expired();
  const row=await insertReview(env.DB,scope,target,target.label,text,body.source,variant,now,
    {...video,origin:env.TAKT_TIKTOK_MEDIA_ORIGIN});
  if (!row) reject('SOCIAL_REVIEW_LIMIT',429);
  return review(row,video,scope.clock());
}

// The pull URL is generated only for a confirmed upload. No provider response,
// notification, file name, caption or token is used to construct it.
async function initiate(env,scope,row,target) {
  const {clock}=scope;
  const ticket=randomBrowserBinding();
  const ticketHash=await hashOAuthState(ticket);
  const videoUrl=row.media_origin+TIKTOK_MEDIA_PREFIX+ticket;
  let claimed=false,outcome;
  try {
    outcome=await target.upload({videoUrl,async beforeSend(){
      if (claimed || clock()>=row.review_until_ms || env.TAKT_TIKTOK_MEDIA_ORIGIN!==row.media_origin) return false;
      claimed=await claim(env.DB,row,target,clock(),'upload',ticketHash);
      return claimed;
    }});
  } catch { /* Reconcile the durable claim below, without another init. */ }
  if (!claimed) return;
  const state=outcome?.state==='processing' && outcome.publishId?'processing':
    outcome?.state==='rejected'?'rejected':'unconfirmed';
  const keep=state==='processing';
  try {
    const saved=await env.DB.prepare("UPDATE tiktok_publications SET state=?,remote_id=?,recorded_at_ms=? "+
      (keep?'':',ticket_hash=NULL,ticket_until_ms=NULL ')+
      "WHERE id=? AND owner_id=? AND site_id=? AND site_origin=? AND state='sending' AND ticket_hash=?")
      .bind(state,keep?outcome.publishId:null,clock(),row.id,row.owner_id,row.site_id,row.site_origin,ticketHash).run();
    if (saved?.meta?.changes!==1) throw Error();
  } catch {
    // A lost write acknowledgement may follow a committed result. Never overwrite that result.
    await env.DB.prepare("UPDATE tiktok_publications SET state='unconfirmed',ticket_hash=NULL,ticket_until_ms=NULL "+
      "WHERE id=? AND owner_id=? AND site_id=? AND site_origin=? AND state='sending' AND ticket_hash=?")
      .bind(row.id,row.owner_id,row.site_id,row.site_origin,ticketHash).run();
    reject('SOCIAL_UNAVAILABLE',503);
  }
}

// A refreshed token for the same grant may inspect the existing job. It may
// never authorize an upload from a preview approved under an older revision.
async function followUp(env,scope,row,cancel) {
  const target=await tiktokTarget(env,scope);
  if (!target || target.subject!==row.target_subject || target.connectionId!==row.connection_id ||
      target.siteId!==row.site_id || target.revision<row.connection_revision ||
      env.TAKT_TIKTOK_MEDIA_ORIGIN!==row.media_origin) accountChanged();
  const now=scope.clock();
  if (cancel && !cancellable(row,now)) reject('TIKTOK_CANCEL_FAILED');
  const reserve=await env.DB.prepare("UPDATE tiktok_publications SET last_check_ms=? "+
    (cancel?',cancel_requested_ms=?,ticket_hash=NULL,ticket_until_ms=NULL ':'')+
    "WHERE id=? AND owner_id=? AND site_id=? AND site_origin=? AND state=? AND remote_id=? "+
    (cancel?'AND cancel_requested_ms IS NULL AND ticket_until_ms>? ':'')+
    "AND (last_check_ms IS NULL OR last_check_ms<=?) "+
    "AND EXISTS (SELECT 1 FROM planner_social_credentials AS g WHERE g.site_id=tiktok_publications.site_id "+
    "AND g.owner_id=tiktok_publications.owner_id AND g.provider='tiktok' AND g.connection_id=tiktok_publications.connection_id "+
    "AND g.subject=tiktok_publications.target_subject AND g.revision=? AND g.expires_at_ms>?)")
    .bind(now,...(cancel?[now]:[]),row.id,row.owner_id,row.site_id,row.site_origin,row.state,row.remote_id,
      ...(cancel?[now]:[]),now-3000,target.revision,now).run();
  if (reserve?.meta?.changes!==1) limited();
  let next;
  try {
    if (cancel) {
      // Immediately revoke the media ticket. Only a separate status response
      // can establish whether TikTok actually stopped an in-progress download.
      if (await target.cancel(row.remote_id)!==true) reject('TIKTOK_CANCEL_FAILED');
      return;
    }
    next=(await target.check(row.remote_id)).state;
  } catch (error) {
    if (error?.message==='TIKTOK_RATE_LIMIT') limited();
    reject(cancel?'TIKTOK_CANCEL_FAILED':'TIKTOK_CHECK_FAILED');
  }
  if (next===row.state) return;
  if (!['inbox','published','rejected','cancelled'].includes(next) ||
      row.state==='inbox' && next==='cancelled') reject('TIKTOK_CHECK_FAILED');
  await env.DB.prepare("UPDATE tiktok_publications SET state=?,recorded_at_ms=?,ticket_hash=NULL,ticket_until_ms=NULL "+
    "WHERE id=? AND owner_id=? AND site_id=? AND site_origin=? AND state=? AND remote_id=? AND last_check_ms=?")
    .bind(next,scope.clock(),row.id,row.owner_id,row.site_id,row.site_origin,row.state,row.remote_id,now).run();
}

export async function tiktokAction(env,scope,row,action) {
  const {clock}=scope;
  if (row.state==='review') {
    if (!['status','upload'].includes(action)) reject('INVALID_REQUEST',400);
    if (row.review_until_ms<=clock()) expired();
    const target=await tiktokTarget(env,scope);
    if (!sameGrant(row,target)) expired();
    const {video}=await verifiedTikTokVideo(env,row);
    if (action==='status') return review(row,video,clock());
    await initiate(env,scope,row,target);
  } else if (['check','cancel'].includes(action) && checkable(row)) {
    await followUp(env,scope,row,action==='cancel');
  } else return result(row,clock());
  const current=await getPublication(env.DB,scope,row.id);
  if (!current) missing();
  if (current.state!=='review') return result(current,clock());
  if (clock()>=current.review_until_ms) expired();
  if (await conflicts(env.DB,current,clock())) reject('SOCIAL_DUPLICATE');
  if (await videoLimitReached(env.DB,current,clock())) limited();
  reject('SOCIAL_SOURCE_CHANGED');
}
