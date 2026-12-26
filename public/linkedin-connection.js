import {renderProviderSetup} from './provider-setup.js';
import {LINKEDIN_SETUP_DATA} from './linkedin-setup.js';
import {actionIcon} from './takt-icons.js';
import {accountPlanButton,renderConnectionCard} from './connection-card.js';
/** Personal LinkedIn connection controls. Publication review happens on a separate page. */
const SCOPES=Object.freeze(['openid','profile','w_member_social']);
const STAGES=new Set(['not_configured','ready','linked','expired','disconnected','error']);
export const LINKEDIN_BLOCKERS=Object.freeze({
  PRIVATE_APP_REQUIRED:'Client ID und Secret fehlen.',
  OAUTH_NOT_CONFIGURED:'Die LinkedIn-Anmeldung ist serverseitig noch nicht eingerichtet.',
  SITE_CALLBACK_IDENTITY_UNVERIFIED:'Die sichere Rückkehr aus der LinkedIn-Anmeldung ist noch nicht bestätigt.',
  REGISTERED_APP_CONFIGURATION_REQUIRED:'Die registrierte LinkedIn-App muss zuerst serverseitig eingerichtet werden.',
  AUTHORIZATION_RESPONSE_PROTECTION_UNVERIFIED:'Der Schutz der Anmeldeantwort ist noch nicht bestätigt.',
  SECURE_TOKEN_LIFECYCLE_UNAVAILABLE:'Die sichere serverseitige Verwaltung des Zugriffs ist noch nicht verfügbar.',
  ACCOUNT_TARGET_UNCONFIRMED:'Das persönliche LinkedIn-Konto ist als Verbindungsziel noch nicht bestätigt.',
  PUBLISHING_DISABLED:'Versand aus diesem Planer bleibt gesperrt.',
  TOKEN_STORE_UNAVAILABLE:'Der serverseitige Zugriffsspeicher ist nicht verfügbar.',
  CONNECTION_EXPIRED:'Der gespeicherte LinkedIn-Zugriff ist abgelaufen.',
  CONNECTION_REMOVED:'Der gespeicherte Zugriff wurde aus diesem Planer entfernt.',
  RECONNECT_UNAVAILABLE:'Erneutes Verbinden ist in dieser Version noch nicht verfügbar.',
  STATUS_UNAVAILABLE:'Der aktuelle LinkedIn-Status kann nicht zuverlässig bestätigt werden.'
});
const invalid=()=>new Error('LinkedIn-Daten konnten nicht sicher geprüft werden.');
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function exactKeys(value,keys){return record(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
function exactScopes(value){return Array.isArray(value)&&value.length===SCOPES.length&&new Set(value).size===SCOPES.length&&value.every(scope=>SCOPES.includes(scope));}
const connectionId=value=>typeof value==='string'&&value.length>=1&&value.length<=200&&/^[A-Za-z0-9_-]+$/.test(value);
export function normalizeLinkedInReadiness(value){
  if(!exactKeys(value,['schemaVersion','provider','stage','capabilities','targetConfirmed','requiredScopes','blockerCodes','authorizationUrl','connection','canDisconnect'])||value.schemaVersion!==1||value.provider!=='linkedin'||!STAGES.has(value.stage)||typeof value.targetConfirmed!=='boolean'||!exactScopes(value.requiredScopes)||value.authorizationUrl!==null||typeof value.canDisconnect!=='boolean')throw invalid();
  const c=value.capabilities;
  if(!exactKeys(c,['initiation','callback','tokenExchange','accountVerification','publishing'])||Object.values(c).some(flag=>typeof flag!=='boolean'))throw invalid();
  if(!Array.isArray(value.blockerCodes)||value.blockerCodes.length>Object.keys(LINKEDIN_BLOCKERS).length||new Set(value.blockerCodes).size!==value.blockerCodes.length||value.blockerCodes.some(code=>typeof code!=='string'||!Object.hasOwn(LINKEDIN_BLOCKERS,code)))throw invalid();
  let connection=null;
  if(value.connection!==null){
    const item=value.connection;
    if(!exactKeys(item,['id','revision','status','expiresAtMs'])||!connectionId(item.id)||!integer(item.revision)||!['linked','expired','disconnected'].includes(item.status)||(item.expiresAtMs!==null&&!integer(item.expiresAtMs)))throw invalid();
    if((item.status==='disconnected')!==(item.expiresAtMs===null))throw invalid();
    connection={id:item.id,revision:item.revision,status:item.status,expiresAtMs:item.expiresAtMs};
  }
  if(['ready','not_configured'].includes(value.stage)&&connection!==null)throw invalid();
  if(['linked','expired','disconnected'].includes(value.stage)&&connection?.status!==value.stage)throw invalid();
  if(value.canDisconnect&&(!['linked','expired'].includes(value.stage)||!connection))throw invalid();
  if(value.stage==='ready'&&(!value.targetConfirmed||['initiation','callback','tokenExchange','accountVerification'].some(key=>!c[key])||value.blockerCodes.some(code=>code!=='PUBLISHING_DISABLED')))throw invalid();
  if(value.stage==='linked'&&!value.targetConfirmed)throw invalid();
  if(c.publishing&&(value.stage!=='linked'||c.initiation||!c.callback||!c.tokenExchange||!c.accountVerification||
      !value.canDisconnect||value.blockerCodes.length||!connection.revision||!connection.expiresAtMs))throw invalid();
  return {schemaVersion:1,provider:'linkedin',stage:value.stage,capabilities:{...c},targetConfirmed:value.targetConfirmed,requiredScopes:[...SCOPES],blockerCodes:[...value.blockerCodes],authorizationUrl:null,connection,canDisconnect:value.canDisconnect};
}

/** Validate a server-supplied authorization URL. Never synthesize an OAuth URL. */
export function validateLinkedInAuthorization(value,{pages=false,now=()=>Date.now(),siteOrigin=globalThis.location?.origin}={}){
  if(!exactKeys(value,['authorizationUrl','expiresAtMs'])||typeof value.authorizationUrl!=='string'||value.authorizationUrl.length>8192||!integer(value.expiresAtMs)||value.expiresAtMs<=now())throw invalid();
  const raw=value.authorizationUrl;
  // Match the raw authority too: URL.port normalizes an explicit :443 away.
  if(!raw.startsWith('https://www.linkedin.com/oauth/v2/authorization?')||raw.includes('#')||/[\u0000-\u0020\u007f]/.test(raw))throw invalid();
  let url;try{url=new URL(raw);}catch{throw invalid();}
  if(url.protocol!=='https:'||url.hostname!=='www.linkedin.com'||url.port||url.username||url.password||url.hash||url.pathname!=='/oauth/v2/authorization')throw invalid();
  const allowed=['response_type','client_id','redirect_uri','scope','state',...(pages?[]:['nonce'])];
  const entries=[...url.searchParams.entries()];
  if(entries.length!==allowed.length||allowed.some(key=>url.searchParams.getAll(key).length!==1)||entries.some(([key])=>!allowed.includes(key))||url.searchParams.get('response_type')!=='code')throw invalid();
  if(!/^[A-Za-z0-9_-]{3,128}$/.test(url.searchParams.get('client_id')))throw invalid();
  for(const key of pages?['state']:['state','nonce'])if(!/^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get(key)))throw invalid();
  const scope=url.searchParams.get('scope');
  if(pages?scope!=='r_organization_social_feed rw_organization_admin w_organization_social w_organization_social_feed':!exactScopes(scope.split(' ')))throw invalid();
  // Trust only the page's own canonical origin, never response data or query text.
  let origin;try{origin=new URL(siteOrigin);}catch{throw invalid();}
  if(typeof siteOrigin!=='string'||origin.protocol!=='https:'||origin.username||origin.password||origin.port||origin.search||origin.hash||siteOrigin!==origin.origin)throw invalid();
  if(url.searchParams.get('redirect_uri')!==siteOrigin+'/api/providers/linkedin/oauth/callback')throw invalid();
  return {authorizationUrl:raw,expiresAtMs:value.expiresAtMs};
}

export function createLinkedInConnectionClient({fetcher=globalThis.fetch.bind(globalThis),timeoutMs=10000,now=()=>Date.now(),siteOrigin=globalThis.location?.origin}={}){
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
    async load({signal}={}){return normalizeLinkedInReadiness(await request('/api/providers/linkedin/oauth/readiness',{signal}));},
    async start({signal,connection}={}){
      const body={accountType:'personal'};
      if(connection){
        if(!connectionId(connection.id)||!integer(connection.revision)||connection.revision<1)throw invalid();
        body.connectionId=connection.id;
        body.expectedRevision=connection.revision;
      }
      return validateLinkedInAuthorization(await request('/api/providers/linkedin/oauth/start',{method:'POST',body,signal}),{now,siteOrigin});
    },
    async disconnect({connectionId:id,expectedRevision},{signal}={}){
      if(!connectionId(id)||!integer(expectedRevision))throw invalid();
      await request('/api/providers/linkedin/disconnect',{method:'POST',body:{connectionId:id,expectedRevision},signal,json:false});
    }
  };
}

