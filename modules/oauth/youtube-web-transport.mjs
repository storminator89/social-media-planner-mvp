import {googleTokenVerifier} from './google-token.mjs';
import {GOOGLE_JWKS_ENDPOINT} from './google-endpoints.mjs';
import {createWebVerification} from './web-verification.mjs';
import {createOfflineYouTubeFlow} from './youtube-flow.mjs';
import {channelId,YouTubeDataError} from '../providers/youtube-cipher.mjs';
import {
  assertYouTubeOfflineConfiguration,
  YOUTUBE_DISCOVERY_TARGET,
  YOUTUBE_REQUIRED_SCOPES,
  GOOGLE_TOKEN_ENDPOINT,
  GOOGLE_ISSUER
} from './youtube-contract.mjs';

export const YOUTUBE_JWKS_ENDPOINT = GOOGLE_JWKS_ENDPOINT;
export const YOUTUBE_USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';
export const YOUTUBE_CHANNELS_ENDPOINT = 'https://www.googleapis.com/youtube/v3/channels?part=id&mine=true';
const RESPONSE_LIMITS = Object.freeze({token: 65536, jwks: 65536, userinfo: 32768, channels: 32768});

// All failures are locally selected constants. Never include a cause, response,
// URL, provider text, code, credential, JWT, request or transport error here.
class Rejected extends Error {
  constructor(code) { super('YouTube verification failed.'); this.code = code; }
}
export class YouTubeWebConfigurationError extends Error {
  constructor() { super('Invalid server-owned YouTube web configuration.'); this.code = 'INVALID_WEB_CONFIGURATION'; }
}
export class YouTubeWebBeginError extends Error {
  constructor(code = 'STATE_BEGIN_OUTCOME_UNKNOWN') {
    super('YouTube authorization could not be started.');
    this.code = code === 'STATE_LIMIT_REACHED' ? 'STATE_LIMIT_REACHED' : 'STATE_BEGIN_OUTCOME_UNKNOWN';
    this.status = this.code === 'STATE_LIMIT_REACHED' ? 'begin_limit_reached' : 'begin_outcome_unknown';
    this.connected = false; this.publishing = false; this.retryAllowed = false;
  }
}
const reject = code => { throw new Rejected(code); };
const configurationError = () => { throw new YouTubeWebConfigurationError(); };
const own = (object, key) => Object.hasOwn(object, key);


const {createDeadline,now,snapshot,requestJSON,sha256} =
  createWebVerification(Rejected,configurationError,RESPONSE_LIMITS);

function validateScopes(scope,required=YOUTUBE_REQUIRED_SCOPES) {
  // RFC 6749 permits omitted scope when unchanged. This stricter local contract
  // requires explicit returned evidence and rejects omissions rather than guessing.
  if (typeof scope !== 'string' || scope.length > 1024 || !/^[A-Za-z0-9:/._-]+(?: [A-Za-z0-9:/._-]+)*$/.test(scope)) reject('GRANTED_SCOPES_INVALID');
  const scopes = scope.split(' ');
  if (scopes.length !== required.length || new Set(scopes).size !== scopes.length ||
      scopes.some(value => !required.includes(value))) reject('GRANTED_SCOPES_INVALID');
  return required;
}

function validateTokenResponse(body,required) {
  if (own(body, 'error')) reject('TOKEN_RESPONSE_INVALID');
  if (typeof body.access_token !== 'string' || body.access_token.length > 8192 ||
      !/^[A-Za-z0-9\-._~+/]+=*$/.test(body.access_token)) reject('TOKEN_RESPONSE_INVALID');
  if (typeof body.token_type !== 'string' || body.token_type.toLowerCase() !== 'bearer') reject('TOKEN_RESPONSE_INVALID');
  if (!Number.isSafeInteger(body.expires_in) || body.expires_in <= 0 || body.expires_in > 31536000) reject('TOKEN_RESPONSE_INVALID');
  if (typeof body.id_token !== 'string' || body.id_token.length > 16384) reject('ID_TOKEN_INVALID');
  const grantedScopes = validateScopes(body.scope,required);
  // Do not retain refresh credentials or arbitrary profile/response fields.
  return {accessToken: body.access_token, idToken: body.id_token, expiresIn: body.expires_in, grantedScopes};
}

const verifyIDToken = googleTokenVerifier(Rejected);

