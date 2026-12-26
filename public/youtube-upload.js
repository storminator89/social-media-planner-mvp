/** Explicit private-upload workflow. Files stay in memory until a separate Site-save click. */
import {normalizeYouTubeReadiness} from './youtube-connection.js';
import {actionIcon} from './takt-icons.js';
import {createYouTubeUploadClient,validateYouTubeFile,metadataFromDraft,normalizeYouTubePlannerSource,normalizeYouTubeUpload,sameYouTubePlan,YT_MAX_FILES} from './youtube-upload-data.js';
const freshDraft=()=>({mediaId:'',title:'',description:'',tagsText:'',categoryId:'',privacyStatus:'',madeForKids:'',containsSyntheticMedia:''});
const fresh=()=>({open:false,busy:null,media:[],uploads:[],mediaLoaded:false,historyLoaded:false,selected:null,observation:null,draft:freshDraft(),fileSummary:null,confirm:false,uploadConsent:null,cancelConfirm:false,message:'',error:false});
const manual=op=>op?.nextAction==='manual_reconciliation_no_reupload';
const ownText=(value,limit)=>typeof value==='string'&&value.length<=limit&&value.isWellFormed()&&!value.includes('\0');
const sameVideo=(media,video)=>media.sha256===video.sha256&&media.mimeType===video.type&&media.byteSize===video.size;
const sameAccount=(a,b)=>a?.id===b?.id&&a?.revision===b?.revision&&a?.channelId===b?.channelId;
async function plannerVideo(value){
 const buffer=await value.arrayBuffer();
 if(buffer.byteLength!==value.size)throw Error();
 const hash=await crypto.subtle.digest('SHA-256',buffer);
 const sha256=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
 return {name:value.name,size:value.size,type:value.type,sha256};
}
export function createYouTubeUploadController({client=createYouTubeUploadClient(),now=()=>Date.now(),onChange=()=>{}}={}){
 let state=fresh(),readiness=null,file=null,disposed=false,generation=0,pending=null;
 // Locks identify the uncertain write. Editing, selecting another record, or an unrelated
 // successful read can never acknowledge that write. Nothing here stores credentials.
 let mediaUncertain=false,prepareUncertain=false,pausedEditor=null,plannerConnection=null;
 const operationUncertainty=new Map(),observations=new Map();
 const uncertain=()=>mediaUncertain||prepareUncertain||operationUncertainty.size>0;
 const snapshot=()=>({...structuredClone(state),uncertain:uncertain(),mediaUncertain,prepareUncertain,uncertainOperationIds:[...operationUncertainty.keys()],readiness:readiness?structuredClone(readiness):null,canIngest:allowed('mediaIngest')&&state.mediaLoaded&&!uncertain(),canExecute:allowed('privateUpload')});
 function emit(){if(!disposed)onChange(snapshot());}
 function allowed(cap){return state.open&&!disposed&&readiness?.stage==='linked'&&readiness.capabilities[cap]===true&&readiness.connection.expiresAtMs>now()&&
   (!state.receiptId||cap==='privateUpload'&&matchesTarget(state.selected));}
 function matchesTarget(op){return op&&op.operation.channelId===readiness?.expectedChannelId;}
 function stop(){generation++;pending?.abort();pending=null;}
 function begin(busy){stop();pending=new AbortController();state={...state,busy,error:false,message:'',cancelConfirm:false};emit();return {generation,signal:pending.signal};}
 function current(r){return !disposed&&state.open&&r.generation===generation&&!r.signal.aborted;}
 function observationFor(op){const record=observations.get(op.operationId);if(!record)return null;if(record.observation.code)return record.observation;if(record.revision!==op.revision||op.outcomeCode||manual(op)){observations.delete(op.operationId);return null;}return record.observation;}
 function save(op){state.selected=op;state.observation=observationFor(op);const idx=state.uploads.findIndex(u=>u.operationId===op.operationId);if(idx<0)state.uploads=[op,...state.uploads];else state.uploads=state.uploads.map((u,i)=>i===idx?op:u);}
 function problem(message){state={...state,busy:null,message,error:true,confirm:false};emit();}
 function reconcileOperation(op){
  const lock=operationUncertainty.get(op.operationId);
  // An unchanged checkpoint cannot prove that a timed-out mutation did not execute.
  if(lock&&sameYouTubePlan(lock,op)&&op.revision>lock.revision)operationUncertainty.delete(op.operationId);
 }
 function reconcileMessage(){return uncertain()?'Ein Ausgang ist weiterhin unklar. Nur den betroffenen gespeicherten Status beziehungsweise die Dateiliste prüfen. Keine Ersatzübertragung starten.':'';}
 async function showReceipt(id){
  if(disposed||state.open||state.busy||typeof id!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(id)||
     !readiness?.targetConfirmed||!readiness.connection?.revision||
     !['linked','expired','disconnected'].includes(readiness.stage))return false;
  const account=readiness.connection,prior=state.uploads.find(op=>op.operationId===id);
  pausedEditor={draft:state.draft,selectedId:state.selected?.operationId};
  state={...state,open:true,receiptId:id,selected:null,observation:null,draft:freshDraft(),confirm:false,uploadConsent:null};
  const r=begin('reading');
  try{
   // Read only the saved operation, even when it has fallen off the most recent page.
   const op=normalizeYouTubeUpload(await client.read(id,{signal:r.signal}));
   if(!current(r))return false;
   if(!sameAccount(account,readiness?.connection)||op.operationId!==id||!matchesTarget(op)||
      prior&&!sameYouTubePlan(prior,op))throw Error();
   reconcileOperation(op);
   save(op);
   state={...state,busy:null,message:reconcileMessage(),error:uncertain()};
   emit();
   return true;
  }catch{
   if(current(r))problem('Der gespeicherte Upload konnte nicht bestätigt werden.');
   return false;
  }
 }
 async function showPlanner(input){
  if(disposed||state.open||state.busy)return false;
  state={...state,open:true,confirm:false,cancelConfirm:false,uploadConsent:null};
  if(uncertain()){
   problem(reconcileMessage());
   return false;
  }
  pausedEditor={draft:state.draft,selectedId:state.selected?.operationId};
  state={...state,planner:true,plannerVideo:null,draft:freshDraft(),selected:null,observation:null,mediaLoaded:false,historyLoaded:false};
  if(!allowed('privateUpload')){
   problem('Verbinde YouTube und prüfe die Upload-Freigabe.');
   return false;
  }
  const {file:video,title,description}=input??{};
  let source;
  try{
   if(input?.source!==undefined)source=normalizeYouTubePlannerSource(input.source);
   validateYouTubeFile(video);
   if(!ownText(title,200)||/[\r\n]/.test(title)||!ownText(description,20000))throw Error();
  }catch{
   problem('Prüfe Titel, Beschreibung und Videodatei in der Queue. Erlaubt sind MP4 und WebM bis 8 MiB.');
   return false;
  }
  plannerConnection=readiness.connection;
  return load({video,title,description,source,connection:plannerConnection});
 }
 async function load(planner=null){
  if(!state.open||disposed||state.busy||state.receiptId)return;
  const r=begin('loading');
  try{
   const [history,media]=await Promise.allSettled([client.list({signal:r.signal}),client.listMedia({signal:r.signal})]);if(!current(r))return false;
   let historyOK=history.status==='fulfilled';
   if(historyOK){
    // Refuse a regression of an already observed plan, especially a manual-reconciliation warning.
    historyOK=history.value.every(op=>{const old=state.uploads.find(u=>u.operationId===op.operationId);return !old||sameYouTubePlan(old,op);});
    if(historyOK){
     const remembered=state.uploads.filter(u=>manual(u)&&!history.value.some(v=>v.operationId===u.operationId));
     state.uploads=[...history.value,...remembered];
     for(const op of history.value)reconcileOperation(op);
     prepareUncertain=false;
     if(state.selected){const op=state.uploads.find(u=>u.operationId===state.selected.operationId);if(op&&sameYouTubePlan(state.selected,op))save(op);}
    }
   }
   state.historyLoaded=historyOK;state.mediaLoaded=media.status==='fulfilled';
   if(media.status==='fulfilled'){
    state.media=media.value;
    // A successful media list acknowledges only media uncertainty. The old RAM Blob
    // is discarded, so a deliberate new selection is needed even after reconciliation.
    if(mediaUncertain){mediaUncertain=false;file=null;state.fileSummary=null;state.mediaReviewNotice=true;}
   }else state.media=[];
   if(!historyOK||!state.mediaLoaded){
    problem(!historyOK?'Uploadverlauf konnte nicht zuverlässig gelesen werden. Es wird nichts gestartet.':'Verlauf geladen. Die Dateiliste ist derzeit nicht verfügbar. Dateien können erst nach erfolgreichem Laden gespeichert werden.');
    return false;
   }
   if(planner){
    // Both stores are private. Compare bytes locally and never trust a matching filename.
    let video;
    try{video=await plannerVideo(planner.video);}
    catch{if(current(r))problem('Das Video konnte nicht gelesen werden. Öffne es erneut in der Queue.');return false;}
    if(!current(r))return false;
    if(!allowed('privateUpload')||!sameAccount(planner.connection,readiness.connection)||uncertain()){
     problem('Die Verbindung hat sich geändert. Öffne das Video erneut in der Queue.');
     return false;
    }
    if(state.uploads.some(op=>op.media.sha256===video.sha256&&(manual(op)||op.state!=='cancelled'))){
     problem('Für dieses Video gibt es bereits einen Vorgang. Prüfe den Uploadverlauf.');
     return false;
    }
    const matches=state.media.filter(m=>sameVideo(m,video));
    if(!matches.length&&state.media.length>=YT_MAX_FILES){
     problem('Alle 20 Videoplätze sind belegt. Prüfe den Uploadverlauf.');
     return false;
    }
    if(!matches.length){
     file=planner.video;
     state.fileSummary={name:video.name,size:video.size,type:video.type};
    }
    state.plannerVideo=video;
    state.draft={...freshDraft(),title:planner.title,description:planner.description,...(planner.source?{source:planner.source}:{}),
      mediaId:matches.length===1?matches[0].mediaId:''};
   }
   state={...state,busy:null,confirm:false,error:false,message:reconcileMessage()};emit();
   return true;
  }catch{if(current(r))problem('Verlauf konnte nicht gelesen werden. Es wird nichts gestartet.');return false;}
 }
 function patch(values){if(!state.open||state.busy||state.receiptId||disposed)return;const keys=Object.keys(freshDraft());for(const [k,v] of Object.entries(values))if(keys.includes(k)&&typeof v==='string')state.draft[k]=v;state.confirm=false;state.uploadConsent=null;state.selected=null;state.observation=null;}
 function selectFile(value){if(state.planner||!allowed('mediaIngest')||!state.mediaLoaded||uncertain()||state.busy)return;try{validateYouTubeFile(value);file=value;state.fileSummary={name:value.name,size:value.size,type:value.type};state.message='Datei nur ausgewählt. Noch nicht in der Site gespeichert oder zu Google übertragen.';state.error=false;emit();}catch{file=null;state.fileSummary=null;problem('Bitte MP4 oder WebM mit höchstens 8 MiB und gültigem Dateinamen wählen.');}}
 async function ingest(){
  if(!allowed('mediaIngest')||!state.mediaLoaded||state.busy||uncertain()||!file||state.media.length>=YT_MAX_FILES)return;
  const chosen=file;file=null;state.fileSummary=null;mediaUncertain=true;state.mediaLoaded=false;const r=begin('savingMedia');
  try{const media=await client.saveMedia(chosen,{signal:r.signal});if(!current(r))return;
   if(state.planner&&!sameVideo(media,state.plannerVideo))throw Error();
   mediaUncertain=false;state.mediaLoaded=true;state.media=[media,...state.media.filter(m=>m.mediaId!==media.mediaId)];state.draft.mediaId=media.mediaId;state.selected=null;state.confirm=false;state={...state,busy:null,message:'Datei privat in der Site gespeichert. Noch kein Upload zu Google.',error:false};emit();}
  catch{if(current(r))problem('Speicherung konnte nicht bestätigt werden. Bitte die Dateiliste erfolgreich neu laden und vorhandene Dateien prüfen. Die ausgewählte Datei wird nicht erneut gesendet.');}
 }
 async function prepare(){
  if(state.receiptId||!allowed('privateUpload')||state.busy||uncertain()||!state.mediaLoaded||!state.historyLoaded)return;
  let metadata;const media=state.media.find(m=>m.mediaId===state.draft.mediaId);
  if(state.planner&&(!state.plannerVideo||!media||!sameVideo(media,state.plannerVideo))){
   problem('Speichere das Video zuerst privat oder wähle die passende Datei.');return;
  }
  if(state.planner&&state.uploads.some(op=>op.media.sha256===media.sha256&&op.state!=='cancelled')){
   problem('Für dieses Video gibt es bereits einen Vorgang. Prüfe den Uploadverlauf.');return;
  }
  if(media&&state.uploads.some(u=>manual(u)&&u.media.sha256===media.sha256)){problem('Für diese Datei ist eine manuelle Klärung erforderlich. Kein neuer Uploadplan als Ersatz. Bitte den gespeicherten Vorgang prüfen.');return;}
  try{if(!media)throw Error();metadata=metadataFromDraft(state.draft);}catch{problem('Bitte Datei, Titel, Sichtbarkeit, gültige Kategorie-ID und beide ausdrücklichen Angaben auswählen. Titel: höchstens 100 Zeichen, Beschreibung: 5000 UTF-8-Bytes, Tags zusammen: 500 Zeichen. Spitze Klammern sind nicht erlaubt.');return;}
  const plan={mediaId:media.mediaId,metadata};
  if(state.planner&&state.draft.source)plan.source=state.draft.source;
  prepareUncertain=true;const r=begin('preparing');
  try{const op=await client.prepare(plan,{signal:r.signal});if(!current(r))return;const s=op.operation.metadata;if(op.state!=='prepared'||!matchesTarget(op)||JSON.stringify(op.media)!==JSON.stringify(media)||JSON.stringify(s.snippet)!==JSON.stringify({title:metadata.title,description:metadata.description,tags:metadata.tags,categoryId:metadata.categoryId})||s.status.privacyStatus!==metadata.privacyStatus||s.status.selfDeclaredMadeForKids!==metadata.madeForKids||s.status.containsSyntheticMedia!==metadata.containsSyntheticMedia)throw Error();save(op);prepareUncertain=false;state={...state,busy:null,confirm:true,uploadConsent:null,observation:null,message:'Uploadplan gespeichert. Bitte den unveränderlichen Plan prüfen. Noch wurde nichts zu Google übertragen.'};emit();}
  catch{if(current(r))problem('Der Uploadplan konnte nicht sicher bestätigt werden. Bitte den Verlauf lesen; die Anfrage wird nicht wiederholt.');}
 }
 function select(id){if(state.busy||state.receiptId||!state.open)return;const op=state.uploads.find(u=>u.operationId===id);if(!op)return;state={...state,selected:op,observation:observationFor(op),confirm:false,cancelConfirm:false,message:reconcileMessage()||'Gespeicherten Vorgang ausgewählt. Es wird nichts automatisch fortgesetzt.',error:uncertain()};emit();}
 function review(){if(state.busy||uncertain()||!allowed('privateUpload')||state.selected?.state!=='prepared'||manual(state.selected)||!matchesTarget(state.selected))return;state.confirm=true;state.uploadConsent=null;state.message='Bitte den exakten Plan prüfen. Erst der nächste Bestätigungsklick startet den Upload mit der gewählten Sichtbarkeit.';emit();}
 async function read(){
  if(state.busy||!state.open||!state.selected)return;const prior=state.selected,r=begin('reading');
  try{const op=await client.read(prior.operationId,{signal:r.signal});if(!current(r))return;if(!sameYouTubePlan(prior,op))throw Error();save(op);reconcileOperation(op);state={...state,busy:null,confirm:false,message:reconcileMessage()||'Gespeicherter Status neu gelesen. Es wird nichts automatisch fortgesetzt.'};emit();}
  catch{if(current(r))problem('Status konnte nicht zuverlässig geprüft werden. Keine Anfrage wird automatisch wiederholt.');}
 }
 async function step(action){
  const prior=state.selected;if(!state.open||disposed||!prior||state.busy||uncertain()||state.receiptId&&!allowed('privateUpload')||(action!=='cancel'&&(!allowed('privateUpload')||!matchesTarget(prior)||manual(prior))))return;
  if(action!=='cancel'&&prior.retryAt&&Date.parse(prior.retryAt)>now())return;
  if(action==='start'&&(!state.confirm||state.uploadConsent?.fingerprint!==prior.fingerprint||state.uploadConsent?.revision!==prior.revision||state.uploadConsent?.privacyStatus!==prior.operation.metadata.status.privacyStatus||prior.operation.metadata.status.privacyStatus!=='private'&&!readiness?.capabilities.publishing||state.uploadConsent?.communityGuidelines!==true||prior.state!=='prepared'||prior.nextAction!=='approve_private_upload')||action==='chunk'&&prior.nextAction!=='upload_next_chunk'||action==='probe'&&prior.nextAction!=='probe_same_session'||action==='cancel'&&!state.cancelConfirm)return;
  if(!['start','chunk','probe','cancel'].includes(action))return;
  operationUncertainty.set(prior.operationId,prior);const r=begin(action==='start'||action==='chunk'?'transferring':action==='probe'?'probing':'cancelling');state.confirm=false;
  const body=action==='start'?{expectedRevision:prior.revision,fingerprint:prior.fingerprint,intent:'upload_'+prior.operation.metadata.status.privacyStatus,privacyStatus:state.uploadConsent.privacyStatus,communityGuidelines:'youtube-guidelines-v1'}:action==='cancel'?{expectedRevision:prior.revision}:{};
  try{
   let op=await client.step(prior.operationId,action,body,{signal:r.signal});if(!current(r))return;if(!sameYouTubePlan(prior,op)||op.revision<=prior.revision)throw Error();operationUncertainty.delete(prior.operationId);save(op);emit();
   // Only the explicitly started/resumed visible operation may advance known-ready chunks.
   let count=0;
   while(['start','chunk'].includes(action)&&op.state==='session_ready'&&op.nextAction==='upload_next_chunk'&&allowed('privateUpload')&&current(r)){
    if(++count>32)break;const before=op;operationUncertainty.set(before.operationId,before);op=await client.step(before.operationId,'chunk',{}, {signal:r.signal});if(!current(r))return;if(!sameYouTubePlan(before,op)||op.revision<=before.revision||op.uploadedBytes<before.uploadedBytes||op.state==='session_ready'&&op.uploadedBytes===before.uploadedBytes)throw Error();operationUncertainty.delete(before.operationId);save(op);emit();
   }
   if(!current(r))return;state={...state,busy:null,message:manual(op)?'Manuelle Klärung erforderlich. Keine Ersatzübertragung und keine neue Sitzung starten.':op.state==='upload_accepted'?'Upload von Google angenommen. Verarbeitung und gewählte Sichtbarkeit sind noch nicht bestätigt.':op.state==='cancelled'?'Künftige Schritte sind gestoppt. Bereits gesendete Anfragen oder Videos werden dadurch nicht rückgängig gemacht.':'Vorgang angehalten. Maßgeblich ist der gespeicherte Status. Es wird keine neue Sitzung automatisch gestartet.'};emit();
  }catch{if(current(r))problem('Der Ausgang dieser Anfrage ist unklar. Bitte nur den betroffenen gespeicherten Status prüfen. Nicht erneut starten oder dieselbe Datei neu hochladen.');}
 }
 async function inspect(){if(!allowed('privateUpload')||state.busy||uncertain()||state.selected?.nextAction!=='inspect_video'||!matchesTarget(state.selected))return;const prior=state.selected,r=begin('inspecting');try{const result=await client.inspect(prior.operationId,{signal:r.signal});if(!current(r))return;if(!sameYouTubePlan(prior,result.upload))throw Error();observations.set(prior.operationId,{revision:result.upload.revision,observation:result.observation});save(result.upload);state={...state,busy:null,message:'Einzelprüfung abgeschlossen. Sie schaltet keine weitere Aktion frei.'};emit();}catch{if(current(r))problem('Die Verarbeitung konnte nicht bestätigt werden. Der Upload wird nicht wiederholt.');}}
 return {
  show(){if(disposed)return;state.open=true;state.mediaLoaded=false;state.historyLoaded=false;state.confirm=false;emit();void load();},
  hide(){
   stop();file=null;plannerConnection=null;
   if(pausedEditor){
    const selected=state.uploads.find(op=>op.operationId===pausedEditor.selectedId)??null;
    state={...state,planner:false,plannerVideo:null,receiptId:null,draft:pausedEditor.draft,selected,observation:selected?observationFor(selected):null};
    pausedEditor=null;
   }
   state={...state,open:false,busy:null,mediaLoaded:false,historyLoaded:false,fileSummary:null,confirm:false,uploadConsent:null,cancelConfirm:false};
  },
  setReadiness(value){
   let next=null;
   try{if(value?.phase==='ready')next=normalizeYouTubeReadiness(value.readiness);}catch{}
   const old=readiness;readiness=next;
   if(state.open&&state.receiptId&&(!sameAccount(old?.connection,next?.connection)||!next?.targetConfirmed)){
    stop();
    state={...state,selected:null,observation:null,uploadConsent:null,cancelConfirm:false};
    problem('Die Verbindung hat sich geändert. Öffne den Upload erneut in der Queue.');
    return;
   }
   const plannerChanged=plannerConnection&&(!allowed('privateUpload')||!sameAccount(plannerConnection,next?.connection));
   if(state.open&&(plannerChanged||state.busy&&!['loading','reading'].includes(state.busy)&&(!allowed('privateUpload')||old?.connection?.id!==next?.connection?.id))){
    stop();file=null;
    if(plannerChanged){plannerConnection=null;state.plannerVideo=null;state.draft=freshDraft();}
    state={...state,busy:null,fileSummary:null,confirm:false,uploadConsent:null,message:'Zugriff nicht mehr bestätigt. Lokale Schritte gestoppt. Bereits gesendete Anfragen können noch abgeschlossen werden.',error:true};
   }
   if(state.open)emit();
  },
  load,showPlanner,showReceipt,patch,selectFile,ingest,prepare,select,review,read,step,inspect,
  setUploadConsent(values){if(!state.confirm||state.busy||!state.selected)return;const prior=state.uploadConsent;state.uploadConsent={fingerprint:state.selected.fingerprint,revision:state.selected.revision,privacyStatus:prior?.privacyStatus??'',communityGuidelines:prior?.communityGuidelines??false,...values};emit();},
  askCancel(){if(!state.open||disposed||state.busy||state.receiptId&&!allowed('privateUpload')||uncertain()||!state.selected||['cancelled','upload_accepted'].includes(state.selected.state))return;state.cancelConfirm=true;emit();},
  keep(){state.cancelConfirm=false;emit();},
  destroy(){stop();disposed=true;file=null;readiness=null;pausedEditor=null;plannerConnection=null;state=fresh();},get snapshot(){return snapshot();}
 };
}
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const bytes=n=>n<1024?`${n.toLocaleString("de-DE")} Bytes`:n<1048576?`${(n/1024).toLocaleString("de-DE",{maximumFractionDigits:1})} KiB (${n.toLocaleString("de-DE")} Bytes)`:`${(n/1048576).toLocaleString('de-DE',{maximumFractionDigits:2})} MiB (${n.toLocaleString('de-DE')} Bytes)`;
const LABELS={prepared:'Plan wartet auf Bestätigung',approved:'Bestätigt, Start nicht bestätigt',in_flight:'Anfrage läuft oder Ausgang offen',session_ready:'Bereit für nächsten Datenblock',unknown:'Ausgang unklar',auth_required:'Berechtigung erforderlich',rate_limited:'Vorübergehend begrenzt',quota_exceeded:'Kontingent erreicht',blocked:'Vorgang gesperrt',upload_accepted:'Upload angenommen, Verarbeitung offen',cancelled:'Künftige Schritte gestoppt'};
const OUTCOMES=Object.freeze({
 PROVIDER_OUTCOME_UNKNOWN:'Die Antwort des Anbieters ist unklar. Keine Ersatzübertragung starten.',
 CREDENTIALS_REQUIRED:'Der notwendige Kontozugriff ist nicht verfügbar. Keine Übertragung ausführen.',
 SESSION_NOT_FOUND_OR_EXPIRED:'Die bisherige Uploadsitzung wurde nicht gefunden oder ist abgelaufen. Manuell bei YouTube klären; keine neue Sitzung und kein erneuter Upload als Ersatz.',
 RATE_LIMITED:'YouTube begrenzt Anfragen vorübergehend. Eine gespeicherte Wartefrist beachten; kein automatischer Versuch.',
 QUOTA_EXCEEDED:'Das verfügbare YouTube-Kontingent ist erreicht. Es erfolgt kein automatischer Versuch.',
 PROVIDER_PERMISSION_DENIED:'YouTube hat die erforderliche Berechtigung nicht bestätigt. Keine weitere Übertragung.',
 VIDEO_IDENTITY_NOT_VERIFIED:'Das Video konnte nicht sicher dem bestätigten Kanal zugeordnet werden. Identität manuell klären; kein neuer Upload.',
 UNEXPECTED_PROVIDER_VISIBILITY:'Sicherheitswarnung: Die Sichtbarkeit bei YouTube entspricht nicht der bestätigten Einstellung. Bitte das Video direkt bei YouTube prüfen. Takt ändert oder löscht es nicht und startet keinen Ersatzupload.',
 PREMATURE_COMPLETION:'YouTube hat einen Abschluss gemeldet, bevor alle erwarteten Bytes bestätigt waren. Kein bestätigter Upload-Erfolg.',
 PROBE_REQUIRED_BEFORE_UPLOAD:'Vor weiteren Daten muss dieselbe bestehende Uploadsitzung ausdrücklich geprüft werden.',
 RETRY_AFTER_NOT_REACHED:'Die gespeicherte Wartefrist ist noch nicht erreicht. Keine automatische Wiederholung.'
});
const warning=op=>OUTCOMES[op.outcomeCode]||(manual(op)?'Ausgang manuell klären. Keine neue Sitzung und keinen neuen Upload als Ersatz starten.':'');
const OBS={video_ready:'Video bereit: Verarbeitung und gewählte Sichtbarkeit wurden bestätigt.',private_ready:'Privates Video bereit: Verarbeitung und gewählte Sichtbarkeit wurden bestätigt.',processing_or_unknown:'Verarbeitung läuft oder konnte noch nicht bestätigt werden.',processing_failed:'YouTube-Verarbeitung fehlgeschlagen. Es wird kein neuer Upload gestartet.',not_found:'Das gespeicherte Video konnte nicht gefunden werden.',check_failed:'Videozustand konnte nicht zuverlässig geprüft werden.'};
function planMarkup(u){const m=u.operation.metadata,s=m.snippet;return `<dl class="youtube-plan"><dt>Zielkanal</dt><dd>${escape(u.operation.channelId)}</dd><dt>Datei</dt><dd>${escape(u.media.filename)} · ${bytes(u.media.byteSize)} · ${escape(u.media.mimeType)}</dd><dt>SHA-256 der gespeicherten Datei</dt><dd class="youtube-hash">${u.media.sha256}</dd><dt>Titel</dt><dd>${escape(s.title)}</dd><dt>Beschreibung</dt><dd class="youtube-preserve">${escape(s.description)||'Keine'}</dd><dt>Tags</dt><dd>${s.tags.map(escape).join(' · ')||'Keine'}</dd><dt>Kategorie</dt><dd>${escape(categories.find(([id])=>id===s.categoryId)?.[1]??'Kategorie-ID')} · ${escape(s.categoryId)}</dd><dt>Speziell für Kinder</dt><dd>${m.status.selfDeclaredMadeForKids?'Ja':'Nein'}</dd><dt>Realistische veränderte oder synthetische Inhalte</dt><dd>${m.status.containsSyntheticMedia?'Ja':'Nein'}</dd><dt>Sichtbarkeit / Benachrichtigung</dt><dd>${{private:'Privat',public:'Öffentlich',unlisted:'Nicht gelistet'}[m.status.privacyStatus]} · keine Abonnenten-Benachrichtigung</dd><dt>Gebundener Plan</dt><dd class="youtube-hash">${u.fingerprint} · Revision ${u.revision}</dd></dl>`;}
// Preserve the complete plan on approval. The ledger view keeps the file,
// chosen visibility and status in sight with audit information one click away.
function receiptSummary(u){
 const m=u.operation.metadata;
 const visibility={private:'Privat',public:'Öffentlich',unlisted:'Nicht gelistet'}[m.status.privacyStatus];
 return `<div class="youtube-receipt-file">
  ${actionIcon('video')}<div><strong dir="auto">${escape(m.snippet.title)}</strong>
  <span dir="auto">${escape(u.media.filename)} · ${bytes(u.media.byteSize)}</span>
  <span>Gewählt · ${visibility}</span></div></div>
  <details class="youtube-receipt-details"><summary>Upload-Details</summary>${planMarkup(u)}</details>`;
}
// Common YouTube videoCategory IDs are suggestions. Availability depends on the channel and region.
const categories=[
 ['27','Bildung'],['1','Film und Animation'],['20','Gaming'],['26','How-to und Style'],
 ['22','Menschen und Blogs'],['10','Musik'],['25','Nachrichten und Politik'],['19','Reisen und Events'],
 ['17','Sport'],['15','Tiere'],['24','Unterhaltung'],['28','Wissenschaft und Technik']
];
function categoryPicker(categoryId){
 const custom=categoryId!==''&&!categories.some(([id])=>id===categoryId);
 return `<label for="youtube-category-choice">YouTube-Kategorie</label>
  <select id="youtube-category-choice" aria-controls="youtube-custom-category" aria-describedby="youtube-category-hint">
   <option value="">Bitte auswählen</option>
   ${categories.map(([id,label])=>`<option value="${id}" ${categoryId===id?'selected':''}>${label}</option>`).join('')}
   <option value="custom" ${custom?'selected':''}>Andere Kategorie per ID</option>
  </select>
  <div id="youtube-custom-category" ${custom?'':'hidden'}>
   <label for="youtube-category">Kategorie-ID</label>
   <input id="youtube-category" name="categoryId" value="${custom?escape(categoryId):''}" inputmode="numeric" pattern="[0-9]{1,5}" maxlength="5" aria-describedby="youtube-category-hint">
  </div>
  <p id="youtube-category-hint">Die Verfügbarkeit kann je nach Kanal und Region abweichen.</p>`;
}

