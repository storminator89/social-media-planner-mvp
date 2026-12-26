import {organizations} from '../social/linkedin-pages.mjs';
import {privateLinkedInSettings,linkedInReview} from './linkedin-private.mjs';
import {readLinkedInRuntimeConfiguration} from './runtime-config.mjs';
import {parseLinkedInCallback,LINKEDIN_CALLBACK_PATH,LINKEDIN_REQUIRED_SCOPES} from './linkedin-contract.mjs';
import {createLinkedInConfidentialWebFlow} from './linkedin-web-transport.mjs';
import {createTokenCipherFromRuntime} from '../providers/token-cipher.mjs';
import {CredentialStore} from '../providers/credential-store.mjs';
import {LINKEDIN_START_PATH,LINKEDIN_DISCONNECT_PATH,OAUTH_HTTP_HEADERS,OAuthHttpError,trustedRequestOwner,assertSameOriginPost,boundedJSON,randomBrowserBinding,hashOAuthState,browserBindingCookie,clearBrowserBindingCookie,readBrowserBinding,linkedInAuthorizationURL,callbackRedirect} from './http-primitives.mjs';

export const LINKEDIN_READINESS_PATH='/api/providers/linkedin/oauth/readiness';
const reviewPath='/api/providers/linkedin/oauth/profile';
const pagePath='/api/providers/linkedin/oauth/pages';
const pageReview=pagePath+'/profile';
const routePaths=new Set([pagePath,pageReview,reviewPath,LINKEDIN_START_PATH,LINKEDIN_CALLBACK_PATH,LINKEDIN_DISCONNECT_PATH,LINKEDIN_READINESS_PATH]);
const closed=Object.freeze({initiation:false,callback:false,tokenExchange:false,accountVerification:false,publishing:false});
const unconfigured=Object.freeze(['OAUTH_NOT_CONFIGURED','SITE_CALLBACK_IDENTITY_UNVERIFIED','REGISTERED_APP_CONFIGURATION_REQUIRED','AUTHORIZATION_RESPONSE_PROTECTION_UNVERIFIED','SECURE_TOKEN_LIFECYCLE_UNAVAILABLE','ACCOUNT_TARGET_UNCONFIRMED','PUBLISHING_DISABLED']);
function requestBudget(milliseconds){
 const expires=performance.now()+milliseconds;
 function check(){if(performance.now()>=expires)throw new OAuthHttpError(504,'OAUTH_OUTCOME_UNKNOWN');}
 return{async run(operation){check();let timer;const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new OAuthHttpError(504,'OAUTH_OUTCOME_UNKNOWN')),Math.max(1,expires-performance.now()));});try{const result=await Promise.race([Promise.resolve().then(()=>{check();return operation();}),timeout]);check();return result;}finally{clearTimeout(timer);}}};
}
function json(value,status=200,extra={}){return new Response(JSON.stringify(value),{status,headers:{...OAUTH_HTTP_HEADERS,'Content-Type':'application/json; charset=utf-8',...extra}});}
function failure(status=503,code='OAUTH_UNAVAILABLE'){return json({error:{code,message:'Die Kontoverbindung ist nicht verfügbar. Bitte den Status erneut prüfen.'}},status);}
function sameAttempt(binding,owner,hash,config){return binding&&binding.ownerId===owner&&binding.siteId===config.siteId&&binding.configFingerprint===config.configFingerprint&&binding.contextFingerprint===config.contextFingerprint&&binding.stateHash===hash;}
function strictFields(body,keys){return Object.keys(body).length===keys.length&&keys.every(key=>Object.hasOwn(body,key));}
function closedReadiness(){return{schemaVersion:1,provider:'linkedin',stage:'not_configured',capabilities:closed,targetConfirmed:false,requiredScopes:LINKEDIN_REQUIRED_SCOPES,blockerCodes:unconfigured,authorizationUrl:null,connection:null,canDisconnect:false};}
function metadataDTO(meta,publishingEnabled){
 const stages={not_connected:'ready',identity_verified:'linked',expired:'expired',disconnected:'disconnected'};const stage=stages[meta?.state];
 if(!stage||meta.provider!=='linkedin'||meta.canPublish!==false||meta.canRefresh!==false)throw new Error('Invalid internal connection metadata');
 const hasConnection=stage!=='ready';if(hasConnection&&(typeof meta.connectionId!=='string'||!meta.connectionId||!Number.isSafeInteger(meta.revision)||meta.revision<0||!(meta.expiresAtMs===null||Number.isSafeInteger(meta.expiresAtMs)&&meta.expiresAtMs>=0)))throw new Error('Invalid internal connection metadata');
 const blockerCodes=stage==='expired'?['CONNECTION_EXPIRED']:stage==='disconnected'?['CONNECTION_REMOVED']:[];
 if(!publishingEnabled)blockerCodes.push('PUBLISHING_DISABLED');
 return{schemaVersion:1,provider:'linkedin',stage,
  capabilities:{initiation:['ready','expired','disconnected'].includes(stage),callback:true,tokenExchange:true,
   accountVerification:true,publishing:publishingEnabled&&stage==='linked'},
  targetConfirmed:true,requiredScopes:LINKEDIN_REQUIRED_SCOPES,blockerCodes,authorizationUrl:null,
  connection:hasConnection?{id:meta.connectionId,revision:meta.revision,status:stage,expiresAtMs:meta.expiresAtMs}:null,
  canDisconnect:stage==='linked'||stage==='expired'};
}