// A Google-selected login still needs a single, complete channels.list result.
// Never pick the first candidate from a partial response or follow pagination.
function verifiedChannelId({status, body}, expected) {
  if (status !== 200 || own(body, 'error') || !Array.isArray(body.items) || body.items.length !== 1 ||
      own(body, 'nextPageToken') || own(body, 'prevPageToken') || own(body, 'previousPageToken')) reject('YOUTUBE_CHANNEL_INVALID');
  if (own(body, 'pageInfo')) {
    const info = body.pageInfo;
    if (!info || info.totalResults !== 1 || !Number.isSafeInteger(info.resultsPerPage) ||
        info.resultsPerPage < 1 || info.resultsPerPage > 50) reject('YOUTUBE_CHANNEL_INVALID');
  }
  const item = body.items[0];
  if (!item || typeof item !== 'object' || Array.isArray(item) || !channelId(item.id) ||
      (expected !== YOUTUBE_DISCOVERY_TARGET && item.id !== expected)) reject('YOUTUBE_CHANNEL_INVALID');
  return item.id;
}

function failure(status, code) {
  return Object.freeze({status, code, connected: false, publishing: false, retryAllowed: false, restartRequired: true});
}

/**
 * Isolated server-internal confidential web flow, NOT an HTTP handler.
 * No app products, credentials, registration, consent, publishing authorization,
 * cookie/session establishment or vault persistence is provisioned by this API.
 * The caller must capture its connection/revocation CAS fence BEFORE this method
 * and persist only after success. Never serialize this result as an HTTP DTO.
 */
