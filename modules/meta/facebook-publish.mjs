import {LIMITS} from '../data/domain.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {META_GRAPH_ORIGIN, isMetaId, isMetaOwner, metaAppSecretProof} from './oauth-contract.mjs';

export const FACEBOOK_GRAPH_API_VERSION = 'v27.0';
export const FACEBOOK_PHOTO_MAX_BYTES = 10_000_000;
export const FACEBOOK_PHOTO_MIME_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/gif']);

const graphVersion = /^v(?:25|26|27)\.0$/;
const bearerToken = /^[A-Za-z0-9._~+\/-]{1,4096}={0,2}$/;
const appSecretPattern = /^[A-Za-z0-9._~-]{16,128}$/;
const contentControls = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

export class FacebookPublishError extends Error {
  constructor(code, status, outcome = 'rejected') {
    super(code);
    this.name = 'FacebookPublishError';
    this.code = code;
    this.status = status;
    this.outcome = outcome;
  }
}

function validText(value, maxLength) {
  return typeof value === 'string' && value.length <= maxLength && value.isWellFormed() && !contentControls.test(value);
}

function validPhotoSignature(bytes, mimeType) {
  const startsWith = signature => signature.every((byte, i) => bytes[i] === byte);
  if (mimeType === 'image/jpeg') return startsWith([0xff, 0xd8, 0xff]);
  if (mimeType === 'image/png') return startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return startsWith([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || startsWith([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
}

function photoForm(image, text) {
  const {bytes, mimeType, filename, altText = ''} = image;
  if (!FACEBOOK_PHOTO_MIME_TYPES.includes(mimeType) || !(bytes instanceof Uint8Array) ||
      !(bytes.buffer instanceof ArrayBuffer) || bytes.byteLength > FACEBOOK_PHOTO_MAX_BYTES ||
      !validPhotoSignature(bytes, mimeType) || !validText(filename, 255) || !filename.trim() ||
      /[\/\\\x00-\x1f\x7f]/.test(filename) || !validText(altText, 2000)) {
    throw new FacebookPublishError('FACEBOOK_INVALID_PHOTO', 422);
  }

  const form = new FormData();
  form.set('source', new Blob([bytes], {type: mimeType}), filename);
  form.set('published', 'true');
  if (text) form.set('caption', text);
  if (altText) form.set('alt_text_custom', altText);
  return form;
}

function unconfirmed() {
  return new FacebookPublishError('FACEBOOK_PUBLICATION_UNCONFIRMED', 502, 'unconfirmed');
}

function providerFailure(status, body) {
  if (![400, 401, 403, 429].includes(status) || Object.hasOwn(body, 'id') || Object.hasOwn(body, 'post_id')) {
    return unconfirmed();
  }
  const code = body.error?.code;
  if (!Number.isInteger(code)) return unconfirmed();
  if ([4, 17, 32, 613, 80001].includes(code)) return new FacebookPublishError('FACEBOOK_RATE_LIMITED', 429);
  if (body.error.is_transient === true) return unconfirmed();
  if (code === 190 || (code >= 200 && code <= 299)) return new FacebookPublishError('FACEBOOK_RECONNECT_REQUIRED', 409);
  if ([100, 324, 368].includes(code)) return new FacebookPublishError('FACEBOOK_CONTENT_REJECTED', 422);
  return unconfirmed();
}

/** Publishes a single Page post using an authenticated, server-owned Page credential.
 * The caller reserves the explicit publish attempt before this call and records the outcome.
 */
export async function publishFacebookPagePost({
  env = {}, owner, text, scheduledAt = null, image = null, transport = request => globalThis.fetch(request),
  apiVersion = env?.TAKT_META_GRAPH_API_VERSION ?? FACEBOOK_GRAPH_API_VERSION, appSecret, timeoutMs = 15000,
} = {}) {
  if (env?.TAKT_FACEBOOK_ENABLED !== 'true') throw new FacebookPublishError('FACEBOOK_PUBLISH_DISABLED', 503);
  if (!isMetaOwner(owner) || owner !== env.TAKT_FACEBOOK_OWNER_ID) {
    throw new FacebookPublishError('FACEBOOK_OWNER_FORBIDDEN', 403);
  }
  const pageId = env.TAKT_FACEBOOK_PAGE_ID;
  const token = env.TAKT_FACEBOOK_PAGE_ACCESS_TOKEN;
  if (!isMetaId(pageId) || typeof token !== 'string' ||
      !bearerToken.test(token) || typeof apiVersion !== 'string' || !graphVersion.test(apiVersion) ||
      (appSecret !== undefined && (typeof appSecret !== 'string' || !appSecretPattern.test(appSecret))) ||
      typeof transport !== 'function' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) {
    throw new FacebookPublishError('FACEBOOK_CONFIGURATION_INVALID', 503);
  }
  if (!validText(text, LIMITS.body) || (image === null && !text.trim()) ||
      (image !== null && (typeof image !== 'object' || Array.isArray(image)))) {
    throw new FacebookPublishError('FACEBOOK_PUBLISH_INPUT_INVALID', 422);
  }

  const scheduled = scheduledAt !== null;
  if (scheduled && (!Number.isSafeInteger(scheduledAt) || scheduledAt <= 0))
    throw new FacebookPublishError('FACEBOOK_INVALID_SCHEDULE',422);
  const reel = image?.mimeType === 'video/mp4';
  if (reel && (!(image.bytes instanceof Uint8Array) || image.bytes.length > 8*1024*1024 ||
      image.bytes.length < 12 || ![102,116,121,112].every((v,i)=>image.bytes[i+4]===v)))
    throw new FacebookPublishError('FACEBOOK_INVALID_REEL',422);
  const photo = image && !reel && photoForm(image,scheduled ? '' : text);
  const proof = appSecret === undefined ? null : await metaAppSecretProof(appSecret,token);
  const request = createHTTP(transport, {requestCache:false,requestRedirect:'manual'});
  const deadline = createDeadline(timeoutMs);
  async function post(edge,body) {
    if (proof) body.set('appsecret_proof',proof);
    let response;
    try {
      response = await request(`${META_GRAPH_ORIGIN}/${apiVersion}/${pageId}/${edge}`, {
        method:'POST',
        headers:{Authorization:`Bearer ${token}`,Accept:'application/json','Cache-Control':'no-store'},
        body,
      },deadline);
    } catch { throw unconfirmed(); }
    if (![200,201].includes(response.status) || Object.hasOwn(response.body,'error'))
      throw providerFailure(response.status,response.body);
    return response.body;
  }
  let externalPostId;
  try {
    if (reel) {
      // Only a successful finish can cause publication. Never retry that request.
      const start = await post('video_reels',new URLSearchParams({upload_phase:'start'}));
      const videoId = start.video_id;
      const upload = 'https://rupload.facebook.com/video-upload/'+apiVersion+'/'+videoId;
      if (!isMetaId(videoId) || upload !== start.upload_url)
        throw new FacebookPublishError('FACEBOOK_INVALID_UPLOAD',422);
      const put = await request(upload,{method:'POST',headers:{
        Authorization:'OAuth '+token,'Content-Type':'application/octet-stream',
        offset:'0',file_size:String(image.bytes.length)
      },body:image.bytes},deadline);
      if (put.status!==200 || put.body.success!==true || put.body.error)
        throw new FacebookPublishError('FACEBOOK_UPLOAD_FAILED',422);
      const finish = await post('video_reels',new URLSearchParams({
        video_id:videoId,upload_phase:'finish',video_state:scheduled?'SCHEDULED':'PUBLISHED',description:text,
        ...(scheduled?{scheduled_publish_time:String(scheduledAt)}:{})
      }));
      if (finish.success!==true) throw unconfirmed();
      return {provider:'facebook',videoId};
    }
    if (photo && !scheduled) externalPostId = (await post('photos',photo)).post_id;
    else {
      const feed = new URLSearchParams({message:text,published:String(!scheduled)});
      if (scheduled) {
        feed.set('scheduled_publish_time',String(scheduledAt));
        if (photo) {
          photo.set('published','false');
          const upload = await post('photos',photo);
          if (!isMetaId(upload.id) || upload.post_id) throw unconfirmed();
          feed.set('attached_media[0]',JSON.stringify({media_fbid:upload.id}));
        }
      }
      externalPostId = (await post('feed',feed)).id;
    }
  } finally { deadline.close(); }
  if (typeof externalPostId !== 'string' || !externalPostId.startsWith(`${pageId}_`) ||
      !isMetaId(externalPostId.slice(pageId.length + 1))) throw unconfirmed();
  return {provider: 'facebook', externalPostId};
}
