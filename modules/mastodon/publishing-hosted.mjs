import {configuration,createMastodonPublishingFlow,INSTANCE,CALLBACK,SCOPE} from './publishing-oauth.mjs';
import {handlePublishingOAuth} from './publishing-oauth-router.mjs';
import {canRetryMastodon} from './oauth-start.mjs';
import {createMastodonCipher} from './cipher.mjs';
import {MastodonStore} from './store.mjs';
import {MastodonPublishingGrantStore} from './publishing-grant-store.mjs';
import {MastodonPublishingLedger} from './publishing-ledger.mjs';
import {PublishingPreviewStore} from './publishing-preview-store.mjs';
import {createKanoaSitesTransport} from './sites-transport.mjs';
import {createPublishingProvider} from './publishing-provider.mjs';
import {preparePublication,createPublicationCandidate} from './publishing-preparation.mjs';
import {approvalId,attemptKeys,receiptReservation,readMastodonReceipts} from './planner-receipts.mjs';
import {requireMastodonSource} from './planner-source.mjs';
import {trustedRequestOwner,boundedJSON,OAUTH_HTTP_HEADERS} from '../oauth/http-primitives.mjs';
const prefix='/api/providers/mastodon/publishing/';
const positiveVersion=value=>Number.isSafeInteger(value)&&value>0;
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{...OAUTH_HTTP_HEADERS,'Content-Type':'application/json'}});
const sourceChanged=()=>json({error:'SOURCE_CHANGED'},409);
function duplicate(row,keys) {
 const samePost=row.planner_source && row.planner_key===keys.postKey;
 return json({error:'ALREADY_ATTEMPTED',...(samePost?{receiptId:row.review_id}:{})},409);
}
const requestSource=({postId,channelId,revision})=>({postId,channelId,revision});

