import {accountGuideButton,createAccountGuide} from './account-guide.js';
import {createMastodonStatusReader,mastodonStatusCopy} from './mastodon-status.js';
import {createXConnectionController,renderXConnection,consumeXReturn} from './x-connection.js';
import {renderProviderSetup,createProviderSetupActions,isProviderSiteOrigin} from './provider-setup.js';
import {INSTAGRAM_SETUP} from './instagram-setup.js';
import {X_SETUP_DATA} from './x-setup.js';
import {LINKEDIN_SETUP_DATA} from './linkedin-setup.js';
import {YOUTUBE_SETUP_DATA} from './youtube-setup.js';
const SETUP_DATA={instagram:INSTAGRAM_SETUP,x:X_SETUP_DATA,linkedin:LINKEDIN_SETUP_DATA,youtube:YOUTUBE_SETUP_DATA};
/** Provider status plus explicitly initiated personal LinkedIn connection controls. */
import {createLinkedInConnectionController,renderLinkedInConnection,offersLinkedInLogin} from './linkedin-connection.js';
import {createYouTubeConnectionController,renderYouTubeConnection,consumeYouTubeReturn,offersYouTubeLogin} from './youtube-connection.js';
import {createYouTubeUploadUI} from './youtube-upload.js';
import {actionIcon} from './takt-icons.js';
import {createSocialAccounts,renderSocialAccount,renderInstagramOAuth,renderBlueskyOAuth,socialIds,socialFocusSelectors} from './social-accounts.js';
import {canStartMastodonProfile,renderHostedMastodon,startMastodonProfile,readMastodonPublishing,canStartMastodonPublishing,startMastodonPublishing} from './mastodon-account.js';
import {createHostedAccounts,renderMetaAccount,renderBlueskyAccount} from './hosted-accounts.js';
import {accountPlanButton,renderConnectionCard} from './connection-card.js';
import {connectionGroup,connectionList,filterIds,filterSelector,mastodonGroup,socialGroup} from './connection-health.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const PROVIDERS=Object.freeze([
  {id:'instagram',name:'Instagram'},
  {id:'linkedin',name:'LinkedIn'},
  {id:'youtube',name:'YouTube'},
  {id:'x',name:'X'}
]);
const accountIds=[...PROVIDERS.map(provider=>provider.id),'mastodon','bluesky','instagram-direct',...socialIds];

