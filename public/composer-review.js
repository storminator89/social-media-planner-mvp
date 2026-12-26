import {plannerRevision} from './planner-revision.js';
import {composerReviewHref,composerReviewHistoryReady,composerLoginSelection,composerXChoice,matchingComposerSelection,sameComposerRoute} from './queue-delivery.js';
import {openXComposer} from './editorial-handoff.js';
import {startQueueLogin,rememberQueueLogin,forgetQueueLogin} from './queue-login.js';
import {rememberMastodonReview} from './mastodon-review-intent.js';
import {batchCandidates,batchConnections,immediateCandidates} from './queue-batch-candidates.js';
import {CHANNELS,BLUESKY_MAX_IMAGES,blueskyImageType,metaMediaSupported,pinterestImageType} from './data-client/planner-targets.mjs';

// The editor can contain unsaved files. Check their type here, then check
// the stored sizes, metadata and channel text on the confirmed planner record.
export function loginSupportsMedia(provider,items) {
  if (!Array.isArray(items)) return false;
  const type=items[0]?.type;
  switch(provider) {
    case 'facebook':
    case 'instagram':
      return items.length===0 ? provider==='facebook' : items.length===1 && metaMediaSupported(provider,type);
    case 'pinterest': return items.length===1 && pinterestImageType(type);
    case 'youtube':
    case 'tiktok': return items.length===1 && ['video/mp4','video/webm'].includes(type);
    case 'bluesky': return items.length<=BLUESKY_MAX_IMAGES && items.every(item=>blueskyImageType(item?.type));
    case 'linkedin': return items.length===0 || items.length===1 && (pinterestImageType(type)||type==='video/mp4');
    case 'mastodon':
    case 'threads':
    case 'reddit': return items.length===0;
    default: return false;
  }
}

function matches(ids,providers) {
  return Array.isArray(ids) && ids.length===providers.length &&
    new Set(ids).size===ids.length && providers.every(id=>ids.includes(id));
}

// Only the explicitly labelled provider button can enter an external path.
export function createComposerConnection(ticket,options) {
  if (ticket?.provider==='mastodon') {
    // Registration and writing each require a separate disclosure and consent
    // on the local Mastodon page. No grant, text transfer or external redirect.
    if (!['profile','writing'].includes(ticket.route) || typeof ticket.verify!=='function') return null;
    return createTransition({providers:['mastodon'],current:ticket.current,
      verify:({signal})=>ticket.verify({signal})},'review',options,ticket.selection);
  }
  if (ticket?.provider==='x') {
    if (ticket.selection!==undefined || ticket.route!=='intent' || typeof ticket.matchesText!=='function') return null;
    return createTransition(ticket,'x',options);
  }
  return createTransition(ticket,'login',options,ticket?.selection);
}

export function createComposerReview(ticket,options) {
  return createTransition(ticket,'review',options);
}

export function createComposerImmediateReview(ticket,options) {
  if (!Array.isArray(ticket?.providers) || ticket.providers.length<2 || ticket.routes) return null;
  return createTransition(ticket,'immediate',options);
}

// This transition only opens a local account chooser. Each OAuth redirect
// requires its own, later click on the corresponding provider.
export function createComposerAccountReview(ticket,options) {
  const {providers,routes}=ticket??{};
  if (!Array.isArray(providers) || providers.length<2 || !routes || typeof routes!=='object' ||
      Reflect.ownKeys(routes).length!==providers.length ||
      !providers.every(id=>Object.hasOwn(routes,id)) ||
      !providers.some(id=>routes[id]!=='linked')) return null;
  return createTransition(ticket,'accounts',options);
}

function matchingConnections(ticket,state,snapshot,postId,getStoredMediaSize) {
  const rows=batchConnections(state,snapshot,postId,{getStoredMediaSize});
  return matches(rows.map(row=>row.channelId),ticket.providers) && rows.every(({provider,route})=>{
    const expected=ticket.routes[provider];
    return expected==='linked'?route==='linked':sameComposerRoute(expected,route);
  });
}

