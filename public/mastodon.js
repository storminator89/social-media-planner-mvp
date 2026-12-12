import {mastodonAuthorizationURL,readMastodonPublishing,canStartMastodonPublishing,startMastodonPublishing} from './mastodon-account.js';
import {takeMastodonDraft,mastodonDraftHash,rememberMastodonDraft} from './mastodon-return.js';
import {retryableMastodonProfile} from './mastodon-status.js';
import {setProfileLinked} from './mastodon-profile.js';
import {describeMastodonFailure} from './mastodon-diagnostics.js';
import {boundedMastodonRequest} from './mastodon-request.js';
const $=id=>document.getElementById(id),start=$('start'),refresh=$('refresh'),status=$('status'),confirmation=$('confirmation');
const publish=$('publishing-start'),manage=$('publishing-manage'),consent=$('mastodon-publishing-consent');
let busy=false,generation=0,ready=null,pending=null,offer=null,retryDraft=null;
const requestOptions={cache:'no-store',redirect:'error',credentials:'same-origin'};
function action(text){const node=$('action-message');if(node){node.textContent=text;node.hidden=!text;}if(text)status.textContent=text;}
function publishingLink(message='Separate Freigabe für Beiträge.',label='Verwalten'){
 offer=null;
 publish.hidden=publish.disabled=consent.hidden=true;
 $('publishing-account').textContent='';
 $('publishing-status').textContent=message;
 $('publishing-manage-label').textContent=label;
 manage.hidden=false;
}
function invalidate(){generation++;pending?.abort();pending=null;ready=null;setProfileLinked(false);start.disabled=true;publishingLink();}
function lock(){busy=true;pending=new AbortController();refresh.disabled=true;$('diagnose').disabled=true;$('revoke').disabled=true;$('recover').disabled=true;return generation;}
function clearDraft(){returnDraft=retryDraft=null;}
function onReturnPage(){return !window.opener&&!document.hidden&&location.href===url.origin+url.pathname;}
function begin({keepRetry=false}={}){returnDraft=null;if(!keepRetry)retryDraft=null;invalidate();return lock();}
function finish(current){if(current!==generation)return false;pending=null;busy=false;refresh.disabled=false;$('diagnose').disabled=false;$('confirm').disabled=false;$('cancel').disabled=false;return true;}
function close(){confirmation.hidden=true;start.focus();}
async function checkPublishing(account,current){
 const mastodon={phase:'ready',state:{phase:'linked',account}};
 $('publishing-status').textContent='Schreibzugriff wird geprüft …';
 const publishing=await readMastodonPublishing(mastodon,{siteOrigin:location.origin,signal:pending.signal,fetcher:fetch});
 if(current!==generation)return;
 if(canStartMastodonPublishing(mastodon,publishing)){
  offer={mastodon,publishing};
  $('publishing-status').textContent='';
  $('publishing-account').textContent='@'+publishing.account;
  manage.hidden=true;
  publish.hidden=publish.disabled=consent.hidden=false;
 }else if(publishing?.phase==='linked'){
  publishingLink('Freigegeben für @'+publishing.account,'Versand öffnen');
 }else{
  publishingLink(publishing?.phase==='blocked'?'Schreibzugriff nicht verfügbar.':'Schreibzugriff unklar.','Versand prüfen');
 }
}
publish.onclick=async()=>{
 if(busy||publish.hidden||publish.disabled||!offer||ready?.phase!=='linked')return;
 // Consume the offer before rechecking the same account. A lost registration
 // response must never be treated as permission to start another attempt.
 const approval=offer,current=lock();
 offer=null;
 publish.disabled=true;
 setProfileLinked(false);
 $('publishing-status').textContent='Freigabe wird vorbereitet …';
 try{
  const url=await startMastodonPublishing({...approval,siteOrigin:location.origin,signal:pending.signal,fetcher:fetch});
  if(current===generation)location.assign(url);
 }catch{
  if(!finish(current))return;
  setProfileLinked(true);
  $('revoke').disabled=$('recover').disabled=false;
  publishingLink('Schreibzugriff unklar. Prüfe den Versandstatus.','Versand prüfen');
  manage.focus?.();
 }
};
const labels={recovered:'Nach deiner Bestätigung lokal zurückgesetzt.',recovery_pending:'Versuch gesperrt. Warte eine Minute, widerrufe die Takt-Freigaben bei kanoa.de und bestätige den Widerruf hier.',verification_pending:'Profilprüfung offen. Widerrufe den Zugriff.',revocation_pending:'Widerruf offen. Prüfe deine Freigaben bei kanoa.de.',revoked:'Profilzugriff widerrufen.',not_configured:'Server-Einrichtung fehlt.',not_connected:'Bereit zum Verbinden.',pending:'Freigabe offen. Schließe sie bei Mastodon ab.',registration_outcome_unknown:'Registrierung unklar. Prüfe zuerst den Status.',authorization_outcome_unknown:'Freigabe unklar. Prüfe zuerst den Status.',exchange_outcome_unknown:'Verbindung unklar. Prüfe zuerst den Status.',declined:'Profilzugriff abgelehnt.',linked:'Profil verbunden.'};
async function load(){
 if(busy)return;invalidate();const current=generation;pending=new AbortController();$('revoke').hidden=true;$('recover').hidden=true;status.textContent='Status wird geprüft …';
 try{
  const {response:r,value:v}=await boundedMastodonRequest('/api/providers/mastodon/oauth/readiness',{...requestOptions,signal:pending.signal});
  if(current!==generation)return;
  if(!r.ok||v.provider!=='mastodon'||v.canPublish!==false||!Object.hasOwn(labels,v.phase)||v.scope!=='profile'||v.instance!=='https://kanoa.de'||typeof v.canStart!=='boolean'||v.canStart!==(['not_connected','revoked','recovered'].includes(v.phase)||v.phase==='declined'&&retryableMastodonProfile(v)))throw Error();
  if(v.phase!=='declined'||!v.canStart)retryDraft=null;
  ready=v;setProfileLinked(v.phase==='linked');start.hidden=['linked','not_configured'].includes(v.phase);$('instance').textContent=new URL(v.instance).hostname;
  status.textContent=labels[v.phase]+(v.phase==='linked'&&Number.isSafeInteger(v.verifiedAtMs)?' Zuletzt geprüft: '+new Date(v.verifiedAtMs).toLocaleString('de-DE')+'.':'');start.disabled=!v.canStart;
  $('revoke').hidden=!['linked','verification_pending','revocation_pending'].includes(v.phase);$('revoke').disabled=false;
  $('recover').hidden=['not_connected','not_configured','revoked','recovered'].includes(v.phase)||!Number.isSafeInteger(v.recoveryVersion)||v.recoveryVersion<1;$('recover').disabled=false;
  if (!$('recover').hidden && ['recovery_pending','registration_outcome_unknown','authorization_outcome_unknown','exchange_outcome_unknown'].includes(v.phase) && $('access-help')) $('access-help').open=true;
  ($('recover').querySelector?.('.takt-button-label')??$('recover')).textContent=v.phase==='recovery_pending'?'Manuellen Widerruf bestätigen und lokal zurücksetzen':'Versuch zuerst lokal sperren';
  const verified=v.phase==='linked'&&typeof v.account==='string'&&v.account.trim()&&Number.isSafeInteger(v.verifiedAtMs);
  if(returnDraft){
   const draft=returnDraft,hash=mastodonDraftHash(draft);
   returnDraft=null;
   if(hash&&verified&&onReturnPage()){
    rememberMastodonDraft(window,'handoff',draft);
    try{location.replace('/mastodon-publish.html'+hash);}
    catch(error){rememberMastodonDraft(window,'handoff',null);throw error;}
    return;
   }
  }
  if(verified)await checkPublishing(v.account,current);
 }catch{if(current===generation){clearDraft();status.textContent='Profilstatus nicht verfügbar. Eine bestehende Verbindung kann gerade nicht beurteilt werden.';}}
 finally{if(current===generation)pending=null;}
}
start.onclick=()=>{if(busy||!ready?.canStart)return;confirmation.hidden=false;$('cancel').focus();};$('cancel').onclick=close;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!confirmation.hidden&&!busy){e.preventDefault();close();}});
$('confirm').onclick=async()=>{
 if(busy||!ready?.canStart||confirmation.hidden)return;
 const draft=retryDraft;
 const current=begin({keepRetry:true});
 $('confirm').disabled=true;$('cancel').disabled=true;action('Verbindung wird vorbereitet …');
 try{
  const {response:r,value:v}=await boundedMastodonRequest('/api/providers/mastodon/oauth/start',{...requestOptions,signal:pending.signal,method:'POST',headers:{'Content-Type':'application/json','X-Planner-Request':'1'},body:JSON.stringify({consent:'kanoa-profile-v1'})});
  if(current!==generation)return;if(!r.ok)throw new Error(describeMastodonFailure(v));
  const href=mastodonAuthorizationURL(v,location.origin,'profile');
  if(draft&&(draft!==retryDraft||!onReturnPage()))throw Error();
  rememberMastodonDraft(window,'profile',draft);
  try{location.assign(href);}
  catch(error){rememberMastodonDraft(window,'profile',null);throw error;}
 }catch(error){if(current!==generation)return;confirmation.hidden=true;action(typeof error?.message==='string'&&error.message.startsWith('Vorprüfung fehlgeschlagen.')?error.message:'Ausgang unklar. Prüfe den Status vor einem neuen Versuch.');finish(current);}
 finally{if(current===generation)retryDraft=null;}
};
refresh.onclick=()=>{confirmation.hidden=true;void load();};
window.addEventListener('pageshow',event=>{
 // The initial load already started below. The profile display clears its
 // private data on every pageshow, including a fast first status response.
 if(event?.persisted===false){
  if(!busy&&ready?.phase==='linked')setProfileLinked(true);
  return;
 }
 busy=false;invalidate();$('diagnose').disabled=false;confirmation.hidden=true;refresh.disabled=false;$('confirm').disabled=false;$('cancel').disabled=false;void load();
});
window.addEventListener('pagehide',()=>{clearDraft();invalidate();confirmation.hidden=true;});
window.addEventListener('popstate',clearDraft);
window.addEventListener('hashchange',clearDraft);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearDraft();});
const url=new URL(location.href);
let returnDraft='sessionStorage' in window?takeMastodonDraft(window,'profile',url,Date.now(),(id,draft)=>{
 retryDraft=draft;
 const back=$('mastodon-back');
 back.href='/#queue?post='+id;
 back.querySelector('span').textContent='Zurück zum Beitrag';
}):null;
if(url.search){history.replaceState(null,'',url.pathname);status.textContent='Profilstatus wird geprüft …';}void load();
$('revoke').onclick=async()=>{
 if(busy||!ready||!['linked','verification_pending','revocation_pending'].includes(ready.phase))return;
 if(!window.confirm('Profilzugriff bei kanoa.de widerrufen und den gespeicherten Zugriff entfernen?'))return;
 const current=begin();action('Widerruf wird geprüft …');
 try{const{response:r}=await boundedMastodonRequest('/api/providers/mastodon/oauth/revoke',{...requestOptions,signal:pending.signal,method:'POST',headers:{'Content-Type':'application/json','X-Planner-Request':'1'},body:JSON.stringify({consent:'revoke-kanoa-profile-v1'})},{json:false});if(current!==generation)return;if(!r.ok)throw Error();action('Widerruf beantwortet. Prüfe den aktuellen Profilstatus.');}
 catch{if(current===generation)action('Widerruf unklar. Prüfe Profilstatus und Freigaben bei kanoa.de.');}
 finally{if(finish(current))void load();}
};
$('recover').onclick=async()=>{
 if(busy||!ready||!Number.isSafeInteger(ready.recoveryVersion)||ready.recoveryVersion<1||['not_connected','not_configured','revoked','recovered'].includes(ready.phase))return;const expectedPhase=ready.phase,expectedVersion=ready.recoveryVersion,finalStep=expectedPhase==='recovery_pending';const consent=finalStep?'confirmed-manual-kanoa-profile-revocation-v2':'fence-kanoa-profile-v2';let conflict=false;
 if(!window.confirm(!finalStep?'Zuerst den lokalen Versuch sperren? Danach mindestens eine Minute warten, die Freigaben bei kanoa.de prüfen und erneut hier bestätigen.':'Zuerst bei kanoa.de unter Einstellungen → Autorisierte Anwendungen den Takt-Zugriff widerrufen. Hast du alle Takt-Profiltest-Freigaben widerrufen bzw. geprüft, dass keine bestehen? Erst dann bestätigen. Dies verwirft den lokalen Versuch und seine gespeicherten Zugangsdaten.'))return;
 const current=begin();action(finalStep?'Zugriff wird zurückgesetzt …':'Versuch wird gesperrt …');
 try{const{response:r}=await boundedMastodonRequest('/api/providers/mastodon/oauth/recover',{...requestOptions,signal:pending.signal,method:'POST',headers:{'Content-Type':'application/json','X-Planner-Request':'1'},body:JSON.stringify({consent,expectedPhase,expectedVersion})},{json:false});if(current!==generation)return;if(r.status===409){conflict=true;action('Wiederherstellung nicht ausgeführt. Prüfe den Status und die Wartezeit.');return;}if(!r.ok)throw Error();action('Prüfe den aktuellen Profilstatus.');}
 catch{if(current===generation)action('Wiederherstellung unklar. Prüfe den Status.');}
 finally{if(finish(current)&&!conflict)void load();}
};
$('diagnose').onclick=async()=>{
 if(busy)return;const current=begin();confirmation.hidden=true;status.textContent='Instanz wird geprüft …';
 try{const{response:r,value:v}=await boundedMastodonRequest('/api/providers/mastodon/oauth/diagnostics',{...requestOptions,signal:pending.signal,headers:{'X-Planner-Request':'1'}});if(current!==generation)return;status.textContent=r.ok&&v.provider==='mastodon'&&v.diagnostic==='preflight_passed'&&v.registrationAttempted===false&&v.canPublish===false?'Vorprüfung erfolgreich. Es wurde keine App registriert.':describeMastodonFailure(v);}
 catch{if(current===generation)status.textContent='Diagnose nicht verfügbar.';}
 finally{finish(current);}
};
