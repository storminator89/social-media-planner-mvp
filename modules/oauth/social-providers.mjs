import {createDeadline} from './deadline.mjs';
import {createHTTP} from './provider-http.mjs';
import {validateAccessToken} from '../providers/token-cipher.mjs';
import {INSTAGRAM_API_VERSION,INSTAGRAM_SCOPES} from '../instagram/contract.mjs';

// Confidential web clients. The router binds each callback to the original owner,
// origin, app and browser. None of these web APIs documents a PKCE parameter.
const providers = {
  threads:{
    authorize:'https://threads.com/oauth/authorize',
    token:'https://graph.threads.com/oauth/access_token',
    profile:'https://graph.threads.com/v1.0/me?fields=id,username',
    scope:'threads_basic'
  },
  tiktok:{
    authorize:'https://www.tiktok.com/v2/auth/authorize/',
    token:'https://open.tiktokapis.com/v2/oauth/token/',
    profile:'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name',
    scope:'user.info.basic'
  },
  pinterest:{
    authorize:'https://www.pinterest.com/oauth/',
    token:'https://api.pinterest.com/v5/oauth/token',
    profile:'https://api.pinterest.com/v5/user_account',
    scope:'user_accounts:read'
  },
  reddit:{
    authorize:'https://www.reddit.com/api/v1/authorize',
    token:'https://www.reddit.com/api/v1/access_token',
    profile:'https://oauth.reddit.com/api/v1/me',
    scope:'identity'
  }
};
export const SOCIAL_PROVIDERS = Object.freeze(Object.keys(providers));
export const THREADS_WRITE_SCOPE = 'threads_basic,threads_content_publish';
// Upload hands a draft to the user's inbox. Direct Post requires a different permission.
export const TIKTOK_UPLOAD_SCOPE = 'user.info.basic,video.upload';
// Pinterest v5 lists all four board/pin scopes on pins/create. Profile verification also needs user_accounts:read.
export const PINTEREST_WRITE_SCOPE = 'user_accounts:read,boards:read,boards:write,pins:read,pins:write';
export const REDDIT_WRITE_SCOPE = 'identity read submit flair';
// Instagram has its own publishing-aware login route. It is not a profile-only card.
const instagram = {
  authorize:'https://www.instagram.com/oauth/authorize',
  token:'https://api.instagram.com/oauth/access_token',
  profile:'https://graph.instagram.com/'+INSTAGRAM_API_VERSION+'/me?fields=user_id,username',
  scope:INSTAGRAM_SCOPES.join(',')
};

export function validateRedditUserAgent(value) {
  return typeof value === 'string' && /^web:[A-Za-z0-9._-]{1,128}:v?[A-Za-z0-9._-]{1,32} \(by \/u\/[A-Za-z0-9_-]{1,32}\)$/.test(value);
}

function reject() { throw Error('Die Kontoverbindung konnte nicht bestätigt werden.'); }
const matches = (value,pattern) => typeof value === 'string' && pattern.test(value);
const decimalId = value => matches(value,/^[1-9][0-9]{0,39}$/);

export function insightsScope(provider,write=false,readReplies=false){
  if(provider==='threads')return (write?THREADS_WRITE_SCOPE:providers.threads.scope)+',threads_manage_insights'+(readReplies?',threads_read_replies':'');
  if(provider==='tiktok')return (write?TIKTOK_UPLOAD_SCOPE:providers.tiktok.scope)+',video.list';
  reject();
}

function client(provider,clientId,redirectUri,{threadsPublishing,pinterestPublishing,redditPublishing,tiktokUpload,insights,readReplies}) {
  if (provider === 'instagram') {
    if (!matches(clientId,/^[1-9][0-9]{0,30}$/)) reject();
  } else if (!SOCIAL_PROVIDERS.includes(provider) || !matches(clientId,/^[A-Za-z0-9_-]{1,256}$/)) reject();
  let uri;
  try { uri = new URL(redirectUri); } catch { reject(); }
  if (uri.protocol !== 'https:' || redirectUri !== uri.origin+'/api/providers/'+provider+'/oauth/callback') reject();
  if(insights===true&&['threads','tiktok'].includes(provider)){
    return {...providers[provider],scope:insightsScope(provider,provider==='threads'?threadsPublishing:tiktokUpload,readReplies)};
  }
  if (provider === 'threads' && threadsPublishing === true) return {...providers.threads,scope:THREADS_WRITE_SCOPE};
  if (provider === 'tiktok' && tiktokUpload === true) return {...providers.tiktok,scope:TIKTOK_UPLOAD_SCOPE};
  if (provider === 'pinterest' && pinterestPublishing === true) return {...providers.pinterest,scope:PINTEREST_WRITE_SCOPE};
  if (provider === 'reddit' && redditPublishing === true) return {...providers.reddit,scope:REDDIT_WRITE_SCOPE};
  return provider === 'instagram' ? instagram : providers[provider];
}

