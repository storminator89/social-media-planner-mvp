import {PlannerRepository} from '../data/repository.mjs';
import {boundedJSON, OAUTH_HTTP_HEADERS, trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {createDeadline} from '../oauth/x/http.mjs';
import {getMetaConnection} from './oauth-store.mjs';
import {createInstagramPublisher, InstagramPublishError} from './instagram-publish.mjs';
import {publishFacebookPagePost, FacebookPublishError} from './facebook-publish.mjs';
import {metaPublicationState,readMetaPublicationHistory,resolveMetaPublicationSource,validMetaPublicationSource} from './publication-history.mjs';
import {armScheduleJob,cancelScheduleJob,finishScheduleJob,hasConfirmedScheduleReceipt,hasManualScheduleReceipt,listScheduleJobs,readScheduleJob,reserveSchedulePoll,scheduleAvailability,scheduleCandidate,scheduleClaimGuard,scheduleReceipt} from './schedule-store.mjs';

const route = '/api/providers/meta/publishing/';
export const META_MEDIA_PREFIX = '/api/providers/meta/media/';
const keyPattern = /^[a-f0-9]{64}$/;
const mediaIdPattern = /^[A-Za-z0-9_-]{1,100}$/;
const maxMediaBytes = 2 * 1024 * 1024;
const reviewWindow = 5 * 60 * 1000;
const mediaWindow = 30 * 60 * 1000;
const instagramProcessingWindow = 5 * 60 * 1000;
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

function reviewRow(env, url, owner, id) {
  return env.DB.prepare('SELECT * FROM meta_publications WHERE site_origin=? AND owner_id=? AND id=?')
    .bind(url.origin, owner, id).first();
}

const publishingAvailable = env => env.TAKT_META_ENABLED === 'true' && env.TAKT_META_PUBLISHING_ENABLED === 'true';
const schedulingEnabled = env => publishingAvailable(env) && env.TAKT_META_SCHEDULING_ENABLED === 'true';

async function knownScheduleConflict(db,row) {
  if (await hasManualScheduleReceipt(db,row)) return 'META_ALREADY_MANUALLY_PUBLISHED';
  if (await hasConfirmedScheduleReceipt(db,row)) return 'META_DUPLICATE';
  return null;
}

function responseFor(row, {job = null, schedule = null} = {}) {
  if (job) return json(scheduleReceipt(job,row));
  const {id, provider, status, expires_at_ms, remote_id, warning} = row;
  if (status === 'review') {
    return json({
      id, provider, state: 'review', text: row.post_text, expiresAtMs: expires_at_ms,
      media: row.media_id ? {id: row.media_id, name: row.media_name} : null,
      target: {id: row.target_id, label: row.target_label}, ...(schedule ? {schedule} : {})
    });
  }
  const state = metaPublicationState(status);
  return json({id, provider, state, ...(remote_id ? {remoteId: remote_id} : {}), ...(warning ? {warning} : {})});
}

function validateCompose(body) {
  if (!body || Object.keys(body).sort().join(',') !== (Object.hasOwn(body,'source') ? 'mediaId,provider,source,text' : 'mediaId,provider,text') ||
      (Object.hasOwn(body,'source') && !validMetaPublicationSource(body.source)) ||
      !['facebook', 'instagram'].includes(body.provider) || typeof body.text !== 'string' ||
      body.text.length > 10000 || !body.text.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body.text) ||
      [...body.text].length > (body.provider === 'instagram' ? 2200 : 5000) ||
      (body.mediaId !== null && (typeof body.mediaId !== 'string' || !mediaIdPattern.test(body.mediaId))) ||
      (body.provider === 'instagram' && !body.mediaId) || (!body.text.trim() && !body.mediaId)) return false;
  return true;
}

