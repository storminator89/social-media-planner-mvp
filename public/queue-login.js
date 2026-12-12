import {isProviderSiteOrigin} from './provider-setup.js';
import {rememberPost,metaHandoffReference} from './meta-handoff.js';
import {readQueueSocialLogins,startQueueSocialLogin} from './queue-login-social.js';
import {isInstagramUpgrade,readQueueMetaLogins,startQueueMetaLogin} from './queue-login-meta.js';
import {readQueueVideoLogins,startQueueVideoLogin} from './queue-login-video.js';

const key='takt.queue.login-post';
const lifetime=5*60*1000;
const declined=new WeakMap();
const meta=['instagram','facebook'];
const video=['youtube','linkedin'];
const social=['threads','pinterest','reddit','tiktok','bluesky'];
const rootProviders=[...video,...social];
const allowed=[...rootProviders,...meta];
const isId=value=>typeof value==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);

export function queueLoginProviders(state,journal) {
  const channels=new Map(state.channels.filter(c=>c.enabled!==false).map(c=>[c.id,c.platform??c.id]));
  const known=new Set([...(journal.readyProviders??[]),...(journal.renewableProviders??[]).map(item=>item.provider)]);
  const requested=new Set();
  for(const post of state.posts){
    if (!['draft','scheduled'].includes(post.status) || post.planningStatus?.kind==='review') continue;
    for(const id of post.channels){
      const provider=channels.get(id);
      if(allowed.includes(provider) && !known.has(provider)) requested.add(provider);
    }
  }
  return [...requested];
}

// Only local, authenticated status reads. No authorization attempts or API costs on queue load.
export async function readQueueLogins(providers,options) {
  const groups=[[meta,readQueueMetaLogins],[video,readQueueVideoLogins],[social,readQueueSocialLogins]];
  // Keep the diagnostics separate from the authorization routes. A cancelled
  // refresh must not leave the next Queue with a stale setup warning.
  const issues=new Map();
  const checks=typeof options.onIssue==='function'?{...options,onIssue:(id,issue)=>issues.set(id,issue)}:options;
  const reads=groups.filter(([ids])=>ids.some(id=>providers.includes(id))).map(([,read])=>read(checks,providers));
  const results=await Promise.allSettled(reads);
  if(options.signal?.aborted) return {};
  const routes=Object.assign({},...results.filter(result=>result.status==='fulfilled').map(result=>result.value));
  for(const [id,issue] of issues)if(!Object.hasOwn(routes,id))options.onIssue(id,issue);
  return routes;
}

export async function startQueueLogin({provider,route},options) {
  if(!isProviderSiteOrigin(options.siteOrigin) || !allowed.includes(provider) ||
      !(route==='start'||provider==='instagram' && (route==='instagram'||isInstagramUpgrade(route)))) throw Error('Verbindung nicht verfügbar.');
  options.signal?.throwIfAborted();
  const url=await (meta.includes(provider) ? startQueueMetaLogin(provider,options,route) :
    video.includes(provider) ? startQueueVideoLogin(provider,options) : startQueueSocialLogin(provider,options));
  options.signal?.throwIfAborted();
  return url;
}

function reference({postId,channelId,revision,provider}) {
  if (!isId(postId) || !isId(channelId) || !Number.isSafeInteger(revision) || revision<0 || !allowed.includes(provider)) return null;
  return {postId,channelId,revision,provider};
}

export function forgetQueueLogin(browser) {
  declined.delete(browser);
  try { browser.sessionStorage.removeItem(key); } catch { /* Storage is optional for login. */ }
  rememberPost(browser,null,false);
  rememberPost(browser,null,true);
}

