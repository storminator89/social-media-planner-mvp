import {guideOrigin} from './account-guide-addresses.js';

const key='takt.queue.batch-login';
const singles=['takt.queue.login-post','takt.meta.login-post','takt.instagram.login-post'];
const lifetime=5*60*1000;
const meta=['facebook','instagram'];
const providers=[...meta,'linkedin','threads','pinterest'];
const results=['linked','cancelled','failed'];
const pending=new WeakMap();
const queuePath=ref=>'/#queue?post='+ref.postId;
const current=(browser,origin)=>!browser.opener && guideOrigin(origin) && browser.location.origin===origin;
const live=(expiry,now)=>Number.isSafeInteger(now) && now>=0 && Number.isSafeInteger(expiry) &&
  expiry>now && expiry<=now+lifetime;

function reference({postId,channelId,provider,revision},expiresAtMs,now) {
  if (!providers.includes(provider) || channelId!==provider || typeof postId!=='string' ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(postId) || !Number.isSafeInteger(revision) || revision<0 ||
      !live(expiresAtMs,now)) return null;
  return {postId,channelId,provider,revision,expiresAtMs};
}

export function forgetBatchLogin(browser) {
  pending.delete(browser);
  try { browser.sessionStorage.removeItem(key); } catch { /* Optional tab storage. */ }
}

function store(browser,value) {
  const storage=browser.sessionStorage;
  if (storage.getItem(key)!=null || singles.some(id=>storage.getItem(id)!=null)) return false;
  const encoded=JSON.stringify(value);
  try {
    storage.setItem(key,encoded);
    if (storage.getItem(key)===encoded) return true;
  } catch { /* A partial write must not become a later return. */ }
  forgetBatchLogin(browser);
  return false;
}

// Keep the full set of OAuth clients out of the Meta callback page.
export function storeBatchLogin(browser,row,route,now,clearPrevious) {
  if (!current(browser,browser.location.origin)) return false;
  const ref=reference(row,now+lifetime,now);
  if (!ref || route!=='start' && !(ref.provider==='instagram' && ['instagram','upgrade'].includes(route))) return false;
  clearPrevious(browser);
  return store(browser,{...ref,route});
}

// Remove even malformed or mismatched hints before examining the callback.
function take(browser,origin,now) {
  const storage=browser.sessionStorage;
  let raw;
  try { raw=storage.getItem(key); } finally { storage.removeItem(key); }
  if (typeof raw!=='string' || !raw || raw.length>512 || !current(browser,origin) ||
      storage.getItem(key)!=null || singles.some(id=>storage.getItem(id)!=null)) return null;
  const value=JSON.parse(raw);
  const ref=reference(value,value.expiresAtMs,now);
  if (!ref) return null;
  const {provider}=ref;
  if (meta.includes(provider) && Object.hasOwn(value,'outcome')) {
    const outcomes=provider==='instagram'?[...results,'no_instagram','permissions','no_targets']:[...results,'permissions','no_targets'];
    if (!outcomes.includes(value.outcome)) return null;
    const staged={...ref,outcome:value.outcome};
    return raw===JSON.stringify(staged)?staged:null;
  }
  const route=value.route;
  if (route!=='start' && !(provider==='instagram' && ['instagram','upgrade'].includes(route))) return null;
  return raw===JSON.stringify({...ref,route})?{ref,route}:null;
}

export function consumeBatchLogin(browser,siteOrigin,now=Date.now()) {
  try {
    const saved=take(browser,siteOrigin,now);
    if (!saved) return null;
    const href=browser.location.href;
    if (saved.outcome) return href===siteOrigin+queuePath(saved)?Object.freeze(saved):null;
    const {ref}=saved;
    if (meta.includes(ref.provider)) return null;
    const outcome=results.find(value=>href===siteOrigin+'/?'+ref.provider+'='+value+'#connections');
    return outcome?Object.freeze({...ref,outcome}):null;
  } catch { return null; }
}

export function takeMetaBatchLogin(browser,siteOrigin,now=Date.now()) {
  try {
    const saved=take(browser,siteOrigin,now);
    if (!saved?.ref || !meta.includes(saved.ref.provider)) return null;
    const {ref,route}=saved;
    const direct=route==='instagram';
    const outcomes=[...results];
    if (!direct) {
      outcomes.push('permissions','no_targets');
      if (route==='start') outcomes.push('choose');
      if (ref.provider==='instagram') outcomes.push('no_instagram');
    }
    const href=browser.location.href;
    const base=siteOrigin+'/meta.html?'+(direct?'instagram':'meta')+'=';
    const outcome=outcomes.find(value=>['','#_','#_=_'].some(hash=>href===base+value+hash));
    if (!outcome) return null;
    const result=Object.freeze({...ref,outcome});
    pending.set(browser,{ref:result,siteOrigin,href,clean:siteOrigin+'/meta.html'+(direct?'?channel=instagram':'')});
    return result;
  } catch { return null; }
}

// A Page choice may take time. Only this document's original reference can
// stage the Queue return, once, without restarting its five-minute deadline.
export function continueMetaBatchLogin(browser,ref,outcome,now=Date.now()) {
  const saved=pending.get(browser);
  if (!saved || ref!==saved.ref) return null;
  pending.delete(browser);
  try {
    if (!current(browser,saved.siteOrigin) || !live(ref.expiresAtMs,now) ||
        ![saved.href,saved.clean].includes(browser.location.href) ||
        (ref.outcome==='choose'?!results.includes(outcome):outcome!==ref.outcome)) return null;
    return store(browser,{...ref,outcome})?queuePath(ref):null;
  } catch { return null; }
}
