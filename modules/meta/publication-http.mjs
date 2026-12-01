import {PlannerRepository} from '../data/repository.mjs';
import {boundedJSON, OAUTH_HTTP_HEADERS, trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {createDeadline} from '../oauth/x/http.mjs';
import {getMetaConnection} from './oauth-store.mjs';
import {createInstagramPublisher, InstagramPublishError} from './instagram-publish.mjs';
import {publishFacebookPagePost, FacebookPublishError} from './facebook-publish.mjs';
import {metaPublicationState,readMetaPublicationHistory,resolveMetaPublicationSource,validMetaPublicationSource} from './publication-history.mjs';

const route = '/api/providers/meta/publishing/';
export const META_MEDIA_PREFIX = '/api/providers/meta/media/';
const keyPattern = /^[a-f0-9]{64}$/;
const mediaIdPattern = /^[A-Za-z0-9_-]{1,100}$/;
const maxMediaBytes = 2 * 1024 * 1024;
const reviewWindow = 5 * 60 * 1000;
const mediaWindow = 30 * 60 * 1000;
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

function responseFor(row) {
  const {id, provider, status, expires_at_ms, remote_id, warning} = row;
  if (status === 'review') {
    return json({
      id, provider, state: 'review', text: row.post_text, expiresAtMs: expires_at_ms,
      media: row.media_id ? {id: row.media_id, name: row.media_name} : null,
      target: {id: row.target_id, label: row.target_label}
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

async function transition(env, row, from, to, {externalId = null, containerId = null, ticketHash = null, ticketExpiry = null, warning = null, now, connection = null}) {
  const firstWrite = from === 'review';
  const claimChecks = firstWrite ? ` AND expires_at_ms>? AND NOT EXISTS (
    SELECT 1 FROM meta_publications AS existing
    WHERE existing.site_origin=? AND existing.owner_id=? AND existing.provider=? AND existing.target_id=? AND existing.fingerprint=?
      AND existing.status IN ('preparing','processing','sending','unconfirmed','published')
      AND (existing.status<>'published' OR existing.expires_at_ms>?))` : '';
  const checks = firstWrite ? [now,row.site_origin,row.owner_id,row.provider,row.target_id,row.fingerprint,now] : [];
  const liveCredential = connection ? ` AND EXISTS (SELECT 1 FROM planner_meta_credentials AS credential
    WHERE credential.site_id=? AND credential.owner_id=? AND credential.connection_id=? AND credential.revision=? AND credential.expires_at_ms>?)` : '';
  const credentialChecks = connection ? [connection.siteId,row.owner_id,row.connection_id,row.connection_revision,now] : [];
  const result = await env.DB.prepare(
    'UPDATE meta_publications SET status=?, remote_id=COALESCE(?,remote_id), container_id=COALESCE(?,container_id), ' +
    'media_ticket_hash=COALESCE(?,media_ticket_hash), media_ticket_expires_at_ms=COALESCE(?,media_ticket_expires_at_ms), warning=?, recorded_at_ms=? ' +
    'WHERE id=? AND site_origin=? AND owner_id=? AND status=?' + claimChecks + liveCredential
  ).bind(to,externalId,containerId,ticketHash,ticketExpiry,warning,now,row.id,row.site_origin,row.owner_id,from,...checks,...credentialChecks).run();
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
      "SELECT owner_id,media_id,media_name,media_hash FROM meta_publications WHERE site_origin=? AND media_ticket_hash=? AND media_ticket_expires_at_ms>? AND provider='instagram' AND status IN ('preparing','processing','sending','published','unconfirmed')"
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

export async function handleMetaPublication(request, env, {
  transport = request => globalThis.fetch(request), clock = Date.now, loadConnection = getMetaConnection
} = {}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(route)) return null;
  const action = url.pathname.slice(route.length);
  if (!['preview','submit','advance','status','history'].includes(action)) return fail(404, 'NOT_FOUND');
  let owner;
  try {
    owner = trustedRequestOwner(request);
  } catch {
    return fail(401, 'SIGN_IN_REQUIRED');
  }
  const publishingEnabled = env.TAKT_META_ENABLED === 'true' && env.TAKT_META_PUBLISHING_ENABLED === 'true';
  const read = action === 'status' || action === 'history';
  if (!read && !publishingEnabled) return fail(503, 'META_PUBLISHING_DISABLED');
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
    if (read) {
      const id=url.searchParams.get('id');
      if ([...url.searchParams].length !== 1 || !keyPattern.test(word(id))) return fail(400,'INVALID_REVIEW');
      const row = await reviewRow(env,url,owner,id);
      return row && (row.status !== 'review' || publishingEnabled) ? responseFor(row) : fail(404,'REVIEW_NOT_FOUND');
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
    const connection = await loadConnection(env,{owner,siteOrigin:url.origin,clock});
    if (!connection) return fail(409,'META_CONNECTION_REQUIRED');

    if (action === 'preview') {
      if (!validateCompose(body)) return fail(400,'INVALID_POST');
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
      await env.DB.prepare("DELETE FROM meta_publications WHERE owner_id=? AND site_origin=? AND status='review' AND expires_at_ms<=?")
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
      return responseFor(await reviewRow(env,url,owner,id));
    }

    if (!body || Object.keys(body).sort().join(',') !== 'confirm,id' || body.confirm !== true ||
        typeof body.id !== 'string' || !keyPattern.test(body.id)) return fail(400,'INVALID_CONFIRMATION');
    const row = await reviewRow(env,url,owner,body.id);
    if (!row) return fail(404,'REVIEW_NOT_FOUND');
    if (row.provider === 'instagram' && env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true') return fail(503,'META_INSTAGRAM_MEDIA_DISABLED');
    const currentTarget = targetInfo(connection,row.provider);
    if (connection.connectionId !== row.connection_id || connection.revision !== row.connection_revision ||
        currentTarget.id !== row.target_id) return fail(409,'META_CONNECTION_CHANGED');
    if ((action === 'submit' && row.status !== 'review') || (action === 'advance' && row.status !== 'processing')) return responseFor(row);
    if (action === 'submit' && row.expires_at_ms <= clock()) return fail(409,'META_REVIEW_EXPIRED');

    const currentRow = async () => responseFor(await reviewRow(env,url,owner,row.id));
    const failedClaim = async () => {
      const current = await reviewRow(env,url,owner,row.id);
      if (!current) return fail(404,'REVIEW_NOT_FOUND');
      const expectedStatus = action === 'submit' ? 'review' : 'processing';
      if (current.status !== expectedStatus) return responseFor(current);
      const live = await loadConnection(env,{owner,siteOrigin:url.origin,clock});
      if (!live || live.connectionId !== row.connection_id || live.revision !== row.connection_revision) return fail(409,'META_CONNECTION_CHANGED');
      if (expectedStatus === 'processing') return fail(409,'META_CONNECTION_CHANGED');
      return clock() >= current.expires_at_ms ? fail(409,'META_REVIEW_EXPIRED') : fail(409,'META_DUPLICATE');
    };
    if (row.provider === 'facebook') {
      const asset = row.media_id ? await loadAsset(env,owner,row.media_id,row.provider,row.media_name) : null;
      const bytes = asset && await assetBytes(env,asset);
      if (row.media_id && (!bytes || await hash(bytes) !== row.media_hash)) return fail(400,'META_MEDIA_UNAVAILABLE');
      if (!await transition(env,row,'review','sending',{now:clock(),connection})) return failedClaim();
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
      return currentRow();
    }

    const instagram = createInstagramPublisher({enabled:true,mediaOrigin:connection.siteOrigin,fetchImpl:transport,
      apiVersion:connection.apiVersion,appSecret:env.TAKT_META_APP_SECRET});
    if (action === 'submit') {
      const asset = await loadAsset(env,owner,row.media_id,'instagram',row.media_name);
      const bytes = asset && await assetBytes(env,asset);
      if (!bytes || await hash(bytes) !== row.media_hash) return fail(400,'META_MEDIA_UNAVAILABLE');
      const ticket = randomKey();
      const ticketHash = await hash(ticket);
      const now = clock();
      if (!await transition(env,row,'review','preparing',{ticketHash,ticketExpiry:now+mediaWindow,now,connection})) return failedClaim();
      try {
        const {containerId} = await instagram.createContainer({accountId:row.target_id,pageAccessToken:connection.pageAccessToken,
          caption:row.post_text,imagePath:META_MEDIA_PREFIX + ticket});
        await transition(env,row,'preparing','processing',{containerId,now:clock()});
      } catch (error) {
        await transition(env,row,'preparing',error instanceof InstagramPublishError && !error.outcomeUnknown ? 'rejected' : 'unconfirmed',{now:clock()});
      }
      return currentRow();
    }
    const result = await instagram.getContainerStatus({containerId:row.container_id,pageAccessToken:connection.pageAccessToken});
    if (result.status === 'IN_PROGRESS') return currentRow();
    if (result.status !== 'FINISHED') {
      await transition(env,row,'processing',result.status === 'PUBLISHED' ? 'unconfirmed' : 'rejected',{now:clock()});
      return currentRow();
    }
    if (!await transition(env,row,'processing','sending',{now:clock(),connection})) return failedClaim();
    try {
      const published = await instagram.publishContainer({accountId:row.target_id,containerId:row.container_id,pageAccessToken:connection.pageAccessToken});
      await transition(env,row,'sending','published',{externalId:published.remoteId,warning:published.warning,now:clock()});
    } catch (error) {
      await transition(env,row,'sending',error instanceof InstagramPublishError && !error.outcomeUnknown ? 'rejected' : 'unconfirmed',{now:clock()});
    }
    return currentRow();
  } catch {
    return fail(503,'META_REQUEST_UNCONFIRMED');
  }
}