const STATUS=Object.freeze({
  not_configured:{label:'Einrichtung erforderlich',className:'setup',description:'Die LinkedIn-Verknüpfung ist noch nicht freigeschaltet.'},
  ready:{label:'Bereit zur Kontofreigabe',className:'approval',description:'Dein persönliches LinkedIn-Konto kann über die offizielle LinkedIn-Freigabe verknüpft werden.'},
  linked:{label:'Verbunden · Versand gesperrt',className:'linked',description:'Der Server bestätigt eine Verknüpfung mit einem persönlichen LinkedIn-Konto. Es wird nichts versendet.'},
  expired:{label:'Zugriff abgelaufen',className:'setup',description:'Melde dich erneut bei LinkedIn an.'},
  disconnected:{label:'Zugriff im Planer entfernt',className:'neutral',description:'Der gespeicherte Zugriff wurde aus diesem Planer entfernt. Ein Widerruf bei LinkedIn ist damit nicht bestätigt.'},
  error:{label:'Status unbekannt',className:'unknown',description:'Der aktuelle LinkedIn-Status kann nicht zuverlässig bestätigt werden. Alle Aktionen bleiben gesperrt.'}
});
export function linkedInStatusCopy({phase='idle',readiness=null}={}){
  if(phase==='loading')return {label:'Wird geladen',className:'unknown',description:'Der aktuelle LinkedIn-Status wird abgerufen.'};
  if(phase!=='ready'||!readiness)return STATUS.error;
  if(readiness.stage==='linked'&&readiness.capabilities?.publishing===true){
    return {label:'Verbunden · Persönliches Profil',className:'linked',description:'Du kannst öffentliche Textbeiträge nach Vorschau und Bestätigung senden.'};
  }
  return STATUS[readiness.stage]||STATUS.error;
}
function offersLogin(readiness){
  if(readiness?.stage==='ready')return true;
  if(!['expired','disconnected'].includes(readiness?.stage)||!readiness.targetConfirmed||!readiness.connection?.revision)return false;
  const reason=readiness.stage==='expired'?'CONNECTION_EXPIRED':'CONNECTION_REMOVED';
  return ['initiation','callback','tokenExchange','accountVerification'].every(key=>readiness.capabilities[key])&&
    readiness.blockerCodes.every(code=>code===reason||code==='PUBLISHING_DISABLED');
}
export {offersLogin as offersLinkedInLogin};
const canStart=s=>s.phase==='ready'&&offersLogin(s.readiness)&&s.operation==='idle';
const canDisconnect=s=>s.phase==='ready'&&s.readiness?.canDisconnect===true&&['linked','expired'].includes(s.readiness.stage)&&s.operation==='idle';
const initial=()=>({phase:'idle',readiness:null,operation:'idle',message:'',checkedAt:null});