export async function handleHostedPublishing(request,env={}, {clock=Date.now,fetchImpl}={}) {
 const u=new URL(request.url);if(!u.pathname.startsWith(prefix))return null;
 const history=u.pathname===prefix+'history',detail=u.pathname.startsWith(prefix+'receipt/');
 const current=u.pathname.startsWith(prefix+'current/'),reading=history||detail||current;
 let sending=false,receiptId=null;
 try{
  const owner=trustedRequestOwner(request);
  if(reading){
   if(request.method!=='GET')return json({error:'METHOD_NOT_ALLOWED'},405);
   if(u.search||u.hash||request.headers.get('X-Planner-Request')!=='1'||
      request.headers.get('Sec-Fetch-Site')==='cross-site'||
      request.headers.has('Origin')&&request.headers.get('Origin')!==u.origin)return json({error:'REQUEST_REJECTED'},403);
   if(!env.TAKT_MASTODON_OWNER_ID&&!env.TAKT_MASTODON_CONFIGURATION&&history&&
      env.TAKT_MASTODON_PUBLISHING_ENABLED!=='true')return json({receipts:[],hasMore:false});
  }
  if(!env.TAKT_MASTODON_OWNER_ID||owner!==env.TAKT_MASTODON_OWNER_ID)return json({error:'OWNER_REQUIRED'},403);
  const enabled=env.TAKT_MASTODON_PUBLISHING_ENABLED==='true';
  if(!enabled&&!reading&&![prefix+'readiness',prefix+'revoke',prefix+'recover'].includes(u.pathname))return json({error:'PUBLISHING_DISABLED'},503);
  const config=configuration(JSON.parse(env.TAKT_MASTODON_CONFIGURATION));
  if(u.origin!==config.siteOrigin)return json({error:'ORIGIN_REQUIRED'},403);
  const cipher=await createMastodonCipher(env.TAKT_MASTODON_KEYRING_JSON),context={provider:'mastodon',siteId:config.siteId,ownerId:owner,instance:INSTANCE,callback:config.callback,scope:SCOPE,purpose:'publishing'};
  if(reading){
   const id=detail?u.pathname.slice((prefix+'receipt/').length):null;
   if(detail&&!/^[a-f0-9]{64}$/.test(id))return json({error:'NOT_FOUND'},404);
   const revision=current?u.pathname.slice((prefix+'current/').length):null;
   if(current&&(!/^(?:0|[1-9]\d{0,15})$/.test(revision)||!Number.isSafeInteger(Number(revision))))return json({error:'INVALID_REVISION'},400);
   const result=await readMastodonReceipts(env.DB,cipher,context,id,current?Number(revision):null);
   return result?json(result):json({error:'NOT_FOUND'},404);
  }
  const profileStore=new MastodonStore(env.DB,cipher,{provider:'mastodon',siteId:config.siteId,ownerId:owner,instance:INSTANCE,callback:config.siteOrigin+'/api/providers/mastodon/oauth/callback',scope:'profile'});
  const profileRow=await profileStore.read(),profile=profileRow?.value;
  const store=new MastodonPublishingGrantStore(env.DB,cipher,context,profileRow?.version);
  if(u.pathname.includes('/oauth/')&&profile?.phase!=='linked')return json({error:'PROFILE_CONNECTION_REQUIRED'},409);
  const oauth=await handlePublishingOAuth(request,env,{owner,config,store,transport:createKanoaSitesTransport({fetchImpl}),clock});if(oauth)return oauth;
  if(u.search||request.headers.get('Sec-Fetch-Site')==='cross-site'||request.headers.has('Origin')&&request.headers.get('Origin')!==config.siteOrigin)return json({error:'REQUEST_REJECTED'},403);
  const row=await store.read(),v=row?.value;
  const linked=enabled&&profile?.phase==='linked'&&v?.phase==='linked'&&v.purpose==='publishing'&&v.scope===SCOPE&&v.subject===profile?.subject&&(v.expiresAt==null||v.expiresAt>clock());
  const canRevoke=['linked','verification_pending'].includes(v?.phase)&&!!v.accessToken;
  const canRecover=!!row&&!['revoked','recovered'].includes(v.phase);
  if(u.pathname===prefix+'readiness'){
   if(request.method!=='GET')return json({error:'METHOD_NOT_ALLOWED'},405);
   const available=enabled&&(!row||['revoked','recovered'].includes(v.phase)||
     profile?.phase==='linked'&&canRetryMastodon(row,clock(),profileRow.version));
   const profileRequired=available&&env.TAKT_MASTODON_ENABLED==='true'&&
     (!profile||['revoked','recovered'].includes(profile.phase)||canRetryMastodon(profileRow,clock()));
   // Expose only the two row versions used for this confirmed profile/grant pair.
   const expired=v?.expiresAt!=null&&v.expiresAt<=clock();
   const bound=linked&&canRevoke&&!expired&&positiveVersion(row.version)&&positiveVersion(profileRow.version)&&
     typeof v.subject==='string'&&/^\d{1,40}$/.test(v.subject)&&typeof profile.acct==='string'&&/^[A-Za-z0-9_]{1,100}$/.test(profile.acct);
   return json({phase:v?.phase||(enabled?'not_connected':'not_configured'),account:profile?.acct,
     ...(bound?{grantRevision:row.version,profileRevision:profileRow.version}:{}),
     ...(profileRequired?{profileRequired:true}:{}),canStart:available&&profile?.phase==='linked',
     canPublish:!!linked,canRevoke,canRecover,recoveryPending:v?.phase==='recovery_pending',
     recoveryReady:v?.phase==='recovery_pending'&&clock()-v.recoveryFencedAtMs>=60000,
     accountMismatch:v?.phase==='linked'&&v.subject!==profile?.subject,expired});
  }
  if(request.method!=='POST'||request.headers.get('Origin')!==config.siteOrigin||request.headers.get('X-Planner-Request')!=='1'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')||''))return json({error:'REQUEST_REJECTED'},403);
  const body=await boundedJSON(request,8192),previews=new PublishingPreviewStore(env.DB,cipher,context);
  const previous=await previews.read();
  if([prefix+'revoke',prefix+'recover'].includes(u.pathname)){
   const recover=u.pathname===prefix+'recover';
   if(Object.keys(body).length!==1||body.consent!==(recover?(v?.phase==='recovery_pending'?'confirmed-manual-kanoa-publishing-revocation-v1':'fence-kanoa-publishing-v1'):'revoke-kanoa-publishing-v1'))return json({error:'CONSENT_REQUIRED'},400);
   if(recover){
    if(!canRecover)return json({error:'RECOVERY_NOT_REQUIRED'},409);
    if(v.phase!=='recovery_pending'){
     // Fence callbacks/registration completion by CAS before abandoning secrets.
     // The second deliberate confirmation is after all 15s network deadlines.
     await store.write(row,{...v,phase:'recovery_pending',recoveryFencedAtMs:clock()});
     await previews.write(previous,{cancelled:true});
     return json({phase:'recovery_pending'});
    }
    if(clock()-v.recoveryFencedAtMs<60000)return json({error:'WAIT_AND_RECONCILE_PROVIDER'},409);
    await store.write(row,{phase:'recovered',recoveredAtMs:clock(),manualProviderRevocationConfirmed:true});
    await previews.write(previous,{cancelled:true});
    return json({phase:'recovered'});
   }
   if(!canRevoke)return json({error:'MANUAL_RECOVERY_REQUIRED'},409);
   // Revocation reserves its own phase before network. A timeout is not retried;
   // use explicit manual recovery. Profile store and publication ledger untouched.
   await previews.write(previous,{cancelled:true});
   const flow=createMastodonPublishingFlow({config,store,transport:createKanoaSitesTransport({fetchImpl}),runtimeEnabled:true,clock,httpOptions:{requestCache:false,requestRedirect:'manual'},authorizeAction:async action=>action.action==='revoke_publishing'&&action.ownerId===owner&&action.scope===SCOPE});
   return json(await flow.revoke());
  }
  if(u.pathname===prefix+'cancel'){if(Object.keys(body).length)throw Error('FIELDS_INVALID');await previews.write(previous,{cancelled:true});return json({state:'cancelled'});}
  if(!linked)return json({error:'SEPARATE_PUBLISHING_GRANT_REQUIRED'},409);
  if(u.pathname===prefix+'preview'){
   const {source,...fields}=body;
   if(Object.keys(fields).some(k=>!['text','visibility','sensitive','spoilerText'].includes(k)))throw Error('TEXT_ONLY_REQUIRED');
   const plan=await preparePublication({...fields,ownerId:owner,subject:v.subject});
   const preview={plan,grantVersion:row.version,expiresAt:clock()+300000};
   if(Object.hasOwn(body,'source')){
    const ref=await requireMastodonSource(env.DB,owner,source,plan.text);
    const keys=await attemptKeys(context,ref,plan.reviewId);
    const existing=await new MastodonPublishingLedger(env.DB,context).findAttempt(keys);
    if(existing)return duplicate(existing,keys);
    preview.source=ref;
    preview.profileVersion=profileRow.version;
    preview.approval=approvalId();
   }
   await previews.write(previous,preview);
   return json({...plan,account:profile.acct,...(preview.source?{reviewId:preview.approval,source:requestSource(preview.source)}:{})});
  }
  if(u.pathname!==prefix+'submit')return json({error:'NOT_FOUND'},404);
  const preview=previous?.value,plan=preview?.plan;
  if(Object.keys(body).sort().join(',')!=='confirmedReviewId,explicitAction'||body.explicitAction!=='publish_now'||!plan||
     typeof body.confirmedReviewId!=='string'||(preview.source?preview.approval:plan.reviewId)!==body.confirmedReviewId||
     preview.expiresAt<=clock()||preview.grantVersion!==row.version||
     preview.source&&preview.profileVersion!==profileRow.version)return json({error:'NEW_PREVIEW_REQUIRED'},409);
  let keys;
  if(preview.source){
   const ref=await requireMastodonSource(env.DB,owner,requestSource(preview.source),plan.text);
   if(ref.sourceHash!==preview.source.sourceHash)return sourceChanged();
   keys=await attemptKeys(context,ref,plan.reviewId);
   const existing=await new MastodonPublishingLedger(env.DB,context).findAttempt(keys);
   if(existing)return duplicate(existing,keys);
  }
  // Consume preview before any external calls. Identical content remains fenced
  // by the permanent ledger even across fresh previews, browsers and reloads.
  await previews.write(previous,{consumed:true});
  const provider=createPublishingProvider({token:v.accessToken,subject:v.subject,fetchImpl});await provider.verify();
  const receipt=keys?await receiptReservation(cipher,context,keys,{
   source:preview.source,acct:profile.acct,audience:plan.visibility,recordedAtMs:clock(),
   grantVersion:row.version,profileVersion:profileRow.version
  }):null;
  const durable=new MastodonPublishingLedger(env.DB,context,receipt);
  const ledger={
   async reserve(args){
    if(!await durable.reserve(args))return false;
    sending=true;
    if(keys)receiptId=keys.reviewId;
    return true;
   },
   finish:args=>durable.finish(args)
  };
  const authorize=async action=>{
   const latest=await store.read(),currentProfile=await profileStore.read();
   return action.reviewId===plan.reviewId&&action.ownerId===owner&&latest?.version===row.version&&
     latest.value.phase==='linked'&&currentProfile?.value.phase==='linked'&&currentProfile.value.subject===v.subject&&
     preview.expiresAt>clock()&&(v.expiresAt==null||v.expiresAt>clock());
  };
  try{
   const result=await createPublicationCandidate({ledger,provider,clock,authorize}).execute({
    plan,identity:{ownerId:owner},grant:{ownerId:owner,subject:v.subject,instance:INSTANCE,phase:'linked',
     scopes:SCOPE.split(' '),expiresAt:v.expiresAt},confirmedReviewId:plan.reviewId,explicitAction:body.explicitAction
   });
   return json(receiptId?{...result,receiptId}:result);
  }catch(error){
   if(keys&&!sending&&error.message==='ATTEMPT_ALREADY_EXISTS'){
    const existing=await durable.findAttempt(keys);
    return existing?duplicate(existing,keys):sourceChanged();
   }
   throw error;
  }
 }catch(error){
  if(current&&error?.message==='MASTODON_SOURCE_CHANGED')return sourceChanged();
  if(reading)return json({error:'RECEIPTS_UNAVAILABLE'},503);
  if(!sending&&['MASTODON_SOURCE_CHANGED','MASTODON_SOURCE_INVALID'].includes(error?.message))return sourceChanged();
  return json({error:sending?'PUBLICATION_UNCONFIRMED':'REQUEST_UNCONFIRMED',...(receiptId?{receiptId}:{}),
   message:'Nicht automatisch wiederholen. Prüfe dein Mastodon-Profil.'},409);
 }
}
