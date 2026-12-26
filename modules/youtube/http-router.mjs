import {YOUTUBE_RECEIPTS_PATH,listPlannerReceipts} from './planner-receipts.mjs';
import {providerRequest} from '../oauth/provider-request.mjs';
import {readYouTubeRuntimeConfiguration} from './runtime-config.mjs';
import {createPrivateYouTubeUploadAdapter,YOUTUBE_PRIVATE_LIMITS,YouTubeUploadError} from './private-upload.mjs';
import {storeYouTubeMedia,readVerifiedYouTubeChunk} from './media.mjs';
import {requestYouTubeReplies,pinYouTubeConfiguration,YOUTUBE_DISCOVERY_TARGET,parseYouTubeCallback,YOUTUBE_CALLBACK_PATH,YOUTUBE_REQUIRED_SCOPES,youTubeAuthorizationURL,assertYouTubeOfflineConfiguration} from '../oauth/youtube-contract.mjs';
import {createYouTubeConfidentialWebFlow,YouTubeWebBeginError} from '../oauth/youtube-web-transport.mjs';
import {createYouTubeCipherFromRuntime} from '../providers/youtube-cipher.mjs';
import {YouTubeCredentialStore} from '../providers/youtube-credential-store.mjs';
import {YouTubeUploadRepository} from '../providers/youtube-upload-repository.mjs';
import {OAUTH_HTTP_HEADERS,OAuthHttpError,trustedRequestOwner,boundedJSON,randomBrowserBinding,hashOAuthState} from '../oauth/http-primitives.mjs';
export const YOUTUBE_READINESS_PATH='/api/providers/youtube/oauth/readiness';
const ROOT='/api/providers/youtube',START=ROOT+'/oauth/start',DISCONNECT=ROOT+'/disconnect',MEDIA=ROOT+'/media',UPLOADS=ROOT+'/uploads';
const policy=Object.freeze({maxBytes:8388608,maxFiles:20,mimeTypes:Object.freeze(['video/mp4','video/webm']),refresh:false,reconnect:false,background:false,privacy:'explicit_choice',notifySubscribers:false});
const capClosed=Object.freeze({initiation:false,callback:false,tokenExchange:false,accountVerification:false,mediaIngest:false,privateUpload:false,publishing:false});
function json(v,status=200,headers={}){return new Response(JSON.stringify(v),{status,headers:{...OAUTH_HTTP_HEADERS,'Content-Type':'application/json; charset=utf-8',...headers}});}
function failure(status=503,code='YOUTUBE_UNAVAILABLE'){return json({error:{code,message:'Die YouTube-Verbindung oder der Upload ist nicht verfügbar. Bitte den gespeicherten Status erneut prüfen.'}},status);}
function fail(status,code){throw new OAuthHttpError(status,code);}
function fields(body,keys){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==keys.length||!keys.every(k=>Object.hasOwn(body,k)))fail(400,'INVALID_REQUEST');return body;}
function budget(ms){const controller=new AbortController(),until=performance.now()+ms;let timer;const check=()=>{if(controller.signal.aborted||performance.now()>=until){controller.abort();fail(504,'YOUTUBE_OUTCOME_UNKNOWN');}};const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new OAuthHttpError(504,'YOUTUBE_OUTCOME_UNKNOWN'));},ms);});return{check,signal:controller.signal,async run(fn){check();const v=await Promise.race([Promise.resolve().then(()=>{check();return fn();}),timeout]);check();return v;},close(){clearTimeout(timer);controller.abort();}};}
function post(request,config,{raw=false}={}){assertYouTubeOfflineConfiguration(config);const u=new URL(request.url);if(request.method!=='POST')fail(405,'METHOD_NOT_ALLOWED');if(u.origin!==config.siteOrigin||u.search||u.hash||request.headers.get('Origin')!==config.siteOrigin||request.headers.get('X-Planner-Request')!=='1'||request.headers.get('Sec-Fetch-Site')==='cross-site')fail(403,'CROSS_ORIGIN_REQUEST');if(!raw&&!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??''))fail(415,'JSON_REQUIRED');}
function cookieName(hash){if(!/^[a-f0-9]{64}$/.test(hash??''))fail(400,'INVALID_ATTEMPT');return'__Host-takt-yt-'+hash;}
function cookie(hash,binding){return`${cookieName(hash)}=${binding}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${binding?300:0}`;}
function bindingFrom(request,hash){const name=cookieName(hash),raw=request.headers.get('Cookie');if(!raw||raw.length>16384)return null;const values=raw.split(';').filter(x=>x.slice(0,x.indexOf('=')).trim()===name).map(x=>x.slice(x.indexOf('=')+1).trim());return values.length===1&&/^[A-Za-z0-9_-]{43}$/.test(values[0])?values[0]:null;}
function redirect(config,outcome,hash=null){if(!['linked','cancelled','failed','unconfirmed'].includes(outcome))fail(400,'INVALID_RESULT');const h=new Headers(OAUTH_HTTP_HEADERS);h.set('Location',config.siteOrigin+'/?youtube='+outcome+'#connections');if(hash)h.set('Set-Cookie',cookie(hash,''));return new Response(null,{status:303,headers:h});}
function emptyReceipts(){return json({schemaVersion:1,receipts:[],hasMore:false});}
function closedReadiness(){return{schemaVersion:1,provider:'youtube',stage:'not_configured',capabilities:capClosed,targetConfirmed:false,expectedChannelId:null,requiredScopes:YOUTUBE_REQUIRED_SCOPES,authorizationUrl:null,connection:null,canDisconnect:false,uploadPolicy:policy,blockerCodes:['OAUTH_NOT_CONFIGURED','SITE_CALLBACK_IDENTITY_UNVERIFIED','REGISTERED_APP_CONFIGURATION_REQUIRED','AUTHORIZATION_RESPONSE_PROTECTION_UNVERIFIED','SECURE_TOKEN_LIFECYCLE_UNAVAILABLE','ACCOUNT_TARGET_UNCONFIRMED','PRIVATE_UPLOAD_DISABLED','TOKEN_REFRESH_UNAVAILABLE','PUBLISHING_DISABLED']};}
// Resolve the target per trusted site and owner. A previously selected channel
// remains pinned across token expiry, disconnect and later Google logins.
export async function ownerConfiguration(db,owner,config){
 if(config.expectedChannelId!==YOUTUBE_DISCOVERY_TARGET)return config;
 const row=await db.prepare(`SELECT expected_channel_id,config_fingerprint,context_fingerprint,lifecycle,revision,auth_epoch
   FROM planner_youtube_credentials WHERE site_id=? AND owner_id=? AND provider=?`).bind(config.siteId,owner,'youtube').first();
 if(!row)return config;
 const pending=row.expected_channel_id===YOUTUBE_DISCOVERY_TARGET;
 if(pending&&(row.lifecycle!=='empty'||row.revision!==0||row.auth_epoch!==0))fail(503,'CONNECTION_STATE_UNKNOWN');
 const resolved=pending?config:await pinYouTubeConfiguration(config,row.expected_channel_id);
 if(row.config_fingerprint!==resolved.configFingerprint||row.context_fingerprint!==resolved.contextFingerprint)
   fail(503,'CONNECTION_STATE_UNKNOWN');
 return resolved;
}
// Every upload stores a private copy, then reads it back to verify each chunk.
function uploadStorageReady(bucket){
 return typeof bucket?.put==='function'&&typeof bucket?.get==='function';
}
function readiness(meta,settings,hasBucket,config){
 const stage={not_connected:'ready',identity_verified:'linked',expired:'expired',disconnected:'disconnected'}[meta?.state];if(!stage||meta.provider!=='youtube'||meta.canPublish!==false||meta.canRefresh!==false)fail(503,'CONNECTION_STATE_UNKNOWN');
 // Report installation blockers before login. Actual upload capabilities still require a verified channel.
 const uploadEnabled=settings.privateUploads&&hasBucket,upload=stage==='linked'&&uploadEnabled;
 const choosing=config.expectedChannelId===YOUTUBE_DISCOVERY_TARGET;
 if(choosing&&stage!=='ready')fail(503,'CONNECTION_STATE_UNKNOWN');
 const target=choosing?{targetConfirmed:false,expectedChannelId:null,channelSelection:'google'}:
   {targetConfirmed:true,expectedChannelId:config.expectedChannelId};
 const connection=stage==='ready'?null:{id:meta.connectionId,revision:meta.revision,status:stage,expiresAtMs:meta.expiresAtMs,channelId:meta.channelId};
 return{schemaVersion:1,provider:'youtube',stage,
  ...(settings.privateUploads&&!hasBucket?{mediaUnavailable:true}:{}),
  capabilities:{initiation:['ready','expired','disconnected'].includes(stage),callback:true,tokenExchange:true,accountVerification:true,mediaIngest:upload,privateUpload:upload,publishing:upload&&settings.publicUploads},...target,requiredScopes:config.requiredScopes??YOUTUBE_REQUIRED_SCOPES,authorizationUrl:null,connection,canDisconnect:['linked','expired'].includes(stage),uploadPolicy:{...policy,reconnect:true},blockerCodes:[...(stage==='expired'?['CONNECTION_EXPIRED']:stage==='disconnected'?['CONNECTION_REMOVED']:[]),...(!uploadEnabled?['PRIVATE_UPLOAD_DISABLED']:[]),'TOKEN_REFRESH_UNAVAILABLE',...(!settings.publicUploads?['PUBLISHING_DISABLED']:[])]};
}
function sameAttempt(b,owner,hash,c){return b&&b.ownerId===owner&&b.siteId===c.siteId&&b.configFingerprint===c.configFingerprint&&b.contextFingerprint===c.contextFingerprint&&b.expectedChannelId===c.expectedChannelId&&b.stateHash===hash;}
function planInput(op){return{operationId:op.operationId,channelId:op.channelId,media:{...op.media},title:op.metadata.snippet.title,description:op.metadata.snippet.description,tags:[...op.metadata.snippet.tags],categoryId:op.metadata.snippet.categoryId,privacyStatus:op.metadata.status.privacyStatus,madeForKids:op.metadata.status.selfDeclaredMadeForKids,containsSyntheticMedia:op.metadata.status.containsSyntheticMedia};}
/** The only external transport is explicitly composed by the Sites Worker. Local
 * development never supplies runtime configuration or a provider transport. */
