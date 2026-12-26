import {directInstagramEnabled} from '../instagram/direct-config.mjs';
import {INSTAGRAM_API_VERSION} from '../instagram/contract.mjs';
import {tiktokUploadConfigured} from '../social/tiktok-config.mjs';
import {boundedJSON,hashOAuthState,OAuthHttpError,OAUTH_HTTP_HEADERS,randomBrowserBinding,trustedRequestOwner} from './http-primitives.mjs';
import {createTokenCipherFromRuntime,textId} from '../providers/token-cipher.mjs';
import {insightsScope,SOCIAL_PROVIDERS,THREADS_WRITE_SCOPE,PINTEREST_WRITE_SCOPE,REDDIT_WRITE_SCOPE,TIKTOK_UPLOAD_SCOPE,exchangeSocialCode,refreshSocialGrant,socialAuthorizationURL,validateRedditUserAgent,validTikTokScopes} from './social-providers.mjs';

const READY='/api/providers/social/readiness';
const TTL=300000;
const route=(provider,action)=>`/api/providers/${provider}/oauth/${action}`;
export const SOCIAL_CALLBACKS=Object.freeze([...SOCIAL_PROVIDERS,'instagram'].map(provider=>route(provider,'callback')));
const instagramReady=route('instagram','readiness');
const routes=new Map([...SOCIAL_PROVIDERS,'instagram'].flatMap(provider=>['start','callback','disconnect','refresh'].map(action=>[route(provider,action),{provider,action}])));
const opaque=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const validTime=n=>Number.isSafeInteger(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER-TTL;
const now=clock=>{const time=clock();if(!validTime(time))throw Error();return time;};
const reply=(data,status=200,extra={})=>Response.json(data,{status,headers:{...OAUTH_HTTP_HEADERS,...extra}});
const fail=(code,status)=>reply({error:{code}},status);
const changed=()=>fail('CONNECTION_CHANGED',409);
const done=()=>new Response(null,{status:204,headers:OAUTH_HTTP_HEADERS});
const digest=async fields=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(fields)))),b=>b.toString(16).padStart(2,'0')).join('');

function bindingCookie(name,value=''){
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${value?TTL/1000:0}`;
}
function bindingValue(request,name){
  const source=request.headers.get('Cookie');
  if(!source||source.length>16384)return null;
  const values=source.split(';').map(part=>part.trim()).filter(part=>part.startsWith(name+'=')).map(part=>part.slice(name.length+1));
  return values.length===1&&opaque(values[0])?values[0]:null;
}
function redirect(url,provider,outcome,cookie){
  return new Response(null,{status:303,headers:{...OAUTH_HTTP_HEADERS,
    Location:provider==='instagram'?`${url.origin}/meta.html?instagram=${outcome}`:`${url.origin}/?${provider}=${outcome}#connections`,...(cookie?{'Set-Cookie':bindingCookie(cookie)}:{})}});
}
function parseCallback(url,request,provider,tiktokUpload,insights){
  const mode=request.headers.get('Sec-Fetch-Mode'),dest=request.headers.get('Sec-Fetch-Dest');
  if(url.href.length>8192||url.hash||(mode&&mode!=='navigate')||(dest&&dest!=='document'))return null;
  const params=url.searchParams,keys=[...params.keys()],state=params.get('state');
  if(!opaque(state)||new Set(keys).size!==keys.length)return null;
  if(params.has('error')){
    if(keys.some(key=>!['state','error','error_reason','error_description','error_code'].includes(key)))return null;
    return {state,declined:params.get('error')==='access_denied'};
  }
  const code=params.get('code');
  if(!code||!/^[\x21-\x7e]{1,4096}$/.test(code)||keys.some(key=>!['state','code'].includes(key)&&
    !(provider==='tiktok'&&key==='scopes')))return null;
  // Existing profile-only callbacks may omit scopes. Upload requires both the
  // consent response and the token exchange to agree on the exact grant.
  if(provider==='tiktok'&&(tiktokUpload||insights||params.has('scopes'))&&!validTikTokScopes(params.get('scopes'),tiktokUpload,insights))return null;
  return {state,code};
}

