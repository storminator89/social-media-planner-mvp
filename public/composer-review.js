import {composerReviewHref,composerReviewHistoryReady} from './queue-delivery.js';
import {rememberMastodonReview} from './mastodon-review-intent.js';
import {batchCandidates} from './queue-batch-candidates.js';

async function plannerRevision(fetcher,signal) {
  const response=await fetcher('/api/planner/revision',{
    signal,credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{Accept:'application/json','X-Planner-Request':'1'}
  });
  if (response.status!==200 || response.redirected ||
      response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json') return null;
  const body=await response.json();
  return Number.isSafeInteger(body?.revision) && body.revision>=0 && Object.keys(body).length===1 ? body.revision : null;
}

function matches(ids,providers) {
  return Array.isArray(ids) && ids.length===providers.length &&
    new Set(ids).size===ids.length && providers.every(id=>ids.includes(id));
}

// The click authorises one transition to an internal preview. Start observing
// immediately, even while the workspace is still saving. A second interaction
// leaves control with the user, without cancelling the actual save.
export function createComposerReview(ticket,{browser=globalThis.window,fetcher=globalThis.fetch,timeoutMs=10000}={}) {
  const providers=ticket?.providers;
  if (!Array.isArray(providers) || !providers.length || providers.length>5 ||
      providers.includes('x') || new Set(providers).size!==providers.length || browser.document.hidden) return null;
  const controller=new AbortController(),{signal}=controller;
  const cancel=()=>controller.abort();
  const timer=setTimeout(cancel,timeoutMs);
  const stopped=new Promise(resolve=>signal.addEventListener('abort',()=>{
    clearTimeout(timer);
    resolve(null);
  },{once:true}));
  for (const event of ['pagehide','popstate','hashchange','pointerdown','click','keydown','input','wheel','touchstart']) {
    browser.addEventListener(event,cancel,{capture:true,passive:true,signal});
  }
  browser.document.addEventListener('visibilitychange',cancel,{capture:true,signal});
  let used=false;
  async function open({state,postId,history,current,getStoredMediaSize,openSingle,openBatch,onChanged}) {
    if (used || signal.aborted) return false;
    used=true;
    const active=snapshot=>!signal.aborted && !browser.document.hidden && current(snapshot) && ticket.current();
    try {
      if (!active() || !Number.isSafeInteger(state.revision) || state.revision<1) return false;
      const post=state.posts.find(item=>item.id===postId);
      if (!matches(post?.channels,providers) || !['draft','scheduled'].includes(post.status) ||
          providers.length>1 && post.status!=='scheduled') return false;
      const snapshot=await Promise.race([history,stopped]);
      if (!snapshot?.batchLoaded || !active(snapshot)) return false;
      const refs=providers.map(provider=>({postId,channelId:provider,provider,revision:state.revision}));
      if (!refs.every(ref=>composerReviewHistoryReady(state,snapshot,ref))) return false;
      let proof;
      const verified=ticket.verify({signal,onMastodonVerified:value=>{proof=value;}});
      if (await Promise.race([verified,stopped])!==true || !active(snapshot)) return false;
      const revision=await Promise.race([plannerRevision(fetcher,signal),stopped]);
      if (revision===null || !active(snapshot)) return false;
      if (revision!==state.revision) {
        onChanged?.();
        return false;
      }
      if (providers.length===1) {
        const href=composerReviewHref(state,snapshot,refs[0],getStoredMediaSize);
        if (!href) return false;
        const remembered=providers[0]==='mastodon' && rememberMastodonReview(browser,href,proof);
        try {openSingle(href,providers[0]);}
        catch {
          if (remembered) rememberMastodonReview(browser,null,null);
          return false;
        }
      } else {
        const items=batchCandidates(state,snapshot,postId,{getStoredMediaSize});
        if (!matches(items.map(item=>item.channelId),providers) ||
            !refs.every(ref=>composerReviewHistoryReady(state,snapshot,ref))) return false;
        openBatch(items.length);
      }
      return true;
    } catch {
      return false;
    } finally {
      cancel();
    }
  }
  return {cancel,open};
}
