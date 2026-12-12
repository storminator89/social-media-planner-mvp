import {directInstagramEnabled} from '../instagram/direct-config.mjs';
import {OAUTH_HTTP_HEADERS,OAuthHttpError,boundedJSON,hashOAuthState,randomBrowserBinding,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {META_OAUTH_CALLBACK_PATH as CALLBACK_PATH,META_OAUTH_DISCONNECT_PATH,META_OAUTH_READINESS_PATH,META_OAUTH_START_PATH,META_OAUTH_TARGETS_PATH,META_OAUTH_TTL_MS,MetaOAuthError,failMetaOAuth,hasMetaMediaStorage,isMetaCode,isMetaConnectionId,isMetaId,isMetaOpaque,metaAuthorizationURL,resolveMetaOAuthRuntime} from './oauth-contract.mjs';
import {exchangeMetaCode,exchangeMetaTarget,isMetaSelection} from './oauth-graph.mjs';
import {createMetaOAuthStore} from './oauth-store.mjs';

export const META_OAUTH_CALLBACK_PATH=CALLBACK_PATH;
const methods=new Map([[META_OAUTH_READINESS_PATH,'GET'],[META_OAUTH_CALLBACK_PATH,'GET'],[META_OAUTH_START_PATH,'POST'],[META_OAUTH_DISCONNECT_PATH,'POST']]);
const readinessBase=Object.freeze({schemaVersion:1,provider:'meta'});
const unavailable=Object.freeze({...readinessBase,stage:'not_configured',canStart:false,canDisconnect:false,publishingEnabled:false,instagramPublishingEnabled:false,connection:null});
const validConnection=body=>isMetaConnectionId(body.connectionId)&&Number.isSafeInteger(body.revision)&&body.revision>=1;

function json(data,status=200,extra={}){
  return Response.json(data,{status,headers:{...OAUTH_HTTP_HEADERS,...extra}});
}
const failure=(code,status)=>json({error:{code}},status);
const cookieName=stateHash=>`__Host-takt-meta-${stateHash}`;
const cookie=(stateHash,value,maxAge)=>`${cookieName(stateHash)}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
const clearSelection={'Set-Cookie':cookie('select','',0)};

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

// A one-use UI hint, never a provider message or an authorization decision.
const issues=new Set(['code','exchange','verify','page','save','expiry','expired','permissions','tasks','target','changed','timeout']);
function loginIssue(request){
  const part=request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName('issue')+'='));
  const value=part?.split('=')[1];
  return issues.has(value)?value:null;
}
function callbackRedirect(config,outcome,stateHash,selector,issue){
  const headers=new Headers(OAUTH_HTTP_HEADERS);
  headers.set('Location',`${config.siteOrigin}/meta.html?meta=${outcome}`);
  if(stateHash)headers.set('Set-Cookie',cookie(stateHash,'',0));
  if(issues.has(issue))headers.append('Set-Cookie',cookie('issue',issue,90));
  if(selector)headers.append('Set-Cookie',cookie('select',selector,META_OAUTH_TTL_MS/1000));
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
  const url=new URL(request.url),isTargets=url.pathname===META_OAUTH_TARGETS_PATH;
  const method=methods.get(url.pathname);
  if(!method&&!isTargets)return null;
  const isCallback=url.pathname===META_OAUTH_CALLBACK_PATH,isReadiness=url.pathname===META_OAUTH_READINESS_PATH;
  if(isTargets?!['GET','POST'].includes(request.method):request.method!==method)return failure('METHOD_NOT_ALLOWED',405);
  let runtime,claim,step;
  try{
    const owner=trustedRequestOwner(request);
    const origin=request.headers.get('Origin');
    if((origin&&origin!==url.origin)||(!isCallback&&request.headers.get('Sec-Fetch-Site')==='cross-site'))return failure('CROSS_ORIGIN_REQUEST',403);
    if((isReadiness||isTargets)&&(url.search||url.hash))return failure('INVALID_REQUEST',400);
    if(request.method==='POST')sameOriginPost(request,url);
    runtime=typeof transport==='function'?await resolveMetaOAuthRuntime(env,url.origin):null;
    const direct=directInstagramEnabled(env)&&env.TAKT_SITE_ORIGIN===url.origin?{directInstagram:true}:{};
    if(!runtime)return isReadiness?json({...unavailable,...direct}):failure('META_NOT_CONFIGURED',503);
    const {config}=runtime;
    const publishingEnabled=env.TAKT_META_PUBLISHING_ENABLED==='true';
    const instagramConfigured=publishingEnabled&&env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED==='true'&&
      !config.directInstagram&&(config.discoverPages||!!config.instagramAccountId);
    const instagramEnabled=instagramConfigured&&hasMetaMediaStorage(env);
    const store=createMetaOAuthStore(runtime,owner,clock,{instagramEnabled});
    if(isReadiness){
      const state=await store.readiness();
      const instagram=config.discoverPages?state.connection?.instagramAccountId:config.instagramAccountId;
      // Discovery may offer login before we know which Pages have a professional profile.
      // Only a confirmed account can be used for a publication.
      const canDiscoverInstagram=instagramEnabled&&config.discoverPages&&state.canStart;
      const issue=loginIssue(request);
      return json({...readinessBase,...state,...direct,publishingEnabled,...(config.discoverPages?{accountSelection:true}:{}),
        ...(instagramConfigured&&!instagramEnabled?{instagramMediaUnavailable:true}:{}),
        ...(canDiscoverInstagram?{instagramDiscoveryEnabled:true}:{}),
        instagramPublishingEnabled:instagramEnabled&&!!instagram},200,issue?
        {'X-Takt-Login-Issue':issue,'Set-Cookie':cookie('issue','',0)}:{});
    }
    if(isTargets){
      const selector=readBinding(request,'select');
      const selectionHash=selector?await hashOAuthState(selector):null;
      if(request.method==='GET')return json(await store.readSelection(selectionHash));
      const body=await boundedJSON(request);
      if(Object.keys(body).length!==1||(!isMetaId(body.pageId)&&body.cancel!==true))return failure('INVALID_REQUEST',400);
      if(body.cancel===true)await store.discardSelection(selectionHash);
      else{
        const {claim,selection}=await store.takeSelection(selectionHash,body.pageId);
        try{
          const grant=await exchangeMetaTarget({config,appSecret:runtime.appSecret,transport,clock,selection});
          await store.install(claim,grant);
        }catch(error){
          const changed=['META_TARGET_MISMATCH','META_TOKEN_MISMATCH','META_SCOPES_MISSING','META_PAGE_TASK_MISSING','META_TOKEN_EXPIRED'].includes(error?.code);
          return json({error:{code:changed?'META_TARGET_MISMATCH':'META_SELECTION_FAILED'}},changed?409:503,clearSelection);
        }
      }
      return new Response(null,{status:204,headers:{...OAUTH_HTTP_HEADERS,...clearSelection}});
    }
    if(isCallback){
      const callback=readCallback(request,url);
      if(!callback)return callbackRedirect(config,'failed');
      const stateHash=await hashOAuthState(callback.state);
      const binding=readBinding(request,stateHash);
      if(!binding)return callbackRedirect(config,'failed');
      claim=await store.claim(stateHash,binding);
      if(!claim)return callbackRedirect(config,'failed');
      if(!callback.code)return callbackRedirect(config,callback.cancelled?'cancelled':'failed',stateHash);
      const grant=await exchangeMetaCode({config,appSecret:runtime.appSecret,transport,clock,code:callback.code,
        requireInstagram:claim.requireInstagram,upgrade:claim.upgrade,onStep:value=>{step=value;}});
      step='save';
      if(isMetaSelection(grant)){
        const selector=await store.stageSelection(claim,grant);
        return callbackRedirect(config,'choose',stateHash,selector);
      }
      await store.install(claim,grant);
      return callbackRedirect(config,'linked',stateHash);
    }
    const body=await boundedJSON(request);
    if(url.pathname===META_OAUTH_START_PATH){
      const requireInstagram=Object.hasOwn(body,'target')&&body.target==='instagram';
      const upgrade=requireInstagram&&Object.keys(body).length===3&&validConnection(body);
      if(!upgrade&&Object.keys(body).length!==(requireInstagram?1:0))return failure('INVALID_REQUEST',400);
      const binding=randomBrowserBinding();
      const {state,stateHash,expiresAtMs}=await store.begin(binding,requireInstagram,upgrade?body:null);
      return json({authorizationUrl:metaAuthorizationURL(config,state),expiresAtMs},200,{'Set-Cookie':cookie(stateHash,binding,META_OAUTH_TTL_MS/1000)});
    }
    if(Object.keys(body).length!==2||!validConnection(body))return failure('INVALID_REQUEST',400);
    await store.disconnect(body);
    return new Response(null,{status:204,headers:OAUTH_HTTP_HEADERS});
  }catch(error){
    if(isCallback&&runtime){
      if(claim?.requireInstagram&&error instanceof MetaOAuthError&&
        ['META_INSTAGRAM_UNAVAILABLE','META_NO_TARGETS','META_SCOPES_MISSING','META_TARGET_MISMATCH','META_PAGE_TASK_MISSING'].includes(error.code)){
        return callbackRedirect(runtime.config,'no_instagram',claim.stateHash);
      }
      const outcome=runtime.config.discoverPages&&error instanceof MetaOAuthError&&
        (error.code==='META_NO_TARGETS'?'no_targets':error.code==='META_SCOPES_MISSING'?'permissions':null);
      const reasons={META_EXPIRY_MISSING:'expiry',META_TOKEN_EXPIRED:'expired',META_SCOPES_MISSING:'permissions',
        META_PAGE_TASK_MISSING:'tasks',META_TARGET_MISMATCH:'target',META_STATE_UNAVAILABLE:'changed',DEADLINE_EXCEEDED:'timeout'};
      const issue=Object.hasOwn(reasons,error?.code)?reasons[error.code]:step;
      return callbackRedirect(runtime.config,outcome||'failed',claim?.stateHash,null,!outcome&&claim?issue:null);
    }
    if(error instanceof OAuthHttpError||error instanceof MetaOAuthError)return failure(error.code,error.status);
    return failure('META_STORE_UNAVAILABLE',503);
  }
}