async function loadAsset(env, owner, id, type, filename = null) {
  if (!env.BUCKET?.get) return null;
  const row = await new PlannerRepository(env.DB).getMedia(owner, id);
  const supported = type === 'instagram' ? ['image/jpeg'] : ['image/jpeg', 'image/png'];
  if (!row || !supported.includes(row.mime_type) || !Number.isSafeInteger(row.byte_size) ||
      row.byte_size < 1 || row.byte_size > maxMediaBytes ||
      (filename !== null && row.filename !== filename)) return null;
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
  const liveCredential = connection ? ` AND EXISTS (SELECT 1 FROM planner_meta_credentials AS credential
    WHERE credential.site_id=? AND credential.owner_id=? AND credential.connection_id=? AND credential.revision=? AND credential.expires_at_ms>?)` : '';
  const credentialChecks = connection ? [connection.siteId,row.owner_id,row.connection_id,row.connection_revision,now] : [];
  const scheduledClaim = job && connection ? scheduleClaimGuard(job,now) : {sql:'',values:[]};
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
    freshness + deduplication + liveCredential + scheduledClaim.sql + manualClaim
  ).bind(to,externalId,containerId,ticketHash,ticketExpiry,warning,now,firstWrite ? now+reviewWindow : 0,
    row.id,row.site_origin,row.owner_id,from,...checks,...credentialChecks,...scheduledClaim.values,...(manualClaim ? [now] : [])).run();
  return result?.meta?.changes === 1;
}