function insightsEnabled(env,provider){
  return provider==='threads'&&env.TAKT_THREADS_ANALYTICS_ENABLED==='true'||
    provider==='tiktok'&&env.TAKT_TIKTOK_ANALYTICS_ENABLED==='true';
}
function writeScope(env,provider){
  if(provider==='tiktok'&&tiktokUploadConfigured(env))return TIKTOK_UPLOAD_SCOPE;
  if(provider==='threads'&&env?.TAKT_THREADS_PUBLISHING_ENABLED==='true')return THREADS_WRITE_SCOPE;
  if(provider==='pinterest'&&env?.TAKT_PINTEREST_PUBLISHING_ENABLED==='true')return PINTEREST_WRITE_SCOPE;
  if(provider==='reddit'&&env?.TAKT_REDDIT_PUBLISHING_ENABLED==='true')return REDDIT_WRITE_SCOPE;
  return null;
}

// A storage outage must not change the OAuth scope, fingerprint or stored account.
// Only the publishing capability depends on being able to read private media.
function publishingStorageReady(env,provider){
  return !['pinterest','instagram','tiktok'].includes(provider)||typeof env?.BUCKET?.get==='function';
}
function publishingFlags(env,provider,flags){
  return flags.publishingEnabled&&!publishingStorageReady(env,provider)
    ?{publishingEnabled:false,mediaUnavailable:true}:flags;
}

