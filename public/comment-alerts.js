import {boundedMastodonRequest as request} from './mastodon-request.js';

const names={facebook:'Facebook',instagram:'Instagram',linkedin:'LinkedIn'};
const providers=Object.keys(names);
const key=provider=>'takt.'+provider+'.alerts.v1';
const inbox=provider=>'/comments.html?provider='+provider;

export function changedPosts(posts,since) {
  return posts.filter(post=>post.comments?.some(comment=>Date.parse(comment.time)>since))
    .map(post=>post.id);
}

// Keep only local fingerprints and timestamps. A per-channel maximum timestamp
// alone would skip delayed results from partially unavailable posts.
export function readState(raw){
  try{
    const value=JSON.parse(raw);
    const since=typeof value==='number'?value:value.since;
    if(!Number.isSafeInteger(since)||since<=0)return null;
    const items=Array.isArray(value.items)?value.items.filter(item=>item&&
      typeof item.id==='string'&&/^[a-f0-9]{32}$/.test(item.id)&&Number.isSafeInteger(item.time)&&
      item.time>=since&&typeof item.read==='boolean').slice(0,512):[];
    return {since,items};
  }catch{return null;}
}

export async function collectActivity(posts,since){
  const entries=[];
  const encoder=new TextEncoder();
  for(const post of posts){
    for(const comment of post.comments||[]){
      const time=Date.parse(comment.time);
      if(!post.id||!comment.id||!(time>since))continue;
      const bytes=encoder.encode(JSON.stringify([post.id,comment.id]));
      entries.push(crypto.subtle.digest('SHA-256',bytes).then(hash=>({
        id:Array.from(new Uint8Array(hash,0,16),byte=>byte.toString(16).padStart(2,'0')).join(''),
        time,post:post.id,comment
      })));
    }
  }
  return Promise.all(entries);
}

export function recordActivity(state,entries){
  const known=new Map(state.items.map(item=>[item.id,item]));
  const added=new Set();
  for(const {id,time,post} of entries){
    if(known.has(id)||time<=state.since)continue;
    known.set(id,{id,time,read:false});
    added.add(post);
  }
  const sorted=[...known.values()].sort((a,b)=>b.time-a.time);
  const since=sorted[512]?.time??state.since;
  const visible=new Set(entries.map(entry=>entry.id));
  const items=sorted.slice(0,512).map(item=>({...item,visible:visible.has(item.id)}));
  return {state:{since,items},posts:[...added]};
}

function current(provider){
  try{return readState(localStorage.getItem(key(provider)));}catch{return null;}
}

export function markViewed(provider,ids){
  if(!providers.includes(provider))return false;
  const state=current(provider);
  if(!state)return false;
  for(const item of state.items)if(ids.has(item.id))item.read=true;
  try{localStorage.setItem(key(provider),JSON.stringify(state));return true;}catch{return false;}
}

export async function trackInbox(provider,posts){
  if(!providers.includes(provider))return;
  const start=current(provider);
  if(!start)return;
  const entries=await collectActivity(posts,start.since);
  const latest=current(provider);
  if(!latest||latest.since!==start.since)return;
  const result=recordActivity(latest,entries);
  if(JSON.stringify(latest)!==JSON.stringify(result.state))localStorage.setItem(key(provider),JSON.stringify(result.state));
  const unread=new Set(result.state.items.filter(item=>!item.read).map(item=>item.id));
  const badges=new Map(entries.filter(item=>unread.has(item.id)).map(item=>[item.comment,item.id]));
  return {...result,badges};
}

