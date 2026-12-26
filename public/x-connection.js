import {renderProviderSetup} from './provider-setup.js';
import {X_SETUP_DATA} from './x-setup.js';
import {actionIcon} from './takt-icons.js';
import {accountPlanButton,renderConnectionCard} from './connection-card.js';
const invalid=()=>new Error('X-Status konnte nicht sicher geprüft werden.');
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const connectionId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BLOCKERS={X_RUNTIME_AND_AUTHORIZATION_REQUIRED:'Sichere Servereinrichtung und Aktionsfreigabe fehlen.',X_COST_APPROVAL_REQUIRED:'API-Zugang und mögliches Kostenlimit müssen ausdrücklich freigegeben werden.',PUBLISHING_DISABLED:'Direktversand aus Takt deaktiviert.'};
export function normalizeXReadiness(v){
 const profile=v?.profileOnly===true;
 if(profile&&(typeof v.offlineAccess!=='boolean'||v.stage==='not_configured'))throw invalid();
 if(!exact(v,['schemaVersion','provider','stage','connected','canPublish','canStart','canRefresh','canDisconnect','connection','blockerCodes',...(profile?['profileOnly','offlineAccess']:[]),...(profile&&v.replyAccess===true?['replyAccess']:[])])||v.schemaVersion!==1||v.provider!=='x'||!['not_configured','not_connected','linked','expired','disconnected','outcome_unknown'].includes(v.stage)||v.canPublish!==false||['connected','canStart','canRefresh','canDisconnect'].some(k=>typeof v[k]!=='boolean'))throw invalid();
 if(!Array.isArray(v.blockerCodes)||new Set(v.blockerCodes).size!==v.blockerCodes.length||v.blockerCodes.some(k=>!Object.hasOwn(BLOCKERS,k))||!v.blockerCodes.includes('PUBLISHING_DISABLED'))throw invalid();
 const hasConnection=['linked','expired','disconnected','outcome_unknown'].includes(v.stage),c=v.connection;
 const named=profile&&hasConnection&&v.stage!=='disconnected'&&typeof c?.username==='string'&&/^[A-Za-z0-9_]{1,15}$/.test(c.username);
 if(hasConnection){if(!exact(c,['id','revision','expiresAtMs',...(named?['username']:[])])||!connectionId(c.id)||!integer(c.revision)||c.revision<1||(v.stage==='disconnected'?c.expiresAtMs!==null:!integer(c.expiresAtMs)))throw invalid();}else if(c!==null)throw invalid();
 const canReconnect=profile&&(v.stage==='disconnected'||(v.stage==='expired'&&!v.offlineAccess));
 if(profile&&v.canRefresh!==(v.offlineAccess&&['linked','expired'].includes(v.stage)))throw invalid();
 if(v.connected!==(v.stage==='linked')||v.canStart!==(v.stage==='not_connected'||canReconnect)||v.canDisconnect!==['linked','expired','outcome_unknown'].includes(v.stage)||v.canRefresh&&!['linked','expired'].includes(v.stage)||v.canStart&&v.blockerCodes.some(k=>k!=='PUBLISHING_DISABLED'))throw invalid();
 return structuredClone(v);
}
export function validateXAuthorization(v,{now=Date.now,siteOrigin=globalThis.location?.origin,profileOnly=false,offlineAccess=false,replyAccess=false}={}){
 if(!exact(v,['authorizationUrl','expiresAtMs'])||!integer(v.expiresAtMs)||v.expiresAtMs<=now()||v.expiresAtMs>now()+300000||typeof v.authorizationUrl!=='string'||v.authorizationUrl.length>8192||!v.authorizationUrl.startsWith('https://x.com/i/oauth2/authorize?')||/[\u0000-\u0020\u007f#]/.test(v.authorizationUrl))throw invalid();
 let url,origin;try{url=new URL(v.authorizationUrl);origin=new URL(siteOrigin);}catch{throw invalid();}
 if(origin.origin!==siteOrigin||origin.protocol!=='https:'||origin.port||origin.username||origin.password)throw invalid();
 const keys=['response_type','client_id','redirect_uri','scope','state','code_challenge','code_challenge_method'];
 if([...url.searchParams].length!==keys.length||keys.some(k=>url.searchParams.getAll(k).length!==1)||url.searchParams.get('response_type')!=='code'||url.searchParams.get('code_challenge_method')!=='S256'||url.searchParams.get('redirect_uri')!==siteOrigin+'/api/providers/x/oauth/callback'||!/^[A-Za-z0-9_-]{8,256}$/.test(url.searchParams.get('client_id')))throw invalid();
 for(const k of ['state','code_challenge'])if(!/^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get(k)))throw invalid();
 const scopes=url.searchParams.get('scope').split(' '),required=profileOnly?['tweet.read',...(replyAccess?['tweet.write']:[]),'users.read',...(offlineAccess?['offline.access']:[])]:['tweet.read','tweet.write','users.read'];
 if(profileOnly&&scopes.length!==required.length)throw invalid();
 if(new Set(scopes).size!==scopes.length||!required.every(s=>scopes.includes(s))||scopes.some(s=>![...required,'offline.access'].includes(s)))throw invalid();
 return {authorizationUrl:v.authorizationUrl,expiresAtMs:v.expiresAtMs};
}
const RETURN_MESSAGES={linked:'Rückkehr von X. Erst der neu geladene Serverstatus bestätigt die Verbindung.',cancelled:'Die X-Freigabe wurde abgebrochen. Es wurde keine neue Verbindung bestätigt.',failed:'Die Rückkehr von X konnte nicht geprüft werden.',unconfirmed:'Der Ausgang der X-Freigabe ist unklar. Nur der Serverstatus wird geprüft; kein automatischer neuer Versuch.'};
export function consumeXReturn(w){try{const u=new URL(w.location.href);if(u.pathname!=='/'||u.hash!=='#connections'||!u.searchParams.has('x'))return null;const values=u.searchParams.getAll('x'),outcome=values.length===1&&Object.hasOwn(RETURN_MESSAGES,values[0])?values[0]:null;u.searchParams.delete('x');w.history.replaceState(w.history.state,'',u.pathname+u.search+u.hash);return outcome;}catch{return null;}}
export function createXConnectionClient({fetcher=globalThis.fetch.bind(globalThis),timeoutMs=10000,now=()=>Date.now(),siteOrigin=globalThis.location?.origin}={}){
  async function request(path,{method='GET',body,signal,json=true}={}){
    const controller=new AbortController(),abort=()=>controller.abort();
    if(signal?.aborted)throw invalid();
    signal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,timeoutMs);
    try{
      const response=await fetcher(path,{method,credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Planner-Request':'1',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:controller.signal});
      if(controller.signal.aborted||!response.ok||response.redirected)throw invalid();
      if(!json){if(response.status!==204)throw invalid();return;}
      if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type')||''))throw invalid();
      const payload=await response.json();
      if(controller.signal.aborted)throw invalid();
      return payload;
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  }
  return {
    async load({signal}={}){return normalizeXReadiness(await request('/api/providers/x/oauth/readiness',{signal}));},
    async start({signal,profileOnly,offlineAccess,replyAccess}={}){return validateXAuthorization(await request('/api/providers/x/oauth/start',{method:'POST',body:{},signal}),{now,siteOrigin,profileOnly,offlineAccess,replyAccess});},
    async renew({connectionId:id,expectedRevision},{signal}={}){
      if(!connectionId(id)||!integer(expectedRevision)||expectedRevision<1)throw invalid();
      await request('/api/providers/x/refresh',{method:'POST',body:{connectionId:id,expectedRevision},signal});
    },
    async disconnect({connectionId:id,expectedRevision},{signal}={}){
      if(!connectionId(id)||!integer(expectedRevision))throw invalid();
      await request('/api/providers/x/disconnect',{method:'POST',body:{connectionId:id,expectedRevision},signal});
    }
  };
}
const initial=()=>({phase:'idle',readiness:null,operation:'idle',message:'',checkedAt:null});
export function createXConnectionController({siteOrigin=globalThis.location?.origin,now=Date.now,client=createXConnectionClient({siteOrigin,now}),onChange=()=>{},navigate=url=>globalThis.top.location.assign(url),returnOutcome=null,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let state=initial(),visible=false,disposed=false,generation=0,abort=null,timer=null,returnMessage=RETURN_MESSAGES[returnOutcome]||'';
 const emit=()=>{if(!disposed)onChange(structuredClone(state));};
 const cancel=()=>{generation++;abort?.abort();abort=null;clearTimer(timer);timer=null;};
 const begin=()=>{cancel();abort=new AbortController();return {generation,signal:abort.signal};};
 const current=r=>visible&&!disposed&&r.generation===generation&&!r.signal.aborted;
 const available=action=>state.phase==='ready'&&state.operation==='idle'&&state.readiness?.[{start:'canStart',renew:'canRefresh',disconnect:'canDisconnect'}[action]]===true;
 function checkExpiry(){
  if(!visible||disposed||state.readiness?.stage!=='linked'||state.readiness.connection.expiresAtMs>now())return false;
  clearTimer(timer);
  // Only re-read Takt's stored status. Never renew a grant on a timer.
  if(state.readiness.profileOnly&&state.operation==='idle'){
   state=initial();
   void load();
   return true;
  }
  state={...initial(),phase:'error',operation:['renewing','disconnecting'].includes(state.operation)?state.operation:'idle',message:'Der zuletzt bestätigte X-Zugriff ist abgelaufen. Bitte den Status aktualisieren.'};
  emit();return true;
 }
 function schedule(){clearTimer(timer);if(state.readiness?.stage!=='linked')return;if(checkExpiry())return;timer=setTimer(()=>{if(!checkExpiry())schedule();},Math.min(2147483647,Math.max(1,state.readiness.connection.expiresAtMs-now())));timer?.unref?.();}
 async function load(){if(!visible||disposed||state.phase==='loading'||['starting','navigating','renewing','disconnecting'].includes(state.operation))return;const r=begin(),message=state.message||returnMessage;returnMessage='';state={...initial(),phase:'loading',message};emit();try{const readiness=normalizeXReadiness(await client.load({signal:r.signal}));if(!current(r))return;if(readiness.connected&&readiness.connection.expiresAtMs<=now())throw invalid();state={...state,phase:'ready',readiness,checkedAt:now(),message:readiness.profileOnly&&readiness.connected&&message===RETURN_MESSAGES.linked?'':message};schedule();}catch{if(!current(r))return;state={...initial(),phase:'error',message:message||'X-Status nicht verfügbar. Aktionen bleiben gesperrt. Bitte Status aktualisieren.'};}emit();}
 function ask(action){
  if(!visible||disposed||checkExpiry()||!available(action))return;
  state={...state,operation:'confirm'+action,message:''};
  if(action==='start'&&state.readiness.profileOnly&&!state.readiness.replyAccess)return confirm('start');
  emit();
 }
 function cancelAction(){if(!visible||disposed||!state.operation.startsWith('confirm'))return;state={...state,operation:'idle'};checkExpiry();emit();}
 async function confirm(action){if(!visible||disposed||checkExpiry()||state.operation!=='confirm'+action||!availableWithConfirmation(action))return;const connection=state.readiness.connection,r=begin();state={...state,operation:{start:'starting',renew:'renewing',disconnect:'disconnecting'}[action],message:action==='start'?'Offizielle X-Freigabe wird vorbereitet …':'Anfrage wird einmal gesendet. Danach wird der Serverstatus geprüft.'};emit();
  if(action==='start'){try{
   const {profileOnly,offlineAccess,replyAccess}=state.readiness;
   const result=validateXAuthorization(await client.start({signal:r.signal,profileOnly,offlineAccess,replyAccess}),{now,siteOrigin,profileOnly,offlineAccess,replyAccess});if(!current(r))return;state={...state,operation:'navigating',message:'Weiterleitung zu X. Noch keine bestätigte Verbindung.'};emit();navigate(result.authorizationUrl);}catch{if(!current(r))return;state={...initial(),phase:'error',message:'Weiterleitung nicht bestätigt. Bitte Status prüfen; kein automatischer neuer Versuch.'};emit();}return;}
  let message='Anfrage verarbeitet. Maßgeblich ist der neu geladene Serverstatus.';try{await client[action]({connectionId:connection.id,expectedRevision:connection.revision},{signal:r.signal});}catch{message='Ausgang der Anfrage unklar. Nur der Status wird neu geprüft; die Aktion wird nicht wiederholt.';}
  if(!current(r))return;state={...initial(),message};await load();
 }
 function availableWithConfirmation(action){return state.phase==='ready'&&state.readiness?.[{start:'canStart',renew:'canRefresh',disconnect:'canDisconnect'}[action]]===true;}
 return {show(){if(disposed)return;visible=true;if(state.phase==='idle')void load();},hide(){visible=false;cancel();state=initial();},refresh:load,ask,cancelAction,confirm,checkExpiry,destroy(){disposed=true;visible=false;cancel();state=initial();},get snapshot(){return structuredClone(state);}};
}
const COPY={
 not_configured:'X-Editor · Ohne API',
 not_connected:'Bereit zur Kontofreigabe',
 linked:'Verbunden · Versand gesperrt',
 expired:'Zugriff abgelaufen',
 disconnected:'Zugriff im Planer entfernt',
 outcome_unknown:'Ausgang unklar'
};
export function renderXConnection({phase='idle',readiness=null,operation='idle',message=''}={},options={}){
 const known=phase==='ready'&&readiness,stage=known?readiness.stage:null;
 const profile=known&&readiness.profileOnly;
 const account=profile&&stage==='linked'&&readiness.connection?.username;
 const label=account?'@'+account+(readiness.replyAccess?' · Antworten':' · Nur Profil'):profile&&stage==='linked'?'Profil verbunden':operation==='renewing'?'Erneuerung läuft':phase==='loading'?'Wird geladen':COPY[stage]||'Status unbekannt';
 const idle=operation==='idle',busy=['starting','navigating','renewing','disconnecting'].includes(operation);
 const actionIcons={start:'link',renew:'refresh',disconnect:'logout'};
 const button=(action,text,style='subtle')=>`<button type="button" class="button ${style}" data-x-action="${action}" ${idle?'':'disabled'}>${actionIcon(actionIcons[action])}${text}</button>`;
 const action=operation.startsWith('confirm')?operation.slice(7):null;
 const confirmations={start:['X-Konto freigeben?','Bei X werden tweet.read, users.read und tweet.write angefragt. tweet.write erteilt Schreibzugriff bei X. Der Versand in Takt bleibt gesperrt. offline.access braucht eine eigene Freigabe. Auch API-Aufrufe können Kosten verursachen.','Weiter zur X-Freigabe'],renew:['X-Zugriff einmal erneuern?','Takt sendet eine einzige Erneuerungsanfrage. Fahre mit genehmigtem API-Zugang und Kostenlimit fort.','Jetzt einmal erneuern'],disconnect:['Zugriff aus Takt entfernen?','Bereits gesendete Anfragen können weiterlaufen. Die X-Freigabe wird nicht widerrufen und Beiträge bleiben erhalten.','Zugriff jetzt entfernen']};
 if(readiness?.replyAccess)confirmations.start[1]='Takt fragt tweet.write für öffentliche Antworten an. X kann Lesezugriffe und Antworten berechnen.';
 const c=confirmations[action];
 const renew=stage==='expired'&&readiness.canRefresh;
 let primary=renew?button('renew','Erneuern','primary'):
   known&&readiness.canStart?button('start',profile?'Mit X verbinden':'Konto verknüpfen','primary'):'';
 if(idle&&['not_configured','not_connected','disconnected','linked','expired'].includes(stage)){
   primary+=accountPlanButton('x',{compact:!!primary,manual:stage!=='linked'});
 }
 const controls=[];
 if(known&&readiness.canRefresh&&!renew)controls.push(button('renew','Zugriff einmal erneuern'));
 if(known&&readiness.canDisconnect)controls.push(button('disconnect','Zugriff im Planer entfernen'));
 const setupExpanded=options.setupExpanded||[];
 const showSteps=!stage||stage==='not_configured';
 const contents=`
   ${showSteps?'':`<p class="connection-description">${escape(X_SETUP_DATA.summary)}</p>`}
   ${known&&readiness.connection?.expiresAtMs?`<p class="connection-description">Bestätigtes Zugriffsende ${escape(new Date(readiness.connection.expiresAtMs).toLocaleString('de-DE'))}</p>`:''}
   ${controls.length?`<div class="account-actions x-actions">${controls.join('')}</div>`:''}
   ${renderProviderSetup(X_SETUP_DATA,{siteOrigin:options.siteOrigin,expandedDetails:setupExpanded,showSteps,diagnostics:known?readiness.blockerCodes.map(code=>BLOCKERS[code]):[]})}`;
 const notice=`${profile&&readiness.canStart?`<p class="connection-description">${readiness.replyAccess?'Antworten mit tweet.write':'Nur Lesezugriff'}${readiness.offlineAccess?' mit Erneuerung':''} · X kann die Kontoprüfung berechnen.</p>`:''}
   ${stage==='outcome_unknown'?'<p class="connection-description">Prüfe den Status vor weiteren Aktionen.</p>':''}
   ${c?`<div class="x-confirm" role="group" aria-labelledby="x-confirm-title"><h3 id="x-confirm-title">${c[0]}</h3><p>${c[1]}</p><div><button type="button" class="button subtle" data-x-cancel>Abbrechen</button><button type="button" class="button ${action==='disconnect'?'danger':'primary'}" data-x-confirm="${action}">${actionIcon(actionIcons[action])}${c[2]}</button></div></div>`:''}
   <div class="x-feedback ${phase==='error'?'has-error':''}" role="${phase==='error'?'alert':'status'}" aria-live="polite">${escape(message)}</div>`;
 const tone=stage==='linked'?'linked':stage==='outcome_unknown'?'error':stage?'setup':'unknown';
 return renderConnectionCard({id:'x',name:'X',icon:'x-brand',tone,label,busy:phase==='loading'||busy,className:'x-connection-card',primary,notice,options:contents,open:options.expanded,optionsLabel:controls.length?'Zugriff verwalten':primary?'Optionen':'Einrichtung'});
}