async function runtime(env,url,provider,owner,transport,clock){
  const siteId=env.TAKT_SITE_ID;
  if(!env.DB?.prepare||!textId(siteId)||url.origin!==env.TAKT_SITE_ORIGIN||
     url.protocol!=='https:'||url.port||!url.hostname.includes('.')||url.hostname.endsWith('.localhost')||/^[\d.]+$/.test(url.hostname))return null;
  const prefix='TAKT_'+provider.toUpperCase();
  const clientId=env[prefix+'_CLIENT_ID'],clientSecret=env[prefix+'_CLIENT_SECRET'],redditUserAgent=env.TAKT_REDDIT_USER_AGENT;
  if(typeof clientId!=='string'||!/^[A-Za-z0-9_-]{1,256}$/.test(clientId)||
     typeof clientSecret!=='string'||!/^[\x21-\x7e]{1,4096}$/.test(clientSecret)||
     provider==='instagram'&&(!directInstagramEnabled(env)||!/^[1-9][0-9]{0,30}$/.test(clientId)||!/^[A-Za-z0-9._~-]{16,128}$/.test(clientSecret))||
     provider==='reddit'&&!validateRedditUserAgent(redditUserAgent))return null;
  const redirectUri=url.origin+route(provider,'callback');
  // Keep the existing profile-only fingerprint. A write grant needs a new, independently verified login.
  const publishingScope=writeScope(env,provider);
  const insights=insightsEnabled(env,provider);
  const repliesEnabled=()=>provider==='threads'&&insights&&env.TAKT_THREADS_COMMENTS_ENABLED==='true';
  const readReplies=repliesEnabled();
  const permissions={insights,readReplies,threadsPublishing:publishingScope===THREADS_WRITE_SCOPE,pinterestPublishing:publishingScope===PINTEREST_WRITE_SCOPE,
    redditPublishing:publishingScope===REDDIT_WRITE_SCOPE,tiktokUpload:publishingScope===TIKTOK_UPLOAD_SCOPE};
  const mediaOrigin=permissions.tiktokUpload?env.TAKT_TIKTOK_MEDIA_ORIGIN:null;
  const configFingerprint=await digest(['takt-social',1,provider,siteId,redirectUri,clientId,
    ...(insights?[insightsScope(provider,!!publishingScope,readReplies)]:publishingScope?[publishingScope]:[]),...(mediaOrigin?[mediaOrigin]:[])]);
  let cipher;
  try{cipher=await createTokenCipherFromRuntime({TAKT_TOKEN_KEYRING_JSON:env.TAKT_SOCIAL_KEYRING_JSON},{provider});}
  catch{return null;}
  const keys=[siteId,owner,provider];
  const query=(sql,...params)=>env.DB.prepare(sql).bind(...params);
  const credentials='planner_social_credentials';
  const scope='site_id=? AND owner_id=? AND provider=?';
  const revision=`COALESCE((SELECT revision FROM ${credentials} WHERE ${scope}),0)`;
  const client={provider,clientId,clientSecret,redirectUri,redditUserAgent,transport,clock,...permissions};

  async function binding(row,purpose){
    const contextFingerprint=await digest([configFingerprint,purpose,row.label,row.subject,row.expires_at_ms]);
    const ctx={siteId,ownerId:owner,provider,connectionId:row.connection_id,configFingerprint,contextFingerprint};
    const meta={revision:row.revision,epoch:row.revision,subject:row.subject,scopes:[purpose],
      expiresAtMs:purpose==='refresh'?row.refresh_expires_at_ms:row.expires_at_ms};
    return [ctx,meta];
  }
  const open=async(row,purpose)=>cipher.open(...await binding(row,purpose),JSON.parse(row[purpose+'_envelope']));
  const seal=async(row,purpose,token)=>JSON.stringify(await cipher.seal(...await binding(row,purpose),token));

  async function install(grant,expected,connectionId=crypto.randomUUID()){
    if(!Number.isSafeInteger(expected)||expected<0||expected>=Number.MAX_SAFE_INTEGER||!uuid(connectionId)||!textId(grant.subject)||
       !textId(grant.label)||grant.label.length>255||!validTime(grant.expiresAtMs))throw Error();
    const row={connection_id:connectionId,subject:grant.subject,label:grant.label,revision:expected+1,
      expires_at_ms:grant.expiresAtMs,refresh_expires_at_ms:grant.refreshExpiresAtMs??null};
    const access=await seal(row,'access',grant.accessToken);
    const refresh=grant.refreshToken?await seal(row,'refresh',grant.refreshToken):null;
    if(grant.expiresAtMs<=now(clock))throw Error();
    // A disconnect or a different login during provider I/O always wins over a stale response.
    const result=await query(`INSERT INTO planner_social_credentials
      (site_id,owner_id,provider,config_fingerprint,revision,connection_id,subject,label,expires_at_ms,access_envelope,refresh_expires_at_ms,refresh_envelope)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${revision}=?
      ON CONFLICT(site_id,owner_id,provider) DO UPDATE SET config_fingerprint=excluded.config_fingerprint,
      revision=excluded.revision,connection_id=excluded.connection_id,subject=excluded.subject,label=excluded.label,
      expires_at_ms=excluded.expires_at_ms,access_envelope=excluded.access_envelope,
      refresh_expires_at_ms=excluded.refresh_expires_at_ms,refresh_envelope=excluded.refresh_envelope`,
      ...keys,configFingerprint,row.revision,row.connection_id,row.subject,row.label,row.expires_at_ms,access,row.refresh_expires_at_ms,refresh,...keys,expected).run();
    return result?.meta?.changes===1;
  }
  async function current(){
    return query(`SELECT * FROM ${credentials} WHERE ${scope} AND config_fingerprint=? AND connection_id IS NOT NULL`,...keys,configFingerprint).first();
  }
  return {
    async publishingGrant(readOnly=false){
      if(!publishingScope&&!(readOnly&&insights))return null;
      const row=await current();
      if(!row||row.expires_at_ms<=now(clock))return null;
      await open(row,'access');
      if(row.expires_at_ms<=now(clock))return null;
      return Object.freeze({siteId,connectionId:row.connection_id,revision:row.revision,
        subject:row.subject,label:row.label,expiresAtMs:row.expires_at_ms,
        async readAccess(){
          if(env.TAKT_SITE_ID!==siteId||env.TAKT_SITE_ORIGIN!==url.origin||env[prefix+'_CLIENT_ID']!==clientId||
             (provider==='reddit'&&env.TAKT_REDDIT_USER_AGENT!==redditUserAgent)||
             (permissions.tiktokUpload&&env.TAKT_TIKTOK_MEDIA_ORIGIN!==mediaOrigin)||
             repliesEnabled()!==readReplies||writeScope(env,provider)!==publishingScope||insightsEnabled(env,provider)!==insights||!readOnly&&!publishingStorageReady(env,provider))return null;
          const live=await current();
          if(!live||live.connection_id!==row.connection_id||live.revision!==row.revision||
              live.access_envelope!==row.access_envelope||live.expires_at_ms<=now(clock))return null;
          return open(live,'access');
        }});
    },
    async instagramConnection(){
      const row=await current();
      if(provider!=='instagram'||!row||row.expires_at_ms<=now(clock))return null;
      const token=await open(row,'access');
      if(row.expires_at_ms<=now(clock))return null;
      const result={instagramLogin:true,siteId,siteOrigin:url.origin,apiVersion:INSTAGRAM_API_VERSION,owner,
        connectionId:row.connection_id,revision:row.revision,instagramAccountId:row.subject,instagramUsername:row.label.slice(1)};
      Object.defineProperties(result,{userAccessToken:{value:token},expiresAtMs:{value:row.expires_at_ms}});
      return Object.freeze(result);
    },
    async status(){
      const row=await current();
      if(!row)return {provider,stage:'ready',connection:null};
      await open(row,'access');
      const expired=row.expires_at_ms<=now(clock);
      const canRefresh=expired&&row.refresh_expires_at_ms>now(clock)&&!!row.refresh_envelope;
      if(canRefresh)await open(row,'refresh');
      return {provider,stage:expired?'expired':'linked',connection:{id:row.connection_id,revision:row.revision,label:row.label,
        expiresAtMs:row.expires_at_ms,...(provider==='instagram'?{subject:row.subject}:{}),...(canRefresh?{canRefresh:true}:{})}};
    },
    async start(){
      const state=randomBrowserBinding(),binding=randomBrowserBinding();
      const [stateHash,browserHash]=await Promise.all([hashOAuthState(state),hashOAuthState(binding)]);
      const time=now(clock),expiresAtMs=time+TTL;
      await query(`DELETE FROM planner_social_oauth_states WHERE ${scope} AND expires_at_ms<=?`,...keys,time).run();
      const inserted=await query(`INSERT INTO planner_social_oauth_states
        (site_id,owner_id,provider,state_hash,browser_hash,config_fingerprint,expected_revision,created_at_ms,expires_at_ms)
        SELECT ?,?,?,?,?,?,${revision},?,?
        WHERE (SELECT COUNT(*) FROM planner_social_oauth_states WHERE ${scope})<5
        AND NOT EXISTS(SELECT 1 FROM ${credentials} WHERE ${scope} AND config_fingerprint=? AND expires_at_ms>?)`,
        ...keys,stateHash,browserHash,configFingerprint,...keys,time,expiresAtMs,...keys,...keys,configFingerprint,time).run();
      if(inserted?.meta?.changes!==1)return fail('LOGIN_UNAVAILABLE',409);
      const authorizationUrl=socialAuthorizationURL({provider,clientId,redirectUri,state,...permissions});
      return reply({authorizationUrl,expiresAtMs,...(insights?{insights:true}:{}),...(readReplies?{readReplies:true}:{})},200,{'Set-Cookie':bindingCookie('__Host-takt-'+provider+'-'+stateHash,binding)});
    },
    async callback(request){
      const params=parseCallback(url,request,provider,permissions.tiktokUpload,permissions.insights);
      if(!params)return redirect(url,provider,'failed');
      const stateHash=await hashOAuthState(params.state);
      const name='__Host-takt-'+provider+'-'+stateHash;
      const binding=bindingValue(request,name);
      if(!binding)return redirect(url,provider,'failed');
      const browserHash=await hashOAuthState(binding),time=now(clock);
      const claim=await query(`DELETE FROM planner_social_oauth_states WHERE ${scope}
        AND state_hash=? AND browser_hash=? AND config_fingerprint=? AND created_at_ms<=? AND expires_at_ms>?
        AND expected_revision=${revision} RETURNING expected_revision,expires_at_ms`,
        ...keys,stateHash,browserHash,configFingerprint,time,time,...keys).first();
      if(!claim)return redirect(url,provider,'failed');
      let outcome='failed';
      try{
        if(params.declined)outcome='cancelled';
        else if(params.code){
          const grant=await exchangeSocialCode({...client,code:params.code});
          if(now(clock)<claim.expires_at_ms&&await install(grant,claim.expected_revision))outcome='linked';
        }
      }catch{ /* Keep the OAuth code, tokens and provider error out of the landing URL. */ }
      return redirect(url,provider,outcome,name);
    },
    async disconnect({connectionId,revision}){
      const result=await query(`UPDATE ${credentials} SET revision=revision+1,connection_id=NULL,subject=NULL,label=NULL,
        expires_at_ms=NULL,access_envelope=NULL,refresh_expires_at_ms=NULL,refresh_envelope=NULL
        WHERE ${scope} AND config_fingerprint=? AND connection_id=? AND revision=?`,...keys,configFingerprint,connectionId,revision).run();
      return result?.meta?.changes===1?done():changed();
    },
    async refresh({connectionId,revision}){
      const row=await current();
      if(!row||row.connection_id!==connectionId||row.revision!==revision||row.expires_at_ms>now(clock)||
         !row.refresh_envelope||row.refresh_expires_at_ms<=now(clock))return changed();
      const refreshToken=await open(row,'refresh');
      // Rotating refresh tokens are single-use. After an ambiguous result offer a fresh login.
      const claim=await query(`UPDATE ${credentials} SET refresh_expires_at_ms=NULL,refresh_envelope=NULL
        WHERE ${scope} AND config_fingerprint=? AND connection_id=? AND revision=? AND refresh_envelope=?`,
        ...keys,configFingerprint,connectionId,revision,row.refresh_envelope).run();
      if(claim?.meta?.changes!==1)return changed();
      const grant=await refreshSocialGrant({...client,refreshToken});
      if(grant.subject!==row.subject)return changed();
      return await install(grant,revision,connectionId)?done():changed();
    }
  };
}