export async function handleYouTube(request,env={}, {transport,clock=Date.now,requestTimeoutMs=25000,uploadStepMs=20000}={}){
 const url=new URL(request.url),path=url.pathname;if(path!==ROOT&&!path.startsWith(ROOT+'/'))return null;
 const callback=path===YOUTUBE_CALLBACK_PATH&&request.method==='GET';if(!Number.isSafeInteger(requestTimeoutMs)||requestTimeoutMs<1||requestTimeoutMs>30000||!Number.isSafeInteger(uploadStepMs)||uploadStepMs<1||uploadStepMs>30000)return failure();
 const b=budget(requestTimeoutMs);let settings,config,stateHash=null;
 try{
  settings=await b.run(()=>readYouTubeRuntimeConfiguration(env));
  if(!settings.ready||typeof transport!=='function'){
   if(callback&&request.headers.get('Sec-Fetch-Site')==='cross-site')return failure(403,'OAUTH_DISABLED');
   trustedRequestOwner(request);
   if(path===YOUTUBE_RECEIPTS_PATH&&request.method==='GET'&&!url.search)return emptyReceipts();
   return path===YOUTUBE_READINESS_PATH&&request.method==='GET'?json(closedReadiness()):failure(503,'OAUTH_NOT_CONFIGURED');
  }
  config=settings.configuration;if(url.origin!==config.siteOrigin)return failure(403,'SITE_ORIGIN_MISMATCH');let owner;
  if(callback){try{const parsed=parseYouTubeCallback(config,request.url);stateHash=await b.run(()=>hashOAuthState(parsed.state));}catch{return redirect(config,'failed');}
   const origin=request.headers.get('Origin');if(origin&&origin!==config.siteOrigin&&origin!=='https://accounts.google.com')return redirect(config,'failed',stateHash);try{owner=trustedRequestOwner(request);}catch{return redirect(config,'failed',stateHash);}
  }else{owner=trustedRequestOwner(request);if(request.headers.get('Sec-Fetch-Site')==='cross-site'||request.headers.has('Origin')&&request.headers.get('Origin')!==config.siteOrigin)return failure(403,'CROSS_ORIGIN_REQUEST');}
  config=await b.run(()=>ownerConfiguration(env.DB,owner,config));
  const replyAccess=env.TAKT_YOUTUBE_REPLIES_ENABLED==='true';
  if(replyAccess)config=await b.run(()=>requestYouTubeReplies(config));
  const cipher=await b.run(()=>createYouTubeCipherFromRuntime({TAKT_TOKEN_KEYRING_JSON:settings.keyringSource})),store=new YouTubeCredentialStore(env.DB,{siteId:config.siteId,provider:'youtube',configFingerprint:config.configFingerprint,contextFingerprint:config.contextFingerprint,expectedChannelId:config.expectedChannelId,cipher,replyAccess,clock});
  const createFlow=beforeExchange=>createYouTubeConfidentialWebFlow(env.DB,config,{clientSecret:settings.clientSecret,transport,operatingContract:settings.operatingContract,beforeExchange,cipher,clock});
  if(path===YOUTUBE_READINESS_PATH){if(request.method!=='GET')return failure(405,'METHOD_NOT_ALLOWED');return json(readiness(await b.run(()=>store.getMetadata(owner)),settings,uploadStorageReady(env.BUCKET),config));}
  if(path===START){
   post(request,config);
   const body=await b.run(()=>boundedJSON(request)),relink=Object.hasOwn(body,'expectedRevision');
   fields(body,relink?['accountType','connectionId','expectedRevision']:['accountType']);
   if(body.accountType!=='channel')return failure(400,'INVALID_REQUEST');
   const meta=await b.run(()=>store.getMetadata(owner));
   if(relink?(!['expired','disconnected'].includes(meta.state)||meta.connectionId!==body.connectionId||
      meta.revision!==body.expectedRevision):meta.state!=='not_connected')return failure(409,'CONNECTION_STATE_CHANGED');
   const binding=randomBrowserBinding(),attempt=await b.run(()=>createFlow(async()=>false).begin(owner,binding));
   const hash=await b.run(()=>hashOAuthState(attempt.state));
   const reauthorize=relink?{connectionId:meta.connectionId,expectedRevision:meta.revision,authEpoch:meta.authEpoch}:undefined;
   await b.run(()=>store.createInstallTicket(owner,{stateHash:hash,expiresAtMs:attempt.expiresAtMs,reauthorize}));
   return json({authorizationUrl:youTubeAuthorizationURL(config,attempt),expiresAtMs:attempt.expiresAtMs},200,{'Set-Cookie':cookie(hash,binding)});
  }
  if(callback){const browser=bindingFrom(request,stateHash);if(!browser)return redirect(config,'failed',stateHash);let ticket;
   const flow=createFlow(async binding=>{if(!sameAttempt(binding,owner,stateHash,config))return false;ticket=await b.run(()=>store.getInstallTicket(owner,stateHash));return true;});
   const result=await b.run(()=>flow.completeCallback({trustedOwner:owner,callbackUrl:request.url,browserBinding:browser}));
   if(result.status==='provider_denied')return redirect(config,'cancelled',stateHash);
   if(result.status!=='identity_verified'||!ticket||!sameAttempt(result.attemptBinding,owner,stateHash,config))return redirect(config,result.status?.includes('unknown')?'unconfirmed':'failed',stateHash);
   // The verified channels.list result is the only permitted source of a new pin.
   const pinnedConfiguration=config.expectedChannelId===YOUTUBE_DISCOVERY_TARGET?
     await b.run(()=>pinYouTubeConfiguration(config,result.identity.channelId)):undefined;
   const grant={accessToken:result.accessToken,tokenType:'Bearer',subject:result.identity.subject,
     channelId:result.identity.channelId,scopes:[...result.grantedScopes],expiresAtMs:result.expiresAtMs};
   const meta=await b.run(()=>store.commitGrant(owner,{ticket,attemptBinding:result.attemptBinding,grant,...(pinnedConfiguration?{pinnedConfiguration}:{})}));
   return redirect(config,meta.state==='identity_verified'?'linked':'unconfirmed',stateHash);
  }
  if(path===DISCONNECT){post(request,config);const body=fields(await b.run(()=>boundedJSON(request)),['connectionId','expectedRevision']),meta=await b.run(()=>store.getMetadata(owner));if(!['identity_verified','expired'].includes(meta.state)||meta.connectionId!==body.connectionId||meta.revision!==body.expectedRevision)return failure(409,'CONNECTION_STATE_CHANGED');await b.run(()=>store.disconnect(owner,body.connectionId,body.expectedRevision));return new Response(null,{status:204,headers:OAUTH_HTTP_HEADERS});}
  const meta=await b.run(()=>store.getMetadata(owner));
  if(meta.state==='configuration_changed')return failure(503,'CONNECTION_STATE_UNKNOWN');
  if(path===YOUTUBE_RECEIPTS_PATH){
   if(request.method!=='GET')return failure(405,'METHOD_NOT_ALLOWED');
   if(url.search)return failure(400,'INVALID_REQUEST');
   if(!meta.connectionId||meta.authEpoch<1)return emptyReceipts();
   return json(await b.run(()=>listPlannerReceipts(env.DB,{owner,config,meta,now:clock()})));
  }
  if(!meta.connectionId||meta.authEpoch<1){if(request.method==='GET'&&path===MEDIA)return json({schemaVersion:1,media:[]});if(request.method==='GET'&&path===UPLOADS)return json({schemaVersion:1,uploads:[]});return failure(409,'CONNECTION_REQUIRED');}
  const repo=new YouTubeUploadRepository(env.DB,{siteId:config.siteId,ownerId:owner,provider:'youtube',configFingerprint:config.configFingerprint,contextFingerprint:config.contextFingerprint,expectedChannelId:config.expectedChannelId,connectionId:meta.connectionId,authEpoch:meta.authEpoch,cipher,credentialStore:store,clock});
  if(request.method==='GET'&&path===MEDIA)return json({schemaVersion:1,media:await b.run(()=>repo.listMedia(owner))});
  if(request.method==='GET'&&path===UPLOADS)return json({schemaVersion:1,uploads:await b.run(()=>repo.listUploads(owner))});
  const match=path.match(/^\/api\/providers\/youtube\/uploads\/([A-Za-z0-9_-]{1,100})(?:\/(start|chunk|probe|inspect|cancel))?$/);
  if(match&&!match[2]&&request.method==='GET')return json({schemaVersion:1,upload:await b.run(()=>repo.getUpload(owner,match[1]))});
  if(match?.[2]==='cancel'){post(request,config);const body=fields(await b.run(()=>boundedJSON(request)),['expectedRevision']);return json({schemaVersion:1,upload:await b.run(()=>repo.cancelUpload(owner,{operationId:match[1],expectedRevision:body.expectedRevision}))});}
  if(!settings.privateUploads||meta.state!=='identity_verified'||!uploadStorageReady(env.BUCKET))return failure(409,'PRIVATE_UPLOAD_DISABLED');
  if(path===MEDIA){post(request,config,{raw:true});return json({schemaVersion:1,media:await b.run(()=>storeYouTubeMedia({request,bucket:env.BUCKET,repository:repo,owner,siteId:config.siteId,budget:b}))},201);}
  if(path===UPLOADS+'/prepare'){
   post(request,config);
   const body=await b.run(()=>boundedJSON(request,16384));
   const linked=body!=null&&Object.hasOwn(body,'source');
   fields(body,linked?['mediaId','metadata','source']:['mediaId','metadata']);
   if(!['private','public','unlisted'].includes(body.metadata?.privacyStatus))return failure(400,'INVALID_VISIBILITY');
   const input={mediaId:body.mediaId,metadata:body.metadata,connectionId:meta.connectionId,authEpoch:meta.authEpoch};
   const planner=linked?{source:body.source,bucket:env.BUCKET,budget:b}:null;
   return json({schemaVersion:1,upload:await b.run(()=>repo.prepareUpload(owner,input,planner))},201);
  }
  if(!match?.[2])return failure(404,'NOT_FOUND');post(request,config);const action=match[2],id=match[1],body=await b.run(()=>boundedJSON(request));let saved=await b.run(()=>repo.getUpload(owner,id));
  if(saved.operation.metadata.status.privacyStatus!=='private'&&!settings.publicUploads)return failure(409,'PUBLISHING_DISABLED');
  if(action==='start'){fields(body,['expectedRevision','fingerprint','intent','privacyStatus','communityGuidelines']);if(body.intent!=='upload_'+saved.operation.metadata.status.privacyStatus||body.privacyStatus!==saved.operation.metadata.status.privacyStatus||body.communityGuidelines!=='youtube-guidelines-v1'||saved.revision!==body.expectedRevision||saved.fingerprint!==body.fingerprint)return failure(409,'UPLOAD_REVISION_CONFLICT');if(saved.state==='prepared')saved=await b.run(()=>repo.approveUpload(owner,{operationId:id,...body}));else if(saved.state!=='approved')return failure(409,'UPLOAD_ALREADY_STARTED');}
  else fields(body,[]);
  const uploadAdapter=createPrivateYouTubeUploadAdapter({enabled:true,repository:repo,now:clock,stepMs:uploadStepMs,authorizeOperation:op=>b.run(()=>repo.authorizeOperation(op)),readMediaChunk:range=>readVerifiedYouTubeChunk({bucket:env.BUCKET,repository:repo,owner,mediaId:saved.media.mediaId,operation:saved.operation,budget:b,...range}),authorizedFetch:(target,init,guards)=>b.run(()=>store.withAccessToken(owner,{connectionId:meta.connectionId,authEpoch:meta.authEpoch},async(token,binding)=>{if(['POST','PUT'].includes(init.method)){if(typeof guards?.beforeSend!=='function')throw new Error('Send guard required');if(await b.run(()=>guards.beforeSend())!==true)throw new Error('Send guard rejected');}b.check();if(init.signal?.aborted||binding.channelId!==config.expectedChannelId)throw new Error('Request no longer permitted');const headers=new Headers(init.headers);headers.set('Authorization','Bearer '+token);return transport(providerRequest(target,{...init,headers}));}))});
  let observation=null;if(action==='start')await b.run(()=>uploadAdapter.initiateOnce(planInput(saved.operation)));else if(action==='chunk')await b.run(()=>uploadAdapter.uploadNextChunk(id));else if(action==='probe')await b.run(()=>uploadAdapter.probeUpload(id));else if(action==='inspect'){if(!saved.videoId)return failure(409,'VIDEO_NOT_ACCEPTED');observation=await b.run(()=>uploadAdapter.inspectVideo({videoId:saved.videoId,channelId:saved.operation.channelId,privacyStatus:saved.operation.metadata.status.privacyStatus}));if(['UNEXPECTED_PROVIDER_VISIBILITY','VIDEO_IDENTITY_NOT_VERIFIED'].includes(observation.code))await b.run(()=>repo.recordInspectionWarning(owner,{operationId:id,expectedRevision:saved.revision,videoId:saved.videoId,outcomeCode:observation.code}));}else return failure(404,'NOT_FOUND');
  return json({schemaVersion:1,upload:await b.run(()=>repo.getUpload(owner,id)),...(observation?{observation}:{})});
 }catch(error){if(callback&&config)return redirect(config,'unconfirmed',stateHash);if(error instanceof OAuthHttpError)return failure(error.status,error.code);if(error instanceof YouTubeWebBeginError)return failure(error.code==='STATE_LIMIT_REACHED'?429:503,error.code);if(error instanceof YouTubeUploadError)return failure(error.code==='MEDIA_PUT_UNCONFIRMED'?503:error.code==='MEDIA_RESERVATION_INVALID'?409:error.code==='MEDIA_TOO_LARGE'?413:400,error.code);if([400,404,409,413,415,429].includes(error?.status))return failure(error.status,'YOUTUBE_STATE_CHANGED');return failure();}finally{b.close();}
}
