import {getTikTokPublishingGrant} from '../oauth/social-http.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {textId} from '../providers/token-cipher.mjs';
import {TIKTOK_MEDIA_PREFIX,tiktokUploadEnabled} from './tiktok-config.mjs';

const api='https://open.tiktokapis.com/v2/post/publish/';
const initURL=api+'inbox/video/init/';
const statusURL=api+'status/fetch/';
const cancelURL=api+'cancel/';
const blocked=()=>Error('TIKTOK_UPLOAD_BLOCKED');
const record=value=>!!value && typeof value==='object' && !Array.isArray(value);
const empty=value=>value==null || record(value) && !Object.keys(value).length;
const validId=value=>typeof value==='string' && /^[A-Za-z0-9._~-]{1,64}$/.test(value) && /[A-Za-z0-9]/.test(value);
const post=(token,body)=>({method:'POST',headers:{Authorization:'Bearer '+token,Accept:'application/json',
  'Content-Type':'application/json; charset=UTF-8','Cache-Control':'no-store'},body:JSON.stringify(body)});

function confirmed(status,body) {
  return status===200 && record(body.error) && body.error.code==='ok' &&
    body.errors===undefined && body.success!==false && body.publish_id===undefined && body.status===undefined &&
    body.data?.error===undefined && body.data?.errors===undefined && body.data?.success!==false;
}

// An ambiguous reply might still have started a pull. Never infer rejection from a
// timeout, an unrecognized error, or a reply containing a contradictory receipt.
function rejected(status,body) {
  if (!empty(body.data) || body.publish_id!==undefined || body.success===true || body.errors!==undefined) return false;
  const code=body.error?.code;
  return status===400 && code==='invalid_param' ||
    status===401 && ['access_token_invalid','scope_not_authorized'].includes(code) ||
    status===403 && ['spam_risk_too_many_pending_share','spam_risk_user_banned_from_posting','url_ownership_unverified'].includes(code) ||
    status===429 && code==='rate_limit_exceeded';
}

function uploadState(data,publishId) {
  if (!record(data) || data.publish_id!==undefined && data.publish_id!==publishId) return null;
  const publicIds=data.publicaly_available_post_id;
  if (publicIds!=null && (!Array.isArray(publicIds) || publicIds.length && data.status!=='PUBLISH_COMPLETE')) return null;
  if (data.fail_reason!=null && typeof data.fail_reason!=='string') return null;
  if (data.status==='FAILED') return data.fail_reason==='publish_cancelled'?'cancelled':'rejected';
  if (data.fail_reason!=null && data.fail_reason!=='') return null;
  // SEND_TO_USER_INBOX only confirms delivery of an editable video. The user
  // must post in TikTok. Public post IDs may be multiple int64s and are unused.
  if (data.status==='PROCESSING_DOWNLOAD') return 'processing';
  if (data.status==='SEND_TO_USER_INBOX') return 'inbox';
  if (data.status==='PUBLISH_COMPLETE') return 'published';
  return null;
}

export async function tiktokTarget(env,{owner,siteOrigin,transport,clock=Date.now}) {
  if (!textId(owner) || owner.trim()!==owner || typeof transport!=='function' ||
      typeof clock!=='function' || !tiktokUploadEnabled(env)) return null;
  const mediaOrigin=env.TAKT_TIKTOK_MEDIA_ORIGIN;
  const prefix=mediaOrigin+TIKTOK_MEDIA_PREFIX;
  const grant=await getTikTokPublishingGrant(env,{owner,siteOrigin,clock});
  if (!grant || !/^[A-Za-z0-9._-]{1,200}$/.test(grant.subject) || !textId(grant.label)) return null;
  const {siteId,connectionId,revision,subject,label,expiresAtMs}=grant;

  function checkTime() {
    const now=clock();
    if (!Number.isSafeInteger(now) || now<0 || now>=expiresAtMs || !tiktokUploadEnabled(env) ||
        env.TAKT_TIKTOK_MEDIA_ORIGIN!==mediaOrigin || env.TAKT_SITE_ID!==siteId || env.TAKT_SITE_ORIGIN!==siteOrigin) throw blocked();
  }

  async function access(deadline) {
    checkTime();
    const token=await deadline.run(grant.readAccess());
    if (!token) throw blocked();
    checkTime();
    return token;
  }

  async function upload(input) {
    let attempted=false;
    const deadline=createDeadline(15000);
    try {
      const {videoUrl,beforeSend}=input;
      if (typeof beforeSend!=='function' || typeof videoUrl!=='string' || !videoUrl.startsWith(prefix) ||
          !/^[A-Za-z0-9_-]{43}$/.test(videoUrl.slice(prefix.length))) throw blocked();
      const token=await access(deadline);
      // The owner-scoped claim is the final asynchronous operation before init.
      // No automatic retries, alternate domains, or unreviewed metadata.
      const submit=createHTTP(async request=>{
        if (await beforeSend()!==true) throw blocked();
        deadline.check();
        checkTime();
        attempted=true;
        return transport(request);
      });
      const {status,body}=await submit(initURL,post(token,{source_info:{source:'PULL_FROM_URL',video_url:videoUrl}}),deadline);
      const publishId=body.data?.publish_id;
      if (confirmed(status,body) && validId(publishId) && !publishId.includes(token) &&
          !publishId.includes(videoUrl.slice(prefix.length)) && !publishId.includes(env.TAKT_TIKTOK_CLIENT_SECRET) &&
          body.data.upload_url===undefined && body.data.status===undefined && !body.data.fail_reason) {
        return {state:'processing',publishId};
      }
      return {state:rejected(status,body)?'rejected':'unconfirmed'};
    } catch {
      if (!attempted) throw blocked();
      return {state:'unconfirmed'};
    } finally { deadline.close(); }
  }

  async function followUp(publishId,cancel) {
    const deadline=createDeadline(10000);
    let limited=false;
    try {
      if (!validId(publishId)) throw blocked();
      const token=await access(deadline);
      const request=createHTTP(async input=>{
        const response=await transport(input);
        // A rate limiter can respond without JSON. Trust only the original endpoint.
        limited=response instanceof Response && !response.redirected && response.url===input.url && response.status===429;
        return response;
      });
      const {status,body}=await request(cancel?cancelURL:statusURL,post(token,{publish_id:publishId}),deadline);
      if (!confirmed(status,body)) throw blocked();
      if (cancel && empty(body.data)) return true;
      if (!cancel) {
        const state=uploadState(body.data,publishId);
        if (state) return {state};
      }
      throw blocked();
    } catch {
      throw Error(limited?'TIKTOK_RATE_LIMIT':cancel?'TIKTOK_CANCEL_FAILED':'TIKTOK_CHECK_FAILED');
    } finally { deadline.close(); }
  }

  const check=publishId=>followUp(publishId,false);
  const cancel=publishId=>followUp(publishId,true);
  return Object.freeze({siteId,connectionId,revision,subject,label,expiresAtMs,upload,check,cancel});
}