export function createYouTubeConfidentialWebFlow(db, config, options) {
  assertYouTubeOfflineConfiguration(config);
  const input = snapshot(options, ['clientSecret', 'transport', 'operatingContract', 'beforeExchange', 'cipher'], ['clock', 'deadlineMs']);
  const contract = snapshot(input.operatingContract, ['issuer', 'codeInjectionDefense', 'serverConfirmedWebContract']);
  if (contract.issuer !== GOOGLE_ISSUER || contract.codeInjectionDefense !== 'pkce_s256_and_oidc_nonce' || contract.serverConfirmedWebContract !== true) configurationError();
  if (typeof input.clientSecret !== 'string' || input.clientSecret.length < 1 || input.clientSecret.length > 4096 ||
      !/^[\x21-\x7e]+$/.test(input.clientSecret) || typeof input.transport !== 'function' || typeof input.beforeExchange !== 'function') configurationError();
  const clock = own(input, 'clock') ? input.clock : Date.now;
  const deadlineMs = own(input, 'deadlineMs') ? input.deadlineMs : 10000;
  if (typeof clock !== 'function' || !Number.isSafeInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > 30000) configurationError();
  const {clientSecret, transport, beforeExchange} = input;
  const stateFlow = createOfflineYouTubeFlow(db, config, {clock, cipher: input.cipher});
  return Object.freeze({
    async begin(trustedOwner, browserBinding) {
      const deadline = createDeadline(deadlineMs);
      // A deadline cannot roll back an already dispatched database batch. It
      // can prevent a late crypto continuation from starting a new write. Keep
      // this guard local to the attempt, including after the result timed out.
      const guardedDb = {
        prepare(...args) { deadline.check(); return db.prepare(...args); },
        batch(...args) { deadline.check(); return db.batch(...args); }
      };
      try {
        const beginFlow = createOfflineYouTubeFlow(guardedDb, config, {clock, cipher: input.cipher});
        return await deadline.run(Promise.resolve().then(() => {
          deadline.check(); return beginFlow.begin(trustedOwner, browserBinding);
        }));
      } catch (error) {
        // A quota rejection is known. Every other runtime failure may have an
        // unknown storage outcome; do not leak its cause or invite a retry.
        throw new YouTubeWebBeginError(error instanceof YouTubeDataError && error.code === 'STATE_LIMIT_REACHED'
          ? 'STATE_LIMIT_REACHED' : 'STATE_BEGIN_OUTCOME_UNKNOWN');
      }
      finally { deadline.close(); }
    },
    async completeCallback(context) {
      // Snapshot before the first await. The router supplies verified session
      // identity and browser binding, never owner/contract data from JSON.
      let callback;
      try { callback = snapshot(context, ['trustedOwner', 'callbackUrl', 'browserBinding']); }
      catch { return failure('callback_rejected', 'CALLBACK_INVALID'); }
      const deadline = createDeadline(deadlineMs);
      let stage = 'claim', exchange = 'not_started';
      try {
        const claimed = await deadline.run(stateFlow.claimCallback(callback));
        if (claimed.status !== 'code_validated_not_exchanged') {
          const statuses = {invalid_attempt: 'INVALID_ATTEMPT', claim_outcome_unknown: 'CLAIM_OUTCOME_UNKNOWN', provider_denied: 'PROVIDER_DENIED'};
          return failure(claimed.status, statuses[claimed.status] ?? 'CLAIM_OUTCOME_UNKNOWN');
        }
        stage = 'fence'; deadline.check();
        // The callback has been strictly parsed and atomically claimed by our
        // own state flow. Bind the installation ticket and later verified result
        // to THIS attempt, including when another attempt has the same owner.
        const stateHash = Array.from(await sha256(new URL(callback.callbackUrl).searchParams.get('state'), deadline), byte => byte.toString(16).padStart(2, '0')).join('');
        const attemptBinding = Object.freeze({
          ownerId: callback.trustedOwner, siteId: config.siteId,
          configFingerprint: config.configFingerprint,
          contextFingerprint: config.contextFingerprint, stateHash, expectedChannelId: config.expectedChannelId
        });
        // Trusted factory dependency, never a browser callback field. The router
        // verifies this binding when capturing its installation/CAS ticket and
        // again when committing. No authorization code or nonce is passed out.
        const fenced = await deadline.run(Promise.resolve().then(() => { deadline.check(); return beforeExchange(attemptBinding); }));
        if (fenced !== true) return failure('before_exchange_rejected', 'PRE_EXCHANGE_FENCE_REJECTED');
        stage = 'exchange'; deadline.check();
        const startedAtMs = now(clock);
        const form = new URLSearchParams({grant_type: 'authorization_code', code: claimed.authorizationCode, client_id: config.clientId, client_secret: clientSecret, redirect_uri: config.redirectUri, code_verifier: claimed.pkceVerifier});
        exchange = 'unknown';
        const response = await requestJSON(transport, GOOGLE_TOKEN_ENDPOINT, {
          method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json'}, body: form.toString()
        }, 'token', deadline);
        if ((response.status === 400 || response.status === 401) && typeof response.body.error === 'string' &&
            /^[a-z_]{1,128}$/.test(response.body.error) && !own(response.body, 'access_token') && !own(response.body, 'id_token')) {
          return failure('exchange_rejected', 'PROVIDER_EXCHANGE_REJECTED');
        }
        if (response.status !== 200) reject('TOKEN_HTTP_INVALID');
        exchange = 'received';
        const token = validateTokenResponse(response.body,config.requiredScopes);
        // Drop the raw response (including any unexpected refresh credential).
        response.body = null;
        stage = 'verification';
        const {sub} = await verifyIDToken({token, clientId:config.clientId, nonceFingerprint:claimed.nonceFingerprint, transport, clock, deadline});
        const identity = Object.freeze({issuer:contract.issuer,subject:sub});
        const expiresAtMs = startedAtMs + token.expiresIn * 1000;
        if (expiresAtMs <= now(clock)) reject('ACCESS_TOKEN_EXPIRED');
        stage = 'userinfo';
        const userinfo = await requestJSON(transport, YOUTUBE_USERINFO_ENDPOINT, {
          method: 'GET', headers: {Accept: 'application/json', Authorization: 'Bearer ' + token.accessToken}
        }, 'userinfo', deadline);
        if (userinfo.status !== 200 || userinfo.body.sub !== identity.subject) reject('USERINFO_SUBJECT_INVALID');
        deadline.check();
        if (expiresAtMs <= now(clock)) reject('ACCESS_TOKEN_EXPIRED');
        stage = 'channel';
        const channels = await requestJSON(transport, YOUTUBE_CHANNELS_ENDPOINT, {
          method: 'GET', headers: {Accept: 'application/json', Authorization: 'Bearer ' + token.accessToken}
        }, 'channels', deadline);
        const verifiedChannel = verifiedChannelId(channels, config.expectedChannelId);
        deadline.check();
        if (expiresAtMs <= now(clock)) reject('ACCESS_TOKEN_EXPIRED');
        const verifiedIdentity = Object.freeze({...identity, channelId: verifiedChannel});
        const result = {status: 'identity_verified', identity: verifiedIdentity, attemptBinding, expiresAtMs, grantedScopes: token.grantedScopes, connected: false, publishing: false, refreshSupported: false};
        // Direct property access permits the trusted vault to encrypt the token;
        // accidental JSON.stringify/spread does not leak a credential.
        Object.defineProperty(result, 'accessToken', {value: token.accessToken, enumerable: false});
        return Object.freeze(result);
      } catch (error) {
        const code = error instanceof Rejected ? error.code : stage === 'claim' ? 'CALLBACK_INVALID' : stage === 'fence' ? 'PRE_EXCHANGE_FENCE_UNKNOWN' : 'VERIFICATION_REJECTED';
        const status = stage === 'claim' ? (code === 'DEADLINE_EXCEEDED' ? 'claim_outcome_unknown' : 'callback_rejected') : stage === 'fence' ? 'before_exchange_outcome_unknown' : exchange === 'unknown' ? 'exchange_outcome_unknown' : 'verification_failed';
        return failure(status, code);
      } finally { deadline.close(); }
    }
  });
}
