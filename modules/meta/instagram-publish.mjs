import {INSTAGRAM_API_VERSION} from '../instagram/contract.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {META_GRAPH_ORIGIN, isMetaId, metaAppSecretProof} from './oauth-contract.mjs';

const graphVersion = /^v(?:25|26|27)\.0$/;
const validAppSecret = value => typeof value === 'string' && /^[A-Za-z0-9._~-]{16,128}$/.test(value);
const mediaPathPattern = /^\/api\/providers\/meta\/media\/[a-f0-9]{64}$/;
const publicHostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/;
const statuses = new Set(['EXPIRED', 'ERROR', 'FINISHED', 'IN_PROGRESS', 'PUBLISHED']);
const warnings = new Set(['CAPTION_NOT_ATTACHED', 'USER_TAGGING_FAILURE']);
const validToken = value => typeof value === 'string' && /^[A-Za-z0-9._~+\/=-]{1,4096}$/.test(value);

export class InstagramPublishError extends Error {
  constructor(code, stage, outcomeUnknown = false) {
    super(code);
    this.name = 'InstagramPublishError';
    this.code = code;
    this.stage = stage;
    this.outcomeUnknown = outcomeUnknown;
  }
}

export function exactMediaOrigin(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return value === url.origin && url.protocol === 'https:' && !url.port &&
      publicHostname.test(url.hostname) && !/\.(?:local|localhost)$/.test(url.hostname);
  } catch {
    return false;
  }
}

/** Server-only publisher for either supported Instagram login. The caller must pass the version and App
 * Secret from server configuration and the IG account and Page token from its
 * verified server credential store, or the direct Instagram user token. It must also reserve
 * each write in durable storage before calling this adapter and publish only a
 * FINISHED container for the same attempt. An uncertain write must not be replayed.
 */
export function createInstagramPublisher({enabled, mediaOrigin, fetchImpl, apiVersion = INSTAGRAM_API_VERSION,
  appSecret, instagramLogin = false, timeoutMs = 10000} = {}) {
  if (enabled !== true) throw new InstagramPublishError('INSTAGRAM_PUBLISH_DISABLED', null);
  if (!exactMediaOrigin(mediaOrigin) || typeof fetchImpl !== 'function' ||
      typeof apiVersion !== 'string' || !graphVersion.test(apiVersion) ||
      (appSecret !== undefined && !validAppSecret(appSecret)) ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) {
    throw new InstagramPublishError('INSTAGRAM_PUBLISH_CONFIG_INVALID', null);
  }

  const graphRoot = `${instagramLogin === true ? 'https://graph.instagram.com' : META_GRAPH_ORIGIN}/${apiVersion}`;
  const request = createHTTP(fetchImpl, {requestCache: false, requestRedirect: 'manual'});

  async function exchange(stage, path, token, form) {
    const mutating = stage !== 'status';
    const deadline = createDeadline(timeoutMs);
    let requesting = false;
    try {
      const url = new URL(graphRoot + path);
      if (appSecret !== undefined) {
        const proof = await deadline.run(metaAppSecretProof(appSecret, token));
        const parameters = mutating ? form : url.searchParams;
        parameters.set('appsecret_proof', proof);
      }
      requesting = true;
      const {status, body} = await request(url.href, {
        method: mutating ? 'POST' : 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'Cache-Control': 'no-store',
        },
        body: form,
      }, deadline);
      // Meta has no idempotency key here. A failing write, including a provider
      // error, cannot authorize the caller to send another POST automatically.
      if (status < 200 || status >= 300 || Object.hasOwn(body, 'error')) {
        throw new InstagramPublishError('INSTAGRAM_PROVIDER_REJECTED', stage, mutating);
      }
      return body;
    } catch (error) {
      if (error instanceof InstagramPublishError) throw error;
      const code = !mutating ? 'INSTAGRAM_STATUS_UNAVAILABLE' : requesting ? 'INSTAGRAM_OUTCOME_UNCONFIRMED' : 'INSTAGRAM_PUBLISH_AUTH_UNAVAILABLE';
      throw new InstagramPublishError(code, stage, mutating && requesting);
    } finally {
      deadline.close();
    }
  }

  return Object.freeze({
    async createContainer({accountId, pageAccessToken, caption, imagePath, videoPath} = {}) {
      const stage = 'create';
      const reel = videoPath !== undefined;
      const path = reel ? videoPath : imagePath;
      if (!isMetaId(accountId) || !validToken(pageAccessToken) || reel && imagePath !== undefined ||
          typeof path !== 'string' || !mediaPathPattern.test(path) || typeof caption !== 'string' || caption.length > 4400 ||
          !caption.isWellFormed() || [...caption].length > 2200 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(caption)) {
        throw new InstagramPublishError('INSTAGRAM_PUBLISH_INPUT_INVALID', stage);
      }
      const media = mediaOrigin + path;
      const data = await exchange(stage, `/${accountId}/media`, pageAccessToken,new URLSearchParams(reel
        ? {media_type:'REELS',video_url:media,caption}
        : {image_url:media,caption}));
      if (!isMetaId(data.id)) throw new InstagramPublishError('INSTAGRAM_OUTCOME_UNCONFIRMED', stage, true);
      return {containerId: data.id};
    },

    async getContainerStatus({containerId, pageAccessToken} = {}) {
      const stage = 'status';
      if (!isMetaId(containerId) || !validToken(pageAccessToken)) {
        throw new InstagramPublishError('INSTAGRAM_PUBLISH_INPUT_INVALID', stage);
      }
      const data = await exchange(stage, `/${containerId}?fields=status_code`, pageAccessToken);
      if (data.id !== containerId || !statuses.has(data.status_code)) {
        throw new InstagramPublishError('INSTAGRAM_STATUS_UNAVAILABLE', stage);
      }
      return {status: data.status_code};
    },

    async publishContainer({accountId, containerId, pageAccessToken} = {}) {
      const stage = 'publish';
      if (!isMetaId(accountId) || !isMetaId(containerId) || !validToken(pageAccessToken)) {
        throw new InstagramPublishError('INSTAGRAM_PUBLISH_INPUT_INVALID', stage);
      }
      const data = await exchange(stage, `/${accountId}/media_publish`, pageAccessToken,
        new URLSearchParams({creation_id: containerId}));
      if (!isMetaId(data.id)) throw new InstagramPublishError('INSTAGRAM_OUTCOME_UNCONFIRMED', stage, true);
      return {remoteId: data.id, warning: warnings.has(data.config_issue) ? data.config_issue : null};
    },
  });
}