async function publishingReady(provider,env,siteOrigin){
  if(!writeScope(env,provider)||!publishingStorageReady(env,provider)||!siteOrigin||siteOrigin!==env.TAKT_SITE_ORIGIN)return false;
  try{return !!await runtime(env,new URL(siteOrigin),provider,null,undefined,Date.now);}
  catch{return false;}
}

async function getPublishingGrant(provider,env,{owner,siteOrigin,clock=Date.now}){
  if(!writeScope(env,provider)||!publishingStorageReady(env,provider)||!textId(owner)||!siteOrigin||siteOrigin!==env.TAKT_SITE_ORIGIN)return null;
  const service=await runtime(env,new URL(siteOrigin),provider,owner,undefined,clock);
  return service?service.publishingGrant():null;
}

export async function getInsightsGrant(provider,env,{owner,siteOrigin,clock=Date.now}){
  if(!['threads','pinterest','reddit','tiktok'].includes(provider)||!textId(owner)||siteOrigin!==env.TAKT_SITE_ORIGIN)return null;
  if(['threads','tiktok'].includes(provider)&&!insightsEnabled(env,provider))return null;
  const service=await runtime(env,new URL(siteOrigin),provider,owner,undefined,clock);
  return service?.publishingGrant(true);
}

export const threadsPublishingReady=(env,siteOrigin)=>publishingReady('threads',env,siteOrigin);
export const pinterestPublishingReady=(env,siteOrigin)=>publishingReady('pinterest',env,siteOrigin);
export const redditPublishingReady=(env,siteOrigin)=>publishingReady('reddit',env,siteOrigin);
export const tiktokPublishingReady=(env,siteOrigin)=>publishingReady('tiktok',env,siteOrigin);
export const getThreadsPublishingGrant=(env,options)=>getPublishingGrant('threads',env,options);
export const getPinterestPublishingGrant=(env,options)=>getPublishingGrant('pinterest',env,options);
export const getRedditPublishingGrant=(env,options)=>getPublishingGrant('reddit',env,options);
export const getTikTokPublishingGrant=(env,options)=>getPublishingGrant('tiktok',env,options);

