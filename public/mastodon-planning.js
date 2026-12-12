import {isMastodonAccount,retryableMastodonProfile,requiresMastodonProfile} from './mastodon-status.js';
import {allowsMastodonWriteLogin} from './mastodon-account.js';
// Read-only planning context. Never create grants, reviews, posts or credentials.
let generation=0;
export function clearMastodonPlanningStatus(){generation++;}
const loginPhases=new Set(['not_connected','revoked','recovered']);
const phases=new Set([...loginPhases,'linked','not_configured','pending','declined','recovery_pending',
 'verification_pending','revocation_pending','registration_outcome_unknown','authorization_outcome_unknown','exchange_outcome_unknown']);
const optionalFlag=value=>value===undefined||typeof value==='boolean';
const isHandle=value=>typeof value==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/.test(value);
const reviewBindings=new WeakMap();
const setupBindings=new WeakMap();
const positiveVersion=value=>Number.isSafeInteger(value)&&value>0;
// Older versions can still display the account hint. Direct review also needs
// proof that both parallel reads observed the same verified profile.
function bindReview(summary,profile,publishing){
 const {grantRevision,profileRevision}=publishing;
 if(!positiveVersion(grantRevision)||!positiveVersion(profileRevision)||profile.recoveryVersion!==profileRevision||
    !isMastodonAccount(profile.account)||profile.canStart!==false||
    !Number.isSafeInteger(profile.verifiedAtMs)||profile.verifiedAtMs<0||
    [publishing.recoveryPending,publishing.recoveryReady].some(flag=>flag!==undefined&&flag!==false)||
    [publishing.canRevoke,publishing.canRecover].some(flag=>flag!==undefined&&flag!==true))return;
 reviewBindings.set(summary,{label:summary.label,key:'mastodon:'+profile.account+':'+profileRevision+':'+grantRevision});
}
export function mastodonReviewBinding(summary){
 const binding=reviewBindings.get(summary);
 return binding&&summary.state==='ready'&&summary.label===binding.label?binding.key:null;
}
// A setup link only opens Takt's consent page. Its two possible steps must
// agree across reads, even if the display hint has not changed.
function bindSetup(summary,profile,publishing){
 if(summary.state!=='login'&&summary.state!=='profile')return;
 // Publishing returns grant revisions only for an already active pair.
 if(publishing.grantRevision!==undefined||publishing.profileRevision!==undefined||
    [profile.expired,profile.accountMismatch,profile.canRevoke,profile.canRecover,profile.recoveryPending,
     profile.recoveryReady,profile.profileRequired].some(flag=>flag!==undefined&&flag!==false))return;
 const revision=profile.recoveryVersion;
 let key;
 if(summary.state==='login'){
  if(profile.canStart!==true||!requiresMastodonProfile(publishing)||
     profile.account!==undefined||profile.verifiedAtMs!==undefined||publishing.account!==undefined||
     (profile.phase==='not_connected'?revision!==null:!positiveVersion(revision)))return;
  key='profile:'+profile.phase+':'+revision+':'+publishing.phase;
 }else{
  if(profile.canStart!==false||!positiveVersion(revision)||!Number.isSafeInteger(profile.verifiedAtMs)||
     profile.verifiedAtMs<0||!allowsMastodonWriteLogin(publishing)||profile.account!==publishing.account)return;
  key='writing:'+profile.account+':'+revision+':'+profile.verifiedAtMs+':'+publishing.phase;
 }
 setupBindings.set(summary,{state:summary.state,label:summary.label,key});
}
export function mastodonSetupBinding(summary){
 const binding=setupBindings.get(summary);
 return binding&&summary.state===binding.state&&summary.label===binding.label?binding.key:null;
}
function planningStatus(profile,publishing){
 const validProfile=profile?.provider==='mastodon'&&profile.instance==='https://kanoa.de'&&profile.scope==='profile'&&
  profile.canPublish===false&&phases.has(profile.phase)&&optionalFlag(profile.canStart)&&
  (!profile.canStart||loginPhases.has(profile.phase)||retryableMastodonProfile(profile));
 const linked=validProfile&&profile.phase==='linked';
 const profileText=!validProfile?'Profilstatus nicht verfügbar.':linked?'Profilzugriff bestätigt.':profile.phase==='not_configured'?'Profilzugriff nicht eingerichtet.':'Profilzugriff unbestätigt.';
 const validPublishing=phases.has(publishing?.phase)&&typeof publishing.canPublish==='boolean'&&typeof publishing.canStart==='boolean'&&
  optionalFlag(publishing.expired)&&optionalFlag(publishing.accountMismatch)&&optionalFlag(publishing.profileRequired);
 const account=linked&&isHandle(profile.account)?profile.account:null;
 const matches=account&&validPublishing&&publishing.phase==='linked'&&!publishing.accountMismatch&&publishing.account===account;
 const ready=matches&&publishing.canPublish&&!publishing.canStart&&!publishing.expired&&!publishing.profileRequired;
 const publishingText=ready?'Versandzugriff bestätigt. Versand separat bestätigen.':!validPublishing?'Veröffentlichungsstatus nicht verfügbar.':publishing.expired?'Versandzugriff abgelaufen.':publishing.accountMismatch?'Profil und Veröffentlichungszugriff gehören nicht zum selben Konto.':'Veröffentlichungszugriff nicht bestätigt.';
 const summary=ready?'Versandzugriff bestätigt · separat senden':!validProfile||!validPublishing?'Status nicht verfügbar':publishing.expired?'Versandzugriff abgelaufen':publishing.accountMismatch?'Konten stimmen nicht überein':linked?'Profil verbunden · Versand nicht bestätigt':'Profil nicht bestätigt · kein Versand';
 // The owner check can disable publishing reads entirely on an unconfigured site.
 let composer={state:'unknown'};
 if(validProfile&&profile.phase==='not_configured')composer={state:'setup'};
 else if(validProfile&&validPublishing&&!(publishing.canStart&&publishing.canPublish)&&
         (!linked||publishing.phase!=='linked'||isHandle(publishing.account))){
  if(ready){
   composer={state:'ready',label:'@'+account};
   bindReview(composer,profile,publishing);
  }
  else if(matches&&publishing.expired)composer={state:'renew'};
  else if(account)composer={state:'profile',label:'@'+account};
  else if(!linked&&publishing.phase==='not_configured')composer={state:'setup'};
  else if(retryableMastodonProfile(profile)){
   if(requiresMastodonProfile(publishing))composer={state:'login'};
  }else if(!linked&&profile.canStart===true)composer={state:'login'};
  else if(!linked&&profile.canStart===false)composer={state:'manual'};
 }
 bindSetup(composer,profile,publishing);
 return {composer,summary,detail:`${profileText}${account?' Konto: @'+account+'.':''} ${publishingText} Nur Planung. Versand prüft eigene Grenzen; keine automatische Medienübernahme.`};
}
export function mastodonComposerAccount(profile,publishing){return planningStatus(profile,publishing).composer;}
export function describeMastodonPlanningStatus(profile,publishing){return planningStatus(profile,publishing).detail;}
export function summarizeMastodonPlanningStatus(profile,publishing){return planningStatus(profile,publishing).summary;}
export async function refreshMastodonPlanningStatus(root,{fetchImpl=globalThis.fetch,timeoutMs=8000,keepDisclosure=false}={}){
 const current=++generation,output=root.querySelector('[data-mastodon-status]');
 const summary=root.querySelector('[data-mastodon-summary]');
 const details=root.querySelector('[data-mastodon-details]');
 if(details&&!keepDisclosure)details.open=false;
 if(summary)summary.textContent='Status wird geprüft …';
 output.textContent='Profil- und Veröffentlichungsstatus werden geprüft …';
 const read=async path=>{
  const controller=new AbortController();let timer;
  try{return await Promise.race([
   (async()=>{const response=await fetchImpl('/api/providers/mastodon/'+path+'/readiness',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{'X-Planner-Request':'1'}});return response.ok?await response.json():null;})(),
   new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},timeoutMs);})
  ]);}catch{return null;}finally{clearTimeout(timer);}
 };
 const [profile,publishing]=await Promise.all([read('oauth'),read('publishing')]);
 if(current===generation){
  const status=planningStatus(profile,publishing);
  if(summary)summary.textContent=status.summary;
  output.textContent=status.detail;
  return status.composer;
 }
}