// Start observing immediately, even while the workspace is still saving. A
// second interaction cancels the transition without cancelling the save.
function createTransition(ticket,mode,{browser=globalThis.window,fetcher=globalThis.fetch,timeoutMs=mode==='login'?20000:10000}={},selection) {
  // A tab authorizes a single connection, never a batch of redirects.
  // Keep the full set in memory to compare the saved record before every step.
  if (selection!==undefined) {
    if (!Array.isArray(selection) || selection.length<2 || selection.length>CHANNELS.length) return null;
    selection=Object.freeze([...selection]);
  }
  const local=mode==='review' || mode==='accounts' || mode==='immediate';
  const providers=local?ticket?.providers:[ticket?.provider];
  if ((mode!=='review' && browser.opener) || (!local && (!ticket?.route || !ticket.provider))) return null;
  if (!Array.isArray(providers) || !providers.length || providers.length>5 ||
      providers.includes('x')!==(mode==='x') || new Set(providers).size!==providers.length || browser.document.hidden) return null;
  if (mode==='x' && browser.navigator?.userActivation?.isActive!==true) return null;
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
  async function open({state,postId,history,current,getStoredMediaSize,openSingle,openBatch,openImmediate,openAccounts,onChanged,onLoginBlocked,onPlanUnavailable,onXExpired}) {
    if (used || signal.aborted) return false;
    used=true;
    try {
      if (!Number.isSafeInteger(state?.revision) || state.revision<1) return false;
      const refs=providers.map(provider=>({postId,channelId:provider,provider,revision:state.revision}));
      const target=selection?{...refs[0],selection}:refs[0];
      const active=snapshot=>!signal.aborted && !browser.document.hidden && current(snapshot) && ticket.current() &&
        (!selection || matchingComposerSelection(state,state.posts.find(item=>item.id===postId),target));
      if (!active()) return false;
      const post=state.posts.find(item=>item.id===postId);
      if ((!selection && !matches(post?.channels,providers)) || !['draft','scheduled'].includes(post.status) ||
          providers.length>1 && post.status!==(mode==='immediate'?'draft':'scheduled')) return false;
      const snapshot=await Promise.race([history,stopped]);
      if (!snapshot?.batchLoaded || !active(snapshot)) return false;
      const confirmed=async()=>{
        const revision=await Promise.race([plannerRevision(fetcher,signal).catch(()=>null),stopped]);
        if (!active(snapshot)) return false;
        if (revision===null) {
          onPlanUnavailable?.();
          return false;
        }
        if (revision===state.revision) return true;
        onChanged?.();
        return false;
      };
      if (mode==='x') {
        // Only this click allows the exact saved text to leave the app.
        // If activation has lapsed, keep the manual action in the Queue.
        const choice=()=>composerXChoice(state,snapshot,refs[0]);
        const original=choice();
        if (!original || !ticket.matchesText(original.text) || !await confirmed() || !active(snapshot)) return false;
        const latest=choice();
        if (!latest || !ticket.matchesText(latest.text)) return false;
        if (browser.navigator.userActivation.isActive!==true) {
          onXExpired?.();
          return false;
        }
        return openXComposer(browser.document,latest);
      }
      if (mode==='login') {
        const [ref]=refs;
        const selected=()=>composerLoginSelection(state,snapshot,target,ticket.route,getStoredMediaSize);
        const blocked=()=>{
          if (active(snapshot)) onLoginBlocked?.();
          return false;
        };
        const selection=selected();
        if (!selection) return blocked();
        if (!await confirmed() || !active(snapshot) || selected()?.href!==selection.href) return false;
        // The provider-specific handler re-reads the exact route before /start
        // and validates the authorization URL. Never take it from the DOM.
        const options={siteOrigin:browser.location.origin,fetcher,signal};
        let authorization;
        try {authorization=await Promise.race([startQueueLogin(selection,options),stopped]);}
        catch {return blocked();}
        if (!authorization || !active(snapshot) || !await confirmed() || !active(snapshot)) return false;
        if (selected()?.href!==selection.href) return blocked();
        rememberQueueLogin(browser,{...ref,route:ticket.route});
        try {browser.top.location.href=authorization;}
        catch {
          forgetQueueLogin(browser);
          return blocked();
        }
        return true;
      }
      const accountsMatch=()=>matchingConnections(ticket,state,snapshot,postId,getStoredMediaSize);
      if (mode==='accounts' ? !accountsMatch() : !refs.every(ref=>composerReviewHistoryReady(state,snapshot,ref))) return false;
      let proof;
      const verified=ticket.verify({signal,onMastodonVerified:value=>{proof=value;}});
      if (await Promise.race([verified,stopped])!==true || !active(snapshot)) return false;
      if (!await confirmed() || !active(snapshot)) return false;
      if (mode==='accounts') return accountsMatch() && openAccounts()===true;
      if (providers.length===1) {
        const href=composerReviewHref(state,snapshot,target,getStoredMediaSize);
        if (!href) return false;
        const remembered=providers[0]==='mastodon' && rememberMastodonReview(browser,href,proof);
        try {openSingle(href,providers[0]);}
        catch {
          if (remembered) rememberMastodonReview(browser,null,null);
          return false;
        }
      } else {
        const read=mode==='immediate'?immediateCandidates:batchCandidates;
        const items=read(state,snapshot,postId,{getStoredMediaSize});
        if (!matches(items.map(item=>item.channelId),providers) ||
            !refs.every(ref=>composerReviewHistoryReady(state,snapshot,ref))) return false;
        if (mode==='immediate') openImmediate(items.length);
        else openBatch(items.length);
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