// A read can advertise a renewal action, but must never spend a rotating refresh token.
export async function renewablePublisher(provider,env,{owner,siteOrigin,clock=Date.now,transport}){
  if(!['pinterest','reddit','tiktok'].includes(provider)||!writeScope(env,provider)||typeof transport!=='function'||
     !textId(owner)||!siteOrigin||siteOrigin!==env.TAKT_SITE_ORIGIN||!publishingStorageReady(env,provider))return null;
  const service=await runtime(env,new URL(siteOrigin),provider,owner,transport,clock);
  const status=await service?.status();
  if(status?.stage!=='expired'||!status.connection?.canRefresh)return null;
  return {provider,connectionId:status.connection.id,revision:status.connection.revision};
}

export async function directInstagramReady(env,siteOrigin){
  if(!directInstagramEnabled(env)||!siteOrigin||siteOrigin!==env.TAKT_SITE_ORIGIN)return false;
  try{return !!await runtime(env,new URL(siteOrigin),'instagram',null,undefined,Date.now);}
  catch{return false;}
}

export async function getDirectInstagramConnection(env,{owner,siteOrigin,clock=Date.now}){
  if(!directInstagramEnabled(env)||!textId(owner)||siteOrigin!==env.TAKT_SITE_ORIGIN)return null;
  const service=await runtime(env,new URL(siteOrigin),'instagram',owner,undefined,clock);
  return service?service.instagramConnection():null;
}

