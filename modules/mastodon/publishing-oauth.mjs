// Separate publishing authorization. Runtime requires an explicit feature gate.
import {beginMastodon} from './oauth-start.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {hashOAuthState as hash} from '../oauth/http-primitives.mjs';
export const INSTANCE='https://kanoa.de';
export const CALLBACK='/api/providers/mastodon/publishing/oauth/callback';
export const SCOPE='profile write:statuses';
const paths=new Set(['/.well-known/oauth-authorization-server','/api/v1/apps','/oauth/token','/oauth/revoke','/api/v1/accounts/verify_credentials']);
const secret=v=>typeof v==='string'&&/^[A-Za-z0-9._~+/-]{1,4096}$/.test(v);
const requireValue=(v,code)=>{if(!v)throw new Error(code);};
export function configuration(source){
 requireValue(source&&Object.keys(source).sort().join(',')==='instance,siteId,siteOrigin','CONFIGURATION_REQUIRED');
 const u=new URL(source.siteOrigin);requireValue(u.protocol==='https:'&&u.origin===source.siteOrigin&&!u.username&&!u.password,'SITE_ORIGIN_INVALID');
 requireValue(source.instance===INSTANCE&&/^[A-Za-z0-9_-]{1,100}$/.test(source.siteId),'INSTANCE_NOT_APPROVED');
 return Object.freeze({...source,callback:source.siteOrigin+CALLBACK,scope:SCOPE});
}
export async function pkce(verifier){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');}
/** Inject an audited server-only transport for this fixed public provider.
 * URLs are fixed; metadata never controls destinations. No global fetch fallback.
 * authorizeAction verifies current, action-time approval for persistent credentials.
 */
export function createMastodonPublishingFlow({config,store,transport,authorizeAction,clock=Date.now,httpOptions,offlineFixture=false,runtimeEnabled=false}){
 requireValue((offlineFixture===true||runtimeEnabled===true)&&store?.context?.purpose==='publishing'&&store.context.scope===SCOPE,'PUBLISHING_DISABLED');
 requireValue(config?.scope===SCOPE&&config.siteId===store.context.siteId&&config.instance===INSTANCE&&store.context.instance===INSTANCE&&config.callback===store.context.callback,'PUBLISHING_CONFIGURATION_MISMATCH');
 requireValue(typeof authorizeAction==='function','AUTHORIZATION_REQUIRED');const http=createHTTP(transport,httpOptions);
 const permit=async(action,deadline,expiresAtMs)=>requireValue(await deadline.run(Promise.resolve().then(()=>{deadline.check();if(expiresAtMs!==undefined)requireValue(expiresAtMs>clock(),'ATTEMPT_EXPIRED');return authorizeAction({action,ownerId:store.context.ownerId,instance:INSTANCE,scope:SCOPE,redirectUri:config.callback},{signal:deadline.signal});}))===true,'ACTION_NOT_APPROVED');
 async function call(path,init,deadline){requireValue(paths.has(path),'ENDPOINT_REJECTED');const r=await http(INSTANCE+path,init,deadline,{allowEmpty:path==='/oauth/revoke'});requireValue(r.status>=200&&r.status<300,'PROVIDER_REJECTED');return r.body;}
 const post=(data)=>({method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(data)});
 return {
 begin(binding){return beginMastodon({config,store,clock,permit,call,post,pkce,binding,publishing:true});},
 async revoke(){const d=createDeadline(15000);try{let row=await d.run(store.read());requireValue(['linked','verification_pending'].includes(row?.value.phase),'NO_REVOCABLE_GRANT');await permit('revoke_publishing',d);const v=row.value;row=await d.run(store.write(row,{...v,phase:'revocation_pending'}));await call('/oauth/revoke',post({client_id:v.clientId,client_secret:v.clientSecret,token:v.accessToken}),d);await d.run(store.write(row,{phase:'revoked',revokedAtMs:clock()}));return{phase:'revoked'};}finally{d.close();}},
 async complete({state,binding,code,error}){const d=createDeadline(15000);try{
  const [stateHash,bindingHash]=await d.run(Promise.all([hash(state),hash(binding)]));requireValue(error==='access_denied'&&!code||!error&&secret(code),'CALLBACK_INVALID');
  let row=await d.run(store.read()),v=row?.value;requireValue(v?.phase==='pending'&&v.stateHash===stateHash&&v.bindingHash===bindingHash&&v.expiresAtMs>clock(),'ATTEMPT_INVALID');
  requireValue(v.profileVersion===undefined||v.profileVersion===store.profileVersion,'PROFILE_CHANGED');
  // Validate and win the durable one-time claim BEFORE invoking a potentially
  // consumable approval hook. Invalid, expired, replayed and racing callbacks
  // cannot spend an approval. A provider denial requires no approval at all.
  row=await d.run(store.write(row,{...v,phase:error?'declined':'authorization_outcome_unknown'}));if(error)return{phase:'declined'};
  requireValue(v.expiresAtMs>clock(),'ATTEMPT_EXPIRED');
  await permit('exchange_code_and_store_publishing',d,v.expiresAtMs);
  requireValue(v.expiresAtMs>clock(),'ATTEMPT_EXPIRED');
  row=await d.run(store.write(row,{...v,phase:'exchange_outcome_unknown'}));
  const token=await call('/oauth/token',post({grant_type:'authorization_code',code,client_id:v.clientId,client_secret:v.clientSecret,redirect_uri:config.callback,code_verifier:v.verifier}),d);
  requireValue(secret(token.access_token),'TOKEN_INVALID');
  row=await d.run(store.write(row,{phase:'verification_pending',accessToken:token.access_token,clientId:v.clientId,clientSecret:v.clientSecret,receivedAtMs:clock()}));
  requireValue(typeof token.token_type==='string'&&token.token_type.toLowerCase()==='bearer'&&token.scope===SCOPE&&!token.refresh_token,'TOKEN_INVALID');
  requireValue(token.expires_in===undefined||Number.isSafeInteger(token.expires_in)&&token.expires_in>0&&token.expires_in<=31536000,'TOKEN_EXPIRY_INVALID');
  const expiresAt=token.expires_in===undefined?null:clock()+token.expires_in*1000;
  const account=await call('/api/v1/accounts/verify_credentials',{method:'GET',headers:{Authorization:'Bearer '+token.access_token}},d);
  requireValue(typeof account.id==='string'&&/^\d{1,40}$/.test(account.id)&&typeof account.acct==='string'&&/^[A-Za-z0-9_]{1,100}$/.test(account.acct),'PROFILE_INVALID');
  const linked={phase:'linked',accessToken:token.access_token,clientId:v.clientId,clientSecret:v.clientSecret,subject:account.id,acct:account.acct,verifiedAtMs:clock(),expiresAt,scope:SCOPE,purpose:'publishing'};
  await d.run(store.write(row,linked));return{phase:'linked'};
 }finally{d.close();}}
 };
}