/** Only native server env, Dispatch owner and an explicitly composed provider
 * transport are accepted. This is account linking, never a replacement Site login. */
// Expose only fixed categories on the private setup. Provider text, authorization
// codes and identifying data never enter the landing URL or logs.
function privateFailure(config,stateHash,outcome,code){
 const response=callbackRedirect(config,outcome,stateHash);
 const reason={
   PROVIDER_CLIENT_REJECTED:'client',PROVIDER_CODE_REJECTED:'grant',PROVIDER_REQUEST_REJECTED:'request',
   PROVIDER_EXCHANGE_REJECTED:'exchange',GRANTED_SCOPES_INVALID:'scopes',
   TOKEN_RESPONSE_INVALID:'token',ID_TOKEN_INVALID:'identity',ID_TOKEN_NONCE_INVALID:'nonce',
   JWKS_INVALID:'signature',ID_TOKEN_HEADER_INVALID:'signature',ID_TOKEN_SIGNATURE_INVALID:'signature',
   ID_TOKEN_ISSUER_INVALID:'issuer',ID_TOKEN_AUDIENCE_INVALID:'audience',ID_TOKEN_TIME_INVALID:'time',
   USERINFO_SUBJECT_INVALID:'profile',TRANSPORT_OUTCOME_UNKNOWN:'network',DEADLINE_EXCEEDED:'network',
   SESSION_INVALID:'session',STORE_FAILED:'storage'
 }[code] ?? 'verification';
 response.headers.set('Location',config.siteOrigin+'/?linkedin='+outcome+'&reason='+reason+'#connections');
 return response;
}

