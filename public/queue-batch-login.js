import {plannerRevision} from './planner-revision.js';
import {isProviderSiteOrigin} from './provider-setup.js';
import {isInstagramUpgrade} from './queue-login-meta.js';
import {scheduleLocalTime} from './workflows/posting-schedules.mjs';
import {startQueueLogin,forgetQueueLogin} from './queue-login.js';
import {consumeBatchLogin,forgetBatchLogin,storeBatchLogin} from './queue-batch-return.js';

// Keep a navigation hint only. The planner must re-read accounts, revision and
// receipts on return. No appointment, credential or draft goes into storage.
export function rememberBatchLogin(browser,row,now=Date.now()) {
  forgetBatchLogin(browser);
  try {
    if (typeof row.scheduledAt!=='string') return false;
    const due=Date.parse(row.scheduledAt);
    if (new Date(due).toISOString()!==row.scheduledAt || due<now+60000 || due>now+30*86400000) return false;
    scheduleLocalTime(row.scheduledAt,row.timezone);
    let route=row.route;
    if (route!=='start') {
      if (row.provider!=='instagram') return false;
      if (isInstagramUpgrade(route) && route.expiresAtMs>now) route='upgrade';
      else if (route!=='instagram') return false;
    }
    return storeBatchLogin(browser,row,route,now,forgetQueueLogin);
  } catch { return false; }
}

function inPlanner(browser) {
  return !browser.opener && browser.top===browser && !browser.document.hidden &&
    isProviderSiteOrigin(browser.location.origin);
}

// A request that outlives the dialog cannot navigate, even when the underlying
// transport ignores cancellation. Expiry is separate from the OAuth return TTL.
async function bounded(signal,timeoutMs,run) {
  if(signal.aborted)return false;
  const controller=new AbortController();
  const active=AbortSignal.any([signal,controller.signal]);
  const stop=new Promise(resolve=>active.addEventListener('abort',()=>resolve(false),{once:true}));
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{return await Promise.race([run(active),stop]);}
  catch{return false;}
  finally{clearTimeout(timer);controller.abort();}
}

export function startBatchConnection(row,{signal,current,browser=window,fetcher=globalThis.fetch,timeoutMs=20000}) {
  return bounded(signal,timeoutMs,async active=>{
    const valid=()=>!active.aborted && inPlanner(browser) && current(row);
    if(!valid() || row.provider!==row.channelId || !['facebook','instagram','threads','linkedin','pinterest'].includes(row.provider) ||
        row.route==='linked'||!Number.isSafeInteger(row.revision)||row.revision<0)return false;
    const confirmed=async()=>await plannerRevision(fetcher,active)===row.revision && valid();
    if(!await confirmed())return false;
    // The existing provider clients check the exact route, permissions and
    // authorization URL. Never take a URL or grant reference from the button.
    const url=await startQueueLogin(row,{siteOrigin:browser.location.origin,signal:active,fetcher});
    if(!valid()||!await confirmed()||!rememberBatchLogin(browser,row))return false;
    try{browser.top.location.href=url;return true;}
    catch{forgetBatchLogin(browser);return false;}
  });
}

// Bind one initial callback to one freshly loaded queue. Never reopen a dialog
// from a bare deep link, a repeated page load or after the user has moved on.
export function captureBatchConnection(browser,{now=Date.now,fetcher=globalThis.fetch,timeoutMs=20000}={}) {
  const ref=consumeBatchLogin(browser,browser.location.origin,now());
  if(!ref||!inPlanner(browser))return null;
  try{browser.history.replaceState(browser.history.state,'','/#queue?post='+ref.postId);}
  catch{return null;}
  const controller=new AbortController(),{signal}=controller;
  const cancel=()=>controller.abort();
  const options={capture:true,passive:true,signal};
  for(const name of ['pagehide','hashchange','popstate','pointerdown','keydown','click','touchstart','input','wheel'])
    browser.addEventListener(name,cancel,options);
  browser.document.addEventListener('visibilitychange',cancel,options);
  let used=false;
  async function resume(history,{current,open,unavailable}) {
    if(used||signal.aborted)return false;
    used=true;
    try{
      return await bounded(signal,timeoutMs,async active=>{
        const valid=()=>!active.aborted&&inPlanner(browser)&&ref.expiresAtMs>now();
        const snapshot=await history;
        if(!valid()||!snapshot?.batchLoaded||!current(snapshot))return false;
        const revision=snapshot.plannerState?.revision;
        const latest=revision===ref.revision?await plannerRevision(fetcher,active).catch(()=>null):null;
        if(!valid()||!current(snapshot))return false;
        if(latest!==ref.revision||snapshot.plannerState.revision!==ref.revision){
          unavailable();
          return false;
        }
        return open(ref,snapshot);
      });
    }finally{cancel();}
  }
  return {resume,cancel,get active(){return !signal.aborted;}};
}