/** Inject navigation for tests. Every side effect requires a visible, explicit action. */
const loginIssues={
  exchange:'LinkedIn hat die Anmeldung beim Austausch des Codes abgelehnt.',
  client:'LinkedIn hat die App-Daten abgelehnt. Bitte Client ID und Secret prüfen.',
  grant:'LinkedIn akzeptiert den Anmeldecode nicht. Bitte die Verbindung in einem neuen Anmeldevorgang starten.',
  request:'LinkedIn hat die Anfrage zum Austausch des Anmeldecodes als ungültig abgelehnt.',
  scopes:'LinkedIn hat die Rechte für Profil und Beiträge nicht bestätigt. Bitte beide Produkte in der App prüfen.',
  token:'LinkedIn hat keinen gültigen Zugang mit Laufzeit geliefert.',
  identity:'LinkedIn hat keinen lesbaren Identitätsnachweis geliefert. Bitte OpenID Connect prüfen.',
  nonce:'Der LinkedIn-Identitätsnachweis passt nicht zur Anmeldung (Nonce).',
  signature:'Die LinkedIn-Signatur konnte nicht geprüft werden.',
  issuer:'Der Aussteller des LinkedIn-Nachweises stimmt nicht überein.',
  audience:'Der LinkedIn-Nachweis gehört zu einer anderen App.',
  time:'Der LinkedIn-Nachweis ist zeitlich ungültig.',
  profile:'Das LinkedIn-Profil konnte nicht bestätigt werden.',
  network:'LinkedIn hat nicht rechtzeitig geantwortet. Bitte erneut verbinden.',
  session:'Bitte die Anmeldung im selben Browser wiederholen und Cookies erlauben.',
  storage:'Die Speicherung des Zugangs ist unbestätigt. Bitte Status aktualisieren.',
  verification:'Takt konnte die LinkedIn-Antwort nicht verifizieren.'
};
export function createLinkedInConnectionController({siteOrigin=globalThis.location?.origin,now=()=>Date.now(),client=createLinkedInConnectionClient({siteOrigin,now}),returnOutcome=null,returnReason=null,onChange=()=>{},navigate=url=>globalThis.top.location.assign(url),setTimer=globalThis.setTimeout,clearTimer=globalThis.clearTimeout}={}){
  let state=initial(),visible=false,disposed=false,generation=0,controller=null,expiryTimer=null;
  const MAX_TIMER_DELAY=2147483647;
  const expiredMessage='Der zuletzt bestätigte LinkedIn-Zugriff ist abgelaufen. Bitte den Serverstatus erneut prüfen.';
  const snapshot=()=>structuredClone(state);
  function emit(){if(!disposed)onChange(snapshot());}
  function clearExpiry(){if(expiryTimer!==null){clearTimer(expiryTimer);expiryTimer=null;}}
  function checkExpiry(){
    if(disposed||!visible||state.readiness?.stage!=='linked'||state.readiness.connection.expiresAtMs===null||state.readiness.connection.expiresAtMs>now())return false;
    clearExpiry();
    // Disconnect already owns its readback. Otherwise discard the old controls
    // synchronously and ask the server once whether it can offer a new login.
    if(state.operation==='disconnecting'){
      state={...initial(),phase:'error',operation:'disconnecting',message:state.message};
      emit();
    }else void load({expired:state.readiness.connection});
    return true;
  }
  function scheduleExpiry(checkedAt=now()){
    clearExpiry();
    if(disposed||!visible||state.readiness?.stage!=='linked'||state.readiness.connection.expiresAtMs===null)return;
    const delay=Math.min(MAX_TIMER_DELAY,Math.max(1,state.readiness.connection.expiresAtMs-checkedAt));
    expiryTimer=setTimer(()=>{expiryTimer=null;if(!checkExpiry())scheduleExpiry();},delay);
    // Node unit tests must not stay alive solely for a future UI expiry. Browsers return a number.
    expiryTimer?.unref?.();
  }
  function cancelPending(){generation++;controller?.abort();controller=null;}
  function begin(){cancelPending();controller=new AbortController();return {generation,signal:controller.signal};}
  function current(request){return !disposed&&visible&&request.generation===generation&&!request.signal.aborted;}
  async function load({message='',expired=null}={}){
    if(!visible||disposed||state.phase==='loading'||['starting','disconnecting','navigating'].includes(state.operation))return;
    const request=begin();clearExpiry();state={...initial(),phase:'loading',message};emit();
    try{
      const readiness=normalizeLinkedInReadiness(await client.load({signal:request.signal}));
      if(!current(request))return;
      const checkedAt=now();
      if(!integer(checkedAt)||readiness.stage==='linked'&&readiness.connection.expiresAtMs<=checkedAt)throw invalid();
      // A stale response must not re-arm the timer for the same expired grant.
      if(expired&&readiness.connection?.id===expired.id&&(readiness.connection.revision<expired.revision||
        readiness.stage==='linked'&&readiness.connection.revision===expired.revision))throw invalid();
      if(returnOutcome&&readiness.stage!=='linked'){
        state.message=returnOutcome==='cancelled'?'Anmeldung abgebrochen.':Object.hasOwn(loginIssues,returnReason)?loginIssues[returnReason]:'Verbindung nicht bestätigt.';
      }
      returnOutcome=null;
      state={...state,phase:'ready',readiness,checkedAt};scheduleExpiry(checkedAt);
    }catch{if(!current(request))return;state={...initial(),phase:'error',message:message||(expired?expiredMessage:'LinkedIn-Status konnte nicht geprüft werden. Bitte erneut laden.')};}
    emit();
  }
  async function start(){
    if(!visible||disposed||checkExpiry()||!canStart(state))return;
    const request=begin();state={...state,operation:'starting',message:''};emit();
    try{
      const result=await client.start({signal:request.signal,connection:state.readiness.connection});
      if(!current(request))return;
      const validated=validateLinkedInAuthorization(result,{now,siteOrigin});
      state={...state,operation:'navigating'};emit();
      if(current(request))navigate(validated.authorizationUrl);
    }catch{if(!current(request))return;state={...initial(),phase:'error',message:'Die Weiterleitung konnte nicht sicher vorbereitet werden. Es wurde keine Verbindung bestätigt. Bitte den Status erneut laden.'};emit();}
  }
  function askDisconnect(){
    if(!visible||disposed||checkExpiry()||!canDisconnect(state))return;
    state={...state,operation:'confirmDisconnect',message:''};emit();
  }
  function cancelDisconnect(){
    if(!visible||disposed||checkExpiry()||state.operation!=='confirmDisconnect')return;
    state={...state,operation:'idle'};emit();
  }
  async function confirmDisconnect(){
    if(!visible||disposed||checkExpiry()||state.operation!=='confirmDisconnect'||!state.readiness?.canDisconnect)return;
    const connection=state.readiness.connection,request=begin();
    state={...state,operation:'disconnecting',message:'Der Zugriff wird aus diesem Planer entfernt. Anschließend wird der Serverstatus geprüft.'};emit();
    let message='Die Anfrage wurde verarbeitet. Maßgeblich ist der neu abgerufene Serverstatus.';
    try{await client.disconnect({connectionId:connection.id,expectedRevision:connection.revision},{signal:request.signal});}
    catch{message='Die Trennung konnte nicht bestätigt werden. Es wird nur der Status neu geprüft; die Anfrage wird nicht wiederholt.';}
    if(!current(request))return;
    state={...initial(),message};await load({message});
  }
  return {
    show(){if(disposed)return;visible=true;if(checkExpiry())return;if(state.phase==='idle'||(state.operation==='idle'&&state.checkedAt!==null&&now()-state.checkedAt>60000))void load();},
    hide(){if(disposed)return;visible=false;clearExpiry();cancelPending();state=initial();},
    refresh:load,start,askDisconnect,cancelDisconnect,confirmDisconnect,checkExpiry,
    destroy(){visible=false;disposed=true;clearExpiry();cancelPending();state=initial();},
    get snapshot(){return snapshot();}
  };
}

