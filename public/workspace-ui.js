import {createWorkspaceClient,workspaceReceiptMatches,closedDiscardMatches} from './workspace-client.js';
import {createWorkspaceController} from './workspace-controller.js';
import {restoredWorkspacePayload,workspaceHasOmissions} from './workspace-restore.js';
import {actionIcon} from './takt-icons.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=ms=>new Date(ms).toLocaleString('de-DE');
const stackIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z M3 12l9 5 9-5 M3 16l9 5 9-5"/></svg>';
const workspaceIcons={
 'ask-discard':'trash',back:'arrow-left',close:'x','copy-local':'copy','copy-server':'copy',
 'discard-confirm':'trash',open:'layers','read-remote':'eye',reconcile:'refresh','reconcile-discard':'refresh',
 refresh:'refresh','restore-copy':'copy','restore-source':'undo',resume:'play',save:'check',select:'eye'
};
const button=(action,label,extra='')=>`<button type="button" class="button ${action==='discard-confirm'?'danger':'subtle'}" data-workspace-action="${action}" ${extra}>${actionIcon(workspaceIcons[action])}${label}</button>`;
const repeatedStatus=new Set(['Änderungen noch nicht gesichert.','Arbeitsfassung wird separat gesichert …']);
export function renderWorkspaceStatus(s,{available,omitted=false}={}){
 const heading={saved:s.workspace?(omitted?'Nur Metadaten gesichert':'Arbeitsfassung gesichert'):'Arbeitsfassung',dirty:'Änderungen offen',saving:'Sicherung läuft',uncertain:'Ausgang unklar',checking:'Stand wird geprüft',conflict:'Speicherkonflikt',paused:'Sicherung pausiert',error:'Sicherung nicht bestätigt',invalid:'Eingabe noch nicht sicherbar',closed:'Arbeitsfassung geschlossen',closing:'Arbeitsfassung wird geschlossen',local_only:'Neuere Eingabe nicht gesichert'}[s.phase]||'Arbeitsfassung';
 const routine=s.activeEditor&&s.valid&&!s.localOnly&&!s.canReconcile&&
   (s.phase==='dirty'&&s.message==='Änderungen noch nicht gesichert.'||
    s.phase==='saving'&&s.message==='Arbeitsfassung wird separat gesichert …');
 const quiet=available&&!omitted&&(s.phase==='saved'||routine);
 const tools=button('copy-local','Eingabe kopieren')+button('open','Arbeitsfassungen');
 if(quiet){
   const announcement=routine?s.message:s.workspace?'Arbeitsfassung gesichert.':'';
   const save=s.phase==='dirty'?button('save','Jetzt sichern'):'';
   return `<div class="workspace-status-copy" data-workspace-severity="normal"><details class="workspace-status-details"><summary>${heading}</summary><div class="workspace-actions">${save}${tools}</div></details><span class="sr-only" role="status">${esc(announcement)}</span></div>`;
 }
 const title=available?heading:'Arbeitsfassung nicht verfügbar';
 const status=available?(repeatedStatus.has(s.message)||omitted&&s.phase==='saved'?'':s.message):'Die Eingabe bleibt im Editor.';
 const warning=omitted?'<p class="workspace-warning">Lokale Mediendateien fehlen in der Arbeitsfassung. Beitrag speichern oder Dateien behalten.<span class="sr-only"> Arbeitsfassungen können nur Text und Medienangaben sichern.</span></p>':'';
 const followUp=(s.canReconcile?button('reconcile','Sicherung prüfen'):'')+
   (s.phase==='conflict'?button('read-remote','Serverfassung ansehen'):'')+
   (available&&s.phase==='paused'&&s.activeEditor&&!s.pendingWrite?button('resume','Sicherung fortsetzen'):'')+
   (available&&s.phase==='dirty'?button('save','Jetzt sichern'):'');
 return `<div class="workspace-status-copy" data-workspace-severity="attention"><div role="status"><strong>${title}</strong>${status?`<p>${esc(status)}</p>`:''}${warning}</div></div><div class="workspace-actions">${followUp}${tools}</div>`;
}
export function createWorkspaceUI({statusContainer,dialog,openButton,capture,canRestore,refreshPlanner,applyRestore,onStatusChange=()=>{},client=createWorkspaceClient(),uuid=()=>crypto.randomUUID()}){
 let available=false,list=null,error='',busy=false,chosen=null,decision=null,pendingDiscard=null,focusReturn=null,epoch=0,abort=null,copyValue=null,lastStatus='',discardInFlight=false,discardAbort=null,disposed=false;
 const content=dialog.querySelector('[data-workspace-content]');openButton.disabled=false;
 const controller=createWorkspaceController({client,uuid,onChange:renderStatus});
 // A planner save normally pauses workspace writes. Let a write that is already
 // on the wire finish first, so that pausing cannot make its outcome uncertain.
 const waits=new Set();
 function waitForAutosave(){
   if(disposed||controller.snapshot.phase!=='saving')return Promise.resolve(false);
   return new Promise(resolve=>waits.add(resolve));
 }
 function finishWaits(ok){
   for(const resolve of waits)resolve(ok);
   waits.clear();
 }
 // Capture errors must invalidate protection instead of retaining a stale saved status.
 function captureSafely(){try{return capture();}catch{return null;}}
 function renderStatus(){
  if(disposed)return;
  const active=statusContainer.contains(document.activeElement)?document.activeElement:null;
  const focus=active?.dataset.workspaceAction;
  const s=controller.snapshot,html=renderWorkspaceStatus(s,{available,omitted:workspaceHasOmissions(s.payload)});
  if(s.phase!=='saving')finishWaits(s.open&&s.activeEditor&&!s.pendingWrite&&['saved','dirty'].includes(s.phase));
  if(html!==lastStatus){
   const previous=statusContainer.querySelector('.workspace-status-details');
   const expanded=previous?.open||Boolean(focus);
   const summaryFocused=previous?.querySelector?.('summary')===active;
   statusContainer.innerHTML=html;lastStatus=html;
   const details=statusContainer.querySelector('.workspace-status-details');
   if(details)details.open=expanded;
   if(focus)(statusContainer.querySelector(`[data-workspace-action="${focus}"]`)||details?.querySelector('summary')||statusContainer.querySelector('[data-workspace-action="open"]'))?.focus();
   else if(summaryFocused)details?.querySelector('summary')?.focus();
  }
  openButton.textContent=s.pendingWrite||s.phase==='closed'?'Arbeitsfassungen · Hinweis':'Arbeitsfassungen';
  const notice=document.querySelector('#workspace-global-notice');
  if(notice){notice.hidden=s.open||!['closed','uncertain'].includes(s.phase);notice.textContent=s.message;}
  if(dialog.open)renderDialog();
  onStatusChange();
 }
 function renderDialog(){
  if(disposed)return;
  const focused=dialog.contains(document.activeElement)?{action:document.activeElement?.dataset.workspaceAction,id:document.activeElement?.dataset.workspaceId}:null;
  const s=controller.snapshot;content.setAttribute('aria-busy',String(busy));
  const pending=(s.pendingWrite||s.phase==='closed')?`<div class="workspace-warning"><p>${esc(s.message)}</p>${s.pendingWrite?button('reconcile','Unklare Sicherung prüfen',s.canReconcile?'':'disabled'):''}</div>`:'';
  let body='';
  if(copyValue!==null){body=`${workspaceHasOmissions(copyValue)?'<p class="workspace-warning">Ohne lokale Dateien: nur Text und Medienangaben. Keine vollständige Wiederaufnahme möglich.</p>':''}<label for="workspace-copy-text">Kopierbare Arbeitsfassung</label><textarea id="workspace-copy-text" class="workspace-copy" readonly>${esc(JSON.stringify(copyValue,null,2))}</textarea>${button('back','Zur Übersicht')}`;}else if(chosen){const p=chosen.payload;body=`<section class="workspace-review"><h3>Arbeitsfassung wiederaufnehmen</h3><p>${esc(p.title||p.text.slice(0,90)||'Unfertiger Beitrag')}</p><p>Gesichert ${esc(date(chosen.updatedAtMs))}. Wiederaufnahme bis ${esc(date(chosen.expiresAtMs))}.</p>${decision?.requiresCopy?'<p class="workspace-warning">Nur als neuer Beitrag verfügbar. Das Original wird nicht überschrieben.</p>':''}${workspaceHasOmissions(p)?'<p class="workspace-warning">Lokale Mediendateien fehlen. Wiederaufnahme gesperrt; Text und Medienangaben sind kopierbar.</p>':''}${chosen.mediaMetadataConflict?`<div class="workspace-warning"><p>Gespeicherte Mediendaten haben sich geändert. Prüfe Alternativtext, Dateiname und Typ an jeder Position.</p><ol>${(p.schemaVersion>=2?p.mediaItems:[p.media]).map((m,i)=>{const r=p.schemaVersion>=2?chosen.resolvedMediaItems[i]:chosen.resolvedMedia;return `<li>Arbeitsfassung: ${esc(m.alt)} · ${esc(m.name||'')} · ${esc(m.type||'')}<br>Aktuell: ${esc(r?.alt)} · ${esc(r?.name)} · ${esc(r?.type)}</li>`;}).join('')}</ol><label><input id="workspace-canonical-alt" type="checkbox"> Aktuelle Mediendaten übernehmen</label></div>`:''}${decision&&!decision.supported?`<p class="workspace-warning">${decision.reasons.map(esc).join(' ')} Die Arbeitsfassung bleibt unverändert. Kopiere ihre Rohdaten zur Sicherung.</p>`:''}<div class="workspace-actions">${decision?.supported?`${decision.sameSource?button('restore-source','Im ursprünglichen Beitrag öffnen'):''}${button('restore-copy','Als neuen Beitrag öffnen')}`:''}${button('copy-server','Daten kopieren')}${button('back','Zur Übersicht')}</div></section>`;
  }else if(list){body=`<div class="workspace-overview"><div class="workspace-capacity" aria-label="Genutzte Arbeitsfassungen"><span><strong>${esc(list.capacity.active)} / 20</strong> aktive</span><span><strong>${esc(list.capacity.total)} / 100</strong> insgesamt</span></div>${button('refresh','Aktualisieren')}</div>${list.capacity.totalRemaining===0?'<p class="workspace-warning">Die Gesamtgrenze ist erreicht. Verwerfen gibt keinen neuen Gesamtplatz frei. Vorhandene aktive Fassungen bleiben bearbeitbar.</p>':''}<div class="workspace-list">${list.workspaces.map(w=>`<article class="workspace-item"><h3>${esc(w.title||w.preview||'Unfertiger Beitrag')}</h3><p>${esc(w.preview)}</p><small>Gesichert ${esc(date(w.updatedAtMs))}<br>Wiederaufnahme bis ${esc(date(w.expiresAtMs))}</small>${w.mediaMetadataConflict?'<p class="workspace-warning">Mediendaten müssen beim Öffnen geprüft werden.</p>':''}<div class="workspace-actions">${button('select','Wiederaufnehmen',`data-workspace-id="${esc(w.workspaceId)}"`)}${button('ask-discard','Verwerfen …',`data-workspace-id="${esc(w.workspaceId)}"`)}</div></article>`).join('')||`<section class="workspace-empty"><span class="workspace-empty-icon">${stackIcon}</span><h3>Noch keine aktive Arbeitsfassung</h3></section>`}</div>`;}else body='<p>Noch kein bestätigter Stand verfügbar.</p>';
  content.innerHTML=`${error?`<p class="workspace-warning" role="alert">${esc(error)}</p>`:''}${pending}${pendingDiscard?`<div class="workspace-warning"><p>Das Verwerfen dieser Arbeitsfassung ist noch unklar. Es wird nichts erneut gesendet.</p>${button('reconcile-discard','Genau diese Arbeitsfassung prüfen',discardInFlight?'disabled':'')}</div>`:''}${body}<small class="workspace-policy">Wiederaufnahme: 30 Tage</small><footer class="workspace-dialog-footer">${!list||chosen||copyValue!==null?button('refresh','Aktualisieren'):''}${button('close','Schließen')}</footer>`;
  if(busy)content.querySelectorAll('button,input').forEach(x=>x.disabled=true);if(dialog.open&&focused?.action){const candidates=[...content.querySelectorAll('[data-workspace-action]')];const next=candidates.find(x=>x.dataset.workspaceAction===focused.action&&x.dataset.workspaceId===focused.id&&!x.disabled);(next||dialog.querySelector('#workspace-title')).focus();}
 }
 async function readList(){if(disposed||busy||pendingDiscard)return;busy=true;error='';const n=++epoch;abort=new AbortController();renderDialog();try{const result=await client.list({signal:abort.signal});if(disposed||n!==epoch)return;list=result;available=true;}catch{if(disposed||n!==epoch)return;available=false;controller.pause();error='Arbeitsfassungen konnten nicht geladen werden. Deine Eingabe wird nicht ersatzweise im Browser gespeichert.';}finally{if(!disposed&&n===epoch){busy=false;abort=null;renderStatus();renderDialog();}}}
 function open(options={}){if(disposed)return;focusReturn=document.activeElement;if(!dialog.open)dialog.showModal();chosen=null;decision=null;copyValue=null;renderDialog();if(options.refresh!==false)void readList();}
 function close(){if(disposed)return;epoch++;abort?.abort();abort=null;busy=false;dialog.close();focusReturn?.isConnected&&focusReturn.focus();}
 async function select(id){if(disposed||busy||pendingDiscard)return;if(!canRestore()){error='Schließe zuerst den aktuellen Editor. Seine Eingabe wird nicht ersetzt.';renderDialog();return;}busy=true;error='';const n=++epoch;abort=new AbortController();renderDialog();try{const w=await client.read(id,{signal:abort.signal});if(disposed||n!==epoch)return;const d=await refreshPlanner(w);if(disposed||n!==epoch)return;chosen=w;decision=d;}catch{if(!disposed&&n===epoch)error='Arbeitsfassung oder aktuelle Planung konnten nicht sicher geladen werden. Es wurde kein Editor ersetzt.';}finally{if(!disposed&&n===epoch){busy=false;abort=null;renderDialog();}}}
 async function restore(asCopy){
  if(disposed||busy||!chosen||!canRestore()||pendingDiscard||controller.snapshot.pendingWrite)return;
  const reviewed=chosen,useCanonicalAlt=!!dialog.querySelector('#workspace-canonical-alt')?.checked;
  if(reviewed.mediaMetadataConflict&&!useCanonicalAlt){error='Bestätige zuerst bewusst die aktuellen Mediendaten oder belasse die Arbeitsfassung unverändert.';renderDialog();return;}
  busy=true;error='';const n=++epoch;abort=new AbortController();renderDialog();
  try{
   // Re-read both stores. A review only authorizes precisely the data displayed.
   const w=await client.read(reviewed.workspaceId,{signal:abort.signal});if(disposed||n!==epoch)return;
   const d=await refreshPlanner(w);if(disposed||n!==epoch)return;
   if(JSON.stringify(w)!==JSON.stringify(reviewed)){chosen=w;decision=d;throw Error('Arbeitsfassung oder Mediendaten haben sich inzwischen geändert. Bitte den aktuellen Stand erneut prüfen.');}
   if(!d.supported)throw Error('Diese Eingabe kann nicht verlustfrei in den Editor übernommen werden.');
   if(!asCopy&&!d.sameSource){decision=d;throw Error('Die Planung hat sich inzwischen geändert. Wähle bewusst einen neuen Beitrag.');}
   const p=restoredWorkspacePayload(w,{useCanonicalAlt});if(!canRestore())throw Error('Ein anderer Editor ist inzwischen geöffnet.');
   applyRestore(w,p,{asCopy});if(disposed)return;
   close();controller.open({sourcePostId:w.sourcePostId,basePlannerRevision:w.basePlannerRevision,payload:w.payload},w);controller.changed(p);
  }catch(e){if(!disposed&&n===epoch){error=e.message||'Wiederaufnahme nicht möglich.';renderDialog();}}
  finally{if(!disposed&&n===epoch){busy=false;abort=null;renderDialog();}}
 }

 async function discard(id){if(disposed||busy||pendingDiscard||controller.snapshot.pendingWrite)return;const w=list?.workspaces.find(w=>w.workspaceId===id);if(!w)return;busy=true;error='';const mutation={workspaceId:id,expectedRevision:w.revision,writeId:uuid()};pendingDiscard=mutation;discardInFlight=true;discardAbort=new AbortController();renderDialog();try{const receipt=await client.discard(mutation,{signal:discardAbort.signal});if(disposed)return;if(!workspaceReceiptMatches(receipt,mutation,'discard'))throw Error();pendingDiscard=null;error='Arbeitsfassung verworfen. Die Daten sind nicht gelöscht.';}catch(e){if(disposed)return;if([400,404,409,410,413].includes(e.status)){pendingDiscard=null;error='Nicht verworfen: Der Stand wurde geändert, geschlossen oder nicht angenommen. Aktualisiere die Übersicht.';}else error='Der Ausgang ist unklar. Nur diese Arbeitsfassung prüfen; nicht erneut verwerfen.';}finally{if(!disposed){discardAbort=null;discardInFlight=false;busy=false;renderDialog();if(!pendingDiscard)void readList();}}}
 async function reconcileDiscard(){if(disposed||busy||discardInFlight||!pendingDiscard)return;const expected=structuredClone(pendingDiscard),n=++epoch;busy=true;abort=new AbortController();renderDialog();try{await client.read(expected.workspaceId,{signal:abort.signal});if(disposed||n!==epoch)return;error='Der gelesene Stand bestätigt das Verwerfen nicht. Es wird nichts erneut gesendet.';}catch(e){if(disposed||n!==epoch)return;if(closedDiscardMatches(e.closed,expected)){pendingDiscard=null;error='Das Verwerfen dieser Arbeitsfassung wurde bestätigt.';}else error='Das Verwerfen bleibt unklar. Es wird nichts erneut gesendet.';}finally{if(!disposed&&n===epoch){busy=false;abort=null;renderDialog();}}}

 function copyText(value){if(disposed)return;copyValue=value;renderDialog();const area=dialog.querySelector('#workspace-copy-text');area.focus();area.select();}
 async function action(event){if(disposed)return;const target=event.target.closest('[data-workspace-action]');if(!target||target.disabled)return;event.preventDefault();switch(target.dataset.workspaceAction){case'open':open();break;case'close':close();break;case'refresh':copyValue=null;chosen=null;decision=null;await readList();break;case'select':await select(target.dataset.workspaceId);break;case'back':copyValue=null;chosen=null;decision=null;error='';renderDialog();break;case'restore-source':await restore(false);break;case'restore-copy':await restore(true);break;case'copy-server':if(chosen)copyText(chosen.payload);break;case'copy-local':{const p=captureSafely();if(disposed)return;if(p===null){controller.changed(null);open({refresh:false});error='Die aktuelle Eingabe konnte nicht verlustfrei kopiert werden. Sie bleibt im Editor und ist nicht als Arbeitsfassung gesichert. Kopiere Text und Bildbeschreibungen einzeln und behalte deine Dateien.';renderDialog();break;}open({refresh:false});copyText(p);break;}case'save':if(available)await controller.save();break;case'resume':if(available)controller.resume();break;case'reconcile':await controller.reconcile();if(disposed)return;if(statusContainer.contains(target)||!document.activeElement||document.activeElement.tagName==='BODY')statusContainer.querySelector('[data-workspace-action="reconcile"]')?.focus();break;case'read-remote':await controller.readRemote();if(disposed)return;if(controller.snapshot.remote){open({refresh:false});chosen=controller.snapshot.remote;decision=null;error='Deine lokale Eingabe bleibt im Editor. Kopiere sie, bevor du ihn schließt. Danach kannst du die Serverfassung über die Übersicht wiederaufnehmen.';renderDialog();}break;case'ask-discard':{error='';const id=target.dataset.workspaceId;content.innerHTML=`<h3>Arbeitsfassung verwerfen?</h3><p>Danach nicht mehr wiederaufnehmbar. Daten und belegter Gesamtplatz bleiben erhalten.</p><div class="workspace-actions">${button('discard-confirm','Arbeitsfassung verwerfen',`data-workspace-id="${esc(id)}"`)}${button('refresh','Behalten')}</div>`;content.querySelector('[data-workspace-action="refresh"]')?.focus();break;}case'discard-confirm':await discard(target.dataset.workspaceId);break;case'reconcile-discard':await reconcileDiscard();break;}}
 const onCancel=e=>{if(disposed)return;e.preventDefault();close();};
 statusContainer.addEventListener('click',action);dialog.addEventListener('click',action);openButton.addEventListener('click',open);dialog.addEventListener('cancel',onCancel);
 const visibility=()=>{if(!disposed&&document.hidden)controller.pause();};document.addEventListener('visibilitychange',visibility);
 // Matching checkpoints with omitted bytes never authorize closing the editor.
 return {controller,waitForAutosave,init:readList,open,captureChanged(){if(disposed)return;const p=captureSafely();if(!disposed)controller.changed(p);},editorOpened(origin,workspace){if(disposed)return;epoch++;abort?.abort();abort=null;busy=false;const p=captureSafely();if(disposed)return;controller.open({...origin,payload:p},workspace);if(!disposed&&!available)controller.pause();},editorClosed(){if(!disposed){epoch++;abort?.abort();abort=null;busy=false;controller.close();}},beforePostSave(){if(!disposed)controller.pause();},retainNewerInput(){if(disposed)return;const p=captureSafely();if(!disposed)controller.retainUnsavedInput(p);},afterPostSave:()=>disposed?Promise.resolve(false):controller.completed(),get hasUnsavedLocalInput(){if(disposed)return false;const s=controller.snapshot;return s.open&&!!(s.localOnly||s.dirty||s.pendingWrite||workspaceHasOmissions(s.payload));},get canCloseSafely(){return !disposed&&available&&controller.canCloseSafely;},destroy(){if(disposed)return;disposed=true;finishWaits(false);epoch++;abort?.abort();discardAbort?.abort();abort=null;discardAbort=null;controller.destroy();statusContainer.removeEventListener('click',action);dialog.removeEventListener('click',action);openButton.removeEventListener('click',open);dialog.removeEventListener('cancel',onCancel);document.removeEventListener('visibilitychange',visibility);if(dialog.open)dialog.close();}};
}