export function socialAuthorizationURL(input) {
  const {provider,clientId,redirectUri,state} = input;
  const {authorize,scope} = client(provider,clientId,redirectUri,input);
  if (!matches(state,/^[A-Za-z0-9_-]{43}$/)) reject();
  const url = new URL(authorize);
  url.search = new URLSearchParams({
    [provider === 'tiktok' ? 'client_key' : 'client_id']:clientId,
    response_type:'code',redirect_uri:redirectUri,scope,state
  });
  if (provider === 'reddit') url.searchParams.set('duration',scope === REDDIT_WRITE_SCOPE ? 'permanent' : 'temporary');
  if (provider === 'instagram') url.searchParams.set('enable_fb_login','false');
  return url.href;
}

function expiry(start,seconds) {
  // These grants have lifetimes of at most a year. Reject milliseconds or absolute timestamps.
  const result = start + seconds * 1000;
  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 366*86400 || !Number.isSafeInteger(result)) reject();
  return result;
}

function bearer(grant) {
  if (grant.error !== undefined || !matches(grant.token_type,/^bearer$/i)) reject();
  return validateAccessToken(grant.access_token);
}

// The Threads token exchange does not report which checkboxes were accepted.
// Verify the actual long-lived grant against this app, not the requested scope.
async function threadsWriteExpiry(request,clientId,clientSecret,accessToken,subject,expiresAtMs,required) {
  const query = new URLSearchParams({access_token:'TH|'+clientId+'|'+clientSecret,input_token:accessToken});
  const response = await request('https://graph.threads.com/v1.0/debug_token?'+query,{method:'GET'});
  const data = response.data;
  if (response.error !== undefined || data?.type !== 'USER' || data.is_valid !== true || data.user_id !== subject ||
      data.error !== undefined || (data.app_id !== undefined && data.app_id !== clientId) ||
      !Array.isArray(data.scopes) || !required.split(',').every(scope=>data.scopes.includes(scope))) reject();
  const expires = data.expires_at;
  const dataExpires = data.data_access_expires_at ?? 0;
  if (!Number.isSafeInteger(expires) || expires <= 0 || !Number.isSafeInteger(expires*1000) ||
      !Number.isSafeInteger(dataExpires) || dataExpires < 0 || !Number.isSafeInteger(dataExpires*1000)) reject();
  return Math.min(expiresAtMs,expires*1000,dataExpires ? dataExpires*1000 : expiresAtMs);
}

function instagramRow(body) {
  if (body.error !== undefined) reject();
  // Instagram documents data[0] and also returns flat objects for single resources.
  if (!Object.hasOwn(body,'data')) return body;
  if (!Array.isArray(body.data) || body.data.length !== 1 || Object.keys(body).length !== 1) reject();
  const row = body.data[0];
  if (!row || typeof row !== 'object' || Array.isArray(row) || row.error !== undefined) reject();
  return row;
}

function instagramShortToken(grant) {
  if (typeof grant.permissions !== 'string' || grant.permissions.length > 2048) reject();
  const scopes = grant.permissions.split(',').map(scope=>scope.trim());
  if (scopes.length !== INSTAGRAM_SCOPES.length || !INSTAGRAM_SCOPES.every(scope=>scopes.includes(scope))) reject();
  return grant.token_type === undefined ? validateAccessToken(grant.access_token) : bearer(grant);
}

