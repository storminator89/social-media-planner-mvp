import {normalizeMastodonStatus} from './mastodon-status.js';
import {startMastodonProfile,mastodonAuthorizationURL,profileDisclosure} from './mastodon-account.js';
import {boundedMastodonRequest} from './mastodon-request.js';
import {createActionIcon} from './takt-icons.js';
import {rememberMastodonDraft,takeMastodonDraft,mastodonDraftHash} from './mastodon-return.js';
import {parseHandoff,savedMastodonText,boundedPlannerRead} from './mastodon-handoff.js';
import {createTaktStore} from './data-client/takt-adapter.mjs';
import {createPlannerClient} from './data-client/client.mjs';
import {CHANNELS} from './model.js';
const $=id=>document.getElementById(id),base='/api/providers/mastodon/publishing/';
const audience={private:'Nur Follower',unlisted:'Öffentlich, ohne öffentliche Timelines',public:'Öffentlich'};
let busy=false,ready=null,plan=null,generation=0,locked=false,transferBusy=false,transferEpoch=0,confirmedResult=null;
let automatic=false,edited=false,transferred=false;
let profilePanel=null,profileRequest=null;
async function api(path,body){const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'X-Planner-Request':'1',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),credentials:'same-origin',cache:'no-store',redirect:'error'});const v=await r.json();if(!r.ok)throw Error();return v;}
function buttons(){
 $('status').toggleAttribute?.('data-preview-ready',!!plan);
 for(const id of ['start','confirm-connect','cancel-connect','refresh','preview','cancel-review','revoke','confirm-revoke','cancel-revoke','manual-revocation'])$(id).disabled=busy||transferBusy;
 for(const id of ['text','visibility','spoiler','sensitive'])$(id).disabled=busy||locked||transferBusy&&!automatic;
 $('planner-transfer-load').hidden=automatic||transferred;
 $('planner-transfer-load').disabled=busy||locked||transferBusy||!ready?.canPublish;
 $('publish').disabled=busy||locked||transferBusy||!plan;
 $('recover').disabled=busy||transferBusy||!ready?.canRecover||ready.recoveryPending&&(!ready.recoveryReady||!$('manual-revocation').checked);
 $('revoke').disabled=busy||transferBusy||!ready?.canRevoke;
}
function clearReview(){if(plan)$('status').textContent='Vorschau verworfen.';plan=null;generation++;$('review').hidden=true;buttons();}
function resetProfile(){
 profileRequest?.abort();
 profileRequest=null;
 profilePanel?.remove();
 profilePanel=null;
}
function authorize(stage,href){
 rememberMastodonDraft(window,stage,transferReference);
 try{location.assign(href);}
 catch(error){rememberMastodonDraft(window,stage,null);throw error;}
}
async function offerProfile(current){
 profileRequest=new AbortController();
 const {response,value}=await boundedMastodonRequest('/api/providers/mastodon/oauth/readiness',{
  signal:profileRequest.signal,cache:'no-store',redirect:'error',credentials:'same-origin',headers:{'X-Planner-Request':'1'}
 });
 if(current!==generation)return;
 profileRequest=null;
 if(!response.ok)throw Error();
 normalizeMastodonStatus(value);
 if(!value.canStart){
  $('status').textContent='Prüfe zuerst deinen Profilzugriff bei Mastodon.';
  return;
 }
 const panel=document.createElement('section'),note=document.createElement('p'),button=document.createElement('button');
 panel.className='consent-panel';
 note.id='profile-disclosure';
 note.textContent=profileDisclosure+' Den Schreibzugriff erteilst du danach separat.';
 button.type='button';
 button.id='connect-profile';
 button.className='button primary';
 button.setAttribute('aria-describedby',note.id);
 button.append(createActionIcon('link'),'Profil verbinden');
 button.onclick=async()=>{
  if(current!==generation||busy||locked||profilePanel!==panel||!ready?.profileRequired)return;
  busy=true;
  button.disabled=true;
  buttons();
  profileRequest=new AbortController();
  $('status').textContent='Verbindung wird vorbereitet …';
  try{
   const href=await startMastodonProfile({fetcher:fetch,siteOrigin:location.origin,signal:profileRequest.signal});
   if(current===generation)authorize('profile',href);
  }catch{
   if(current!==generation)return;
   resetProfile();
   ready=null;
   busy=false;
   $('status').textContent='Mastodon-Anmeldung unklar. Prüfe den Profilstatus.';
   buttons();
  }
 };
 panel.append(note,button);
 $('connect').before(panel);
 profilePanel=panel;
 $('status').textContent='Zuerst das Profil verbinden.';
}
async function load(){
 if(busy||transferBusy)return;
 clearReview();
 ready=null;
 resetProfile();
 resetAccess();
 $('consent').hidden=true;
 $('connect').hidden=true;
 $('composer').hidden=true;
 $('status').textContent='Status wird geprüft …';
 const current=generation;
 try{
  const v=await api('readiness');
  if(current!==generation)return;
  if(typeof v.canStart!=='boolean'||typeof v.canPublish!=='boolean'||v.canStart&&v.canPublish)throw Error();
  // Publishing readiness verifies that the profile and write grant share a subject.
  if(v.canPublish&&(v.phase!=='linked'||typeof v.account!=='string'||!/^[A-Za-z0-9_]{1,100}$/.test(v.account)||
     [v.expired,v.accountMismatch,v.profileRequired,v.recoveryPending,v.recoveryReady].some(flag=>flag!==undefined&&flag!==false)))throw Error();
  const draft=returnDraft;
  returnDraft=null;
  ready=v;
  showAccess(v);
  $('connect').hidden=!v.canStart;
  $('composer').hidden=!v.canPublish||locked;
  $('status').textContent=locked?confirmedResult||'Versand offen. Prüfe deinen Beitrag bei kanoa.de.':v.canPublish?(v.account?'Schreibzugriff · @'+v.account:'Schreibzugriff bereit.'):v.canStart?(typeof v.account==='string'&&/^[A-Za-z0-9_]{1,100}$/.test(v.account)?'Profil · @'+v.account:'Schreibzugriff fehlt.'):v.accountMismatch?'Der Schreibzugriff gehört zu einem anderen Konto.':v.expired?'Schreibzugriff abgelaufen.':v.phase==='not_configured'?'Veröffentlichen ist noch nicht eingerichtet.':'Verbindung offen. Prüfe deine Freigaben bei kanoa.de.';
  if(transferReference&&!locked&&v.profileRequired===true&&!v.canStart&&!v.canPublish)await offerProfile(current);
  if(draft&&v.canPublish&&!locked&&location.href===url.origin+url.pathname){
   const hash=mastodonDraftHash(draft);
   if(hash){
    history.replaceState(null,'',url.pathname+hash);
    transferReference=parseHandoff(hash);
    $('planner-transfer').hidden=false;
    await transferText(draft);
   }
  }
 }catch{
  if(current!==generation)return;
  returnDraft=null;
  ready=null;
  resetProfile();
  $('status').textContent='Status nicht verfügbar.';
 }
 buttons();
}
$('refresh').onclick=()=>{returnDraft=null;void load();};$('start').onclick=()=>{if(!busy&&ready?.canStart){$('consent').hidden=false;$('cancel-connect').focus();}};$('cancel-connect').onclick=()=>{$('consent').hidden=true;$('start').focus();};
$('confirm-connect').onclick=async()=>{
 if(busy||!ready?.canStart||$('consent').hidden)return;
 busy=true;
 buttons();
 const current=generation;
 try{
  const v=await api('oauth/start',{consent:'kanoa-publishing-v1'});
  if(current!==generation)return;
  authorize('publishing',mastodonAuthorizationURL(v,location.origin,'publishing'));
 }catch{
  if(current!==generation)return;
  ready=null;
  $('connect').hidden=true;
  $('consent').hidden=true;
  $('status').textContent='Ausgang unklar. Prüfe Status und Freigaben bei kanoa.de.';
  busy=false;
  buttons();
 }
};
for(const id of ['text','visibility','spoiler','sensitive']){
 $(id).addEventListener('input',editorChanged);
 $(id).addEventListener('change',editorChanged);
}
$('composer').onsubmit=async event=>{event.preventDefault();if(busy||locked||transferBusy||!ready?.canPublish)return;clearReview();busy=true;buttons();const current=generation;try{const v=await api('preview',{text:$('text').value,visibility:$('visibility').value,sensitive:$('sensitive').checked,spoilerText:$('spoiler').value});if(current!==generation)return;if(typeof v.reviewId!=='string'||typeof v.subject!=='string'||typeof v.text!=='string'||!Object.hasOwn(audience,v.visibility)||typeof v.sensitive!=='boolean'||typeof v.spoilerText!=='string')throw Error();plan=v;$('review-account').textContent=(typeof v.account==='string'?'@'+v.account+' · ':'')+'kanoa.de · Konto '+v.subject;$('review-visibility').textContent=audience[v.visibility];$('review-spoiler').textContent=v.spoilerText||'Keine';$('review-sensitive').textContent=v.sensitive?'Ja':'Nein';$('review-text').textContent=v.text;$('review').hidden=false;$('review-title').focus();$('status').textContent='Vorschau bereit.';}catch{if(current===generation)$('status').textContent='Vorschau nicht verfügbar. Prüfe Eingaben und Verbindung.';}finally{busy=false;buttons();}};
$('cancel-review').onclick=async()=>{if(busy)return;clearReview();busy=true;buttons();try{await api('cancel',{});$('status').textContent='Vorschau verworfen.';}catch{$('status').textContent='Öffne eine neue Vorschau.';}finally{busy=false;buttons();$('text').focus();}};
$('publish').onclick=async()=>{if(busy||locked||transferBusy||!plan)return;const reviewId=plan.reviewId;locked=true;busy=true;plan=null;buttons();$('status').textContent='Beitrag wird gesendet …';try{const v=await api('submit',{confirmedReviewId:reviewId,explicitAction:'publish_now'});if(v.state!=='published'||typeof v.providerId!=='string'||!/^\d{1,40}$/.test(v.providerId))throw Error();confirmedResult='Veröffentlicht bei kanoa.de. Beitrags-ID '+v.providerId+'.';$('status').textContent=confirmedResult;}catch{$('status').textContent='Ausgang unklar. Prüfe deinen Beitrag bei kanoa.de.';}finally{busy=false;$('review').hidden=true;$('composer').hidden=true;buttons();}};
window.addEventListener('pagehide',()=>{returnDraft=null;resetProfile();cancelTransfer();clearReview();ready=null;resetAccess();$('consent').hidden=true;});window.addEventListener('pageshow',event=>{if(event?.persisted===false)return;busy=false;void load();});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!busy){if(!$('revoke-confirmation').hidden)$('cancel-revoke').onclick();else if(!$('consent').hidden)$('cancel-connect').onclick();else if(!$('review').hidden)void $('cancel-review').onclick();}});
const url=new URL(location.href);
let returnDraft='sessionStorage' in window?takeMastodonDraft(window,'publishing',url):null;
if(url.search)history.replaceState(null,'',url.pathname);

