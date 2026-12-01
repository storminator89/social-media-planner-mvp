import {OAUTH_HTTP_HEADERS,OAuthHttpError,boundedJSON,hashOAuthState,randomBrowserBinding,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {META_OAUTH_CALLBACK_PATH as CALLBACK_PATH,META_OAUTH_DISCONNECT_PATH,META_OAUTH_READINESS_PATH,META_OAUTH_START_PATH,META_OAUTH_TTL_MS,MetaOAuthError,failMetaOAuth,isMetaCode,isMetaConnectionId,isMetaOpaque,metaAuthorizationURL,resolveMetaOAuthRuntime} from './oauth-contract.mjs';
import {exchangeMetaCode} from './oauth-graph.mjs';
import {createMetaOAuthStore} from './oauth-store.mjs';

export const META_OAUTH_CALLBACK_PATH=CALLBACK_PATH;
const methods=new Map([[META_OAUTH_READINESS_PATH,'GET'],[META_OAUTH_CALLBACK_PATH,'GET'],[META_OAUTH_START_PATH,'POST'],[META_OAUTH_DISCONNECT_PATH,'POST']]);
const readinessBase=Object.freeze({schemaVersion:1,provider:'meta'});
const unavailable=Object.freeze({...readinessBase,stage:'not_configured',canStart:false,canDisconnect:false,publishingEnabled:false,instagramPublishingEnabled:false,connection:null});

function json(data,status=200,extra={}){
  return Response.json(data,{status,headers:{...OAUTH_HTTP_HEADERS,...extra}});
}
const failure=(code,status)=>json({error:{code}},status);
const cookieName=stateHash=>`__Host-takt-meta-${stateHash}`;
const cookie=(stateHash,value,maxAge)=>`${cookieName(stateHash)}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

function readBinding(request,stateHash){
  const source=request.headers.get('Cookie');
  if(!source||source.length>16384)return null;
  const field=cookieName(stateHash)+'=';
  const values=source.split(';').map(part=>part.trim()).filter(part=>part.startsWith(field)).map(part=>part.slice(field.length));
  return values.length===1&&isMetaOpaque(values[0])?values[0]:null;
}

function sameOriginPost(request,url){
  if(url.search||url.hash||request.headers.get('Origin')!==url.origin||request.headers.get('X-Planner-Request')!=='1'||
     ['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site')))failMetaOAuth('CROSS_ORIGIN_REQUEST',403);
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??''))failMetaOAuth('JSON_REQUIRED',415);
}

function callbackRedirect(config,outcome,stateHash){
  const headers=new Headers(OAUTH_HTTP_HEADERS);
  headers.set('Location',`${config.siteOrigin}/meta.html?meta=${outcome}`);
  if(stateHash)headers.set('Set-Cookie',cookie(stateHash,'',0));
  return new Response(null,{status:303,headers});
}

function readCallback(request,url){
  const mode=request.headers.get('Sec-Fetch-Mode'),dest=request.headers.get('Sec-Fetch-Dest');
  if(url.href.length>8192||url.hash||(mode&&mode!=='navigate')||(dest&&dest!=='document'))return null;
  const params=url.searchParams;
  const keys=[...params.keys()];
  if(keys.length!==new Set(keys).size||keys.some(key=>!['state','code','error','error_reason','error_description','error_code','error_message'].includes(key)))return null;
  const state=params.get('state'),code=params.get('code');
  if(!isMetaOpaque(state))return null;
  if(isMetaCode(code)&&keys.length===2)return {state,code};
  if(!params.has('code')&&params.has('error'))return {state,code:null,cancelled:params.get('error')==='access_denied'};
  return null;
}

/** This entry point requires the hosted Worker’s trusted Sites identity header. */
export async function handleMetaOAuth(request,env,{transport,clock=Date.now}={}){
  const url=new URL(request.url),method=methods.get(url.pathname);
  if(!method)return null;
  const isCallback=url.pathname===META_OAUTH_CALLBACK_PATH,isReadiness=url.pathname===META_OAUTH_READINESS_PATH;
  if(request.method!==method)return failure('METHOD_NOT_ALLOWED',405);
  let runtime,claimedStateHash;
  try{
    const owner=trustedRequestOwner(request);
    const origin=request.headers.get('Origin');
    if((origin&&origin!==url.origin)||(!isCallback&&request.headers.get('Sec-Fetch-Site')==='cross-site'))return failure('CROSS_ORIGIN_REQUEST',403);
    if(isReadiness&&(url.search||url.hash))return failure('INVALID_REQUEST',400);
    if(method==='POST')sameOriginPost(request,url);
    runtime=typeof transport==='function'?await resolveMetaOAuthRuntime(env,url.origin):null;
    if(!runtime)return isReadiness?json(unavailable):failure('META_NOT_CONFIGURED',503);
    const {config}=runtime;
    const store=createMetaOAuthStore(runtime,owner,clock);
    if(isReadiness){
      const publishingEnabled=env.TAKT_META_PUBLISHING_ENABLED==='true';
      return json({...readinessBase,...await store.readiness(),publishingEnabled,
        instagramPublishingEnabled:publishingEnabled&&env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED==='true'&&!!runtime.config.instagramAccountId});
    }
    if(isCallback){
      const callback=readCallback(request,url);
      if(!callback)return callbackRedirect(config,'failed');
      const stateHash=await hashOAuthState(callback.state);
      const binding=readBinding(request,stateHash);
      if(!binding)return callbackRedirect(config,'failed');
      const claim=await store.claim(stateHash,binding);
      if(!claim)return callbackRedirect(config,'failed');
      claimedStateHash=stateHash;
      if(!callback.code)return callbackRedirect(config,callback.cancelled?'cancelled':'failed',claimedStateHash);
      const grant=await exchangeMetaCode({config,appSecret:runtime.appSecret,transport,clock,code:callback.code});
      await store.install(claim,grant);
      return callbackRedirect(config,'linked',claimedStateHash);
    }
    const body=await boundedJSON(request);
    if(url.pathname===META_OAUTH_START_PATH){
      if(Object.keys(body).length!==0)return failure('INVALID_REQUEST',400);
      const binding=randomBrowserBinding();
      const {state,stateHash,expiresAtMs}=await store.begin(binding);
      return json({authorizationUrl:metaAuthorizationURL(config,state),expiresAtMs},200,{'Set-Cookie':cookie(stateHash,binding,META_OAUTH_TTL_MS/1000)});
    }
    if(Object.keys(body).length!==2||!isMetaConnectionId(body.connectionId)||!Number.isSafeInteger(body.revision)||body.revision<1)return failure('INVALID_REQUEST',400);
    await store.disconnect(body);
    return new Response(null,{status:204,headers:OAUTH_HTTP_HEADERS});
  }catch(error){
    if(isCallback&&runtime)return callbackRedirect(runtime.config,'failed',claimedStateHash);
    if(error instanceof OAuthHttpError||error instanceof MetaOAuthError)return failure(error.code,error.status);
    return failure('META_STORE_UNAVAILABLE',503);
  }
}