function identity(provider,profile,accountId) {
  if (provider === 'tiktok') {
    const user = profile.data?.user;
    if (profile.error?.code !== 'ok' || user?.open_id !== accountId ||
        !matches(user?.display_name,/^[^\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]{1,120}$/u) || !user.display_name.trim()) reject();
    return {subject:user.open_id,label:user.display_name.trim()};
  }
  if (profile.error !== undefined) reject();
  if (provider === 'reddit') {
    if (!matches(profile.id,/^[a-z0-9]{1,32}$/) || !matches(profile.name,/^[A-Za-z0-9_-]{1,32}$/) || profile.is_suspended === true) reject();
    return {subject:profile.id,label:'u/'+profile.name};
  }
  if (provider === 'instagram') profile = instagramRow(profile);
  const subject = provider === 'instagram' ? profile.user_id : profile.id;
  if (!decimalId(subject)) reject();
  if (provider === 'threads' || provider === 'instagram') {
    if (subject !== accountId || !matches(profile.username,/^[A-Za-z0-9._]{1,30}$/)) reject();
  } else if (!matches(profile.username,/^[A-Za-z0-9_]{1,64}$/)) reject();
  return {subject,label:'@'+profile.username};
}

export function validTikTokScopes(actual,upload,insights=false) {
  if (!upload&&!insights) return actual === providers.tiktok.scope;
  if (typeof actual !== 'string' || actual.length > 256) return false;
  const scopes = actual.split(',');
  const required = (insights?insightsScope('tiktok',upload):TIKTOK_UPLOAD_SCOPE).split(',');
  return scopes.length === required.length && required.every(scope=>scopes.includes(scope));
}

function grantedScopes(actual,expected) {
  if(expected===insightsScope('tiktok')||expected===insightsScope('tiktok',true))
    return validTikTokScopes(actual,expected===insightsScope('tiktok',true),true);
  if (expected === TIKTOK_UPLOAD_SCOPE) return validTikTokScopes(actual,true);
  if (actual === expected) return true;
  if (![PINTEREST_WRITE_SCOPE,REDDIT_WRITE_SCOPE].includes(expected) || typeof actual !== 'string' || actual.length > 256) return false;
  // Both providers accept spaces or commas and may reorder scopes in the token response.
  const scopes = actual.split(/, ?| /);
  const required = expected.split(/,| /);
  return scopes.length === required.length && required.every(scope=>scopes.includes(scope));
}

async function tokens({provider,clientId,clientSecret,redirectUri,code,refreshToken},config,request,refresh) {
  const params = refresh
    ? {grant_type:'refresh_token',refresh_token:validateAccessToken(refreshToken)}
    : {grant_type:'authorization_code',code,redirect_uri:redirectUri};
  if (provider === 'threads' || provider === 'instagram') {
    const direct = provider === 'instagram';
    const form = new FormData();
    for (const [key,value] of Object.entries({...params,client_id:clientId,client_secret:clientSecret})) form.set(key,value);
    const response = await request(config.token,{method:'POST',body:form});
    const short = direct ? instagramRow(response) : response;
    const accountId = short.user_id;
    if (!decimalId(accountId) || (direct && accountId.length > 31)) reject();
    // Meta specifies server-only GETs for long-lived grants. Never log these URLs.
    const query = new URLSearchParams({grant_type:direct?'ig_exchange_token':'th_exchange_token',client_secret:clientSecret,
      access_token:direct?instagramShortToken(short):bearer(short)});
    const endpoint = direct ? 'https://graph.instagram.com/access_token' : 'https://graph.threads.com/access_token';
    const grant = await request(endpoint+'?'+query,{method:'GET'});
    return {grant,accountId};
  }

  const headers = {'Content-Type':'application/x-www-form-urlencoded'};
  if (provider === 'tiktok') {
    params.client_key = clientId;
    params.client_secret = clientSecret;
  } else {
    headers.Authorization = 'Basic '+btoa(clientId+':'+clientSecret);
    if (provider === 'pinterest') {
      if (refresh) params.scope = config.scope;
      else params.continuous_refresh = 'true';
    }
  }
  const grant = await request(config.token,{method:'POST',headers,body:new URLSearchParams(params)});
  if (!grantedScopes(grant.scope,config.scope) || (grant.response_type !== undefined && grant.response_type !== params.grant_type)) reject();
  if (provider === 'tiktok' && !matches(grant.open_id,/^[A-Za-z0-9._-]{1,200}$/)) reject();
  return {grant,accountId:grant.open_id};
}