function resetAccess(){$('access').hidden=true;$('revoke-confirmation').hidden=true;$('manual-revocation').checked=false;}
function showAccess(v){$('access').hidden=!(v.canRevoke||v.canRecover);$('access').open=!v.canPublish&&(v.canRevoke||v.canRecover);$('revoke').hidden=!v.canRevoke;$('recovery').hidden=!v.canRecover;$('manual-label').hidden=!v.recoveryPending;($('recover').querySelector?.('.takt-button-label')??$('recover')).textContent=v.recoveryPending?'Manuellen Widerruf bestätigen':'Versuch zuerst lokal sperren';$('recovery-status').textContent=v.recoveryPending?(v.recoveryReady?'Wartezeit beendet. Bestätige erst nach dem manuellen Widerruf.':'Versuch lokal gesperrt. Warte mindestens eine Minute, prüfe deine Test-Apps und aktualisiere dann den Status.'):'Zuerst sperrst du den lokalen Versuch. Nach mindestens einer Minute bestätigst du den manuellen Widerruf bei kanoa.de. Es wird nichts automatisch wiederholt.';}
$('manual-revocation').addEventListener('change',buttons);
$('revoke').onclick=()=>{if(busy||!ready?.canRevoke)return;clearReview();$('revoke-confirmation').hidden=false;$('cancel-revoke').focus();};
$('cancel-revoke').onclick=()=>{$('revoke-confirmation').hidden=true;$('revoke').focus();};
$('confirm-revoke').onclick=async()=>{if(busy||!ready?.canRevoke||$('revoke-confirmation').hidden)return;busy=true;clearReview();buttons();try{const v=await api('revoke',{consent:'revoke-kanoa-publishing-v1'});if(v.phase!=='revoked')throw Error();$('status').textContent='Separater Veröffentlichungszugriff widerrufen. Bestehende Beiträge bleiben erhalten. Status prüfen, um fortzufahren.';}catch{$('status').textContent='Widerruf nicht bestätigt. Prüfe die Test-App bei kanoa.de und aktualisiere den Status. Kein automatischer Wiederholungsversuch.';}finally{ready=null;resetAccess();$('composer').hidden=true;$('connect').hidden=true;busy=false;buttons();}};
$('recover').onclick=async()=>{if(busy||!ready?.canRecover||ready.recoveryPending&&(!ready.recoveryReady||!$('manual-revocation').checked))return;busy=true;clearReview();buttons();try{const v=await api('recover',{consent:ready.recoveryPending?'confirmed-manual-kanoa-publishing-revocation-v1':'fence-kanoa-publishing-v1'});if(!['recovery_pending','recovered'].includes(v.phase))throw Error();$('status').textContent=v.phase==='recovery_pending'?'Versuch lokal gesperrt. Warte mindestens eine Minute, widerrufe die separate Test-App bei kanoa.de und prüfe danach den Status.':'Lokaler Versuch nach deiner Bestätigung zurückgesetzt. Der externe Widerruf wurde nicht unabhängig geprüft. Status prüfen, um fortzufahren.';}catch{$('status').textContent='Wiederherstellung nicht bestätigt. Bitte Status und separate Test-App bei kanoa.de prüfen. Kein automatischer Wiederholungsversuch.';}finally{ready=null;resetAccess();$('composer').hidden=true;$('connect').hidden=true;busy=false;buttons();}};