// Persist only a short-lived navigation hint in this tab, never post content, a URL or credentials.
export function rememberQueueLogin(browser,selection,now=Date.now()) {
  forgetQueueLogin(browser);
  const ref=reference(selection);
  if(!ref) return;
  if(meta.includes(ref.provider)){
    const href=metaHandoffReference(ref.postId,ref.channelId,ref.revision);
    rememberPost(browser,new URL(href,browser.location.origin).hash,selection.route==='instagram',
      selection.provider==='instagram' && isInstagramUpgrade(selection.route));
    return;
  }
  try {
    browser.sessionStorage.setItem(key,JSON.stringify({...ref,expiresAtMs:now+lifetime}));
  } catch { /* Without session storage the provider returns to Connections as usual. */ }
}

// A landing URL by itself is never evidence of a grant. Consume the hint once, before
// the account controls clean the query. A fresh planner read and receipts must still agree.
export function consumeQueueLogin(browser,siteOrigin,now=Date.now(),onReturn) {
  declined.delete(browser);
  try {
    const saved=browser.sessionStorage.getItem(key);
    browser.sessionStorage.removeItem(key);
    if(typeof saved!=='string' || !saved || saved.length>512 || browser.opener || !isProviderSiteOrigin(siteOrigin)) return null;
    const value=JSON.parse(saved);
    const ref=reference(value);
    if(!ref || !rootProviders.includes(ref.provider) || Object.keys(value).sort().join(',')!=='channelId,expiresAtMs,postId,provider,revision' ||
       !Number.isSafeInteger(now) || now<0 || !Number.isSafeInteger(value.expiresAtMs) ||
       value.expiresAtMs<=now || value.expiresAtMs>now+lifetime) return null;
    const href=browser.location.href, landing=siteOrigin+'/?'+ref.provider+'=';
    if(href===landing+'linked#connections') return ref;
    // A cancellation or failure may offer a link back to the post.
    // An uncertain outcome stays in Connections for a status check.
    if(typeof onReturn==='function' && (href===landing+'cancelled#connections' || href===landing+'failed#connections')){
      declined.set(browser,{ref:Object.freeze(ref),siteOrigin,expiresAtMs:value.expiresAtMs});
      onReturn(ref);
    }
    return null;
  } catch { return null; }
}

// Keep a declined attempt only in this page, bound to the exact callback and
// planner variant. A second explicit login can reuse the original deadline.
export function createQueueLoginRetry(browser,ref,{current,onClear,now=Date.now}) {
  const hint=declined.get(browser);
  if(!hint || hint.ref!==ref) return null;
  const {siteOrigin,expiresAtMs}=hint;
  let selected=false;
  const timer=setTimeout(clear,Math.max(0,expiresAtMs-now()));
  timer.unref?.();
  function clear(){
    clearTimeout(timer);
    if(declined.get(browser)!==hint) return;
    declined.delete(browser);
    if(!selected)onClear?.();
  }
  function valid(){
    const time=now();
    return declined.get(browser)===hint && !browser.opener && !browser.document.hidden &&
      browser.location.href===siteOrigin+'/#connections' && Number.isSafeInteger(time) &&
      time>=0 && expiresAtMs>time && expiresAtMs<=time+lifetime && current(ref);
  }
  // The pending start can finish only once and only on this same view.
  function prepare(posting){
    const fresh=valid();
    clear();
    if(!fresh)throw Error('Anmeldung nicht mehr aktuell.');
    if(posting!==true)return;
    const saved=JSON.stringify({...ref,expiresAtMs});
    try{
      if(browser.sessionStorage.getItem(key)!==null) return;
      browser.sessionStorage.setItem(key,saved);
      return ()=>{
        try {
          if(browser.sessionStorage.getItem(key)===saved)browser.sessionStorage.removeItem(key);
        } catch { /* Storage may have become unavailable. */ }
      };
    } catch { /* Continue without a return hint when storage is disabled. */ }
  }
  return {
    clear,
    get ref(){return !selected&&valid()?ref:null;},
    // Reserve once on the click. Failed login requests cannot re-use it.
    select(provider){
      if(selected || provider!==ref.provider || !valid()) return clear();
      selected=true;
      onClear?.();
      return prepare;
    }
  };
}