// Exact GET-only ticket. The owner and immutable asset reference come from the
// reviewed row, never from the image URL or from a visitor header.
export async function handleMetaMedia(request, env, {clock = Date.now} = {}) {
  const url = new URL(request.url);
  const token = url.pathname.slice(META_MEDIA_PREFIX.length);
  if (!url.pathname.startsWith(META_MEDIA_PREFIX) || request.method !== 'GET' || url.search || !keyPattern.test(token) ||
      env.TAKT_META_ENABLED !== 'true' || env.TAKT_META_PUBLISHING_ENABLED !== 'true' ||
      env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true') return fail(404, 'MEDIA_NOT_FOUND');
  try {
    const row = await env.DB.prepare(
      "SELECT owner_id,media_id,media_name,media_hash FROM meta_publications WHERE site_origin=? AND media_ticket_hash=? AND media_ticket_expires_at_ms>? AND provider='instagram' AND status IN ('preparing','processing','sending','published','unconfirmed') " +
      "AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id AND job.state<>'active')"
    ).bind(url.origin, await hash(token), clock()).first();
    if (!row) return fail(404, 'MEDIA_NOT_FOUND');
    const asset = await loadAsset(env,row.owner_id,row.media_id,'instagram',row.media_name);
    const bytes = asset && await assetBytes(env,asset);
    if (!bytes || await hash(bytes) !== row.media_hash) return fail(404, 'MEDIA_NOT_FOUND');
    return new Response(bytes, {headers: {
      ...OAUTH_HTTP_HEADERS, 'Content-Type': 'image/jpeg', 'Content-Length': String(bytes.length)
    }});
  } catch {
    return fail(404, 'MEDIA_NOT_FOUND');
  }
}

async function executePublication(env,row,connection,{action,transport,clock,job = null}) {
  const owner=row.owner_id;
  if (row.provider === 'facebook') {
    const asset = row.media_id ? await loadAsset(env,owner,row.media_id,row.provider,row.media_name) : null;
    const bytes = asset && await assetBytes(env,asset);
    if (row.media_id && (!bytes || await hash(bytes) !== row.media_hash)) return {status:400,code:'META_MEDIA_UNAVAILABLE'};
    if (!await transition(env,row,'review','sending',{now:clock(),connection,job})) return {claimFailed:true};
    try {
      const result = await publishFacebookPagePost({
        env: {TAKT_FACEBOOK_ENABLED:'true',TAKT_FACEBOOK_OWNER_ID:owner,
          TAKT_FACEBOOK_PAGE_ID:row.target_id,TAKT_FACEBOOK_PAGE_ACCESS_TOKEN:connection.pageAccessToken},
        owner,text:row.post_text,transport,apiVersion:connection.apiVersion,appSecret:env.TAKT_META_APP_SECRET,
        image:asset ? {bytes,mimeType:asset.mime_type,filename:asset.filename,altText:asset.alt_text} : null
      });
      await transition(env,row,'sending','published',{externalId:result.externalPostId,now:clock()});
    } catch (error) {
      await transition(env,row,'sending',error instanceof FacebookPublishError && error.outcome === 'rejected' ? 'rejected' : 'unconfirmed',{now:clock()});
    }
    return {};
  }

  const instagram = createInstagramPublisher({enabled:true,mediaOrigin:connection.siteOrigin,fetchImpl:transport,
    apiVersion:connection.apiVersion,appSecret:env.TAKT_META_APP_SECRET});
  if (action === 'submit') {
    const asset = await loadAsset(env,owner,row.media_id,'instagram',row.media_name);
    const bytes = asset && await assetBytes(env,asset);
    if (!bytes || await hash(bytes) !== row.media_hash) return {status:400,code:'META_MEDIA_UNAVAILABLE'};
    const ticket = randomKey();
    const ticketHash = await hash(ticket);
    const now = clock();
    if (!await transition(env,row,'review','preparing',{ticketHash,ticketExpiry:now+mediaWindow,now,connection,job})) return {claimFailed:true};
    try {
      const {containerId} = await instagram.createContainer({accountId:row.target_id,pageAccessToken:connection.pageAccessToken,
        caption:row.post_text,imagePath:META_MEDIA_PREFIX + ticket});
      await transition(env,row,'preparing','processing',{containerId,now:clock()});
    } catch (error) {
      await transition(env,row,'preparing',error instanceof InstagramPublishError && !error.outcomeUnknown ? 'rejected' : 'unconfirmed',{now:clock()});
    }
    return {};
  }
  const result = await instagram.getContainerStatus({containerId:row.container_id,pageAccessToken:connection.pageAccessToken});
  if (result.status === 'IN_PROGRESS') return {};
  if (result.status !== 'FINISHED') {
    await transition(env,row,'processing',result.status === 'PUBLISHED' ? 'unconfirmed' : 'rejected',{now:clock(),connection,job});
    return {};
  }
  if (!await transition(env,row,'processing','sending',{now:clock(),connection,job})) return {claimFailed:true};
  try {
    const published = await instagram.publishContainer({accountId:row.target_id,containerId:row.container_id,pageAccessToken:connection.pageAccessToken});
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
  if (job.deadline_at_ms<=now) { await block('META_SCHEDULE_MISSED','expired'); return; }
  if (job.scheduled_at_ms>now || job.state!=='active') return;
  const site={origin:job.site_origin};
  const row=await reviewRow(env,site,job.owner_id,job.id);
  if (!row || !['review','processing'].includes(row.status)) return;
  if (row.provider==='instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED!=='true') {
    await block('META_INSTAGRAM_MEDIA_DISABLED'); return;
  }
  if (row.status==='processing' && row.recorded_at_ms+instagramProcessingWindow<=now) {
    await block('META_INSTAGRAM_PROCESSING_TIMEOUT'); return;
  }
  const connection=await loadConnection(env,{owner:job.owner_id,siteOrigin:job.site_origin,clock});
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
  const latest=await reviewRow(env,site,job.owner_id,job.id);
  if (latest?.status!==row.status) return;
  if (job.deadline_at_ms<=clock()) { await block('META_SCHEDULE_MISSED','expired'); return; }
  const live=await loadConnection(env,{owner:job.owner_id,siteOrigin:job.site_origin,clock});
  if (!live || live.connectionId!==row.connection_id || live.revision!==row.connection_revision) { await block('META_CONNECTION_CHANGED'); return; }
  if (!await eligible()) { await block(await reason()); return; }
  if (row.status==='review') await block('META_DUPLICATE');
}

export async function handleMetaPublication(request, env, {
  transport = request => globalThis.fetch(request), clock = Date.now, loadConnection = getMetaConnection
} = {}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(route)) return null;
  const action = url.pathname.slice(route.length);
  if (!['preview','submit','advance','status','history','schedule','cancel'].includes(action)) return fail(404, 'NOT_FOUND');
  let owner;
  try {
    owner = trustedRequestOwner(request);
  } catch {
    return fail(401, 'SIGN_IN_REQUIRED');
  }
  const publishingEnabled = publishingAvailable(env);
  const enabled = schedulingEnabled(env);
  const read = action === 'status' || action === 'history' || action === 'schedule' && request.method === 'GET';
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
      const history=await listScheduleJobs(env.DB,url.origin,owner);
      return json({enabled,runnerReady:enabled && await scheduleAvailability(env.DB,url.origin,clock()),...history});
    }
    if (read) {
      const id=url.searchParams.get('id');
      if ([...url.searchParams].length !== 1 || !keyPattern.test(word(id))) return fail(400,'INVALID_REVIEW');
      const row = await reviewRow(env,url,owner,id);
      if (!row) return fail(404,'REVIEW_NOT_FOUND');
      const job=await readScheduleJob(env.DB,url.origin,owner,id);
      return row.status !== 'review' || publishingEnabled || job ? responseFor(row,{job}) : fail(404,'REVIEW_NOT_FOUND');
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
    if (action === 'preview') {
      if (!validateCompose(body)) return fail(400,'INVALID_POST');
      const connection = await loadConnection(env,{owner,siteOrigin:url.origin,clock});
      if (!connection) return fail(409,'META_CONNECTION_REQUIRED');
      if (body.provider === 'instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true') return fail(503,'META_INSTAGRAM_MEDIA_DISABLED');
      const target = targetInfo(connection,body.provider);
      if (!target.id) return fail(409,'META_TARGET_UNAVAILABLE');
      const asset = body.mediaId ? await loadAsset(env,owner,body.mediaId,body.provider) : null;
      const bytes = asset && await assetBytes(env,asset);
      if (body.mediaId && !bytes) return fail(400,'META_MEDIA_UNAVAILABLE');
      const source = body.source ? await resolveMetaPublicationSource(env.DB,owner,body) : null;
      if (body.source && !source) return fail(409,'META_SOURCE_CHANGED');
      const id = randomKey();
      const mediaHash = bytes && await hash(bytes);
      const fingerprint = await hash(JSON.stringify([body.text, mediaHash]));
      const expiresAt = clock() + reviewWindow;
      await env.DB.prepare("DELETE FROM meta_publications WHERE owner_id=? AND site_origin=? AND status='review' AND expires_at_ms<=? " +
        'AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id)')
        .bind(owner,url.origin,clock()).run();
      // The planner revision also guards insertion against a concurrent full snapshot write.
      const sourceGuard = source ? 'WHERE EXISTS (SELECT 1 FROM planner_profiles WHERE owner_id=? AND revision=?)' : '';
      const inserted = await env.DB.prepare(
        'INSERT INTO meta_publications(id,owner_id,site_origin,provider,connection_id,connection_revision,target_id,target_label,post_text,media_id,media_name,media_hash,fingerprint,expires_at_ms,status,source_post_id,source_variant_id,source_channel_id,source_revision) ' +
        "SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,'review',?,?,?,? " + sourceGuard
      ).bind(id,owner,url.origin,body.provider,connection.connectionId,connection.revision,target.id,target.label,
        body.text,body.mediaId,asset?.filename ?? null,mediaHash,fingerprint,expiresAt,
        source?.postId ?? null,source?.variantId ?? null,source?.channelId ?? null,source?.revision ?? null,
        ...(source ? [owner,source.revision] : [])).run();
      if (source && inserted?.meta?.changes === 0) return fail(409,'META_SOURCE_CHANGED');
      const row=await reviewRow(env,url,owner,id);
      const schedule=source && enabled && await scheduleAvailability(env.DB,url.origin,clock())
        ? await scheduleCandidate(env.DB,row,clock()) : null;
      return responseFor(row,{schedule});
    }

    if (!body || Object.keys(body).sort().join(',') !== 'confirm,id' || body.confirm !== true ||
        typeof body.id !== 'string' || !keyPattern.test(body.id)) return fail(400,'INVALID_CONFIRMATION');
    const row = await reviewRow(env,url,owner,body.id);
    if (!row) return fail(404,'REVIEW_NOT_FOUND');
    const job=await readScheduleJob(env.DB,url.origin,owner,row.id);
    if (action==='cancel') {
      if (!job) return fail(404,'REVIEW_NOT_FOUND');
      if (job.state!=='cancelled') await cancelScheduleJob(env.DB,{siteOrigin:url.origin,owner,id:row.id,now:clock()});
      const latest=await readScheduleJob(env.DB,url.origin,owner,row.id);
      if (latest?.state!=='cancelled') return fail(409,'META_SCHEDULE_CONFLICT');
      return responseFor(await reviewRow(env,url,owner,row.id),{job:latest});
    }
    if (job) return responseFor(row,{job});
    const connection=await loadConnection(env,{owner,siteOrigin:url.origin,clock});
    if (!connection) return fail(409,'META_CONNECTION_REQUIRED');
    if (row.provider === 'instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true') return fail(503,'META_INSTAGRAM_MEDIA_DISABLED');
    const currentTarget = targetInfo(connection,row.provider);
    if (connection.connectionId !== row.connection_id || connection.revision !== row.connection_revision ||
        currentTarget.id !== row.target_id) return fail(409,'META_CONNECTION_CHANGED');
    if (action==='schedule') {
      const now=clock();
      if (!enabled || !await scheduleAvailability(env.DB,url.origin,now)) return fail(503,'META_SCHEDULING_UNAVAILABLE');
      if (row.status!=='review') return fail(409,'META_SCHEDULE_CONFLICT');
      if (row.expires_at_ms<=now) return fail(409,'META_REVIEW_EXPIRED');
      const conflict=await knownScheduleConflict(env.DB,row);
      if (conflict) return fail(409,conflict);
      if (!await scheduleCandidate(env.DB,row,now)) return fail(409,'META_SCHEDULE_SOURCE_CHANGED');
      const armed=await armScheduleJob(env.DB,{row,connection,now});
      const existing=armed ?? await readScheduleJob(env.DB,url.origin,owner,row.id);
      return existing ? responseFor(await reviewRow(env,url,owner,row.id),{job:existing}) : fail(409,'META_SCHEDULE_CONFLICT');
    }
    if ((action === 'submit' && row.status !== 'review') || (action === 'advance' && row.status !== 'processing')) return responseFor(row);
    if (action === 'submit' && row.expires_at_ms <= clock()) return fail(409,'META_REVIEW_EXPIRED');

    const effect = await executePublication(env,row,connection,{action,transport,clock});
    if (effect.code) return fail(effect.status,effect.code);
    const current=await reviewRow(env,url,owner,row.id);
    if (!current) return fail(404,'REVIEW_NOT_FOUND');
    const armed = await readScheduleJob(env.DB,url.origin,owner,row.id);
    if (armed) return responseFor(current,{job:armed});
    if (!effect.claimFailed || current.status!==row.status) return responseFor(current);
    const live=await loadConnection(env,{owner,siteOrigin:url.origin,clock});
    if (!live || live.connectionId!==row.connection_id || live.revision!==row.connection_revision || action==='advance') {
      return fail(409,'META_CONNECTION_CHANGED');
    }
    return clock()>=current.expires_at_ms ? fail(409,'META_REVIEW_EXPIRED') : fail(409,'META_DUPLICATE');
  } catch {
    return fail(503,'META_REQUEST_UNCONFIRMED');
  }
}