export async function handleLinkedInOAuth(request,env={}, {transport,clock=Date.now,requestTimeoutMs=15000}={}){
 const url=new URL(request.url);if(!routePaths.has(url.pathname))return null;
 const isCallback=url.pathname===LINKEDIN_CALLBACK_PATH&&request.method==='GET';
 if(url.pathname===LINKEDIN_READINESS_PATH&&request.method!=='GET')return failure(405,'METHOD_NOT_ALLOWED');
 if(!Number.isSafeInteger(requestTimeoutMs)||requestTimeoutMs<1||requestTimeoutMs>30000)return failure();const budget=requestBudget(requestTimeoutMs);
 let settings;try{settings=await budget.run(()=>readLinkedInRuntimeConfiguration(env));}catch{return failure();}
 // No transport, secret, key or deployment assertion can be inferred from a request.
 if(!settings.ready||typeof transport!=='function'){
  if(isCallback&&request.headers.get('Sec-Fetch-Site')==='cross-site')return failure(403,'OAUTH_DISABLED');
  try{trustedRequestOwner(request);}catch{return failure(401,'SIGN_IN_REQUIRED');}
  if(url.pathname===LINKEDIN_READINESS_PATH&&request.method==='GET'){
   const status=closedReadiness();
   if(env.TAKT_LINKEDIN_ENABLED==='true' && env.TAKT_LINKEDIN_WRAP_KEY && env.BUCKET &&
      env.TAKT_LINKEDIN_SETUP_OWNER===trustedRequestOwner(request) && !env.TAKT_LINKEDIN_CLIENT_SECRET && !env.TAKT_LINKEDIN_CONFIGURATION)
     status.blockerCodes=['PRIVATE_APP_REQUIRED'];
   return json(status);
  }
  return failure(503,'OAUTH_NOT_CONFIGURED');
 }
 const base=settings.configuration;
 let config=base;
 const pageReturn=(status,hash)=>new Response(null,{status:303,headers:{...OAUTH_HTTP_HEADERS,
   Location:base.siteOrigin+'/linkedin.html#pages-'+status,...(hash?{'Set-Cookie':clearBrowserBindingCookie(hash)}:{})}});
 let pageApp;
 try{
   let pageSite;
   if(isCallback&&url.searchParams.has('state')){
     const hash=await hashOAuthState(url.searchParams.get('state'));
     const match=await env.DB.prepare("SELECT site_id FROM planner_oauth_states WHERE owner_id=? AND provider='linkedin' AND state_hash=?")
       .bind(trustedRequestOwner(request),hash).first();
     if(match&&match.site_id!==base.siteId)pageSite=match.site_id;
   }
   if(pageSite||[pagePath,pageReview].includes(url.pathname)){
     if(trustedRequestOwner(request)!==env.TAKT_LINKEDIN_SETUP_OWNER)return failure(403,'OAUTH_DISABLED');
     pageApp=await privateLinkedInSettings(env,true);
     if(!pageApp||pageSite&&pageApp.configuration.siteId!==pageSite||pageApp.configuration.clientId===base.clientId)
       return isCallback?pageReturn('failed'):failure(409,'LINKEDIN_PAGE_APP_REQUIRED');
     config=pageApp.configuration;
   }
 }catch{return isCallback?callbackRedirect(base,'failed'):failure(503,'OAUTH_UNAVAILABLE');}
 const pages=!!config.pageGrant;
 // Configuration pins the externally registered Site origin, not request Host/Origin.
 if(url.origin!==config.siteOrigin)return failure(403,'SITE_ORIGIN_MISMATCH');
 let stateHash=null,owner;
 const declined=(code,outcome='failed')=>pages?pageReturn(
   ['PROVIDER_CLIENT_REJECTED','PROVIDER_CODE_REJECTED','PROVIDER_REQUEST_REJECTED'].includes(code)?'client':
   code==='GRANTED_SCOPES_INVALID'?'scopes':'failed',stateHash):env.TAKT_LINKEDIN_SETUP_OWNER
   ?privateFailure(config,stateHash,outcome,code):callbackRedirect(config,outcome,stateHash);
 if(isCallback){
  // Parse without side effects so a known per-attempt cookie can be cleared on failure.
  try{const parsed=parseLinkedInCallback(config,request.url);stateHash=await hashOAuthState(parsed.state);}catch{return pages?pageReturn('failed'):callbackRedirect(config,'failed');}
  const origin=request.headers.get('Origin');if(origin&&origin!==config.siteOrigin&&origin!=='https://www.linkedin.com')return callbackRedirect(config,'failed',stateHash);
  try{owner=trustedRequestOwner(request);}catch{return callbackRedirect(config,'failed',stateHash);}
 }else{
  try{owner=trustedRequestOwner(request);}catch{return failure(401,'SIGN_IN_REQUIRED');}
  if(request.headers.get('Sec-Fetch-Site')==='cross-site'||request.headers.has('Origin')&&request.headers.get('Origin')!==config.siteOrigin)return failure(403,'CROSS_ORIGIN_REQUEST');
 }
 let vault,personalVault,store;
 try{const cipher=await budget.run(()=>createTokenCipherFromRuntime({TAKT_TOKEN_KEYRING_JSON:settings.keyringSource}));store=cfg=>new CredentialStore(env.DB,{siteId:cfg.siteId,provider:'linkedin',configFingerprint:cfg.configFingerprint,contextFingerprint:cfg.contextFingerprint,cipher,clock,pageGrant:cfg.pageGrant});
   vault=store(config);personalVault=pages?store(base):vault;}
 catch{return isCallback?callbackRedirect(config,'unconfirmed',stateHash):failure(503,'TOKEN_STORE_UNAVAILABLE');}
 const personalReview=settings.operatingContract.codeInjectionDefense==='private_profile_confirmation'&&env.TAKT_LINKEDIN_SETUP_OWNER===owner;
 const createFlow=beforeExchange=>createLinkedInConfidentialWebFlow(env.DB,config,{clientSecret:pages?pageApp.clientSecret:settings.clientSecret,transport,operatingContract:settings.operatingContract,beforeExchange,clock});
 try{
  if(url.pathname===LINKEDIN_READINESS_PATH){
   const meta=await budget.run(()=>vault.getMetadata(owner));
   return json(metadataDTO(meta,env.TAKT_LINKEDIN_PUBLISHING_ENABLED==='true'));
  }
  if(pages&&url.pathname===pagePath){
   assertSameOriginPost(request,config);
   const body=await boundedJSON(request);
   if(!strictFields(body,['action'])||!['connect','disconnect'].includes(body.action))return failure(400,'INVALID_REQUEST');
   const previous=await vault.getMetadata(owner);
   if(body.action==='disconnect'){
     if(!['identity_verified','expired'].includes(previous.state))return failure(409,'CONNECTION_STATE_CHANGED');
     await vault.disconnect(owner,previous.connectionId,previous.revision);
     return json({disconnected:true});
   }
   if(!await personalVault.personalPublishingGrant(owner))return failure(409,'LINKEDIN_PROFILE_REQUIRED');
   if(!['not_connected','disconnected','expired'].includes(previous.state))return failure(409,'CONNECTION_STATE_CHANGED');
   const target=previous.state==='not_connected'?null:{connectionId:previous.connectionId,expectedRevision:previous.revision};
   const binding=randomBrowserBinding(),attempt=await createFlow(async()=>false).begin(owner,binding);
   const hash=await hashOAuthState(attempt.state);
   await vault.createInstallTicket(owner,{stateHash:hash,expiresAtMs:attempt.expiresAtMs},target);
   return json({authorizationUrl:linkedInAuthorizationURL(config,attempt),expiresAtMs:attempt.expiresAtMs},200,{'Set-Cookie':browserBindingCookie(hash,binding)});
  }
  if(url.pathname===reviewPath||url.pathname===pageReview){
   if(!personalReview)return failure(403,'OAUTH_DISABLED');
   assertSameOriginPost(request,config);
   const body=await boundedJSON(request);
   if(!strictFields(body,['hash','action'])||typeof body.hash!=='string'||!/^[a-f0-9]{64}$/.test(body.hash)||
      !['inspect','accept','cancel'].includes(body.action))return failure(400,'INVALID_REQUEST');
   const binding=readBrowserBinding(request,body.hash);
   if(!binding)return failure(403,'SESSION_INVALID');
   const pending=await linkedInReview(env,body.hash,binding);
   if(pending.expiresAtMs<=clock()||!sameAttempt(pending.attemptBinding,owner,body.hash,config))return failure(409,'REVIEW_EXPIRED');
   if(pages&&(await personalVault.personalPublishingGrant(owner))?.connectionId!==pending.memberConnectionId)return failure(409,'LINKEDIN_PROFILE_REQUIRED');
   if(body.action==='inspect')return json({name:pending.name,subject:pending.grant.subject});
   const ticket=await vault.resumeLinkedIn(owner,body.hash,pending.receipt);
   if(body.action==='accept'){
     const meta=await vault.commitGrant(owner,{ticket,attemptBinding:pending.attemptBinding,grant:pending.grant});
     if(meta.state!=='identity_verified')return failure(409,'INSTALL_FAILED');
     if(pages){
       const old=store(config.legacy);
       const prior=await old.getMetadata(owner);
       if(['identity_verified','expired'].includes(prior.state))await old.disconnect(owner,prior.connectionId,prior.revision);
     }
   }
   await pending.clear().catch(()=>{});
   return json({linked:body.action==='accept'},200,{'Set-Cookie':clearBrowserBindingCookie(body.hash)});
  }
  if(url.pathname===LINKEDIN_START_PATH){
   assertSameOriginPost(request,config);
   const body=await budget.run(()=>boundedJSON(request));
   const reconnect=strictFields(body,['accountType','connectionId','expectedRevision']);
   if(body.accountType!=='personal'||(reconnect?
      typeof body.connectionId!=='string'||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<1:
      !strictFields(body,['accountType'])))return failure(400,'INVALID_REQUEST');
   const before=await budget.run(()=>vault.getMetadata(owner));
   if(reconnect?(!['expired','disconnected'].includes(before.state)||body.connectionId!==before.connectionId||
      body.expectedRevision!==before.revision):before.state!=='not_connected')return failure(409,'CONNECTION_STATE_CHANGED');
   const target=reconnect?{connectionId:before.connectionId,expectedRevision:before.revision}:null;
   const flow=createFlow(async()=>false),binding=randomBrowserBinding(),attempt=await budget.run(()=>flow.begin(owner,binding)),hash=await hashOAuthState(attempt.state);
   // If this fails, the unexposed state simply expires. Never send an OAuth URL first.
   await budget.run(()=>vault.createInstallTicket(owner,{stateHash:hash,expiresAtMs:attempt.expiresAtMs},target));
   return json({authorizationUrl:linkedInAuthorizationURL(config,attempt),expiresAtMs:attempt.expiresAtMs},200,{'Set-Cookie':browserBindingCookie(hash,binding)});
  }
  if(isCallback){
   const binding=readBrowserBinding(request,stateHash);if(!binding)return declined('SESSION_INVALID');
   let ticket=null;
   const flow=createFlow(async binding=>{if(!sameAttempt(binding,owner,stateHash,config))return false;ticket=await budget.run(()=>vault.getInstallTicket(owner,stateHash));return true;});
   const verified=await budget.run(()=>flow.completeCallback({trustedOwner:owner,callbackUrl:request.url,browserBinding:binding}));
   if(verified.status==='provider_denied')return pages?pageReturn(['access_denied','user_cancelled_login','user_cancelled_authorize'].includes(url.searchParams.get('error'))?'cancelled':'scopes',stateHash):callbackRedirect(config,'cancelled',stateHash);
   if(personalReview&&verified.status===(pages?'page_roles_required':'profile_confirmation_required')&&ticket&&sameAttempt(verified.attemptBinding,owner,stateHash,config)){
     let name=verified.profileName,subject=verified.identity?.subject,memberConnectionId;
     if(pages){
       const member=await personalVault.personalPublishingGrant(owner);
       if(!member)return pageReturn('failed',stateHash);
       memberConnectionId=member.connectionId;
       let roles;
       try{roles=await organizations(transport,{authorization:()=> 'Bearer '+verified.accessToken});}
       catch{return pageReturn('roles',stateHash);}
       subject=roles.subject;
       name=roles.pages.map(page=>page.name+' ('+page.id+')').join(', ');
     }
     await linkedInReview(env,stateHash,binding,{...vault.pauseLinkedIn(owner,ticket),name,memberConnectionId,
       attemptBinding:verified.attemptBinding,grant:{accessToken:verified.accessToken,tokenType:'Bearer',
       subject,scopes:[...verified.grantedScopes],expiresAtMs:verified.expiresAtMs}});
     return new Response(null,{status:303,headers:{...OAUTH_HTTP_HEADERS,Location:config.siteOrigin+(pages?'/linkedin.html#page-review=':'/linkedin.html#review=')+stateHash}});
   }
   if(verified.status!=='identity_verified'||!ticket||!sameAttempt(verified.attemptBinding,owner,stateHash,config))return declined(verified.code,verified.status?.includes('unknown')?'unconfirmed':'failed');
   // This is the sole token intake: a result returned by the closed, validating flow.
   // No token/grant/subject/connection fields from Browser JSON ever reach the store.
   const meta=await budget.run(()=>vault.commitGrant(owner,{ticket,attemptBinding:verified.attemptBinding,grant:{accessToken:verified.accessToken,tokenType:'Bearer',subject:verified.identity.subject,scopes:[...verified.grantedScopes],expiresAtMs:verified.expiresAtMs}}));
   if(meta.state!=='identity_verified')return declined('STORE_FAILED','unconfirmed');
   return pages?pageReturn('linked',stateHash):callbackRedirect(config,'linked',stateHash);
  }
  if(url.pathname===LINKEDIN_DISCONNECT_PATH){
   assertSameOriginPost(request,config);const body=await budget.run(()=>boundedJSON(request));if(!strictFields(body,['connectionId','expectedRevision'])||typeof body.connectionId!=='string'||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)return failure(400,'INVALID_REQUEST');
   const meta=await budget.run(()=>vault.getMetadata(owner));if(!['identity_verified','expired'].includes(meta.state)||meta.connectionId!==body.connectionId||meta.revision!==body.expectedRevision)return failure(409,'CREDENTIAL_REVISION_CONFLICT');
   const app=await privateLinkedInSettings(env,true);
   if(app){
     const pageVault=store(app.configuration);
     const pageMeta=await pageVault.getMetadata(owner);
     if(['identity_verified','expired'].includes(pageMeta.state))await pageVault.disconnect(owner,pageMeta.connectionId,pageMeta.revision);
   }
   await budget.run(()=>vault.disconnect(owner,body.connectionId,body.expectedRevision));
   return new Response(null,{status:204,headers:OAUTH_HTTP_HEADERS});
  }
  return failure(405,'METHOD_NOT_ALLOWED');
 }catch(error){
  if(isCallback)return declined('STORE_FAILED','unconfirmed');
  if(error instanceof OAuthHttpError)return failure(error.status,error.code);
  // Do not expose SQL, crypto, provider or runtime-secret exception messages.
  if(error?.status===409)return failure(409,'CONNECTION_STATE_CHANGED');
  return failure(503,'OAUTH_UNAVAILABLE');
 }
}
