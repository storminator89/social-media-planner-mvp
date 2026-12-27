import {cloudMinutes,cloudTarget} from '../automation/cloud-config.mjs';
import {coversVideo} from '../automation/site-wakeups.mjs';
import {metaGrantTable} from '../instagram/direct-config.mjs';
import {PlannerRepository} from '../data/repository.mjs';
import {mediaRange} from '../data/api.mjs';
import {facebookTextKey,META_TEXT_LIMITS,metaMediaLimit,metaMediaSupported} from '../data/planner-targets.mjs';
import {boundedJSON, OAUTH_HTTP_HEADERS, trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {isMetaPostId} from './confirmed-posts.mjs';
import {META_GRAPH_ORIGIN,metaAppSecretProof} from './oauth-contract.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {hasMetaMediaStorage,isMetaOwner} from './oauth-contract.mjs';
import {getMetaConnection} from './oauth-store.mjs';
import {createInstagramPublisher, exactMediaOrigin, InstagramPublishError} from './instagram-publish.mjs';
import {publishFacebookPagePost, FacebookPublishError} from './facebook-publish.mjs';
import {metaPublicationState,readMetaPublicationHistory,resolveMetaPublicationSource,validMetaPublicationSource} from './publication-history.mjs';
import {facebookReelMode,nativeFacebookMode,armScheduleJob,assessSchedule,cancelScheduleJob,finishScheduleJob,hasConfirmedScheduleReceipt,hasManualScheduleReceipt,immediateSourceGuard,listScheduleJobs,readScheduleJob,reserveSchedulePoll,reviewSchedule,scheduleAvailability,scheduleClaimGuard,scheduleReceipt} from './schedule-store.mjs';

const route = '/api/providers/meta/publishing/';
export const META_MEDIA_PREFIX = '/api/providers/meta/media/';
const keyPattern = /^[a-f0-9]{64}$/;
const mediaIdPattern = /^[A-Za-z0-9_-]{1,100}$/;
const reviewWindow = 5 * 60 * 1000;
const mediaWindow = 30 * 60 * 1000;
const instagramProcessingWindow = 5 * 60 * 1000;
const reelProcessingWindow = 25 * 60 * 1000;
const word = value => String(value ?? '');

function json(value, status = 200) {
  return Response.json(value, {status, headers: OAUTH_HTTP_HEADERS});
}

function fail(status, code) {
  return json({error: {code}}, status);
}

function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function hash(value) {
  const digest = await crypto.subtle.digest('SHA-256', typeof value === 'string' ? new TextEncoder().encode(value) : value);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function reviewRow(env, siteOrigin, owner, id) {
  return env.DB.prepare('SELECT * FROM meta_publications WHERE site_origin=? AND owner_id=? AND id=?')
    .bind(siteOrigin, owner, id).first();
}

const publishingAvailable = env => env.TAKT_META_ENABLED === 'true' && env.TAKT_META_PUBLISHING_ENABLED === 'true';
const facebookScheduling = env => publishingAvailable(env) && env.TAKT_FACEBOOK_NATIVE_SCHEDULING_ENABLED === 'true';
export const schedulingEnabled = env => publishingAvailable(env) && env.TAKT_META_SCHEDULING_ENABLED === 'true';

async function knownScheduleConflict(db,row) {
  if (await hasManualScheduleReceipt(db,row)) return 'META_ALREADY_MANUALLY_PUBLISHED';
  if (await hasConfirmedScheduleReceipt(db,row)) return 'META_DUPLICATE';
  return null;
}

function responseFor(row, {job = null, schedule = null, scheduleIssue = null} = {}) {
  if (job) return json(scheduleReceipt(job,row));
  const {id, provider, status, expires_at_ms, remote_id, warning} = row;
  if (status === 'review') {
    return json({
      id, provider, state: 'review', text: row.post_text, expiresAtMs: expires_at_ms,
      media: row.media_id ? {id: row.media_id, name: row.media_name, ...(row.media_kind === 'reel' || facebookReelMode(row) ? {kind:'reel'} : {})} : null,
      target: {id: row.target_id, label: row.target_label}, ...(schedule ? {schedule} : scheduleIssue ? {scheduleIssue} : {})
    });
  }
  const state = metaPublicationState(status);
  return json({id, provider, state, ...(remote_id ? {remoteId: remote_id} : {}), ...(warning && state==='published' ? {warning} : {})});
}

// Partial references are never standalone posts. Check before reading media
// or polling Instagram, then repeat the same predicate in the write claim.
const plannerSource = row => row.source_post_id!=null || row.source_variant_id!=null ||
  row.source_channel_id!=null || row.source_revision!=null;

function currentSource(db,row) {
  return db.prepare(`SELECT 1 FROM meta_publications WHERE id=? AND site_origin=? AND owner_id=?
    AND ${immediateSourceGuard}`).bind(row.id,row.site_origin,row.owner_id).first();
}

async function sourceRefusal(env,row,now) {
  // The Instagram container exists, but no publish claim was taken. Keep a
  // receipt and revoke the media ticket instead of trapping it in processing.
  if (row.status==='processing') {
    const retired=await env.DB.prepare(`UPDATE meta_publications SET status='rejected',warning='META_SOURCE_CHANGED',
        media_ticket_hash=NULL,media_ticket_expires_at_ms=NULL,recorded_at_ms=?
      WHERE id=? AND site_origin=? AND owner_id=? AND status='processing' AND automation_review=0
        AND provider='instagram' AND NOT (${immediateSourceGuard})
        AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id)`)
      .bind(now,row.id,row.site_origin,row.owner_id).run();
    if (retired?.success===false || retired?.meta?.changes!==1) {
      const current=await reviewRow(env,row.site_origin,row.owner_id,row.id);
      return current && current.status!=='processing' ? responseFor(current) : fail(503,'META_REQUEST_UNCONFIRMED');
    }
  }
  return fail(409,await knownScheduleConflict(env.DB,row) ?? 'META_SOURCE_CHANGED');
}

export function validateCompose(body) {
  if (!body || Object.keys(body).sort().join(',') !== (Object.hasOwn(body,'source') ? 'mediaId,provider,source,text' : 'mediaId,provider,text') ||
      (Object.hasOwn(body,'source') && !validMetaPublicationSource(body.source)) ||
      !['facebook', 'instagram'].includes(body.provider) || typeof body.text !== 'string' ||
      body.text.length > 10000 || !body.text.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body.text) ||
      [...body.text].length > META_TEXT_LIMITS[body.provider] ||
      (body.mediaId !== null && (typeof body.mediaId !== 'string' || !mediaIdPattern.test(body.mediaId))) ||
      (body.provider === 'instagram' && !body.mediaId) || (!body.text.trim() && !body.mediaId)) return false;
  return true;
}

function mediaKind(asset) {
  return asset?.mime_type === 'video/mp4' ? 'reel' : 'image';
}

async function loadAsset(env, owner, id, type, filename = null, kind = null) {
  if (!hasMetaMediaStorage(env)) return null;
  const row = await new PlannerRepository(env.DB).getMedia(owner, id);
  if (!row || !metaMediaSupported(type,row.mime_type) || !Number.isSafeInteger(row.byte_size) ||
      row.byte_size < 1 || row.byte_size > metaMediaLimit(row.mime_type) ||
      (filename !== null && row.filename !== filename) || (kind !== null && mediaKind(row) !== kind)) return null;
  return row;
}

async function assetBytes(env, asset) {
  const deadline = createDeadline(5000);
  let reader;
  try {
    const object = await deadline.run(env.BUCKET.get(asset.object_key));
    if (!object || object.size !== asset.byte_size || !object.body?.getReader) {
      void object?.body?.cancel().catch(() => {});
      return null;
    }
    reader = object.body.getReader();
    const bytes = new Uint8Array(asset.byte_size);
    let offset = 0;
    for (;;) {
      const {done,value} = await deadline.run(reader.read());
      if (done) break;
      if (!(value instanceof Uint8Array) || offset + value.length > bytes.length) return null;
      bytes.set(value, offset);
      offset += value.length;
    }
    if (offset !== bytes.length) return null;
    if (asset.mime_type === 'video/mp4') {
      return bytes.length >= 12 && [102,116,121,112].every((byte,index) => bytes[4+index] === byte) ? bytes : null;
    }
    const signature = asset.mime_type === 'image/jpeg' ? [255,216,255] : [137,80,78,71,13,10,26,10];
    return signature.every((byte,index) => bytes[index] === byte) ? bytes : null;
  } finally {
    void reader?.cancel().catch(() => {});
    deadline.close();
  }
}

function targetInfo(connection, provider) {
  return provider === 'facebook' ? {id: connection.pageId, label: connection.pageName} :
    {id: connection.instagramAccountId, label: connection.instagramUsername ? '@' + connection.instagramUsername : 'Instagram'};
}

async function transition(env, row, from, to, {externalId = null, containerId = null, ticketHash = null, ticketExpiry = null, warning = null, now, connection = null, job = null}) {
  const firstWrite = from === 'review';
  const freshness = firstWrite && !job ? ' AND expires_at_ms>?' : '';
  const deduplication = firstWrite ? ` AND NOT EXISTS (
    SELECT 1 FROM meta_publications AS existing
    WHERE existing.site_origin=? AND existing.owner_id=? AND existing.provider=? AND existing.target_id=? AND existing.fingerprint=?
      AND existing.status IN ('preparing','processing','sending','unconfirmed','published')
      AND (existing.status<>'published' OR existing.expires_at_ms>?))` : '';
  const checks = firstWrite ? [...(job ? [] : [now]),row.site_origin,row.owner_id,row.provider,row.target_id,row.fingerprint,now] : [];
  const savedClaim = !job && connection && (firstWrite || to==='sending') && plannerSource(row);
  const targetCheck = savedClaim ? ` AND meta_publications.target_id=CASE WHEN meta_publications.provider='facebook'
    THEN credential.page_id ELSE credential.instagram_account_id END` : '';
  const liveCredential = connection ? ` AND EXISTS (SELECT 1 FROM ${metaGrantTable(connection)} AS credential
    WHERE credential.site_id=? AND credential.owner_id=? AND credential.connection_id=? AND credential.revision=?
      AND credential.expires_at_ms>?${targetCheck})` : '';
  const credentialChecks = connection ? [connection.siteId,row.owner_id,row.connection_id,row.connection_revision,now] : [];
  const scheduledClaim = job && connection ? scheduleClaimGuard(job,now,nativeFacebookMode(row)) : {sql:'',values:[]};
  const sourceClaim = savedClaim ? ` AND automation_review=0 AND ${immediateSourceGuard}` : '';
  const manualClaim = !job && connection ? ` AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS scheduled
    JOIN meta_publications AS reviewed ON reviewed.id=scheduled.id
    WHERE scheduled.site_origin=meta_publications.site_origin AND scheduled.owner_id=meta_publications.owner_id
      AND (scheduled.id=meta_publications.id OR (scheduled.state='active' AND scheduled.deadline_at_ms>?
        AND reviewed.provider=meta_publications.provider AND reviewed.target_id=meta_publications.target_id
        AND reviewed.status IN ('review','preparing','processing','sending')
        AND (reviewed.fingerprint=meta_publications.fingerprint OR (reviewed.source_post_id=meta_publications.source_post_id
          AND reviewed.source_channel_id=meta_publications.source_channel_id)))))` : '';
  const result = await env.DB.prepare(
    'UPDATE meta_publications SET status=?, remote_id=COALESCE(?,remote_id), container_id=COALESCE(?,container_id), ' +
    'media_ticket_hash=COALESCE(?,media_ticket_hash), media_ticket_expires_at_ms=COALESCE(?,media_ticket_expires_at_ms), warning=?, recorded_at_ms=? ' +
    ', expires_at_ms=MAX(expires_at_ms,?) WHERE id=? AND site_origin=? AND owner_id=? AND status=?' +
    freshness + deduplication + liveCredential + scheduledClaim.sql + manualClaim + sourceClaim
  ).bind(to,externalId,containerId,ticketHash,ticketExpiry,warning,now,firstWrite ? now+reviewWindow : 0,
    row.id,row.site_origin,row.owner_id,from,...checks,...credentialChecks,...scheduledClaim.values,...(manualClaim ? [now] : [])).run();
  return result?.success!==false && result?.meta?.changes === 1;
}

export function metaAutomationMediaOrigin(env) {
  const origin=env?.TAKT_AUTOMATION_API_ORIGIN;
  return exactMediaOrigin(origin) ? origin : null;
}

// The signed ticket records its owner, media kind and immutable asset reference.
export async function handleMetaMedia(request, env, {clock = Date.now,siteOrigin,automationOwner} = {}) {
  const url = new URL(request.url);
  const token = url.pathname.slice(META_MEDIA_PREFIX.length);
  if (!url.pathname.startsWith(META_MEDIA_PREFIX) || !['GET','HEAD'].includes(request.method) || url.search || !keyPattern.test(token) ||
      env.TAKT_META_ENABLED !== 'true' || env.TAKT_META_PUBLISHING_ENABLED !== 'true' ||
      env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true') return fail(404, 'MEDIA_NOT_FOUND');
  const viaRelay=automationOwner!==undefined;
  if (viaRelay && (url.origin!==metaAutomationMediaOrigin(env) || !exactMediaOrigin(siteOrigin) || !isMetaOwner(automationOwner))) {
    return fail(404,'MEDIA_NOT_FOUND');
  }
  const reviewScope = viaRelay ? ' AND owner_id=?' : '';
  try {
    const row = await env.DB.prepare(
      "SELECT * FROM meta_publications WHERE site_origin=? AND media_ticket_hash=? AND media_ticket_expires_at_ms>? AND provider='instagram' AND status IN ('preparing','processing','sending','published','unconfirmed') " +
      "AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id AND job.state<>'active')" + reviewScope
    ).bind(viaRelay ? siteOrigin : url.origin, await hash(token), clock(),...(viaRelay ? [automationOwner] : [])).first();
    if (!row) return fail(404, 'MEDIA_NOT_FOUND');
    const reel = row.media_kind === 'reel';
    if (!reel && request.method !== 'GET') return fail(404, 'MEDIA_NOT_FOUND');
    const asset = await loadAsset(env,row.owner_id,row.media_id,'instagram',row.media_name,reel?'reel':'image');
    const bytes = asset && await assetBytes(env,asset);
    if (!bytes || await hash(bytes) !== row.media_hash) return fail(404, 'MEDIA_NOT_FOUND');
    const headers = {...OAUTH_HTTP_HEADERS,'Content-Type':asset.mime_type,'Content-Length':String(bytes.length)};
    if(!reel) return new Response(bytes,{headers});
    headers['Accept-Ranges'] = 'bytes';
    if(request.method === 'HEAD') return new Response(null,{headers});
    const range = request.headers.has('If-Range') ? null : mediaRange(request.headers.get('Range'),bytes.length);
    if(range === false) return new Response(null,{status:416,headers:{...headers,'Content-Length':'0','Content-Range':`bytes */${bytes.length}`}});
    if(!range) return new Response(bytes,{headers});
    const {offset,length} = range;
    return new Response(bytes.subarray(offset,offset+length),{status:206,headers:{...headers,
      'Content-Length':String(length),'Content-Range':`bytes ${offset}-${offset+length-1}/${bytes.length}`}});
  } catch {
    return fail(404, 'MEDIA_NOT_FOUND');
  }
}

async function executePublication(env,row,connection,{action,transport,clock,job = null}) {
  const owner=row.owner_id;
  if (row.provider === 'facebook') {
    if (action==='advance') return {claimFailed:true};
    const native = !!job && nativeFacebookMode(row);
    const asset = row.media_id ? await loadAsset(env,owner,row.media_id,row.provider,row.media_name) : null;
    if ((asset?.mime_type==='video/mp4') !== (facebookReelMode(row))) return {status:400,code:'META_MEDIA_UNAVAILABLE'};
    const bytes = asset && await assetBytes(env,asset);
    if (row.media_id && (!bytes || await hash(bytes) !== row.media_hash)) return {status:400,code:'META_MEDIA_UNAVAILABLE'};
    if (!await transition(env,row,'review','sending',{now:clock(),connection,job})) return {claimFailed:true};
    try {
      const result = await publishFacebookPagePost({
        env: {TAKT_FACEBOOK_ENABLED:'true',TAKT_FACEBOOK_OWNER_ID:owner,
          TAKT_FACEBOOK_PAGE_ID:row.target_id,TAKT_FACEBOOK_PAGE_ACCESS_TOKEN:connection.pageAccessToken},
        scheduledAt:native ? Math.floor(job.scheduled_at_ms/1000) : null,
        owner,text:row.post_text,transport,timeoutMs:asset?.mime_type==='video/mp4'?30000:15000,apiVersion:connection.apiVersion,appSecret:env.TAKT_META_APP_SECRET,
        image:asset ? {bytes,mimeType:asset.mime_type,filename:asset.filename,altText:asset.alt_text} : null
      });
      if (result.videoId) await transition(env,row,'sending','processing',{containerId:result.videoId,warning:native?'FACEBOOK_NATIVE_REEL':'FACEBOOK_REEL',now:clock()});
      else if (native) await transition(env,row,'sending','processing',{containerId:result.externalPostId,warning:'FACEBOOK_NATIVE',now:clock()});
      else await transition(env,row,'sending','published',{externalId:result.externalPostId,now:clock()});
    } catch (error) {
      await transition(env,row,'sending',error instanceof FacebookPublishError && error.outcome === 'rejected' ? 'rejected' : 'unconfirmed',{now:clock()});
    }
    return {};
  }

  const reel = row.media_kind === 'reel';
  const relayOwner = env.TAKT_AUTOMATION_OWNER_ID;
  const relayOrigin = !relayOwner || relayOwner === owner ? metaAutomationMediaOrigin(env) : null;
  const mediaOrigin = relayOrigin ?? connection.siteOrigin;
  const direct=connection.instagramLogin===true;
  const instagram = createInstagramPublisher({enabled:true,mediaOrigin,fetchImpl:transport,instagramLogin:direct,
    apiVersion:connection.apiVersion,appSecret:direct?env.TAKT_INSTAGRAM_CLIENT_SECRET:env.TAKT_META_APP_SECRET});
  const instagramToken=direct?connection.userAccessToken:connection.pageAccessToken;
  if (action === 'submit') {
    const asset = await loadAsset(env,owner,row.media_id,'instagram',row.media_name,reel?'reel':'image');
    const bytes = asset && await assetBytes(env,asset);
    if (!bytes || await hash(bytes) !== row.media_hash) return {status:400,code:'META_MEDIA_UNAVAILABLE'};
    const ticket = randomKey();
    const ticketHash = await hash(ticket);
    const now = clock();
    if (!await transition(env,row,'review','preparing',{ticketHash,ticketExpiry:now+mediaWindow,now,connection,job})) return {claimFailed:true};
    try {
      const {containerId} = await instagram.createContainer({accountId:row.target_id,pageAccessToken:instagramToken,
        caption:row.post_text,[reel?'videoPath':'imagePath']:META_MEDIA_PREFIX + ticket});
      await transition(env,row,'preparing','processing',{containerId,now:clock()});
    } catch (error) {
      await transition(env,row,'preparing',error instanceof InstagramPublishError && !error.outcomeUnknown ? 'rejected' : 'unconfirmed',{now:clock()});
    }
    return {};
  }
  const result = await instagram.getContainerStatus({containerId:row.container_id,pageAccessToken:instagramToken});
  if (result.status === 'IN_PROGRESS') return {};
  if (result.status !== 'FINISHED') {
    await transition(env,row,'processing',result.status === 'PUBLISHED' ? 'unconfirmed' : 'rejected',{now:clock(),connection,job});
    return {};
  }
  if (!await transition(env,row,'processing','sending',{now:clock(),connection,job})) return {claimFailed:true};
  try {
    const published = await instagram.publishContainer({accountId:row.target_id,containerId:row.container_id,pageAccessToken:instagramToken});
    await transition(env,row,'sending','published',{externalId:published.remoteId,warning:published.warning,now:clock()});
  } catch (error) {
    await transition(env,row,'sending',error instanceof InstagramPublishError && !error.outcomeUnknown ? 'rejected' : 'unconfirmed',{now:clock()});
  }
  return {};
}

export async function runScheduledPublicationAttempt(env,job,{transport,clock=Date.now,loadConnection=getMetaConnection}={}) {
  if (!schedulingEnabled(env) || typeof transport !== 'function') return;
  const now=clock();
  const block=(reason,state='blocked')=>finishScheduleJob(env.DB,job,{state,reason,now:clock()});
  const row=await reviewRow(env,job.site_origin,job.owner_id,job.id);
  // A submitted Facebook Reel needs only a status read. Never resubmit or
  // report a cancellable job while Graph is already processing the upload.
  if(job.state==='active' && job.scheduled_at_ms<=now){
    if(row?.provider==='facebook' && row.status==='processing' && facebookReelMode(row)){
      await reconcileFacebook(env,{owner:job.owner_id,siteOrigin:job.site_origin,clock},job.id,loadConnection,transport);
      return;
    }
  }
  if (job.deadline_at_ms<=now) { await block('META_SCHEDULE_MISSED','expired'); return; }
  if (job.scheduled_at_ms>now || job.state!=='active') return;
  if (!row || nativeFacebookMode(row) || !['review','processing'].includes(row.status)) return;
  if (row.provider==='instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED!=='true') {
    await block('META_INSTAGRAM_MEDIA_DISABLED'); return;
  }
  const processingWindow = Math.max(row.media_kind === 'reel' ? reelProcessingWindow : instagramProcessingWindow,cloudMinutes(env)*120000);
  if (row.status==='processing' && row.recorded_at_ms+processingWindow<=now) {
    await block('META_INSTAGRAM_PROCESSING_TIMEOUT'); return;
  }
  const connection=await loadConnection(env,{owner:job.owner_id,siteOrigin:job.site_origin,clock,provider:row.provider});
  if (!connection || connection.connectionId!==row.connection_id || connection.revision!==row.connection_revision ||
      targetInfo(connection,row.provider).id!==row.target_id) { await block('META_CONNECTION_CHANGED'); return; }
  const eligible=async()=>{
    const {sql,values}=scheduleClaimGuard(job,clock());
    return env.DB.prepare('SELECT id FROM meta_publications WHERE id=? AND site_origin=? AND owner_id=?'+sql)
      .bind(row.id,row.site_origin,row.owner_id,...values).first();
  };
  const reason=async()=>await knownScheduleConflict(env.DB,row) ?? 'META_SCHEDULE_SOURCE_CHANGED';
  // Avoid reading media or polling a container when the job has already been cancelled or changed.
  if (!await eligible()) { await block(await reason()); return; }
  if (row.status==='processing' && !await reserveSchedulePoll(env.DB,job,clock())) return;
  const effect=await executePublication(env,row,connection,{action:row.status==='review'?'submit':'advance',transport,clock,job});
  if (effect.code) await block(effect.code);
  if (!effect.claimFailed) return;
  const latest=await reviewRow(env,job.site_origin,job.owner_id,job.id);
  if (latest?.status!==row.status) return;
  if (job.deadline_at_ms<=clock()) { await block('META_SCHEDULE_MISSED','expired'); return; }
  const live=await loadConnection(env,{owner:job.owner_id,siteOrigin:job.site_origin,clock,provider:row.provider});
  if (!live || live.connectionId!==row.connection_id || live.revision!==row.connection_revision) { await block('META_CONNECTION_CHANGED'); return; }
  if (!await eligible()) { await block(await reason()); return; }
  if (row.status==='review') await block('META_DUPLICATE');
}

export async function readMetaPublicationReceipt(env,{siteOrigin,owner,id}) {
  const row = await reviewRow(env,siteOrigin,owner,id);
  if (!row) return fail(404,'REVIEW_NOT_FOUND');
  const job=await readScheduleJob(env.DB,siteOrigin,owner,id);
  return row.status !== 'review' || publishingAvailable(env) || job ? responseFor(row,{job}) : fail(404,'REVIEW_NOT_FOUND');
}

async function refreshAutomationReview(env,row,body,{siteOrigin,owner,clock,loadConnection}) {
  if (!publishingAvailable(env)) return fail(503,'META_PUBLISHING_DISABLED');
  const {connection,failure}=await liveReviewConnection(env,row,{siteOrigin,owner,clock,loadConnection});
  if (failure) return failure;
  const source=await resolveMetaPublicationSource(env.DB,owner,body);
  if (!source || source.variantId!==row.source_variant_id) return fail(409,'META_SOURCE_CHANGED');
  const asset=row.media_id ? await loadAsset(env,owner,row.media_id,row.provider,row.media_name,facebookReelMode(row)?'reel':row.media_kind ?? 'image') : null;
  const bytes=asset && await assetBytes(env,asset);
  if (row.media_id && !bytes) return fail(400,'META_MEDIA_UNAVAILABLE');
  const mediaHash=bytes && await hash(bytes);
  if (mediaHash!==row.media_hash || await hash(JSON.stringify([body.text,mediaHash]))!==row.fingerprint) {
    return fail(409,'META_SOURCE_CHANGED');
  }
  const now=clock();
  await env.DB.prepare(`UPDATE meta_publications SET source_revision=?,expires_at_ms=?
    WHERE id=? AND site_origin=? AND owner_id=? AND status='review' AND automation_review=1
      AND source_revision=? AND source_variant_id=? AND fingerprint=? AND connection_id=? AND connection_revision=?
      AND EXISTS (SELECT 1 FROM planner_profiles WHERE owner_id=? AND revision=?)
      AND EXISTS (SELECT 1 FROM ${metaGrantTable(connection)} WHERE site_id=? AND owner_id=? AND connection_id=? AND revision=? AND expires_at_ms>?)
      AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id)`)
    .bind(source.revision,now+reviewWindow,row.id,siteOrigin,owner,
      row.source_revision,source.variantId,row.fingerprint,row.connection_id,row.connection_revision,
      owner,source.revision,connection.siteId,owner,row.connection_id,row.connection_revision,now).run();
  const latest=await reviewRow(env,siteOrigin,owner,row.id);
  if (!latest) return fail(409,'META_SOURCE_CHANGED');
  const job=await readScheduleJob(env.DB,siteOrigin,owner,row.id);
  if (job || latest.status!=='review') return responseFor(latest,{job});
  return latest.source_revision===source.revision && latest.expires_at_ms>now
    ? responseFor(latest)
    : fail(409,'META_SOURCE_CHANGED');
}

export async function prepareMetaPublicationReview(env,{siteOrigin,owner,body,clock,loadConnection,publicationId = null}) {
  if (!validateCompose(body) || (publicationId !== null && (!keyPattern.test(word(publicationId)) || !body.source))) {
    return fail(400,'INVALID_POST');
  }
  const exactSource = row => row.automation_review===1 && row.provider===body.provider && row.post_text===body.text && row.media_id===body.mediaId &&
    row.source_post_id===body.source.postId && row.source_channel_id===body.source.channelId;
  async function existingReceipt(row) {
    if (!exactSource(row)) return fail(409,'META_AUTOMATION_CONFLICT');
    const job=await readScheduleJob(env.DB,siteOrigin,owner,row.id);
    if (job || row.status!=='review' || row.source_revision===body.source.revision && row.expires_at_ms>clock()) {
      return responseFor(row,{job});
    }
    return refreshAutomationReview(env,row,body,{siteOrigin,owner,clock,loadConnection});
  }
  if (publicationId !== null) {
    const previous=await reviewRow(env,siteOrigin,owner,publicationId);
    if (previous) return existingReceipt(previous);
  }
  if (!publishingAvailable(env)) return fail(503,'META_PUBLISHING_DISABLED');
  const connection = await loadConnection(env,{owner,siteOrigin,clock,provider:body.provider});
  if (!connection) return fail(409,'META_CONNECTION_REQUIRED');
  if (body.provider === 'instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true') return fail(503,'META_INSTAGRAM_MEDIA_DISABLED');
  const target = targetInfo(connection,body.provider);
  if (!target.id) return fail(409,'META_TARGET_UNAVAILABLE');
  const asset = body.mediaId ? await loadAsset(env,owner,body.mediaId,body.provider) : null;
  const bytes = asset && await assetBytes(env,asset);
  if (body.mediaId && !bytes) return fail(400,'META_MEDIA_UNAVAILABLE');
  const source = body.source ? await resolveMetaPublicationSource(env.DB,owner,body) : null;
  if (body.source && !source) return fail(409,'META_SOURCE_CHANGED');
  const id = publicationId ?? randomKey();
  const mediaHash = bytes && await hash(bytes);
  const fingerprint = await hash(JSON.stringify([body.text, mediaHash]));
  const expiresAt = clock() + reviewWindow;
  await env.DB.prepare("DELETE FROM meta_publications WHERE owner_id=? AND site_origin=? AND status='review' AND automation_review=0 AND expires_at_ms<=? " +
    'AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id)')
    .bind(owner,siteOrigin,clock()).run();
  // The planner revision also guards insertion against a concurrent full snapshot write.
  const sourceGuard = source ? 'WHERE EXISTS (SELECT 1 FROM planner_profiles WHERE owner_id=? AND revision=?)' : '';
  // The legacy media_kind CHECK reserves 'reel' for Instagram. Keep the
  // Facebook dispatch mode in the same column as FACEBOOK_NATIVE.
  const fbReel = body.provider==='facebook' && mediaKind(asset)==='reel';
  if(fbReel && publicationId!==null)return fail(400,'META_MEDIA_UNAVAILABLE');
  const native = (!fbReel || cloudMinutes(env)>0) && source && publicationId===null && body.provider==='facebook' && facebookScheduling(env);
  const automationColumn = publicationId === null ? '' : ',automation_review';
  const automationValue = publicationId === null ? '' : ',1';
  const reel = !fbReel && mediaKind(asset) === 'reel';
  const inserted = await env.DB.prepare(
    'INSERT INTO meta_publications(id,owner_id,site_origin,provider,connection_id,connection_revision,target_id,target_label,post_text,media_id,media_name,media_hash,fingerprint,expires_at_ms,status,warning,source_post_id,source_variant_id,source_channel_id,source_revision' + automationColumn + (reel ? ',media_kind)' : ')') + ' ' +
    "SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,'review',?,?,?,?,?" + automationValue + (reel ? ",'reel' " : ' ') + sourceGuard +
    (publicationId === null ? '' : ' ON CONFLICT(id) DO NOTHING')
  ).bind(id,owner,siteOrigin,body.provider,connection.connectionId,connection.revision,target.id,target.label,
    body.text,body.mediaId,asset?.filename ?? null,mediaHash,fingerprint,expiresAt,fbReel ? (native?'FACEBOOK_NATIVE_REEL':'FACEBOOK_REEL') : native ? 'FACEBOOK_NATIVE' : null,
    source?.postId ?? null,source?.variantId ?? null,source?.channelId ?? null,source?.revision ?? null,
    ...(source ? [owner,source.revision] : [])).run();
  const row=await reviewRow(env,siteOrigin,owner,id);
  if (source && inserted?.meta?.changes === 0) {
    return publicationId !== null && row ? existingReceipt(row) : fail(409,'META_SOURCE_CHANGED');
  }
  const timing=publicationId === null && source
    ? await reviewSchedule(env.DB,row,{enabled:native || schedulingEnabled(env),connection,clock,env}) : {};
  return responseFor(row,timing);
}

async function liveReviewConnection(env,row,{siteOrigin,owner,clock,loadConnection}) {
  const connection=await loadConnection(env,{owner,siteOrigin,clock,provider:row.provider});
  if (!connection) return {failure:fail(409,'META_CONNECTION_REQUIRED')};
  if (row.provider === 'instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true') return {failure:fail(503,'META_INSTAGRAM_MEDIA_DISABLED')};
  const currentTarget = targetInfo(connection,row.provider);
  if (connection.connectionId !== row.connection_id || connection.revision !== row.connection_revision ||
      currentTarget.id !== row.target_id) return {failure:fail(409,'META_CONNECTION_CHANGED')};
  return {connection};
}

const timingErrors = {
  facebook_too_soon:'META_FACEBOOK_TOO_SOON',reel_too_far:'META_FACEBOOK_REEL_TOO_FAR',
  too_soon:'META_SCHEDULE_TOO_SOON', too_late:'META_SCHEDULE_TOO_FAR', access_expires:'META_SCHEDULE_ACCESS_EXPIRES'
};

export async function scheduleMetaPublicationReview(env,{siteOrigin,owner,id,clock,loadConnection,transport,immediate = false,automation = false}) {
  const row=await reviewRow(env,siteOrigin,owner,id);
  if (!row) return fail(404,'REVIEW_NOT_FOUND');
  const job=await readScheduleJob(env.DB,siteOrigin,owner,id);
  if (job) return responseFor(row,{job});
  if(facebookReelMode(row) && (automation||immediate)) return fail(409,'META_SCHEDULE_CONFLICT');
  if ((row.automation_review===1)!==automation) return fail(409,'META_AUTOMATION_CONFLICT');
  const {connection,failure}=await liveReviewConnection(env,row,{siteOrigin,owner,clock,loadConnection});
  if (failure) return failure;
  const now=clock();
  const native = nativeFacebookMode(row);
  if (native ? (automation || immediate || row.provider!=='facebook' || !facebookScheduling(env)) :
      !schedulingEnabled(env)) return fail(503,'META_SCHEDULING_UNAVAILABLE');
  if (row.status!=='review') return fail(409,'META_SCHEDULE_CONFLICT');
  if (row.expires_at_ms<=now) return fail(409,'META_REVIEW_EXPIRED');
  if (row.media_id && !hasMetaMediaStorage(env)) return fail(400,'META_MEDIA_UNAVAILABLE');
  const conflict=await knownScheduleConflict(env.DB,row);
  if (conflict) return fail(409,conflict);
  const interactive=!automation && !immediate;
  const checkedAt=interactive ? clock() : now;
  const timing=await assessSchedule(env.DB,row,checkedAt,{immediate,connection:interactive ? connection : null});
  if (!timing.schedule) return fail(409,(interactive && timingErrors[timing.scheduleIssue]) || 'META_SCHEDULE_SOURCE_CHANGED');
  if (!native && (!cloudTarget(env,row) || (!coversVideo(env,row,timing.schedule.scheduledAt) && !await scheduleAvailability(env.DB,siteOrigin,clock(),env))))
    return fail(503,'META_SCHEDULING_UNAVAILABLE');
  const armed=await armScheduleJob(env.DB,{row,connection,now:interactive ? clock() : now,immediate});
  if (armed && native) {
    // Only the winner of the guarded review -> sending transition contacts Meta.
    const effect=await executePublication(env,row,connection,{action:'schedule',transport,clock,job:armed});
    if (effect.code || effect.claimFailed) {
      await transition(env,row,'review','rejected',{now:clock()});
    }
  }
  const existing=armed ?? await readScheduleJob(env.DB,siteOrigin,owner,row.id);
  if (existing) return responseFor(await reviewRow(env,siteOrigin,owner,row.id),{job:existing});
  // The transactional grant/time check may have lost a race after the preview.
  if (interactive) {
    const retry=await assessSchedule(env.DB,row,clock(),{connection});
    if (timingErrors[retry.scheduleIssue]) return fail(409,timingErrors[retry.scheduleIssue]);
  }
  return fail(409,'META_SCHEDULE_CONFLICT');
}

// A scheduled Graph ID does not prove publication. Never retry the POST on a read.
async function reconcileFacebook(env,scope,id,loadConnection,transport) {
  const row=await reviewRow(env,scope.siteOrigin,scope.owner,id);
  const reel=facebookReelMode(row);
  if (row?.provider!=='facebook' || row.status!=='processing') return;
  if (reel ? !/^[1-9]\d{0,30}$/.test(row.container_id) : row.warning!=='FACEBOOK_NATIVE' ||
      !/^\d{1,40}_\d{1,40}$/.test(row.container_id) || !row.container_id.startsWith(row.target_id+'_')) return;
  const deadline=createDeadline(6000);
  try {
    const connection=await loadConnection(env,{...scope,provider:'facebook'});
    if (connection?.pageId!==row.target_id || !/^v(?:25|26|27)\.0$/.test(connection.apiVersion)) return;
    const send=createHTTP(transport,{requestCache:false,requestRedirect:'manual'});
    const proof=await metaAppSecretProof(env.TAKT_META_APP_SECRET,connection.pageAccessToken);
    const query=new URLSearchParams({fields:reel?'id,status':'id,is_published',appsecret_proof:proof});
    const {status,body}=await send(META_GRAPH_ORIGIN+'/'+connection.apiVersion+'/'+row.container_id+'?'+query,
      {method:'GET',headers:{Authorization:'Bearer '+connection.pageAccessToken,Accept:'application/json','Cache-Control':'no-store'}},deadline);
    if (reel) {
      if(status!==200 || body.error || body.id!==row.container_id)return;
      const video=body.status;
      const phase=video?.publishing_phase;
      const published=phase?.publish_status==='published' || (!nativeFacebookMode(row) && phase?.publish_status===undefined);
      if(published && ['complete','completed'].includes(phase?.status) && video.video_status==='ready')
        await transition(env,row,'processing','published',{externalId:body.id,warning:'FACEBOOK_REEL',now:scope.clock()});
      else if(video?.video_status==='error' || phase?.status==='error' || phase?.publish_status==='error')
        await transition(env,row,'processing','rejected',{now:scope.clock()});
      return;
    }
    if (status===200 && !body.error && body.id===row.container_id && body.is_published===true)
      await transition(env,row,'processing','published',{externalId:body.id,now:scope.clock()});
  } catch { /* Keep the last confirmed state while Graph is unavailable. */ }
  finally { deadline.close(); }
}

// Published snapshots remain immutable. Read and edit the Page post by its
// confirmed Graph ID, never by a client-supplied destination or draft ID.
async function facebookMessage(env,{scope,id,body,loadConnection,transport}) {
  const row=await reviewRow(env,scope.siteOrigin,scope.owner,id);
  if(row?.status!=='published' || row.provider!=='facebook' || !isMetaPostId('facebook',row.target_id,row.remote_id))
    return fail(404,'REVIEW_NOT_FOUND');
  const connection=await loadConnection(env,scope);
  if(!connection || connection.pageId!==row.target_id || !/^v(?:25|26|27)\.0$/.test(connection.apiVersion))
    return fail(409,'META_CONNECTION_REQUIRED');
  const deadline=createDeadline(12000);
  let attempted=false;
  try {
    const send=createHTTP(transport,{requestCache:false,requestRedirect:'manual'});
    const proof=await metaAppSecretProof(env.TAKT_META_APP_SECRET,connection.pageAccessToken);
    const endpoint=META_GRAPH_ORIGIN+'/'+connection.apiVersion+'/'+row.remote_id;
    const headers={Accept:'application/json',Authorization:'Bearer '+connection.pageAccessToken,'Cache-Control':'no-store'};
    async function read() {
      const query=new URLSearchParams({fields:'id,message',appsecret_proof:proof});
      const {status,body:data}=await send(endpoint+'?'+query,{method:'GET',headers},deadline);
      if(status!==200 || data.error || data.id!==row.remote_id ||
         data.message!==undefined && typeof data.message!=='string')throw Error('Read failed');
      const text=data.message ?? '';
      if(!text && !row.media_id)throw Error('No message');
      const version=await hash(JSON.stringify([id,row.remote_id,connection.connectionId,connection.revision,facebookTextKey(text)]));
      return {id,remoteId:row.remote_id,text,version};
    }
    const current=await read();
    if(!body)return json(current);
    const requested=facebookTextKey(body.text);
    if(facebookTextKey(current.text)===requested)return json(current);
    if(current.version!==body.version)return fail(409,'FACEBOOK_EDIT_CONFLICT');
    const active=await loadConnection(env,scope);
    if(active?.connectionId!==connection.connectionId || active.revision!==connection.revision || active.pageId!==row.target_id)
      return fail(409,'META_CONNECTION_CHANGED');
    attempted=true;
    // A lost response must never replay a write. Re-read the same post.
    const result=await send(endpoint,{method:'POST',headers,
      body:new URLSearchParams({message:body.text,appsecret_proof:proof})},deadline).catch(()=>null);
    if([400,401,403].includes(result?.status) && result.body.error)
      return fail(403,'FACEBOOK_EDIT_DENIED');
    // A successful Graph write may still be followed by the old cached
    // message. Retry reads only. Never replay a mutation on an uncertain reply.
    for(const delay of [0,500,1500,3000]){
      if(delay)await deadline.run(new Promise(resolve=>setTimeout(resolve,delay)));
      const latest=await read();
      if(facebookTextKey(latest.text)===requested)return json(latest);
      if(latest.version!==current.version)break;
    }
    return fail(502,'FACEBOOK_EDIT_UNCONFIRMED');
  } catch {
    return fail(503,attempted?'FACEBOOK_EDIT_UNCONFIRMED':'FACEBOOK_READ_FAILED');
  } finally {deadline.close();}
}

export async function handleMetaPublication(request, env, {
  transport = request => globalThis.fetch(request), clock = Date.now, loadConnection = getMetaConnection
} = {}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(route)) return null;
  const action = url.pathname.slice(route.length);
  if (!['preview','submit','advance','status','published','current','update','history','schedule','cancel'].includes(action)) return fail(404, 'NOT_FOUND');
  let owner;
  try {
    owner = trustedRequestOwner(request);
  } catch {
    return fail(401, 'SIGN_IN_REQUIRED');
  }
  const publishingEnabled = publishingAvailable(env);
  const enabled = schedulingEnabled(env);
  const read = action === 'current' || action === 'published' || action === 'status' || action === 'history' || action === 'schedule' && request.method === 'GET';
  if (!read && action !== 'cancel' && !publishingEnabled) return fail(503, 'META_PUBLISHING_DISABLED');
  if (request.method !== (read ? 'GET' : 'POST')) return fail(405,'METHOD_NOT_ALLOWED');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
      (read ? request.headers.has('Origin') && request.headers.get('Origin') !== url.origin :
        url.search || request.headers.get('Origin') !== url.origin || request.headers.get('X-Planner-Request') !== '1')) {
    return fail(403,'CROSS_ORIGIN_REQUEST');
  }
  try {
    if (action === 'history') {
      if (url.search) return fail(400,'INVALID_REQUEST');
      return json(await readMetaPublicationHistory(env.DB,url.origin,owner));
    }
    if (action === 'schedule' && read) {
      if (url.search) return fail(400,'INVALID_REQUEST');
      let history=await listScheduleJobs(env.DB,url.origin,owner);
      const due=history.jobs.filter(job=>job.provider==='facebook' && (job.state==='processing'||job.nativeFacebook && job.state==='scheduled') && Date.parse(job.scheduledAt)<=clock());
      if (publishingEnabled && due.length) {
        await Promise.all(due.slice(0,4).map(job=>reconcileFacebook(env,{owner,siteOrigin:url.origin,clock},job.id,loadConnection,transport)));
        history=await listScheduleJobs(env.DB,url.origin,owner);
      }
      return json({enabled,...(enabled && cloudMinutes(env) ? {cloudMinutes:cloudMinutes(env)} : enabled && env.TAKT_SITE_WAKEUPS ? {siteWakeups:true} : {}),...(facebookScheduling(env) ? {nativeFacebook:true} : {}),runnerReady:enabled && await scheduleAvailability(env.DB,url.origin,clock(),env),...history});
    }
    if (read) {
      const id=url.searchParams.get('id');
      if ([...url.searchParams].length !== 1 || !keyPattern.test(word(id))) return fail(400,'INVALID_REVIEW');
      if (action === 'current') {
        if (!publishingEnabled) return fail(503,'META_PUBLISHING_DISABLED');
        return await facebookMessage(env,{scope:{owner,siteOrigin:url.origin,clock,provider:'facebook'},id,loadConnection,transport});
      }
      if (action === 'published') {
        // Use the immutable send record even after edits, disconnects or a new Page selection.
        const row = await reviewRow(env,url.origin,owner,id);
        if (row?.status !== 'published' || !row.remote_id) return fail(404,'REVIEW_NOT_FOUND');
        const media = row.media_id && mediaIdPattern.test(row.media_id)
          ? await loadAsset(env,owner,row.media_id,row.provider,row.media_name,facebookReelMode(row)?'reel':row.media_kind ?? 'image').catch(()=>null)
          : null;
        return json({id,provider:row.provider,remoteId:row.remote_id,target:row.target_label,
          recordedAt:row.recorded_at_ms || null,text:row.warning==='CAPTION_NOT_ATTACHED' ? '' : row.post_text,
          media:media ? {id:media.id,type:media.mime_type,name:media.filename,alt:media.alt_text} : null,
          mediaMissing:!!row.media_id && !media});
      }
      if (publishingEnabled) await reconcileFacebook(env,{owner,siteOrigin:url.origin,clock},id,loadConnection,transport);
      return await readMetaPublicationReceipt(env,{siteOrigin:url.origin,owner,id});
    }
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') ?? '')) {
      return fail(415,'JSON_REQUIRED');
    }
    let body;
    try {
      body = await boundedJSON(request, 24 * 1024);
    } catch (error) {
      return fail(error.status || 400,'INVALID_REQUEST');
    }
    if (action === 'update') {
      if(!body || Object.keys(body).sort().join(',')!=='confirm,id,text,version' || body.confirm!==true ||
         typeof body.id!=='string' || !keyPattern.test(body.id) || typeof body.version!=='string' || !keyPattern.test(body.version) ||
         typeof body.text!=='string' || !body.text.trim() || !body.text.isWellFormed() ||
         !validateCompose({provider:'facebook',text:body.text,mediaId:null}))
        return fail(400,'INVALID_CONFIRMATION');
      return await facebookMessage(env,{scope:{owner,siteOrigin:url.origin,clock,provider:'facebook'},id:body.id,body,loadConnection,transport});
    }
    if (action === 'preview') return await prepareMetaPublicationReview(env,{siteOrigin:url.origin,owner,body,clock,loadConnection});

    if (!body || Object.keys(body).sort().join(',') !== 'confirm,id' || body.confirm !== true ||
        typeof body.id !== 'string' || !keyPattern.test(body.id)) return fail(400,'INVALID_CONFIRMATION');
    if (action==='schedule') return await scheduleMetaPublicationReview(env,{siteOrigin:url.origin,owner,id:body.id,clock,loadConnection,transport});
    const row = await reviewRow(env,url.origin,owner,body.id);
    if (!row) return fail(404,'REVIEW_NOT_FOUND');
    const job=await readScheduleJob(env.DB,url.origin,owner,row.id);
    if (action==='cancel') {
      if (!job) return fail(404,'REVIEW_NOT_FOUND');
      if (job.state!=='cancelled') await cancelScheduleJob(env.DB,{siteOrigin:url.origin,owner,id:row.id,now:clock()});
      const latest=await readScheduleJob(env.DB,url.origin,owner,row.id);
      if (latest?.state!=='cancelled') return fail(409,'META_SCHEDULE_CONFLICT');
      return responseFor(await reviewRow(env,url.origin,owner,row.id),{job:latest});
    }
    if (job) return responseFor(row,{job});
    if (row.automation_review===1) return fail(409,'META_AUTOMATION_CONFLICT');
    const {connection,failure}=await liveReviewConnection(env,row,{siteOrigin:url.origin,owner,clock,loadConnection});
    if (failure) return failure;
    if ((action === 'submit' && row.status !== 'review') || (action === 'advance' && row.status !== 'processing')) return responseFor(row);
    if (action==='advance' && row.provider==='facebook') {
      await reconcileFacebook(env,{owner,siteOrigin:url.origin,clock},row.id,loadConnection,transport);
      return await readMetaPublicationReceipt(env,{siteOrigin:url.origin,owner,id:row.id});
    }
    if (action === 'submit' && row.expires_at_ms <= clock()) return fail(409,'META_REVIEW_EXPIRED');

    const ready=!plannerSource(row) || await currentSource(env.DB,row);
    const effect = ready ? await executePublication(env,row,connection,{action,transport,clock}) : {claimFailed:true};
    if (effect.code) return fail(effect.status,effect.code);
    const current=await reviewRow(env,url.origin,owner,row.id);
    if (!current) return fail(404,'REVIEW_NOT_FOUND');
    const armed = await readScheduleJob(env.DB,url.origin,owner,row.id);
    if (armed) return responseFor(current,{job:armed});
    if (!effect.claimFailed || current.status!==row.status) return responseFor(current);
    if (!ready || plannerSource(row) && !await currentSource(env.DB,row)) return await sourceRefusal(env,row,clock());
    const live=await loadConnection(env,{owner,siteOrigin:url.origin,clock,provider:row.provider});
    if (!live || live.connectionId!==row.connection_id || live.revision!==row.connection_revision ||
        targetInfo(live,row.provider).id!==row.target_id || action==='advance') {
      return fail(409,'META_CONNECTION_CHANGED');
    }
    return clock()>=current.expires_at_ms ? fail(409,'META_REVIEW_EXPIRED') : fail(409,'META_DUPLICATE');
  } catch {
    return fail(503,'META_REQUEST_UNCONFIRMED');
  }
}