export async function handleSocialOAuth(request,env,{transport,clock=Date.now}={}){
  const url=new URL(request.url),entry=routes.get(url.pathname),readiness=url.pathname===READY;
  const directStatus=url.pathname===instagramReady;
  if(!entry&&!readiness&&!directStatus)return null;
  if((entry?.provider==='instagram'||directStatus)&&!directInstagramEnabled(env))return null;
  const callback=entry?.action==='callback';
  if(request.method!==(callback||readiness||directStatus?'GET':'POST'))return fail('METHOD_NOT_ALLOWED',405);
  try{
    const owner=trustedRequestOwner(request),origin=request.headers.get('Origin');
    if((origin&&origin!==url.origin)||(!callback&&request.headers.get('Sec-Fetch-Site')==='cross-site'))return fail('CROSS_ORIGIN_REQUEST',403);
    if(!callback&&(url.search||url.hash))return fail('INVALID_REQUEST',400);
    if(directStatus){
      const service=typeof transport==='function'&&await runtime(env,url,'instagram',owner,transport,clock);
      if(!service)return reply({provider:'instagram',stage:'not_configured',connection:null,publishingEnabled:false});
      const publishingEnabled=env.TAKT_META_ENABLED==='true'&&env.TAKT_META_PUBLISHING_ENABLED==='true'&&env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED==='true';
      return reply({...await service.status(),...publishingFlags(env,'instagram',{publishingEnabled})});
    }
    if(readiness){
      const providers=await Promise.all(SOCIAL_PROVIDERS.map(async provider=>{
        const flags=writeScope(env,provider)?{publishingEnabled:true}:{};
        const service=await runtime(env,url,provider,owner,transport,clock);
        if(!service||typeof transport!=='function')return {provider,stage:'not_configured',connection:null,...flags};
        try{return {...await service.status(),...publishingFlags(env,provider,flags)};}
        catch{return {provider,stage:'unavailable',connection:null,...flags};}
      }));
      return reply({providers});
    }
    const {provider,action}=entry;
    const service=await runtime(env,url,provider,owner,transport,clock);
    if(!service||typeof transport!=='function')return fail('SOCIAL_NOT_CONFIGURED',503);
    if(callback)return await service.callback(request);
    if(origin!==url.origin||request.headers.get('Sec-Fetch-Site')==='same-site'||request.headers.get('X-Planner-Request')!=='1')return fail('CROSS_ORIGIN_REQUEST',403);
    if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??''))return fail('JSON_REQUIRED',415);
    const body=await boundedJSON(request);
    if(action==='start')return Object.keys(body).length?fail('INVALID_REQUEST',400):await service.start();
    if(Object.keys(body).length!==2||!uuid(body.connectionId)||!Number.isSafeInteger(body.revision)||body.revision<1)return fail('INVALID_REQUEST',400);
    if(action==='refresh'&&!['tiktok','pinterest'].includes(provider)&&writeScope(env,provider)!==REDDIT_WRITE_SCOPE)return fail('INVALID_REQUEST',400);
    return await service[action](body);
  }catch(error){
    if(error instanceof OAuthHttpError)return fail(error.code,error.status);
    return callback?redirect(url,entry.provider,'failed'):fail('SOCIAL_UNAVAILABLE',503);
  }
}