export function renderLinkedInConnection({phase='idle',readiness=null,operation='idle',message=''}={}, {expanded=false,siteOrigin=null,setupExpanded=[]}={}){
  const status=linkedInStatusCopy({phase,readiness}),state={phase,readiness,operation};
  const error=phase==='error',busy=['starting','disconnecting','navigating'].includes(operation),confirm=operation==='confirmDisconnect';
  const stage=phase==='ready'?readiness?.stage:null;
  const showDisconnect=phase==='ready'&&readiness?.canDisconnect===true&&['linked','expired'].includes(readiness.stage);
  let shortcut='';
  let primary=phase==='ready'&&offersLogin(readiness)?`<button type="button" class="button primary" data-linkedin-start ${canStart(state)?'':'disabled'}>${actionIcon('link')}${busy?'Weiter zu LinkedIn …':stage==='ready'?'Mit LinkedIn verbinden':'Erneut verbinden'}</button>`:'';
  if(stage==='not_configured'&&readiness.blockerCodes.includes('PRIVATE_APP_REQUIRED'))primary=`<a class="button primary" href="/linkedin.html">${actionIcon('settings')}LinkedIn einrichten</a>`;
  if(stage==='linked'&&operation==='idle'){
    const publish=readiness.capabilities?.publishing===true;
    if(publish) primary=`<a class="button subtle" href="/social-publish.html?provider=linkedin">${actionIcon('send')}Versand öffnen</a>`;
    if(publish)shortcut='<a class="company-link" href="/linkedin.html" aria-label="LinkedIn-Unternehmensseiten verwalten" title="Unternehmensseiten verwalten">'+actionIcon('link')+'Seiten</a>';
    primary+=accountPlanButton('linkedin',{compact:publish});
  }
  const options=`${showDisconnect?`<div class="account-actions"><button type="button" class="button subtle" data-linkedin-disconnect ${canDisconnect(state)?'':'disabled'}>${actionIcon('logout')}${operation==='disconnecting'?'Zugriff wird entfernt …':'Zugriff im Planer entfernen'}</button></div>`:''}
    ${renderProviderSetup(LINKEDIN_SETUP_DATA,{siteOrigin,expandedDetails:setupExpanded,showSteps:!stage||stage==='not_configured',diagnostics:stage?(readiness.blockerCodes||[]).map(code=>LINKEDIN_BLOCKERS[code]):[]})}`;
  const notice=`
    ${confirm?`<div class="linkedin-confirm" role="group" aria-labelledby="linkedin-disconnect-title"><h3 id="linkedin-disconnect-title">Gespeicherten Zugriff entfernen?</h3><p>Der Zugriff wird aus Takt entfernt. Ein Widerruf der Freigabe bei LinkedIn ist damit nicht bestätigt.</p><div><button type="button" class="button subtle" data-linkedin-disconnect-cancel>Zugriff behalten</button><button type="button" class="button danger" data-linkedin-disconnect-confirm>${actionIcon('logout')}Zugriff jetzt entfernen</button></div></div>`:''}
    <div class="linkedin-feedback ${error?'has-error':''}" role="${error?'alert':'status'}" aria-live="polite">${escape(message)}</div>`;
  return renderConnectionCard({id:'linkedin',name:'LinkedIn',shortcut,tone:status.className,label:shortcut?'Persönliches Profil':status.label,busy:phase==='loading'||busy,className:'linkedin-connection-card',primary,notice,options,open:expanded,optionsLabel:showDisconnect?'Zugriff verwalten':primary?'Optionen':'Einrichtung'});
}
function escape(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