async function verify(input,refresh) {
  const deadline = createDeadline(12000);
  try {
    const {provider,clientId,clientSecret,redirectUri,code,refreshToken,redditUserAgent,transport,clock=Date.now} = input;
    const config = client(provider,clientId,redirectUri,input);
    const permanentReddit = provider === 'reddit' && config.scope === REDDIT_WRITE_SCOPE;
    const renewable = provider === 'tiktok' || provider === 'pinterest' || permanentReddit;
    if (!matches(clientSecret,/^[\x21-\x7e]{1,4096}$/)) reject();
    if (refresh ? !renewable : !matches(code,/^[\x21-\x7e]{1,4096}$/)) reject();
    const headers = {Accept:'application/json','Cache-Control':'no-store'};
    if (provider === 'reddit') {
      if (!validateRedditUserAgent(redditUserAgent)) reject();
      headers['User-Agent'] = redditUserAgent;
    }
    // Meta can return a numeric token user_id larger than Number.MAX_SAFE_INTEGER.
    // Preserve its exact digits only for that response. /me must supply a string.
    const http = createHTTP(transport);
    const exchange = ['threads','instagram'].includes(provider) ? createHTTP(transport,{stringIds:['user_id']}) : http;
    async function request(url,init) {
      const read = url === config.token ? exchange : http;
      const {status,body} = await read(url,{...init,headers:{...headers,...init.headers}},deadline);
      if (status !== 200) reject();
      return body;
    }
    const start = clock();
    if (!Number.isSafeInteger(start) || start < 0) reject();
    const {grant,accountId} = await tokens({provider,clientId,clientSecret,redirectUri,code,refreshToken},config,request,refresh);
    const accessToken = bearer(grant);
    if (provider === 'instagram' && accessToken.length > 4096) reject();
    let expiresAtMs = expiry(start,grant.expires_in);
    const profile = await request(config.profile,{method:'GET',headers:{Authorization:'Bearer '+accessToken}});
    const account = identity(provider,profile,accountId);
    if (provider === 'threads' && (input.threadsPublishing === true||input.insights===true)) {
      expiresAtMs = await threadsWriteExpiry(request,clientId,clientSecret,accessToken,account.subject,expiresAtMs,config.scope);
    }
    const result = {...account,expiresAtMs};
    Object.defineProperty(result,'accessToken',{value:accessToken});
    if (renewable) {
      // Reddit may omit the unchanged refresh token on renewal. Initial consent must supply it.
      const keepRefresh = permanentReddit && refresh && !Object.hasOwn(grant,'refresh_token');
      const nextRefreshToken = validateAccessToken(keepRefresh ? refreshToken : grant.refresh_token);
      if (nextRefreshToken === accessToken) reject();
      const seconds = provider === 'tiktok' ? grant.refresh_expires_in : grant.refresh_token_expires_in;
      // Permanent Reddit refresh tokens last until revocation. D1 requires an integer in the encrypted binding.
      result.refreshExpiresAtMs = permanentReddit && seconds === undefined ? Number.MAX_SAFE_INTEGER : expiry(start,seconds);
      if (provider === 'pinterest' && grant.refresh_token_expires_at !== undefined) {
        const absolute = grant.refresh_token_expires_at;
        if (!Number.isSafeInteger(absolute) || !Number.isSafeInteger(absolute*1000)) reject();
        result.refreshExpiresAtMs = Math.min(result.refreshExpiresAtMs,absolute*1000);
      }
      Object.defineProperty(result,'refreshToken',{value:nextRefreshToken});
    }
    const now = clock();
    deadline.check();
    if (!Number.isSafeInteger(now) || now < start || expiresAtMs <= now || (renewable && result.refreshExpiresAtMs <= now)) reject();
    return Object.freeze(result);
  } catch {
    // Never propagate provider messages, request URLs, codes, tokens or secrets.
    reject();
  } finally { deadline.close(); }
}

export async function exchangeSocialCode(input) { return verify(input,false); }
export async function refreshSocialGrant(input) { return verify(input,true); }