let transferReference=null;
try{transferReference=url.search?null:parseHandoff(location.hash);if(transferReference)$('planner-transfer').hidden=false;}catch(error){$('planner-transfer').hidden=false;$('planner-transfer-status').textContent=error.message;}
const keepInput='Eigene Eingaben bleiben erhalten.';
function cancelTransfer(message=''){
 if(!transferBusy)return;
 transferEpoch++;
 automatic=transferBusy=false;
 $('planner-transfer-status').textContent=message;
 buttons();
}
function editorChanged(){
 edited=true;
 cancelTransfer(keepInput);
 if(transferred){
  $('planner-transfer-status').textContent='';
  transferred=!!$('text').value;
 }
 if(ready?.canPublish)clearReview();
}
function abandonReference(){
 returnDraft=null;
 cancelTransfer();
 transferReference=null;
 $('planner-transfer').hidden=true;
}
window.addEventListener('hashchange',abandonReference);
window.addEventListener('popstate',abandonReference);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  returnDraft=null;
  if(automatic)cancelTransfer();
 }
});
function canResume(draft){
 const hash=mastodonDraftHash(draft);
 return !!hash&&!document.hidden&&location.href===url.origin+url.pathname+hash&&!edited&&
  !$('text').value&&!$('spoiler').value&&!$('sensitive').checked&&$('visibility').value==='private';
}
$('planner-transfer-load').onclick=()=>transferText(null);
async function transferText(draft){
 if(busy||locked||transferBusy||!ready?.canPublish||!transferReference)return;
 if(draft&&!canResume(draft)){
  if(!document.hidden)$('planner-transfer-status').textContent=keepInput;
  return;
 }
 if($('text').value||$('spoiler').value){$('planner-transfer-status').textContent='Leere Beitragstext und Inhaltswarnung, um den gespeicherten Text zu laden.';return;}
 clearReview();
 const epoch=++transferEpoch;
 transferBusy=true;
 automatic=!!draft;
 $('planner-transfer-status').textContent='Kanaltext wird geladen …';
 buttons();
 try{
  const state=await boundedPlannerRead(signal=>createTaktStore({timezone:'Europe/Berlin',channels:CHANNELS,client:createPlannerClient({fetcher:(url,options)=>fetch(url,{...options,signal,redirect:'error'})})}).load());
  if(epoch!==transferEpoch)return;
  if(draft&&!canResume(draft)){
   $('planner-transfer-status').textContent=mastodonDraftHash(draft)?keepInput:'Übergabe abgelaufen. Öffne den Beitrag erneut im Planer.';
   return;
  }
  const text=savedMastodonText(state,transferReference);
  if($('text').value||$('spoiler').value)throw Error('Der Editor enthält inzwischen eine Eingabe.');
  $('text').value=text;$('visibility').value='private';$('spoiler').value='';$('sensitive').checked=false;
  transferred=true;
  $('planner-transfer-status').textContent='Kanaltext übernommen · Nur Follower.';
 }catch(error){if(epoch===transferEpoch)$('planner-transfer-status').textContent=error.message||'Gespeicherter Text nicht verfügbar.';}
 finally{if(epoch===transferEpoch){automatic=transferBusy=false;buttons();}}
 if(!draft&&transferred&&epoch===transferEpoch)$('text').focus();
}
void load();
