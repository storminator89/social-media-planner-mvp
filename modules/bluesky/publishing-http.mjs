import {boundedJSON,OAUTH_HTTP_HEADERS,OAuthHttpError,randomBrowserBinding,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {blueskyOAuthPublishing} from './oauth-http.mjs';
import {blueskyConfiguration,blueskyRecordKey,blueskyRecordLink,createBlueskyPublisher,validBlueskyPost} from './publishing-provider.mjs';
import {blueskyImagesDigest,readBlueskyImages,validBlueskyImageIds} from './publishing-images.mjs';

const prefix = '/api/providers/bluesky/publishing/';
const actions = {readiness:'GET',history:'GET',status:'GET',preview:'POST',publish:'POST'};
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const receiptPattern = /^[A-Za-z0-9_-]{43}$/;
const reviewWindow = 5 * 60 * 1000;
const historyLimit = 200;

function reply(body,status=200) { return Response.json(body,{status,headers:OAUTH_HTTP_HEADERS}); }
function fail(status,code) { return reply({error:{code}},status); }

function sourceValid(source) {
  return source !== null && typeof source === 'object' && !Array.isArray(source) &&
    Object.keys(source).sort().join(',') === 'channelId,postId,revision' &&
    typeof source.postId === 'string' && idPattern.test(source.postId) &&
    typeof source.channelId === 'string' && idPattern.test(source.channelId) &&
    Number.isSafeInteger(source.revision) && source.revision >= 0;
}

function storedVariant(db,owner,source) {
  return db.prepare(`SELECT CASE WHEN v.inherits_body=1 THEN p.body ELSE v.body END AS text,v.media_ids_json
    FROM planner_variants AS v
    JOIN planner_profiles AS a ON a.owner_id=v.owner_id
    JOIN planner_posts AS p ON p.owner_id=v.owner_id AND p.id=v.post_id
    JOIN planner_channels AS c ON c.owner_id=v.owner_id AND c.id=v.channel_id
    WHERE v.owner_id=? AND p.id=? AND c.id=? AND a.revision=? AND c.platform='bluesky'
      AND p.stage IN ('draft','planned') AND p.cover IS NULL AND v.format='post'`)
    .bind(owner,source.postId,source.channelId,source.revision).first();
}

function getReceipt(db,scope,id) {
  return db.prepare('SELECT * FROM bluesky_publications WHERE site_origin=? AND owner_id=? AND id=?')
    .bind(scope.site,scope.owner,id).first();
}

function receipt(row) {
  if (row.status === 'review') return {id:row.id,state:'review',text:row.post_text,targetLabel:'@'+row.target_handle,
    expiresAtMs:row.expires_at_ms,images:JSON.parse(row.images_json).map(({id,name,alt,type,size}) => ({id,name,alt,type,size}))};
  return {id:row.id,provider:'bluesky',state:row.status === 'sending' ? 'unconfirmed' : row.status,
    postId:row.source_post_id,channelId:row.source_channel_id,targetLabel:'@'+row.target_handle,
    recordedAt:new Date(row.sent_at_ms).toISOString(),
    ...(Object.hasOwn(row,'source_matches') ? {sourceMatches:row.source_matches === null ? null : row.source_matches === 1} : {}),
    remoteUrl:row.status === 'published' ? blueskyRecordLink(row.target_did,row.record_key) : null};
}

async function preview(env,scope,config,body,now) {
  const keys = Object.keys(body).sort().join(',');
  if (!['source','text','mediaIds,text'].includes(keys) || keys === 'source' && !sourceValid(body.source)) {
    return fail(400,'INVALID_REQUEST');
  }
  const db = env.DB;
  const source = body.source ?? null;
  const saved = source ? await storedVariant(db,scope.owner,source) : null;
  if (source && !saved) return fail(409,'BLUESKY_SOURCE_CHANGED');
  const text = saved ? saved.text : body.text;
  const ids = saved ? JSON.parse(saved.media_ids_json) : Object.hasOwn(body,'mediaIds') ? body.mediaIds : [];
  if (!validBlueskyImageIds(ids)) return fail(400,'BLUESKY_MEDIA_INVALID');
  if (!validBlueskyPost(text,ids.length > 0)) return fail(400,'BLUESKY_TEXT_INVALID');
  const photos = await readBlueskyImages(env,scope.owner,ids);
  if (!photos) return fail(409,'BLUESKY_MEDIA_UNAVAILABLE');
  const images = photos.map(photo => photo.image);
  const imagesJson = JSON.stringify(images);
  const imagesDigest = await blueskyImagesDigest(images);
  await db.prepare(`DELETE FROM bluesky_publications WHERE id IN (SELECT id FROM bluesky_publications
    WHERE site_origin=? AND owner_id=? AND status='review' AND expires_at_ms<=? LIMIT 200)`)
    .bind(scope.site,scope.owner,now).run();
  const id = randomBrowserBinding();
  const row = {id,post_text:text,target_handle:config.handle,status:'review',expires_at_ms:now+reviewWindow,images_json:imagesJson};
  const connection = config.oauthConnectionId;
  const result = await db.prepare(`INSERT INTO bluesky_publications (id,site_origin,owner_id,target_did,target_handle,pds_origin,
      record_key,post_text,source_post_id,source_channel_id,source_revision,status,reviewed_at_ms,expires_at_ms,images_json,images_digest${connection?',oauth_connection_id':''})
    SELECT ?,?,?,?,?,?,?,?,?,?,?,'review',?,?,?,?${connection?',?':''} WHERE (SELECT COUNT(*) FROM bluesky_publications
      WHERE site_origin=? AND owner_id=? AND status='review' AND expires_at_ms>?)<30`)
    .bind(id,scope.site,scope.owner,config.did,config.handle,config.pds,blueskyRecordKey(now),text,
      source?.postId??null,source?.channelId??null,source?.revision??null,now,row.expires_at_ms,imagesJson,imagesDigest,
      ...(connection?[connection]:[]),scope.site,scope.owner,now).run();
  return result?.meta?.changes === 1 ? reply(receipt(row)) : fail(429,'BLUESKY_REVIEW_LIMIT');
}

function sameTarget(row,config) {
  return row.target_did === config.did && row.target_handle === config.handle && row.pds_origin === config.pds;
}

function markPublished(db,scope,id) {
  return db.prepare(`UPDATE bluesky_publications SET status='published'
    WHERE id=? AND site_origin=? AND owner_id=? AND status IN ('sending','unconfirmed')`)
    .bind(id,scope.site,scope.owner).run();
}

function alreadySent(db,scope,row,now) {
  return db.prepare(`SELECT id FROM bluesky_publications
    WHERE site_origin=? AND owner_id=? AND target_did=? AND post_text=? AND images_digest=? AND id<>? AND (
      status IN ('sending','unconfirmed') OR status='published' AND (
        sent_at_ms>? OR (source_post_id=? AND source_channel_id=?))) LIMIT 1`)
    .bind(scope.site,scope.owner,row.target_did,row.post_text,row.images_digest,row.id,now-reviewWindow,row.source_post_id,row.source_channel_id).first();
}

async function publish(env,scope,config,body,clock,publisher) {
  if (Object.keys(body).sort().join(',') !== 'confirm,id' || typeof body.id !== 'string' ||
      !receiptPattern.test(body.id) || body.confirm !== true) return fail(400,'INVALID_REQUEST');
  const db = env.DB;
  const row = await getReceipt(db,scope,body.id);
  if (!row) return fail(404,'BLUESKY_REVIEW_MISSING');
  if (row.status !== 'review') return reply(receipt(row));
  if (row.expires_at_ms <= clock() || !sameTarget(row,config) ||
      (row.oauth_connection_id ?? null) !== (config.oauthConnectionId ?? null)) return fail(409,'BLUESKY_REVIEW_EXPIRED');
  if (await alreadySent(db,scope,row,clock())) return fail(409,'BLUESKY_DUPLICATE');
  const images = JSON.parse(row.images_json);
  const ids = images.map(image => image.id);
  if (row.source_post_id !== null) {
    const source = await storedVariant(db,scope.owner,{postId:row.source_post_id,channelId:row.source_channel_id,revision:row.source_revision});
    if (source?.text !== row.post_text || source.media_ids_json !== JSON.stringify(ids)) return fail(409,'BLUESKY_SOURCE_CHANGED');
  }
  const photos = await readBlueskyImages(env,scope.owner,ids);
  if (!photos || JSON.stringify(photos.map(photo => photo.image)) !== row.images_json) return fail(409,'BLUESKY_MEDIA_UNAVAILABLE');
  let token;
  try { token = await publisher.signIn(); } catch { return fail(502,'BLUESKY_LOGIN_FAILED'); }
  if (!token) return fail(502,'BLUESKY_LOGIN_FAILED');
  if (row.expires_at_ms <= clock()) return fail(409,'BLUESKY_REVIEW_EXPIRED');
  // uploadBlob stages content-addressed blobs. Creating a public record is a
  // separate step. A failed upload leaves the review available for another try.
  const uploads = await Promise.allSettled(photos.map(photo => publisher.uploadImage(token,photo)));
  if (uploads.some(upload => upload.status !== 'fulfilled' || upload.value !== true)) return fail(502,'BLUESKY_UPLOAD_FAILED');
  const now = clock();
  const activeGrant = config.oauthConnectionId ? `AND EXISTS (SELECT 1 FROM bluesky_oauth_credentials AS g
    WHERE g.site_origin=bluesky_publications.site_origin AND g.owner_id=bluesky_publications.owner_id
      AND g.connection_id=bluesky_publications.oauth_connection_id AND g.expires_at_ms>?)` : '';
  const claimed = await db.prepare(`UPDATE bluesky_publications SET status='sending',sent_at_ms=?
    WHERE id=? AND site_origin=? AND owner_id=? AND status='review' AND expires_at_ms>?
      ${activeGrant}
      AND (source_revision IS NULL OR source_revision=(SELECT revision FROM planner_profiles WHERE owner_id=?))
      AND NOT EXISTS (SELECT 1 FROM bluesky_publications AS existing
        WHERE existing.site_origin=? AND existing.owner_id=? AND existing.target_did=? AND existing.post_text=?
          AND existing.images_digest=? AND existing.id<>?
          AND (existing.status IN ('sending','unconfirmed') OR existing.status='published' AND (
            existing.sent_at_ms>? OR (existing.source_post_id=? AND existing.source_channel_id=?))))`)
    .bind(now,row.id,scope.site,scope.owner,now,...(config.oauthConnectionId?[now]:[]),scope.owner,scope.site,scope.owner,row.target_did,row.post_text,row.images_digest,row.id,
      now-reviewWindow,row.source_post_id,row.source_channel_id).run();
  if (claimed?.meta?.changes !== 1) {
    const current = await getReceipt(db,scope,row.id);
    if (current && current.status !== 'review') return reply(receipt(current));
    if (row.expires_at_ms <= now) return fail(409,'BLUESKY_REVIEW_EXPIRED');
    if (await alreadySent(db,scope,row,now)) return fail(409,'BLUESKY_DUPLICATE');
    return fail(409,'BLUESKY_SOURCE_CHANGED');
  }

  const sending = {...row,status:'sending',sent_at_ms:now};
  let published = false;
  try { published = await publisher.publish(token,sending,images); } catch { /* The write may already have reached the provider. */ }
  if (published) {
    await markPublished(db,scope,row.id);
  } else {
    await db.prepare(`UPDATE bluesky_publications SET status='unconfirmed' WHERE id=? AND site_origin=? AND owner_id=? AND status='sending'`)
      .bind(row.id,scope.site,scope.owner).run();
  }
  return reply(receipt(await getReceipt(db,scope,row.id)));
}

async function checkStatus(db,scope,config,id,publisher,clock) {
  const row = await getReceipt(db,scope,id);
  if (!row) return fail(404,'BLUESKY_REVIEW_MISSING');
  if (row.status === 'review' && row.expires_at_ms <= clock()) return fail(409,'BLUESKY_REVIEW_EXPIRED');
  if (publisher && ['sending','unconfirmed'].includes(row.status) && sameTarget(row,config)) {
    let matched = false;
    try { matched = await publisher.verify(row); } catch { /* Unavailability does not establish a write failure. */ }
    if (matched) await markPublished(db,scope,row.id);
    return reply(receipt(await getReceipt(db,scope,row.id)));
  }
  return reply(receipt(row));
}

async function history(db,scope) {
  const {results} = await db.prepare(`SELECT r.*,
      CASE WHEN r.source_post_id IS NULL THEN NULL
        WHEN p.id IS NOT NULL AND p.stage IN ('draft','planned') AND p.cover IS NULL AND c.platform='bluesky'
          AND v.format='post' AND v.media_ids_json=(SELECT json_group_array(json_extract(value,'$.id')) FROM json_each(r.images_json))
          AND CASE WHEN v.inherits_body=1 THEN p.body ELSE v.body END=r.post_text THEN 1
        ELSE 0 END AS source_matches
    FROM bluesky_publications AS r
    LEFT JOIN planner_variants AS v ON v.owner_id=r.owner_id AND v.post_id=r.source_post_id AND v.channel_id=r.source_channel_id
    LEFT JOIN planner_posts AS p ON p.owner_id=v.owner_id AND p.id=v.post_id
    LEFT JOIN planner_channels AS c ON c.owner_id=v.owner_id AND c.id=v.channel_id
    WHERE r.site_origin=? AND r.owner_id=? AND r.status<>'review'
    ORDER BY r.sent_at_ms DESC,r.id DESC LIMIT ?`).bind(scope.site,scope.owner,historyLimit+1).all();
  return reply({receipts:results.slice(0,historyLimit).map(receipt),hasMore:results.length>historyLimit});
}

export async function handleBlueskyPublishing(request,env,{transport,clock=Date.now}={}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(prefix)) return null;
  const action = url.pathname.slice(prefix.length);
  if (!Object.hasOwn(actions,action)) return fail(404,'NOT_FOUND');
  if (request.method !== actions[action]) return fail(405,'METHOD_NOT_ALLOWED');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
      request.headers.has('Origin') && request.headers.get('Origin') !== url.origin) return fail(403,'CROSS_ORIGIN_REQUEST');
  try {
    const owner = trustedRequestOwner(request);
    if (action !== 'status' && url.search) return fail(400,'INVALID_REQUEST');
    const scope = {site:url.origin,owner};
    if (action === 'history') return await history(env.DB,scope);
    const legacy = blueskyConfiguration(env,owner,url.origin);
    const oauth = legacy ? null : await blueskyOAuthPublishing(env,{...scope,transport,clock});
    const config = legacy ?? oauth?.config;
    if (action === 'readiness') return reply(config && transport ? {ready:true,handle:config.handle,...(oauth?{oauth:true}:{})} : {ready:false});
    const publisher = config && transport ? createBlueskyPublisher(transport,config,oauth) : null;
    if (action === 'status') {
      const id = url.searchParams.get('id');
      if (url.searchParams.size !== 1 || typeof id !== 'string' || !receiptPattern.test(id)) return fail(400,'INVALID_REQUEST');
      return await checkStatus(env.DB,scope,config,id,publisher,clock);
    }
    if (!publisher) return fail(503,'BLUESKY_DISABLED');
    if (request.headers.get('Origin') !== url.origin || request.headers.get('X-Planner-Request') !== '1') {
      return fail(403,'CROSS_ORIGIN_REQUEST');
    }
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') ?? '')) {
      return fail(415,'JSON_REQUIRED');
    }
    const body = await boundedJSON(request,25000);
    return action === 'preview' ? await preview(env,scope,config,body,clock()) :
      await publish(env,scope,config,body,clock,publisher);
  } catch (error) {
    return error instanceof OAuthHttpError ? fail(error.status,error.code) : fail(503,'BLUESKY_UNAVAILABLE');
  }
}