function localFields(s,busy){
 const d=s.draft;
 return `<fieldset ${busy||!s.canIngest?'disabled':''}><legend>1. Video</legend><label for="youtube-file">Video auswählen</label><input id="youtube-file" type="file" accept="video/mp4,video/webm"><p>${s.fileSummary?`${escape(s.fileSummary.name)} · ${bytes(s.fileSummary.size)}`:'Noch keine lokale Datei gewählt.'}</p><button type="button" class="button subtle" data-yt="ingest" ${!s.fileSummary||s.media.length>=YT_MAX_FILES||s.uncertain?'disabled':''}>${actionIcon('lock')}Datei privat in der Site speichern</button><p>${s.mediaLoaded?`${s.media.length} von 20 gespeicherten Dateien.`:'Anzahl gespeicherter Dateien derzeit nicht bestätigt.'} Dieser Schritt überträgt die Datei noch nicht zu Google. Die Liste enthält nur bestätigte Dateien. Ein früherer unklarer Speichervorgang kann weiterhin offen sein, auch wenn seine Datei hier fehlt. Keine automatische Wiederholung; eine bereits bestätigte Datei bewusst auswählen.</p>${s.mediaReviewNotice?'<p class="youtube-warning">Dateiliste erneut gelesen. Das bestätigt nicht, dass die frühere unklare Speicherung fehlgeschlagen ist. Bitte vorhandene Dateien prüfen; dieselbe Datei nicht als Ersatz erneut senden.</p>':''}</fieldset><fieldset ${busy||!s.canExecute?'disabled':''}><legend>Gespeicherte Datei wählen</legend><label for="youtube-media">Eigene Datei</label><select id="youtube-media" name="mediaId"><option value="">Bitte auswählen</option>${s.media.map(m=>`<option value="${m.mediaId}" ${m.mediaId===d.mediaId?'selected':''}>${escape(m.filename)} (${bytes(m.byteSize)})</option>`).join('')}</select></fieldset>`;
}
function plannerFields(s,busy){
 const video=s.plannerVideo;
 const matches=s.media.filter(m=>sameVideo(m,video));
 const selected=matches.find(m=>m.mediaId===s.draft.mediaId);
 const stage=s.fileSummary;
 const choices=matches.map(m=>`<option value="${m.mediaId}" ${m===selected?'selected':''}>${escape(m.filename)}</option>`).join('');
 return `<fieldset class="youtube-planner-video" ${busy?'disabled':''}>
  <legend>1. Video</legend>
  <div class="youtube-planner-file">
    ${actionIcon('video')}
    <div><strong dir="auto">${escape(video.name)}</strong><small>${video.type==='video/mp4'?'MP4':'WebM'} · ${bytes(video.size)}</small></div>
    ${stage?`<button type="button" class="button primary" data-yt="ingest" ${!s.canIngest||s.media.length>=YT_MAX_FILES?'disabled':''}>${actionIcon('lock')}Privat speichern</button>`:''}
    ${selected?`<span class="youtube-saved">${actionIcon('circle-check')}Gespeichert</span>`:''}
  </div>
  ${stage?'<p>Erst nach privater Speicherung kann der Uploadplan erstellt werden.</p>':''}
  <label for="youtube-media" ${stage?'hidden':''}>Gespeicherte Datei</label>
  <select id="youtube-media" name="mediaId" ${stage?'hidden disabled':''}>
    ${selected&&matches.length===1?'':'<option value="">Bitte auswählen</option>'}${choices}
  </select>
  ${s.mediaReviewNotice?'<p class="youtube-warning">Speicherung unklar. Prüfe die vorhandenen Dateien, bevor du fortfährst.</p>':''}
 </fieldset>`;
}
export function renderYouTubeUpload(s){const d=s.draft,u=s.selected,busy=!!s.busy,can=s.canExecute&&!busy&&!s.uncertain&&!manual(u)&&(!u||u.operation.channelId===s.readiness?.expectedChannelId),blocked=busy?'disabled':'';const radio=(name,label)=>`<fieldset class="youtube-choice" ${blocked}><legend>${label}</legend><label><input type="radio" name="${name}" value="yes" ${d[name]==='yes'?'checked':''}> Ja</label><label><input type="radio" name="${name}" value="no" ${d[name]==='no'?'checked':''}> Nein</label></fieldset>`;
 const emptyHistory = !s.canExecute && !s.receiptId && !u && !s.uploads.length;
 const reload = `<button type="button" class="button subtle" data-yt="load" ${blocked}>${actionIcon('refresh')}Aktualisieren</button>`;
 return `<div class="youtube-dialog-head"><div><h2 id="youtube-upload-title">${actionIcon('youtube')}${s.canExecute&&!s.receiptId?'YouTube-Upload':'YouTube-Verlauf'}</h2>
 ${!s.receiptId&&!s.canExecute?'<small>Upload derzeit nicht verfügbar.</small>':''}</div><button type="button" class="button subtle" data-yt="close" aria-label="Schließen" title="Schließen">${actionIcon('x')}</button></div><div class="youtube-dialog-body"${emptyHistory?' data-empty-history':''}>${s.receiptId?'':s.canExecute?`<details class="youtube-help"><summary>${actionIcon('help')}Sichtbarkeit und Upload</summary><p class="youtube-private-note">Datei zuerst privat in dieser Site speichern, dann den exakten Uploadplan prüfen. Erst deine Bestätigung überträgt ihn zu Google. Öffentlich: für alle sichtbar. Nicht gelistet: jeder mit dem Link kann das Video ansehen und teilen. Privat: nur für dich und von dir freigegebene Personen. Kein Termin und keine Abonnenten-Benachrichtigung.</p><p>MP4 oder WebM · höchstens 8 MiB · maximal 20 eigene Dateien. Kein automatischer Token-Refresh, kein erneutes Verbinden und kein Hintergrundbetrieb. Beim Schließen werden lokale Folgeschritte gestoppt; bereits gesendete Anfragen können trotzdem ankommen.</p></details>`:''}<div class="youtube-feedback ${s.error?'has-error':''}" role="${s.error?'alert':'status'}" aria-live="polite">${escape(s.message)}${busy?` ${escape({loading:'Verlauf wird geladen …',savingMedia:'Datei wird in der Site gespeichert …',preparing:'Plan wird geprüft …',transferring:'Bestätigter Upload läuft …',reading:'Status wird gelesen …',probing:'Bestehende Sitzung wird geprüft …',inspecting:'Video wird geprüft …',cancelling:'Künftige Schritte werden gestoppt …'}[s.busy])}`:''}</div>${!s.receiptId&&s.canExecute&&(!s.planner||s.plannerVideo)?`<details class="youtube-compose" ${s.confirm?'':'open'}><summary>Video und Angaben</summary><div class="youtube-form-grid">${s.planner?plannerFields(s,busy):localFields(s,busy)}<fieldset class="youtube-metadata" ${busy||!s.canExecute?'disabled':''}><legend>2. Angaben</legend><label for="youtube-title">Titel</label><input id="youtube-title" name="title" value="${escape(d.title)}" maxlength="200" autocomplete="off" aria-describedby="youtube-title-hint" dir="auto"><p id="youtube-title-hint">Höchstens 100 Zeichen, keine spitzen Klammern.</p><label for="youtube-description">Beschreibung</label><textarea id="youtube-description" name="description" rows="4" dir="auto" aria-describedby="youtube-description-hint">\n${escape(d.description)}</textarea><p id="youtube-description-hint">Höchstens 5000 UTF-8-Bytes, keine spitzen Klammern.</p><details class="youtube-options"><summary>Tags</summary><label for="youtube-tags">Tags · eines pro Zeile</label><textarea id="youtube-tags" name="tagsText" rows="3">${escape(d.tagsText)}</textarea><p>Zusammen höchstens 500 Zeichen inklusive Trennzeichen und nötiger Anführungszeichen.</p></details>${categoryPicker(d.categoryId)}<label for="youtube-plan-visibility">Sichtbarkeit bei YouTube</label><select id="youtube-plan-visibility" name="privacyStatus"><option value="">Bitte auswählen</option>${['private','public','unlisted'].map(v=>`<option value="${v}" ${d.privacyStatus===v?'selected':''}>${{private:'Privat',public:'Öffentlich',unlisted:'Nicht gelistet'}[v]}</option>`).join('')}</select>${radio('madeForKids','Ist dieses Video speziell für Kinder?')}${radio('containsSyntheticMedia','Enthält das Video realistische veränderte oder synthetische Inhalte?')}<button type="button" class="button primary" data-yt="prepare" ${s.planner&&s.fileSummary||s.uncertain||!s.mediaLoaded||!s.historyLoaded?'disabled':''}>${actionIcon('eye')}Uploadplan prüfen</button></fieldset></div></details>`:!s.receiptId&&s.mediaReviewNotice?'<p class="youtube-warning">Dateiliste erneut gelesen. Das bestätigt nicht, dass die frühere unklare Speicherung fehlgeschlagen ist. Bitte vorhandene Dateien prüfen; dieselbe Datei nicht als Ersatz erneut senden.</p>':''}
 ${s.receiptId?(u&&warning(u)?`<p class="youtube-warning" role="alert">${escape(warning(u))}</p>`:''):emptyHistory?`<section class="youtube-history-empty" aria-label="Gespeicherte Vorgänge">
    ${busy?'':`<p>${s.historyLoaded?'Keine gespeicherten Vorgänge. ':''}Keine Veröffentlichung bestätigt.</p>`}
    ${reload}
 </section>`:`<section class="youtube-history" aria-labelledby="youtube-history-title"><div><h3 id="youtube-history-title">Gespeicherte Vorgänge</h3>${reload}</div>${s.uploads.filter(o=>warning(o)).map(o=>`<p class="youtube-warning" role="alert"><strong>${escape(o.operation.metadata.snippet.title)}:</strong> ${escape(warning(o))}</p>`).join('')}${s.uploads.length?`<ul>${s.uploads.map(o=>`<li><button type="button" class="button subtle" data-yt-select="${o.operationId}" ${blocked}>${escape(o.operation.metadata.snippet.title)}<span>${LABELS[o.state]}</span></button></li>`).join('')}</ul>`:`<p>${s.historyLoaded?'Keine gespeicherten Vorgänge vorhanden.':'Verlauf derzeit nicht bestätigt.'} Eine Veröffentlichungsbestätigung liegt damit nicht vor.</p>`}</section>`}
 ${u?`<section class="youtube-operation" aria-labelledby="youtube-operation-title"><h3 id="youtube-operation-title">${s.confirm?'3. Prüfen und bestätigen':LABELS[u.state]}</h3>${s.receiptId&&!['prepared','approved'].includes(u.state)?receiptSummary(u):`${planMarkup(u)}<p><strong>${LABELS[u.state]}</strong> · gespeicherter Fortschritt: ${u.uploadedBytes.toLocaleString('de-DE')} von ${u.totalBytes.toLocaleString('de-DE')} Bytes</p>`}${s.receiptId&&u.state==='upload_accepted'?'':`<progress value="${u.uploadedBytes}" max="${u.totalBytes}" aria-label="Gespeicherter Uploadfortschritt"></progress>`}${u.retryAt?`<p>Vom Server genannte früheste erneute Prüfung: ${escape(new Date(u.retryAt).toLocaleString('de-DE'))}. Es erfolgt kein automatischer Versuch.</p>`:''}${s.observation?`<p class="${s.observation.code?'youtube-warning':''}" role="${s.observation.code?'alert':'status'}">${escape(OUTCOMES[s.observation.code]||OBS[s.observation.state])}</p>`:''}<div class="youtube-operation-actions"><button type="button" class="button subtle" data-yt="read" ${blocked}>${actionIcon('file')}Nur gespeicherten Status prüfen</button>${s.receiptId&&!s.canExecute?'':`${u.state==='prepared'?s.confirm?`<label for="youtube-visibility">Sichtbarkeit bewusst wählen</label><select id="youtube-visibility" data-yt-consent="privacyStatus"><option value="">Bitte auswählen</option>${['private','public','unlisted'].map(v=>`<option value="${v}" ${s.uploadConsent?.privacyStatus===v?'selected':''}>${{private:'Privat',public:'Öffentlich',unlisted:'Nicht gelistet'}[v]}</option>`).join('')}</select><p>Bestätige dieselbe Sichtbarkeit wie im gespeicherten Plan. Für eine andere Auswahl ändere die Metadaten und prüfe einen neuen Plan.${u.operation.metadata.status.privacyStatus!=='private'&&!s.readiness?.capabilities.publishing?' Öffentliche und nicht gelistete Uploads sind serverseitig noch nicht freigeschaltet.':''}</p><label><input type="checkbox" data-yt-consent="communityGuidelines" ${s.uploadConsent?.communityGuidelines?'checked':''}> Ich bestätige, dass dieses Video die <a href="https://www.youtube.com/howyoutubeworks/policies/community-guidelines/" target="_blank" rel="noopener noreferrer">YouTube Community Guidelines</a> einhält.</label><button type="button" class="button primary" data-yt="start" ${can&&s.uploadConsent?.privacyStatus===u.operation.metadata.status.privacyStatus&&(u.operation.metadata.status.privacyStatus==='private'||s.readiness?.capabilities.publishing)&&s.uploadConsent?.communityGuidelines?'':'disabled'}>${actionIcon('send')}Jetzt ${{private:'privat hochladen',public:'öffentlich veröffentlichen',unlisted:'nicht gelistet hochladen'}[u.operation.metadata.status.privacyStatus]}</button>`:`<button type="button" class="button primary" data-yt="review" ${can?'':'disabled'}>${actionIcon('check')}Gespeicherten Plan zur Bestätigung prüfen</button>`:''}${u.nextAction==='upload_next_chunk'?`<button type="button" class="button primary" data-yt="chunk" ${can?'':'disabled'}>${actionIcon('video')}Bestätigten Upload weiter übertragen</button>`:''}${u.nextAction==='probe_same_session'?`<button type="button" class="button subtle" data-yt="probe" ${can?'':'disabled'}>${actionIcon('search')}Nur dieselbe Sitzung prüfen</button>`:''}${u.nextAction==='inspect_video'?`<button type="button" class="button subtle" data-yt="inspect" ${can?'':'disabled'}>${actionIcon('eye')}Videozustand prüfen</button>`:''}${!['cancelled','upload_accepted'].includes(u.state)?`<button type="button" class="button subtle" data-yt="askCancel" ${!busy&&!s.uncertain?'':'disabled'}>${actionIcon('x')}Weitere Schritte in Takt stoppen</button>`:''}`}</div>${u.nextAction==='manual_reconciliation_no_reupload'||u.state==='approved'?'<p class="youtube-warning">Ausgang manuell klären. Hier wird kein neuer Upload und keine neue Sitzung als Ersatz gestartet.</p>':''}${s.cancelConfirm&&(!s.receiptId||s.canExecute)?'<div class="youtube-confirm" role="group" aria-label="Stopp bestätigen"><p>Weitere Schritte in Takt stoppen? Bereits gesendete Anfragen können abgeschlossen werden. Ein vorhandenes Video wird nicht gelöscht.</p><button type="button" class="button subtle" data-yt="keep">Zurück</button><button type="button" class="button danger" data-yt="cancel">Weitere Takt-Schritte jetzt stoppen</button></div>':''}</section>`:''}</div>`;
}
export function createYouTubeUploadUI({documentTarget=globalThis.document,client,now}={}){
 const dialog=documentTarget.createElement('dialog');dialog.className='youtube-upload-dialog';dialog.setAttribute('aria-labelledby','youtube-upload-title');documentTarget.body.append(dialog);
 let returnFocus=null,focusAction=null,expiryTimer=null;
 const controller=createYouTubeUploadController({client,now,onChange:render});
 function updateLimits(){
  for(const name of ['title','description']){
   const input=dialog.querySelector('#youtube-'+name);
   if(!input)continue;
   const title=name==='title';
   const count=title?Array.from(input.value).length:new TextEncoder().encode(input.value).length;
   const limit=title?100:5000;
   const brackets=/[<>]/.test(input.value);
   input.setAttribute('aria-invalid',String(brackets||count>limit));
   dialog.querySelector('#youtube-'+name+'-hint').textContent=count+' / '+limit+
     (title?' Zeichen':' UTF-8-Bytes')+(brackets?' · Spitze Klammern entfernen':'');
  }
 }
 function render(state){
  if(!state.open)return;
  const focused=dialog.contains(documentTarget.activeElement)?documentTarget.activeElement:null;
  const consent=focused?.dataset?.ytConsent;
  if(focused?.dataset?.yt)focusAction=focused.dataset.yt;
  const helpOpen=dialog.querySelector('.youtube-help')?.open;
  const receiptOpen=dialog.querySelector('.youtube-receipt-details')?.open;
  dialog.innerHTML=renderYouTubeUpload(state);
  dialog.setAttribute('aria-busy',String(!!state.busy));
  if(receiptOpen&&dialog.querySelector('.youtube-receipt-details'))dialog.querySelector('.youtube-receipt-details').open=true;
  if(helpOpen&&dialog.querySelector('.youtube-help'))dialog.querySelector('.youtube-help').open=true;
  updateLimits();
  if(consent)dialog.querySelector(`[data-yt-consent="${consent}"]`)?.focus();
  if(!state.busy&&focusAction){
   const target=state.error?'.youtube-feedback':
    state.confirm&&['prepare','review'].includes(focusAction)?'#youtube-visibility':
    focusAction==='ingest'?'#youtube-title':`[data-yt="${focusAction}"]`;
   const e=dialog.querySelector(target);
   if(e&&!e.disabled){
    if(state.error)e.tabIndex=-1;
    e.focus();
   }
   focusAction=null;
  }
 }
 function stopExpiry(){clearTimeout(expiryTimer);expiryTimer=null;}
 function checkExpiry(){
  stopExpiry();
  const state=controller.snapshot;
  if(!state.open||(!state.planner&&!state.receiptId)||state.readiness?.stage!=='linked')return;
  const left=state.readiness.connection.expiresAtMs-(now?now():Date.now());
  if(left<=0){
   if(state.receiptId)render(state);
   else controller.setReadiness(null);
  }
  else expiryTimer=setTimeout(checkExpiry,Math.min(left,2147483647));
 }
 function close(){
  stopExpiry();focusAction=null;controller.hide();dialog.close();
  if(returnFocus?.isConnected&&!returnFocus.disabled&&!returnFocus.closest?.('[hidden]')){returnFocus.focus();return;}
  const action=returnFocus?.matches?.('[data-youtube-upload]')?'[data-youtube-upload]':'[data-youtube-history]';
  const replacement=documentTarget.querySelector(action);
  if(replacement&&!replacement.disabled&&!replacement.closest?.('[hidden]'))replacement.focus();
  else documentTarget.querySelector('[data-account-toggle="youtube"]')?.focus();
 }
 function capture(event){
  const e=event.target;
  if(e.dataset.ytConsent){
   controller.setUploadConsent({[e.dataset.ytConsent]:e.type==='checkbox'?e.checked:e.value});
   return;
  }
  if(e.id==='youtube-category-choice'){
   const custom=e.value==='custom';
   const field=dialog.querySelector('#youtube-category');
   dialog.querySelector('#youtube-custom-category').hidden=!custom;
   field.value='';
   controller.patch({categoryId:custom?'':e.value});
   if(custom&&event.type==='change')field.focus();
  }else if(e.name&&(e.type!=='radio'||e.checked)){
   controller.patch({[e.name]:e.value});
   if(e.name==='title'||e.name==='description')updateLimits();
  }else return;
  const summary=dialog.querySelector('.youtube-operation');
  if(summary)summary.hidden=true;
 }
 dialog.addEventListener('input',capture);dialog.addEventListener('change',e=>{capture(e);if(e.target.id==='youtube-file'&&e.target.files?.[0])controller.selectFile(e.target.files[0]);});
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 dialog.addEventListener('close',()=>{
  if(!dialog.open&&controller.snapshot.open){stopExpiry();controller.hide();}
 });
 dialog.addEventListener('click',e=>{const select=e.target.closest('[data-yt-select]');if(select){controller.select(select.dataset.ytSelect);return;}const action=e.target.closest('[data-yt]')?.dataset.yt;if(!action)return;if(action==='close'){close();return;}if(['start','chunk','probe','cancel'].includes(action))void controller.step(action);else if(typeof controller[action]==='function')void controller[action]();});
 return {
  show(){returnFocus=documentTarget.activeElement;controller.show();if(!dialog.open)dialog.showModal();},
  async showPlanner(input){
   if(dialog.open)return false;
   returnFocus=documentTarget.activeElement;
   focusAction=null;
   const result=controller.showPlanner(input);
   if(controller.snapshot.open){dialog.showModal();checkExpiry();}
   return result;
  },
  async showReceipt(id){
   if(dialog.open)return false;
   returnFocus=documentTarget.activeElement;
   focusAction=null;
   const result=controller.showReceipt(id);
   if(controller.snapshot.open){dialog.showModal();checkExpiry();}
   return await result&&dialog.open;
  },
  hide(){stopExpiry();controller.hide();if(dialog.open)dialog.close();},
  setReadiness:v=>controller.setReadiness(v),
  destroy(){stopExpiry();controller.destroy();dialog.remove();},
  get snapshot(){return controller.snapshot;}
 };
}