function install() {
  const button=document.querySelector('[data-comment-alerts]');
  const picker=document.getElementById('inbox-provider');
  const selected=()=>picker?.value||'facebook';
  const desktop=()=>window.Notification?.permission==='granted';
  const running=new Set(), notices=new Set();
  function render(){
    if(picker)for(const option of picker.options){
      const count=current(option.value)?.items.filter(item=>!item.read&&item.visible).length;
      option.textContent=names[option.value]+(count?' · '+count+' neu':'');
    }
    if(!button)return;
    const provider=selected(), active=!!current(provider);
    button.setAttribute('aria-pressed',String(active));
    button.querySelector('span').textContent=active ? desktop()?'Hinweise an':'Hinweise in Takt' : 'Benachrichtigen';
    button.title=active?names[provider]+'-Hinweise ausschalten':'Neue '+names[provider]+'-Kommentare bei geöffnetem Takt melden';
    button.setAttribute('aria-label',button.title);
  }
  function drawNotices(){
    document.getElementById('comment-notice')?.remove();
    if(!notices.size)return;
    const box=document.createElement('aside'), links=document.createElement('div'), close=document.createElement('button');
    box.id='comment-notice';
    box.setAttribute('role','status');
    for(const provider of notices){
      const link=document.createElement('a');
      link.href=inbox(provider);
      link.textContent='Neue '+names[provider]+'-Kommentare';
      links.append(link);
    }
    close.type='button';
    close.textContent='×';
    close.setAttribute('aria-label','Hinweis schließen');
    close.onclick=()=>{notices.clear();box.remove();};
    box.append(links,close);
    document.body.append(box);
  }
  function update(provider,ids,data){
    render();
    if(provider==='facebook')window.dispatchEvent(new CustomEvent('takt-comments',{detail:ids}));
    if(picker?.value===provider)window.dispatchEvent(new CustomEvent('takt-inbox-update',{detail:{provider,data}}));
  }
  function notify(provider,ids,data) {
    update(provider,ids,data);
    if(picker?.value!==provider){
      notices.add(provider);
      drawNotices();
    }
    if(desktop()){
      try {
        const alert=new Notification('Takt · Neue '+names[provider]+'-Kommentare',{tag:'takt-'+provider+'-comments'});
        alert.onclick=()=>{
          window.focus();
          if(!document.querySelector('dialog[open]'))location.assign(inbox(provider));
          alert.close();
        };
      }catch { /* In-app alerts still work without desktop support. */ }
    }
  }
  async function check(provider){
    const start=current(provider);
    if(!start||running.has(provider))return;
    running.add(provider);
    try {
      const service=provider==='linkedin'?'linkedin':'meta';
      const {response,value}=await request('/api/providers/'+service+'/comments?provider='+provider,{
        credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'X-Planner-Request':'1',Accept:'application/json'}
      },{timeoutMs:18000});
      if(!response.ok||value?.provider!==provider||!Array.isArray(value.posts)||current(provider)?.since!==start.since)return;
      const result=await trackInbox(provider,value.posts);
      if(result?.posts.length)notify(provider,result.posts,value);
      else if(result)render();
    }catch { /* A failed poll never acknowledges unseen comments. */ }
    finally { running.delete(provider); }
  }
  function checkAll(exclude){
    for(const provider of providers){
      if(provider===exclude||!current(provider))continue;
      if(navigator.locks)void navigator.locks.request(key(provider),{ifAvailable:true},lock=>lock&&check(provider)).catch(()=>{});
      else void check(provider);
    }
  }
  if(button)button.onclick=async()=>{
    const provider=selected();
    if(!providers.includes(provider))return;
    try {
      const active=!!current(provider);
      if(active)localStorage.removeItem(key(provider));
      else localStorage.setItem(key(provider),String(Date.now()));
      render();
      window.dispatchEvent(new CustomEvent('takt-inbox-state',{detail:provider}));
      if(!active&&window.Notification?.permission==='default'){
        try{await Notification.requestPermission();}catch { /* in-app only */ }
        render();
      }
    }catch {button.querySelector('span').textContent='Speicherung blockiert';}
  };
  picker?.addEventListener('change',()=>{
    notices.delete(selected());
    drawNotices();
    render();
  });
  window.addEventListener('takt-inbox-render',render);
  window.addEventListener('storage',event=>{
    const provider=providers.find(item=>key(item)===event.key);
    if(!provider&&event.key!==null)return;
    if(!event.newValue){
      if(provider)notices.delete(provider);
      else notices.clear();
      drawNotices();
    }
    render();
    const previous=readState(event.oldValue), next=readState(event.newValue);
    if(previous&&next&&next.items.some(item=>!previous.items.some(old=>old.id===item.id)))update(provider,null);
    else if(!previous||!next||next.items.some(item=>item.read&&previous.items.some(old=>old.id===item.id&&!old.read))){
      window.dispatchEvent(new CustomEvent('takt-inbox-state',{detail:provider}));
    }
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkAll();});
  render();
  if(picker)document.addEventListener('DOMContentLoaded',()=>checkAll(picker.value),{once:true});
  else checkAll();
  setInterval(()=>checkAll(),60000);
}
if(typeof document!=='undefined' && location.protocol==='https:')install();
