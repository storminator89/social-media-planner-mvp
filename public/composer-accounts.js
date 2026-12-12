import {readComposerMeta} from './composer-accounts-meta.js';
import {readComposerSocial} from './composer-accounts-social.js';
import {readComposerVideo} from './composer-accounts-video.js';
import {isProviderSiteOrigin} from './provider-setup.js';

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

// Read in parallel. The editor remains usable during a failed or slow status check.
// Never re-render the input fields or copy account information into the post.
export function createComposerAccounts({root,bulk,preview,siteOrigin,allowed,onSelect,
    fetcher=globalThis.fetch,now=Date.now,timeoutMs=10000}){
  if(!isProviderSiteOrigin(siteOrigin))return null;
  let controller,expiryTimer,deadline,previewChannel,loading;
  const statuses=new Map();
  const inputs=()=>[...root.querySelectorAll('input[name=channels]')];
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
    const current=controller=new AbortController();
    const {signal}=current;
    const options={siteOrigin,fetcher,signal,now};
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
  return {open,close,updateSelection};
}
