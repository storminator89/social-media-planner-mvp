import {readComposerMeta} from './composer-accounts-meta.js';
import {readComposerSocial} from './composer-accounts-social.js';
import {readComposerVideo} from './composer-accounts-video.js';
import {mastodonComposerAccount,mastodonReviewBinding,mastodonSetupBinding} from './mastodon-planning.js';
import {socialAccountRequest} from './social-accounts.js';
import {isProviderSiteOrigin} from './provider-setup.js';
import {sameComposerRoute} from './queue-delivery.js';

const labels={loading:'Prüfung …',setup:'Einrichtung',storage:'Speicher fehlt',unknown:'Ungeprüft',login:'Login offen',
  choose:'Seite wählen',afterFacebook:'Nach Facebook-Versand',manual:'Manuell',renew:'Abgelaufen',profile:'Nur Profil',ready:'Verbunden'};
const scopes={youtube:'Video-Upload',tiktok:'TikTok-Postfach'};
const linked=state=>state==='ready'||state==='profile';

// These short-lived hints describe the account. They cannot authorize a post.
export function accountHint(id,summary,time){
  let state=summary?.state;
  if(typeof state!=='string'||!Object.hasOwn(labels,state))state='unknown';
  if(linked(state)){
    const expiry=summary.expiresAtMs;
    if(!Number.isSafeInteger(time)||time<0)state='unknown';
    else if(expiry!==undefined&&(!Number.isSafeInteger(expiry)||expiry<=time))state=id==='x'?'manual':'renew';
    else if(expiry===undefined&&!['mastodon','bluesky'].includes(id))state='unknown';
  }
  if(id==='x'&&state==='ready')state='manual';
  const label=linked(state)&&typeof summary.label==='string'?summary.label.trim():'';
  if(label&&(!label.isWellFormed()||label.length>255||/[<>\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/u.test(label)))return accountHint(id,null,time);
  const title=state==='storage'?'Medienspeicher fehlt':state==='ready'?scopes[id]??'Versand freigegeben':
    id==='x'&&state==='manual'?'X-Editor':labels[state];
  const text=state==='storage'?labels.storage:state==='ready'?label||scopes[id]||labels.ready:title;
  return {state,text,label,description:[label,title].filter(Boolean).join(' · ')};
}

const readers=[
  [['facebook','instagram'],readComposerMeta],
  [['linkedin','youtube','x'],readComposerVideo],
  [['bluesky','threads','tiktok','pinterest','reddit'],readComposerSocial]
];
const channels=new Set([...readers.flatMap(([ids])=>ids),'mastodon']);

const batch=['facebook','instagram','linkedin','threads','pinterest'];
async function readMastodon({fetcher,signal}){
  const [profile,grant]=await Promise.all(['oauth','publishing'].map(scope=>
    socialAccountRequest(fetcher,'/api/providers/mastodon/'+scope+'/readiness',signal)));
  return {mastodon:mastodonComposerAccount(profile,grant)};
}

// Read in parallel. The editor remains usable during a failed or slow status check.
// Never re-render the input fields or copy account information into the post.
export function createComposerAccounts({root,bulk,preview,siteOrigin,allowed,lockedSelection,onSelect,onStatusChange,
    fetcher=globalThis.fetch,now=Date.now,timeoutMs=10000}){
  if(!isProviderSiteOrigin(siteOrigin))return null;
  let controller,expiryTimer,deadline,previewChannel,loading,generation=0;
  const statuses=new Map();
  const inputs=()=>[...root.querySelectorAll('input[name=channels]')];
  // Keep the grant reference separate from display data. Only the exact
  // validated summary supplied by a reader can identify an account.
  const bindings=new WeakMap();
  const logins=new WeakMap();
  function bindLogin(summary,route='start'){
    if(summary.state==='login')logins.set(summary,route);
  }
  function activeSelection(ids){
    if(!controller||!Array.isArray(ids)||!ids.length||ids.length>channels.size)return null;
    const selection=Object.freeze([...ids]),wanted=new Set(selection);
    if(wanted.size!==selection.length||!selection.every(id=>channels.has(id)&&allowed(id)))return null;
    const selected=inputs().filter(input=>input.checked);
    if(selected.length!==selection.length||selected.some(input=>!wanted.delete(input.value)))return null;
    // Per-channel media and fixed slots can lock the entire saved selection.
    // A disabled checkbox alone is never evidence of that lock.
    try{
      const locked=lockedSelection?.();
      if(locked==null)return selected.some(input=>input.disabled)?null:selection;
      if(!Array.isArray(locked)||locked.length!==selection.length||
         !selected.every(input=>input.disabled===true&&locked.includes(input.value)))return null;
      return selection;
    }catch{return null;}
  }
  // With multiple variants only the explicitly selected text tab may offer
  // a connection. Keep the whole selection for the saved-post comparison.
  function loginTarget(ids,activeTab){
    const selection=activeSelection(ids);
    if(!selection)return null;
    if(selection.length===1)return {provider:selection[0]};
    return selection.includes(activeTab)?{provider:activeTab,selection}:null;
  }
  function loginSite(provider){
    return !siteOrigin.endsWith('.local')&&!siteOrigin.endsWith('.')&&
      (siteOrigin.length<=253||!['facebook','instagram'].includes(provider));
  }
  // Login hints alone can mean profile access. A shortcut also needs the
  // publishing route proven by the same status read, before the editor closes.
  function captureLogin(ids,activeTab){
    const target=loginTarget(ids,activeTab);
    if(!target||!loginSite(target.provider))return null;
    const {provider}=target;
    const route=logins.get(statuses.get(provider));
    if(!route)return null;
    const session=generation,capturedAt=now(),expires=route.expiresAtMs??Infinity;
    if(!Number.isSafeInteger(capturedAt)||capturedAt<0||capturedAt>=expires)return null;
    const current=()=>{
      const time=now();
      return generation===session&&Number.isSafeInteger(time)&&time>=capturedAt&&time<expires&&allowed(provider);
    };
    return Object.freeze({...target,route,current});
  }
  function bind(summary,grant,...target){
    if(summary.state==='ready'&&grant)bindings.set(summary,
      JSON.stringify([grant.id,grant.revision,grant.expiresAtMs,summary.label,...target]));
  }
  function binding(id,summary,time){
    if(accountHint(id,summary,time).state!=='ready')return null;
    return id==='mastodon'?mastodonReviewBinding(summary):bindings.get(summary);
  }
  function captureReview(ids){
    const selected=activeSelection(ids);
    if(!selected||selected.some(id=>id==='x'||selected.length>1&&!batch.includes(id)))return null;
    return captureVerified(selected,false);
  }
  function captureMastodonSetup(ids,activeTab){
    const target=loginTarget(ids,activeTab);
    return target?.provider==='mastodon'?captureVerified(['mastodon'],target):null;
  }
  function captureBatchConnections(ids){
    const selected=activeSelection(ids);
    if(!selected||selected.length<2||!selected.every(id=>batch.includes(id)&&loginSite(id)))return null;
    const routes={};
    for(const id of selected){
      const summary=statuses.get(id);
      const route=summary?.state==='ready'?'linked':logins.get(summary);
      if(!route)return null;
      routes[id]=route;
    }
    if(selected.every(id=>routes[id]==='linked'))return null;
    return captureVerified(selected,false,Object.freeze(routes));
  }
  function captureVerified(ids,setup,routes){
    const providers=Object.freeze([...ids]),session=generation,capturedAt=now();
    if(!Number.isSafeInteger(capturedAt)||capturedAt<0)return null;
    // Upgrading Instagram also depends on the existing Page grant. The
    // same Meta read verifies that grant even if Facebook isn't a target.
    const proofs=routes?.instagram?.target==='instagram'&&!providers.includes('facebook')?[...providers,'facebook']:providers;
    function key(id,summary,time){
      if(setup)return mastodonSetupBinding(summary);
      const route=routes?.[id];
      if(route&&route!=='linked')return sameComposerRoute(route,logins.get(summary));
      return binding(id,summary,time);
    }
    const keys=proofs.map(id=>key(id,statuses.get(id),capturedAt));
    if(!keys.every(Boolean))return null;
    const expires=Math.min(...proofs.map(id=>statuses.get(id).expiresAtMs??Infinity));
    const checks=providers.includes('mastodon')?[readMastodon]:
      readers.filter(([group])=>providers.some(id=>group.includes(id))).map(([,read])=>read);
    const fresh=time=>generation===session&&Number.isSafeInteger(time)&&time>=capturedAt&&time<expires&&providers.every(id=>allowed(id));
    // Saving closes the editor. Re-read only the relevant groups afterwards,
    // with an independent deadline even if a transport ignores cancellation.
    async function verify({signal,onMastodonVerified}={}){
      const request=new AbortController();
      let timer;
      try{
        if(signal?.aborted||!fresh(now()))return false;
        const active=signal?AbortSignal.any([signal,request.signal]):request.signal;
        const stopped=new Promise(resolve=>active.addEventListener('abort',()=>resolve(null),{once:true}));
        timer=setTimeout(()=>request.abort(),timeoutMs);
        const options={siteOrigin,fetcher,signal:active,now,providers,bind,bindLogin:routes?bindLogin:undefined};
        const results=await Promise.race([Promise.all(checks.map(read=>read(options))),stopped]);
        const time=now();
        if(!results||active.aborted||!fresh(time))return false;
        const current=Object.assign({},...results);
        if(!proofs.every((id,index)=>keys[index]===key(id,current[id],time)))return false;
        if(!setup&&providers[0]==='mastodon')onMastodonVerified?.(keys[0]);
        return true;
      }catch{return false;}
      finally{clearTimeout(timer);request.abort();}
    }
    const current=()=>fresh(now());
    if(setup){
      // Only the next local consent step is public. The account and version
      // must still match when both readiness endpoints are read after saving.
      const route=/^(profile|writing):/.exec(keys[0])?.[1];
      return route&&fresh(capturedAt)?Object.freeze({...setup,route,current,verify}):null;
    }
    return Object.freeze(routes?{providers,routes,current,verify}:{providers,verify,current});
  }
  const eligible=(input,time)=>!input.checked&&!input.disabled&&allowed(input.value)&&
    accountHint(input.value,statuses.get(input.value),time).state==='ready';
  function updateSelection(channel=previewChannel){
    previewChannel=channel;
    const time=now();
    const available=!controller||loading?[]:inputs().filter(input=>eligible(input,time));
    bulk.hidden=!available.length;
    if(available.length)bulk.querySelector('[data-ready-count]').textContent=String(available.length);
    const hint=accountHint(channel,statuses.get(channel),time);
    preview.hidden=!hint.label;
    preview.textContent=hint.label;
  }
  function draw(){
    const time=now();
    clearTimeout(expiryTimer);
    let next=Infinity;
    for(const node of root.querySelectorAll('[data-composer-account]')){
      const id=node.dataset.composerAccount;
      const status=statuses.get(id)??{state:loading?'loading':'unknown'};
      const hint=accountHint(id,status,time);
      node.hidden=false;
      node.dataset.accountState=hint.state;
      node.textContent=hint.text;
      node.setAttribute('aria-label',hint.description);
      node.closest('label').title=hint.description;
      if(linked(hint.state)&&status.expiresAtMs>time)next=Math.min(next,status.expiresAtMs);
    }
    if(next!==Infinity)expiryTimer=setTimeout(draw,Math.min(next-time,2147483647));
    updateSelection();
    onStatusChange?.();
  }
  function close(){
    controller?.abort();
    controller=null;
    clearTimeout(expiryTimer);
    clearTimeout(deadline);
    statuses.clear();
    bulk.hidden=true;
    preview.hidden=true;
    preview.textContent='';
    for(const node of root.querySelectorAll('[data-composer-account]')){
      node.hidden=true;
      node.textContent='';
      delete node.dataset.accountState;
      node.removeAttribute('aria-label');
      node.closest('label').removeAttribute('title');
    }
  }
  function open(mastodon){
    close();
    generation++;
    const current=controller=new AbortController();
    const {signal}=current;
    const options={siteOrigin,fetcher,signal,now,bind,bindLogin};
    const groups=[...readers,[['mastodon'],async()=>({mastodon:await mastodon})]];
    const stopped=new Promise(resolve=>signal.addEventListener('abort',()=>resolve(null),{once:true}));
    loading=groups.length;
    draw();
    deadline=setTimeout(()=>{
      if(controller!==current)return;
      current.abort();
      loading=0;
      draw();
    },timeoutMs);
    return Promise.all(groups.map(async ([ids,read])=>{
      let result;
      try{result=await Promise.race([read(options),stopped]);}catch{/* Unavailable services remain usable for planning. */}
      if(controller!==current||signal.aborted)return;
      for(const id of ids)statuses.set(id,result?.[id]??{state:'unknown'});
      loading--;
      if(!loading)clearTimeout(deadline);
      draw();
    }));
  }
  bulk.addEventListener('click',()=>{
    if(!controller||loading||bulk.hidden||bulk.disabled)return;
    const time=now(),additions=inputs().filter(input=>eligible(input,time));
    if(additions.length)onSelect(additions);
    updateSelection();
  });
  return {open,close,updateSelection,captureReview,captureLogin,captureMastodonSetup,captureBatchConnections};
}
