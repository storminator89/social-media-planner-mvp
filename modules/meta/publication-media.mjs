import {PlannerRepository} from '../data/repository.mjs';
import {mediaRange} from '../data/api.mjs';
import {META_TEXT_LIMITS, metaMediaLimit, metaMediaSupported} from '../data/planner-targets.mjs';
import {OAUTH_HTTP_HEADERS} from '../oauth/http-primitives.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {hasMetaMediaStorage, isMetaOwner} from './oauth-contract.mjs';
import {exactMediaOrigin} from './instagram-publish.mjs';
import {validMetaPublicationSource} from './publication-history.mjs';
import {keyPattern, mediaIdPattern, fail, hash} from './publication-contract.mjs';

export const META_MEDIA_PREFIX = '/api/providers/meta/media/';

export function validateCompose(body) {
  if (
    !body ||
    Object.keys(body).sort().join(',') !==
      (Object.hasOwn(body, 'source') ? 'mediaId,provider,source,text' : 'mediaId,provider,text') ||
    (Object.hasOwn(body, 'source') && !validMetaPublicationSource(body.source)) ||
    !['facebook', 'instagram'].includes(body.provider) ||
    typeof body.text !== 'string' ||
    body.text.length > 10000 ||
    !body.text.isWellFormed() ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body.text) ||
    [...body.text].length > META_TEXT_LIMITS[body.provider] ||
    (body.mediaId !== null && (typeof body.mediaId !== 'string' || !mediaIdPattern.test(body.mediaId))) ||
    (body.provider === 'instagram' && !body.mediaId) ||
    (!body.text.trim() && !body.mediaId)
  )
    return false;
  return true;
}

export function mediaKind(asset) {
  return asset?.mime_type === 'video/mp4' ? 'reel' : 'image';
}

export async function loadAsset(env, owner, id, type, filename = null, kind = null) {
  if (!hasMetaMediaStorage(env)) return null;
  const row = await new PlannerRepository(env.DB).getMedia(owner, id);
  if (
    !row ||
    !metaMediaSupported(type, row.mime_type) ||
    !Number.isSafeInteger(row.byte_size) ||
    row.byte_size < 1 ||
    row.byte_size > metaMediaLimit(row.mime_type) ||
    (filename !== null && row.filename !== filename) ||
    (kind !== null && mediaKind(row) !== kind)
  )
    return null;
  return row;
}

export async function assetBytes(env, asset) {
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
      const {done, value} = await deadline.run(reader.read());
      if (done) break;
      if (!(value instanceof Uint8Array) || offset + value.length > bytes.length) return null;
      bytes.set(value, offset);
      offset += value.length;
    }
    if (offset !== bytes.length) return null;
    if (asset.mime_type === 'video/mp4') {
      return bytes.length >= 12 && [102, 116, 121, 112].every((byte, index) => bytes[4 + index] === byte)
        ? bytes
        : null;
    }
    const signature = asset.mime_type === 'image/jpeg' ? [255, 216, 255] : [137, 80, 78, 71, 13, 10, 26, 10];
    return signature.every((byte, index) => bytes[index] === byte) ? bytes : null;
  } finally {
    void reader?.cancel().catch(() => {});
    deadline.close();
  }
}

export function metaAutomationMediaOrigin(env) {
  const origin = env?.TAKT_AUTOMATION_API_ORIGIN;
  return exactMediaOrigin(origin) ? origin : null;
}

// The signed ticket records its owner, media kind and immutable asset reference.
export async function handleMetaMedia(request, env, {clock = Date.now, siteOrigin, automationOwner} = {}) {
  const url = new URL(request.url);
  const token = url.pathname.slice(META_MEDIA_PREFIX.length);
  if (
    !url.pathname.startsWith(META_MEDIA_PREFIX) ||
    !['GET', 'HEAD'].includes(request.method) ||
    url.search ||
    !keyPattern.test(token) ||
    env.TAKT_META_ENABLED !== 'true' ||
    env.TAKT_META_PUBLISHING_ENABLED !== 'true' ||
    env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED !== 'true'
  )
    return fail(404, 'MEDIA_NOT_FOUND');
  const viaRelay = automationOwner !== undefined;
  if (
    viaRelay &&
    (url.origin !== metaAutomationMediaOrigin(env) ||
      !exactMediaOrigin(siteOrigin) ||
      !isMetaOwner(automationOwner))
  ) {
    return fail(404, 'MEDIA_NOT_FOUND');
  }
  const reviewScope = viaRelay ? ' AND owner_id=?' : '';
  try {
    const row = await env.DB.prepare(
      "SELECT * FROM meta_publications WHERE site_origin=? AND media_ticket_hash=? AND media_ticket_expires_at_ms>? AND provider='instagram' AND status IN ('preparing','processing','sending','published','unconfirmed') " +
        "AND NOT EXISTS (SELECT 1 FROM meta_scheduled_publications AS job WHERE job.id=meta_publications.id AND job.state<>'active')" +
        reviewScope
    )
      .bind(viaRelay ? siteOrigin : url.origin, await hash(token), clock(), ...(viaRelay ? [automationOwner] : []))
      .first();
    if (!row) return fail(404, 'MEDIA_NOT_FOUND');
    const reel = row.media_kind === 'reel';
    if (!reel && request.method !== 'GET') return fail(404, 'MEDIA_NOT_FOUND');
    const asset = await loadAsset(
      env,
      row.owner_id,
      row.media_id,
      'instagram',
      row.media_name,
      reel ? 'reel' : 'image'
    );
    const bytes = asset && (await assetBytes(env, asset));
    if (!bytes || (await hash(bytes)) !== row.media_hash) return fail(404, 'MEDIA_NOT_FOUND');
    const headers = {
      ...OAUTH_HTTP_HEADERS,
      'Content-Type': asset.mime_type,
      'Content-Length': String(bytes.length)
    };
    if (!reel) return new Response(bytes, {headers});
    headers['Accept-Ranges'] = 'bytes';
    if (request.method === 'HEAD') return new Response(null, {headers});
    const range = request.headers.has('If-Range') ? null : mediaRange(request.headers.get('Range'), bytes.length);
    if (range === false)
      return new Response(null, {
        status: 416,
        headers: {...headers, 'Content-Length': '0', 'Content-Range': `bytes */${bytes.length}`}
      });
    if (!range) return new Response(bytes, {headers});
    const {offset, length} = range;
    return new Response(bytes.subarray(offset, offset + length), {
      status: 206,
      headers: {
        ...headers,
        'Content-Length': String(length),
        'Content-Range': `bytes ${offset}-${offset + length - 1}/${bytes.length}`
      }
    });
  } catch {
    return fail(404, 'MEDIA_NOT_FOUND');
  }
}