// The provider name is only a scroll target. Account state always comes from the signed-in API.
export function connectionReturnTarget(browser,siteOrigin){
  try{
    const url=new URL(browser.location.href);
    if(url.origin!==siteOrigin||url.pathname!=='/'||url.hash!=='#connections')return null;
    const issue=/^\?linkedin=(failed|unconfirmed)&reason=(exchange|client|grant|request|scopes|token|identity|nonce|signature|issuer|audience|time|profile|network|session|storage|verification)$/.exec(url.search);
    if(issue){
      browser.history.replaceState(browser.history.state,'','/#connections');
      return {provider:'linkedin',outcome:issue[1],reason:issue[2]};
    }
    const match=/^\?(linkedin|youtube|x|bluesky|threads|tiktok|pinterest|reddit)=(linked|failed|cancelled|unconfirmed)$/.exec(url.search);
    if(!match)return null;
    if(match[1]==='linkedin')browser.history.replaceState(browser.history.state,'','/#connections');
    return {provider:match[1],outcome:match[2]};
  }catch{return null;}
}
export const BLOCKERS=Object.freeze({
  OAUTH_NOT_CONFIGURED:{title:'Technische Einrichtung fehlt',description:'Die serverseitige Anbieter-Anmeldung ist noch nicht eingerichtet.'},
  COST_APPROVAL_REQUIRED:{title:'API-Zugang und Kostenfreigabe fehlen',description:'API-Zugang und mögliche Nutzungskosten müssen vor Aktivierung geprüft und ausdrücklich freigegeben werden. Hier wird nichts kostenpflichtig aktiviert.'},
  ACCOUNT_NOT_VERIFIED:{title:'Zielkonto noch nicht geprüft',description:'Das konkrete Profil, die Seite oder der Kanal wurde noch nicht verifiziert.'},
  PLATFORM_APPROVAL_REQUIRED:{title:'Plattform-Freigabe fehlt',description:'Die erforderliche Anbieterfreigabe für die App ist noch nicht nachgewiesen. Das bedeutet nicht, dass bereits eine Prüfung beantragt wurde.'},
  USER_AUTHORIZATION_REQUIRED:{title:'Deine Berechtigungsfreigabe fehlt',description:'Das Konto wurde noch nicht über einen unterstützten Anmeldeablauf für diese Anwendung freigegeben.'},
  PUBLISHING_DISABLED:{title:'Veröffentlichung deaktiviert',description:'Es ist kein Versand aus dieser Anwendung freigeschaltet.'},
  CONNECTION_ERROR:{title:'Verbindung konnte nicht geprüft werden',description:'Es liegt ein technischer Fehler vor. Der Status muss serverseitig geprüft werden.'},
  STATUS_UNAVAILABLE:{title:'Status nicht verfügbar',description:'Status nicht verlässlich abrufbar.'}
});
const allowedStatuses=new Set(['not_connected','setup_required','approval_required','error']);
const invalid=()=>new Error('Der Server hat keinen unterstützten Verbindungsstatus geliefert.');
export function normalizeProviderState(value){
  if(value?.schemaVersion!==1||value.capabilities?.oauth!==false||value.capabilities?.publishing!==false||!Array.isArray(value.providers)||value.providers.length!==PROVIDERS.length)throw invalid();
  const seen=new Set();const providers=value.providers.map(item=>{
    if(!item||!PROVIDERS.some(p=>p.id===item.provider)||seen.has(item.provider)||!allowedStatuses.has(item.status)||item.canPublish!==false)throw invalid();seen.add(item.provider);
    if(item.accountLabel!==null&&(typeof item.accountLabel!=='string'||item.accountLabel.length>200))throw invalid();
    if(!Array.isArray(item.blockerCodes)||item.blockerCodes.length>12||item.blockerCodes.some(code=>!Object.hasOwn(BLOCKERS,code)))throw invalid();
    const blockerCodes=[...new Set(item.blockerCodes)];
    if(item.status==='approval_required'&&!blockerCodes.some(code=>['PLATFORM_APPROVAL_REQUIRED','USER_AUTHORIZATION_REQUIRED'].includes(code)))throw invalid();
    return {provider:item.provider,status:item.status,accountLabel:item.accountLabel,canPublish:false,blockerCodes};
  });
  // Select only the public allowlisted fields. Never retain unknown server payloads.
  return {schemaVersion:1,providers,capabilities:{oauth:false,publishing:false}};
}
export function providerStatusCopy(provider){
  if(!provider)return {label:'Status unbekannt',className:'unknown',description:'Der aktuelle Status ist noch nicht verlässlich verfügbar.'};
  if(provider.status==='not_connected')return {label:'Nicht verbunden',className:'neutral',description:'Keine bestätigte Kontoverbindung.'};
  if(provider.status==='setup_required')return {label:'Einrichtung erforderlich',className:'setup',description:'Technische Einrichtung fehlt.'};
  if(provider.status==='approval_required'){
    const platform=provider.blockerCodes.includes('PLATFORM_APPROVAL_REQUIRED'),user=provider.blockerCodes.includes('USER_AUTHORIZATION_REQUIRED');
    return {label:platform&&user?'Freigaben fehlen':platform?'Plattform-Freigabe fehlt':'Kontofreigabe fehlt',className:'approval',description:platform&&user?'App-Freigabe beim Anbieter und deine Kontoberechtigung fehlen.':platform?'Die erforderliche Freigabe für die Anbieter-App ist nicht nachgewiesen.':'Deine Kontofreigabe fehlt.'};
  }
  return {label:'Fehler gemeldet',className:'error',description:'Der Server konnte diesen Zustand nicht verlässlich bestätigen. Es wird nichts versendet.'};
}
export function renderProviderCard(definition,provider,{loading=false,expanded=false,siteOrigin=null,setupExpanded=[]}={}){
  const status=loading?{label:'Wird geladen',className:'unknown'}:providerStatusCopy(provider);
  const id=definition.id;
  const diagnostics=provider&&!loading?provider.blockerCodes.map(code=>BLOCKERS[code].description):[];
  const options=`${!loading&&provider?.accountLabel?`<p class="connection-account"><strong>Konto zur Einrichtung</strong> ${escape(provider.accountLabel)}<br><small>Dieser Hinweis bestätigt keine aktive Verbindung.</small></p>`:''}
    <p class="connection-description">Versand hier nicht verfügbar.</p>
    ${renderProviderSetup(SETUP_DATA[id],{siteOrigin,expandedDetails:setupExpanded,diagnostics})}`;
  return renderConnectionCard({id,name:definition.name,icon:id==='x'?'x-brand':id,tone:status.className,label:status.label,options,open:expanded,busy:loading});
}
export function renderMastodonPlaceholder({expanded=false,mastodon}={}){
  const [label,tone]=mastodonStatusCopy(mastodon);
  const profile=`<a class="button subtle" href="/mastodon.html">${actionIcon('link')}Profilzugriff verwalten</a>`;
  const options=`<p class="connection-description">Diese Freigabe erlaubt nur Profilzugriff. Für Beiträge brauchst du eine eigene Freigabe.</p>
    ${mastodon?.phase==='ready'&&mastodon.state?.verifiedAtMs?`<p class="connection-description">Profil zuletzt bestätigt ${escape(new Date(mastodon.state.verifiedAtMs).toLocaleString('de-DE'))}.</p>`:''}`;
  const primary=profile+(tone==='linked'?accountPlanButton('mastodon',{compact:true}):'');
  return renderConnectionCard({id:'mastodon',name:'Mastodon',siteLabel:'kanoa.de',tone,label,primary,options,optionsLabel:'Berechtigungen',open:expanded});
}
export function renderConnections({phase='idle',state=null,expanded=[],linkedin,youtube,x,siteOrigin=null,setupExpanded=[],mastodon,meta,bluesky,social,mastodonLogin,filter='all'}={}){
  const loading=phase==='loading',error=phase==='error';
  const hosted=isProviderSiteOrigin(siteOrigin);
  const providers={
    linkedin:[renderLinkedInConnection,linkedin,offersLinkedInLogin],
    youtube:[renderYouTubeConnection,youtube,offersYouTubeLogin],
    x:[renderXConnection,x,value=>value?.canStart===true]
  };
  const cards=PROVIDERS.map(definition=>{
    const {id}=definition;
    const options={expanded:expanded.includes(id),siteOrigin,setupExpanded};
    const [render,snapshot,offersLogin]=providers[id]||[];
    if(render)return {
      html:render(snapshot,options),
      group:id==='x'&&snapshot?.phase==='ready'&&snapshot.readiness?.stage==='not_configured'&&!snapshot.readiness.canStart?
        'manual':connectionGroup(snapshot?.phase,snapshot?.readiness?.stage,offersLogin(snapshot?.readiness)),
      alsoAttention:snapshot?.readiness?.mediaUnavailable===true
    };
    if(hosted){
      const group=connectionGroup(meta?.phase,meta?.readiness?.stage,meta?.readiness?.canStart);
      return {html:renderMetaAccount(meta),group,alsoLogin:group==='linked'&&meta.readiness.instagramUpgradeEnabled===true,
        alsoAttention:meta?.readiness?.instagramMediaUnavailable===true};
    }
    const provider=phase==='ready'?state?.providers.find(item=>item.provider===id):null;
    return {html:renderProviderCard(definition,provider,{...options,loading})};
  });
  const profile={expanded:expanded.includes('mastodon'),mastodon};
  if(hosted){
    const options={siteOrigin,expanded};
    const instagram=renderInstagramOAuth(social,options);
    if(instagram)cards.splice(1,0,{html:instagram,group:socialGroup(social.instagram,'instagram'),
      alsoAttention:social.instagram.accounts?.instagram?.mediaUnavailable===true});
    else if(meta?.readiness?.directInstagram){
      const pending=social?.instagram?.phase==='loading';
      const setup=socialGroup(social?.instagram,'instagram')==='setup';
      cards.splice(1,0,{group:pending?'loading':'attention',html:renderConnectionCard({
        id:'instagram-direct',name:'Instagram',icon:'instagram',tone:'unknown',busy:pending,
        label:pending?'Wird geprüft …':setup?'Einrichtung unvollständig':'Status nicht verfügbar',
        primary:pending?'':'<a class="button subtle" href="/meta.html?channel=instagram">'+(setup?actionIcon('settings')+'Einrichtung':actionIcon('refresh')+'Status prüfen')+'</a>'
      })});
    }
    else if(meta?.phase==='ready'&&meta.readiness?.stage==='linked'&&!meta.readiness.connection?.instagramAccountId&&
        !meta.readiness.instagramUpgradeEnabled&&!meta.readiness.instagramUpgradePending&&social?.instagram?.phase!=='loading'){
      cards.push({group:'manual',html:renderConnectionCard({
        id:'instagram-manual',icon:'instagram',name:'Instagram',tone:'neutral',label:'Manuelle Übergabe',
        primary:accountPlanButton('instagram',{manual:true})
      })});
    }
    cards.push({html:renderHostedMastodon({...profile,...mastodonLogin}),group:mastodonGroup(mastodon,mastodonLogin),
      alsoLogin:!mastodonLogin?.error&&canStartMastodonPublishing(mastodon,mastodonLogin?.publishing)});
    const oauth=renderBlueskyOAuth(social,options);
    const skyGroup=socialGroup(social?.bluesky,'bluesky');
    // Pinned credentials are an alternative to OAuth only on sites that disable that login.
    const pinned=skyGroup==='setup'?bluesky:{phase:skyGroup==='loading'?'loading':'error'};
    cards.push({html:oauth||renderBlueskyAccount(pinned),group:oauth?skyGroup:
      connectionGroup(pinned?.phase,pinned?.handle?'linked':'not_configured')});
    for(const id of socialIds)cards.push({html:renderSocialAccount(id,social,options),group:
      social?.phase==='ready'&&social.accounts?.[id]?.stage==='not_configured'&&['reddit','tiktok'].includes(id)?
        'manual':socialGroup(social,id),
      alsoAttention:social?.accounts?.[id]?.mediaUnavailable===true});
  }else cards.push({html:renderMastodonPlaceholder(profile)});
  const list=connectionList(cards,filter,hosted,loading);
  return `<div class="connections-intro">
    ${hosted||error ? list.filters : `<span class="local-provider-count">${actionIcon('layers')}${cards.filter(card=>card.html).length} Dienste</span>`}
    ${accountGuideButton(siteOrigin)}
    ${error?'<p class="connection-feedback has-error" role="alert">Einrichtungsstatus nicht verfügbar. Erneut abrufen.</p>':`<p class="sr-only" role="status">${loading?'Verbindungsstatus wird geladen.':phase==='ready'?'Verbindungsstatus aktualisiert.':''}</p>`}
    <button type="button" class="button subtle" data-connection-refresh title="Status aktualisieren" aria-disabled="${loading}">${actionIcon('refresh')}<span class="sr-only">${loading?'Wird geladen …':'Status aktualisieren'}</span></button>
  </div>
  <div class="connection-grid">${list.content}</div>`;
}
export function createProviderStatusClient({fetcher=globalThis.fetch.bind(globalThis),timeoutMs=10000}={}){
  return {async load(){
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs);
    try{
      const response=await fetcher('/api/providers/status',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Planner-Request':'1'},signal:controller.signal});
      if(!response.ok)throw new Error('Verbindungsstatus nicht verfügbar.');
      if(!response.headers.get('Content-Type')?.includes('application/json'))throw invalid();
      return normalizeProviderState(await response.json());
    }finally{clearTimeout(timer);}
  }};
}
export function createConnectionsPanel({container,client=createProviderStatusClient(),linkedinClient,youtubeClient,xClient,youtubeUploadClient,mastodonFetcher,hostedFetcher,navigate,now=()=>Date.now(),siteOrigin=globalThis.location?.origin,windowTarget=globalThis.window,queueReturn}={}){
  let phase='idle',state=null,checkedAt=null,visible=false,generation=0,disposed=false,linkedin,youtube,x,uploadUI=null,restoreAfterPageShow=false;
  const expanded=new Set(),setupExpanded=new Set();
  let returned=connectionReturnTarget(windowTarget,siteOrigin),pendingFocus=null,checkingGrant=false;
  const declined=['cancelled','failed'].includes(returned?.outcome)?returned.provider:null;
  let prepareRetry,undoRetry;
  // Only a second click on the original, posting-enabled account may carry the
  // post across OAuth. All controllers validate their authorization URL first.
  function navigateLogin(id,url,posting){
    if(prepareRetry&&id===declined){
      const prepare=prepareRetry;
      prepareRetry=null;
      undoRetry=prepare(posting);
    }else queueReturn?.clear();
    try{
      if(navigate)navigate(url);
      else windowTarget.top.location.href=url;
    }catch(error){
      undoRetry?.();
      undoRetry=null;
      throw error;
    }
  }
  let mastodon,accounts={},social,mastodonRequest,mastodonLogin={},filter='all';
  const hosted=isProviderSiteOrigin(siteOrigin)?createHostedAccounts({
    siteOrigin,windowTarget,fetcher:hostedFetcher,now,navigate,onChange:next=>{
      if(filter==='login'&&accounts.meta?.phase==='starting'&&next.meta.phase==='startFailed')filter='attention';
      if(accounts.meta?.readiness?.instagramUpgradeEnabled&&next.meta.phase==='ready'&&!next.meta.readiness.instagramUpgradeEnabled){
        if(next.meta.readiness.stage==='expired'&&['linked','login'].includes(filter))filter='attention';
        else if(filter==='login'&&next.meta.readiness.stage==='linked')filter='linked';
      }
      accounts=next;
      render();
    }
  }):null;
  const socialController=hosted?createSocialAccounts({
    siteOrigin,fetcher:hostedFetcher,now,navigate,navigateLogin:queueReturn?navigateLogin:null,windowTarget,onChange:next=>{social=next;render();}
  }):null;
  const mastodonReader=createMastodonStatusReader({fetcher:mastodonFetcher,onChange:next=>{
    mastodon=next;
    checkingGrant=!!hosted&&next.state?.phase==='linked';
    render();
    if(checkingGrant)void checkMastodonGrant(next);
  }});
  mastodon=mastodonReader.snapshot;
  const setupActions=createProviderSetupActions({container,siteOrigin,visible:()=>visible&&!disposed});
  const documentTarget=container.ownerDocument||globalThis.document;
  const guide=hosted&&createAccountGuide({
    dialog:documentTarget?.getElementById?.('account-guide'),siteOrigin,now,
    read:()=>({phase,siteOrigin,linkedin,youtube,x,mastodon,mastodonLogin,social,...accounts}),
    active:()=>visible&&!disposed&&!container.hidden,
    onAccount:id=>focusAccount(id,{channel:true}),
    onClose:()=>focus('[data-account-guide]'),onRefresh:refresh
  });
  function revealLoginFailure(before,next){
    if(filter==='login'&&next.phase==='error'&&['starting','navigating'].includes(before?.operation))filter='attention';
  }
  const linkedinController=createLinkedInConnectionController({
    client:linkedinClient,now,siteOrigin,returnReason:returned?.reason,returnOutcome:returned?.provider==='linkedin'?returned.outcome:null,
    navigate:queueReturn?url=>navigateLogin('linkedin',url,!linkedin.readiness.blockerCodes.includes('PUBLISHING_DISABLED')):navigate,
    onChange:next=>{revealLoginFailure(linkedin,next);linkedin=next;render();}
  });
  linkedin=linkedinController.snapshot;
  const youtubeController=createYouTubeConnectionController({
    returnOutcome:consumeYouTubeReturn(windowTarget),client:youtubeClient,now,siteOrigin,
    navigate:queueReturn?url=>navigateLogin('youtube',url,!youtube.readiness.blockerCodes.includes('PRIVATE_UPLOAD_DISABLED')):navigate,
    onChange:next=>{revealLoginFailure(youtube,next);youtube=next;uploadUI?.setReadiness(next);render();}
  });
  youtube=youtubeController.snapshot;
  const xController=createXConnectionController({returnOutcome:consumeXReturn(windowTarget),client:xClient,navigate,now,siteOrigin,onChange:next=>{revealLoginFailure(x,next);x=next;render();}});
  x=xController.snapshot;
  const toggleSelector=id=>`[data-account-toggle="${id}"]`;
  const focusable=[...['facebook',...accountIds].map(id=>'[data-account-plan="'+id+'"]'),...socialFocusSelectors,'[href="/social-publish.html?provider=linkedin"]','[data-mastodon-start]',...accountIds.map(toggleSelector),...['start','renew','disconnect'].flatMap(action=>[`[data-x-action="${action}"]`,`[data-x-confirm="${action}"]`]),'[data-x-cancel]','[data-connection-refresh]','[data-meta-start]','[href="/mastodon-publish.html"]','[href="/meta.html"]','[href="/mastodon.html"]','[href="/bluesky-publish.html"]','[data-linkedin-start]','[data-linkedin-disconnect]','[data-linkedin-disconnect-cancel]','[data-linkedin-disconnect-confirm]','[data-youtube-start]','[data-youtube-disconnect]','[data-youtube-disconnect-cancel]','[data-youtube-disconnect-confirm]','[data-youtube-upload]','[data-youtube-history]',...['linkedin','youtube'].map(id=>`[data-provider-setup-copy="${id}"]`),...PROVIDERS.map(({id})=>`[data-setup-key="setup-${id}-technical"] > summary`),...['linkedin','youtube'].map(id=>`#setup-${id}-callback-value`)];
  focusable.push('[href="/comments.html?provider=facebook"]','[href="/linkedin.html"]',...filterIds.map(filterSelector),'[data-connection-reset]','[data-mastodon-publishing-start]','[data-meta-instagram-start]','[data-meta-instagram-upgrade]');
  focusable.push('[data-account-guide]','#queue-login-return',...socialIds.map(id=>'[data-connection-recheck="'+id+'"]'));
  function focus(selector){const element=container.querySelector?.(selector);if(!element||element.disabled||container.hidden||element.closest?.('[hidden]'))return false;element.focus();return true;}
  function cancelAccountFocus(){
    pendingFocus?.controller.abort();
    pendingFocus=null;
  }
  function focusAccount(accountId,{channel=false}={}){
    cancelAccountFocus();
    if(!visible||disposed||container.hidden||documentTarget?.visibilityState==='hidden')return;
    returned=null;
    if(accountId!==declined)queueReturn?.clear();
    const controller=new AbortController();
    const rowId=channel&&accountId==='facebook'?'instagram':accountId;
    pendingFocus={id:accountIds.includes(rowId)?rowId:null,instagram:channel&&accountId==='instagram',controller};
    if(filter!=='all'){filter='all';render();}
    else applyAccountFocus();
    if(!pendingFocus)return;
    // Listen in capture so the click that opened the panel cannot cancel its own request.
    const options={capture:true,passive:true,signal:controller.signal};
    for(const type of ['pointerdown','click','keydown','wheel','touchstart','focusin']){
      documentTarget?.addEventListener?.(type,cancelAccountFocus,options);
    }
    windowTarget?.addEventListener?.('blur',cancelAccountFocus,{signal:controller.signal});
  }
  function applyAccountFocus(){
    // Every readiness update replaces the rows. Wait for the final controls, including
    // the separate Mastodon write grant, without initiating another refresh.
    if(!pendingFocus||phase==='loading'||checkingGrant||
       [linkedin,youtube,x,mastodon].some(snapshot=>snapshot?.phase==='loading'))return;
    const {id,instagram}=pendingFocus;
    cancelAccountFocus();
    if(!visible||disposed||container.hidden||documentTarget?.visibilityState==='hidden'||
       documentTarget?.querySelector?.('dialog[open]'))return;
    // Instagram may have its own sign-in or a specific action in the shared Meta row.
    const direct=instagram?container.querySelector?.('[data-account-row="instagram-direct"]'):null;
    const row=direct??(id&&container.querySelector?.('[data-account-row="'+id+'"]'));
    const paired=instagram&&!direct?row?.querySelector?.('button:enabled[data-meta-instagram-start],button:enabled[data-meta-instagram-upgrade]'):null;
    const control=paired??row?.querySelector?.('button:enabled:not([aria-disabled="true"]):not([data-account-plan]),a[href]:not([aria-disabled="true"])')
      ??row?.querySelector?.('button[data-account-plan]:enabled');
    const target=control??container.querySelector?.(hosted?filterSelector('all'):'[data-connection-refresh]');
    if(!target||target.closest?.('[hidden]'))return;
    target.focus({preventScroll:true});
    (control?row:target).scrollIntoView?.({block:'center',behavior:'instant'});
  }
  function render(){
    if(disposed)return;
    const active=(container.ownerDocument||globalThis.document)?.activeElement;
    const restore=active&&container.contains(active)?focusable.find(selector=>active.matches?.(selector)):null;
    const activeAccount=active?.closest?.('.connection-card')?.querySelector?.('[data-account-row]')?.dataset?.accountRow;
    container.innerHTML=renderConnections({phase,state,filter,expanded:[...expanded],linkedin,youtube,x,siteOrigin,setupExpanded:[...setupExpanded],mastodon,mastodonLogin,social,...accounts});
    guide?.sync();
    if(hosted&&visible&&declined&&declined===queueReturn?.ref?.provider){
      const card=container.querySelector('[data-account-row="'+declined+'"]')?.closest('.connection-card');
      card?.insertAdjacentHTML('beforeend',`<button type="button" class="button subtle" id="queue-login-return">${actionIcon('arrow-left')}Zurück zum Beitrag</button>`);
    }
    container.setAttribute('aria-busy',String(phase==='loading'||linkedin.phase==='loading'||youtube.phase==='loading'||x.phase==='loading'));
    if(!pendingFocus&&restore&&!focus(restore)&&!(accountIds.includes(activeAccount)&&focus(toggleSelector(activeAccount))))focus(filterSelector(filter));
    applyAccountFocus();
    if(returned&&visible&&phase==='ready'){
      const row=container.querySelector?.(`[data-account-row="${returned.provider}"]`);
      returned=null;
      if(row&&(!active||active===documentTarget?.body)&&!windowTarget?.scrollY){
        row.scrollIntoView?.({block:'center',behavior:'instant'});
      }
    }
  }
  async function refresh(){
    if(disposed||!visible||phase==='loading'||accounts.meta?.phase==='starting'||mastodonLogin.busy)return;
    mastodonRequest?.abort();
    mastodonLogin={};
    void linkedinController.refresh();
    void youtubeController.refresh();
    void xController.refresh();
    void mastodonReader.refresh();
    const request=++generation;phase='loading';state=null;render();
    if(hosted){
      await Promise.all([hosted.refresh(),socialController.refresh()]);
      if(disposed||!visible||request!==generation)return;
      checkedAt=new Date(now()).toISOString();
      phase='ready';
      render();
      return;
    }
    try{const next=normalizeProviderState(await client.load());if(disposed||!visible||request!==generation)return;state=next;checkedAt=new Date(now()).toISOString();phase='ready';}
    catch{if(disposed||!visible||request!==generation)return;state=null;checkedAt=null;phase='error';}
    render();
  }
  async function checkMastodonGrant(profile){
    mastodonRequest?.abort();
    mastodonRequest=new AbortController();
    const {signal}=mastodonRequest;
    const publishing=await readMastodonPublishing(profile,{fetcher:mastodonFetcher,signal,siteOrigin});
    if(disposed||!visible||signal.aborted||profile!==mastodon)return;
    checkingGrant=false;
    if(publishing)mastodonLogin={publishing};
    render();
  }
  async function connectMastodon(write=false){
    const {publishing,busy,error}=mastodonLogin;
    if(!hosted||busy||error)return;
    const available=write?canStartMastodonPublishing(mastodon,publishing):canStartMastodonProfile(mastodon);
    if(!available)return;
    mastodonRequest?.abort();
    mastodonRequest=new AbortController();
    const {signal}=mastodonRequest;
    mastodonLogin={publishing,busy:true};
    render();
    try{
      const start=write?startMastodonPublishing:startMastodonProfile;
      const url=await start({mastodon,publishing,fetcher:mastodonFetcher,signal,siteOrigin,now});
      if(!signal.aborted&&visible&&!disposed){
        if(navigate)navigate(url);
        else windowTarget.top.location.href=url;
      }
    }catch{
      if(signal.aborted||disposed||!visible)return;
      mastodonLogin={error:true};
      if(filter==='login'||filter==='linked')filter='attention';
      render();
    }
  }
  function clearHosted(){
    hosted?.hide();
    socialController?.hide();
    mastodonRequest?.abort();
    mastodonLogin={};
    accounts={};
    social=undefined;
  }
  function click(event){
    if(!visible||disposed)return;
    cancelAccountFocus();
    const target=event.target;
    if(target.closest?.('[data-account-guide]')){
      guide?.show();
      return;
    }
    if(queueReturn){
      const row=target.closest?.('.connection-card')?.querySelector?.('[data-account-row]')?.dataset.accountRow;
      if(row&&row!==declined)queueReturn.clear();
      const action=target.closest?.('[data-social-action]')?.dataset.socialAction;
      const start=target.closest?.('[data-linkedin-start]')?'linkedin':target.closest?.('[data-youtube-start]')?'youtube':
        action?.endsWith('-start')?action.slice(0,-6):null;
      if(start&&start===declined)prepareRetry=queueReturn.select(start);
      else if(start)queueReturn.clear();
    }
    const next=target.closest?.('[data-connection-reset]')?'all':target.closest?.('[data-connection-filter]')?.dataset?.connectionFilter;
    if(hosted&&filterIds.includes(next)){
      if(filter!==next){
        socialController.cancelDisconnect();
        if(linkedin.operation==='confirmDisconnect')linkedinController.cancelDisconnect();
        if(youtube.operation==='confirmDisconnect')youtubeController.cancelDisconnect();
        if(x.operation.startsWith('confirm'))xController.cancelAction();
        filter=next;
        render();
      }
      focus(filterSelector(filter));
      return;
    }
    const account=target.closest?.('[data-account-toggle]')?.dataset?.accountToggle;
    if(accountIds.includes(account)){
      if(expanded.has(account))expanded.delete(account);else expanded.add(account);
      render();
      focus(toggleSelector(account));
    }
    else if(target.closest?.('[data-connection-refresh]'))void refresh();
    else if(target.closest?.('[data-x-action]')){xController.ask(target.closest('[data-x-action]').dataset.xAction);focus('[data-x-cancel]');}
    else if(target.closest?.('[data-x-cancel]')){const action=x.operation.slice(7);xController.cancelAction();focus(`[data-x-action="${action}"]`);}
    else if(target.closest?.('[data-x-confirm]'))void xController.confirm(target.closest('[data-x-confirm]').dataset.xConfirm);
    else if(target.closest?.('[data-mastodon-start]'))void connectMastodon();
    else if(target.closest?.('[data-mastodon-publishing-start]'))void connectMastodon(true);
    else if(socialController?.click(target))return;
    else if(target.closest?.('[data-meta-start]'))void hosted?.start();
    else if(target.closest?.('[data-meta-instagram-start]'))void hosted?.start('instagram');
    else if(target.closest?.('[data-meta-instagram-upgrade]'))void hosted?.start('instagram-upgrade');
    else if(target.closest?.('[data-linkedin-start]'))void linkedinController.start();
    else if(target.closest?.('[data-linkedin-disconnect]')){linkedinController.askDisconnect();focus('[data-linkedin-disconnect-cancel]');}
    else if(target.closest?.('[data-linkedin-disconnect-cancel]')){linkedinController.cancelDisconnect();focus('[data-linkedin-disconnect]');}
    else if(target.closest?.('[data-linkedin-disconnect-confirm]'))void linkedinController.confirmDisconnect();
    else if(target.closest?.('[data-youtube-start]'))void youtubeController.start();
    else if(target.closest?.('[data-youtube-disconnect]')){youtubeController.askDisconnect();focus('[data-youtube-disconnect-cancel]');}
    else if(target.closest?.('[data-youtube-disconnect-cancel]')){youtubeController.cancelDisconnect();focus('[data-youtube-disconnect]');}
    else if(target.closest?.('[data-youtube-disconnect-confirm]')){uploadUI?.hide();void youtubeController.confirmDisconnect();}
    else if(target.closest?.('[data-youtube-upload]')||target.closest?.('[data-youtube-history]')){
      youtubeController.checkExpiry();
      const snapshot=youtubeController.snapshot;
      if(target.closest?.('[data-youtube-upload]')&&(snapshot.phase!=='ready'||snapshot.readiness?.stage!=='linked'||snapshot.readiness.capabilities.privateUpload!==true||snapshot.operation!=='idle'))return;
      if(!uploadUI)uploadUI=createYouTubeUploadUI({documentTarget,client:youtubeUploadClient,now});
      uploadUI.setReadiness(snapshot);uploadUI.show();
    }
  }
  function keydown(event){if(event.key==='Escape'&&socialController?.cancelDisconnect()){event.preventDefault();return;}if(event.key==='Escape'&&x.operation.startsWith('confirm')){event.preventDefault();const action=x.operation.slice(7);xController.cancelAction();focus(`[data-x-action="${action}"]`);}else if(event.key==='Escape'&&youtube.operation==='confirmDisconnect'){event.preventDefault();youtubeController.cancelDisconnect();focus('[data-youtube-disconnect]');}else if(event.key==='Escape'&&linkedin.operation==='confirmDisconnect'){event.preventDefault();linkedinController.cancelDisconnect();focus('[data-linkedin-disconnect]');}}
  function toggle(event){const details=event.target;if(disposed||!visible||!container.contains(details)||!details.matches?.('details[data-setup-key]'))return;if(details.open)setupExpanded.add(details.dataset.setupKey);else setupExpanded.delete(details.dataset.setupKey);}
  function hide(){guide?.hide();queueReturn?.clear();cancelAccountFocus();checkingGrant=false;filter='all';clearHosted();mastodonReader.hide();mastodon=mastodonReader.snapshot;visible=false;generation++;setupActions.invalidate();phase='idle';state=null;checkedAt=null;linkedinController.hide();linkedin=linkedinController.snapshot;youtubeController.hide();youtube=youtubeController.snapshot;xController.hide();x=xController.snapshot;uploadUI?.hide();container.hidden=true;}
  function show(){if(disposed)return;if(!visible)uploadUI?.hide();visible=true;container.hidden=false;linkedinController.show();youtubeController.show();xController.show();if(phase==='idle'||(phase!=='loading'&&checkedAt&&now()-Date.parse(checkedAt)>60000))void refresh();else render();}
  function pagehide(){restoreAfterPageShow=visible;hide();}
  function pageshow(){if(restoreAfterPageShow){undoRetry?.();undoRetry=null;restoreAfterPageShow=false;show();}}
  function recheckExpiry(){if(documentTarget?.visibilityState==='hidden'){queueReturn?.clear();cancelAccountFocus();uploadUI?.hide();return;}hosted?.checkExpiry();socialController?.checkExpiry();linkedinController.checkExpiry();youtubeController.checkExpiry();xController.checkExpiry();}
  container.addEventListener('click',click);container.addEventListener('toggle',toggle,true);container.addEventListener('keydown',keydown);
  windowTarget?.addEventListener('pagehide',pagehide);windowTarget?.addEventListener('pageshow',pageshow);windowTarget?.addEventListener('focus',recheckExpiry);documentTarget?.addEventListener?.('visibilitychange',recheckExpiry);
  return {
    show,hide,refresh,focusAccount,
    // Queue and account entry points share one controller, including its locks on uncertain writes.
    async showPlannerUpload(readiness,draft){
      if(disposed||visible||!hosted||uploadUI?.snapshot.open)return false;
      if(!uploadUI)uploadUI=createYouTubeUploadUI({documentTarget,client:youtubeUploadClient,now});
      uploadUI.setReadiness({phase:'ready',readiness});
      return uploadUI.showPlanner(draft);
    },
    async showYoutubeReceipt(readiness,id){
      if(disposed||visible||!hosted||uploadUI?.snapshot.open)return false;
      if(!uploadUI)uploadUI=createYouTubeUploadUI({documentTarget,client:youtubeUploadClient,now});
      uploadUI.setReadiness({phase:'ready',readiness});
      return uploadUI.showReceipt(id);
    },
    destroy(){guide?.destroy();queueReturn?.clear();cancelAccountFocus();clearHosted();mastodonReader.destroy();disposed=true;visible=false;generation++;setupActions.destroy();linkedinController.destroy();youtubeController.destroy();xController.destroy();uploadUI?.destroy();container.removeEventListener('click',click);container.removeEventListener('toggle',toggle,true);container.removeEventListener('keydown',keydown);windowTarget?.removeEventListener('pagehide',pagehide);windowTarget?.removeEventListener('pageshow',pageshow);windowTarget?.removeEventListener('focus',recheckExpiry);documentTarget?.removeEventListener?.('visibilitychange',recheckExpiry);},
    get visible(){return visible;}
  };
}
