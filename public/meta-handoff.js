import {metaMediaSupported} from './data-client/planner-targets.mjs';
import {isProviderSiteOrigin} from './provider-setup.js';

const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const supported = ['facebook','instagram'];

export function canSendMetaMedia(provider,media) {
  if(!supported.includes(provider)) return false;
  if(!media.length) return provider === 'facebook';
  return media.length === 1 && metaMediaSupported(provider,media[0].type) &&
    /^[A-Za-z0-9_-]{1,100}$/.test(media[0].id ?? '') && media[0].url === '/api/planner/media/' + media[0].id;
}

export function metaHandoffReference(postId,channelId,revision) {
  if (typeof postId !== 'string' || typeof channelId !== 'string' ||
      !idPattern.test(postId) || !idPattern.test(channelId) || !Number.isSafeInteger(revision) || revision < 0) return null;
  return '/meta.html#' + new URLSearchParams({planner:postId,channel:channelId,revision:String(revision)});
}

export function readMetaHandoff(hash) {
  const params = new URLSearchParams(hash.slice(1));
  const [id,channelId,rawRevision] = ['planner','channel','revision'].map(key => params.get(key));
  const revision = Number(rawRevision);
  if ([...params.keys()].sort().join(',') !== 'channel,planner,revision' || !/^\d+$/.test(rawRevision ?? '') ||
      !metaHandoffReference(id,channelId,revision)) throw Error('Diese Planer-Übergabe ist ungültig.');
  return {id,channelId,revision};
}

export function savedMetaPost(state,{id,channelId,revision}) {
  if (state?.revision !== revision) throw Error('Der Planerstand hat sich geändert. Öffne den Beitrag erneut im Planer.');
  const post = state.posts?.find(item => item.id === id);
  const provider = state.channels?.find(item => item.id === channelId && item.enabled !== false)?.platform;
  const variant = post?.variants?.find(item => item.channelId === channelId);
  if (!['draft','planned'].includes(post?.stage) || !supported.includes(provider) ||
      supported.includes(channelId) && provider !== channelId || !variant || typeof variant.body !== 'string') {
    throw Error('Der gespeicherte Beitrag ist für diesen Meta-Kanal nicht verfügbar.');
  }
  if (variant.format !== 'post' || !Array.isArray(variant.mediaIds) || variant.mediaIds.length > 1 ||
      variant.mediaIds.some(value => typeof value !== 'string' || !idPattern.test(value))) {
    throw Error('Dieser Beitrag enthält ein Format oder mehrere Medien, die der Meta-Dialog nicht übernimmt.');
  }
  return {provider,text:variant.body,mediaId:variant.mediaIds[0] ?? null};
}

export function metaPublicationSource(saved,reference,input) {
  if (!saved || saved.provider !== input.provider || saved.text !== input.text || saved.mediaId !== input.mediaId) return null;
  return {postId:reference.id,channelId:reference.channelId,revision:reference.revision};
}

const loginPost = direct => direct ? 'takt.instagram.login-post' : 'takt.meta.login-post';
const LOGIN_TTL = 5 * 60 * 1000;
const live = (expiresAtMs,now) => Number.isSafeInteger(now) && now >= 0 && Number.isSafeInteger(expiresAtMs) &&
  expiresAtMs > now && expiresAtMs <= now + LOGIN_TTL;

// Starting a standalone login supersedes an older draft handoff in this tab.
// This optional UI hint can only preselect a separately verified account.
export function rememberMetaAccount(browser,target) {
  try {
    browser.sessionStorage.removeItem(loginPost(false));
    if (target === 'instagram') browser.sessionStorage.setItem(loginPost(false),
      JSON.stringify({target,expiresAtMs:Date.now()+LOGIN_TTL}));
  } catch { /* The account can still be selected manually. */ }
}

// Keep only the original post reference in this tab while the provider handles login.
export function rememberPost(browser,handoff,direct=false,upgrade=false,expiresAtMs=Date.now()+LOGIN_TTL) {
  try {
    browser.sessionStorage.removeItem(loginPost(direct));
    if (!handoff || !live(expiresAtMs,Date.now())) return;
    const reference = readMetaHandoff(handoff);
    browser.sessionStorage.setItem(loginPost(direct),JSON.stringify({...reference,
      ...!direct && upgrade && {upgrade:true},expiresAtMs}));
  } catch { /* Login also works with storage disabled. */ }
}

// A retry is only a candidate for the next explicit login, never a restored editor.
// The tab hint has no separate provider field, so ambiguous channel aliases stay navigation-only.
export function metaRetryHandoff(retry,readiness,direct,now=Date.now()) {
  if (!retry || retry.direct !== direct || !live(retry.expiresAtMs,now) ||
      !readiness?.canStart || !readiness.publishingEnabled || !supported.includes(retry.channelId)) return null;
  if (direct && retry.channelId !== 'instagram') return null;
  if (retry.channelId === 'instagram' && (readiness.directInstagram || readiness.instagramMediaUnavailable ||
      !(readiness.instagramPublishingEnabled || !direct && readiness.instagramDiscoveryEnabled))) return null;
  const href = metaHandoffReference(retry.id,retry.channelId,retry.revision);
  return href && href.slice(href.indexOf('#'));
}

export function restorePost(browser,url,outcome,direct,onReturn) {
  try {
    const saved = browser.sessionStorage.getItem(loginPost(direct));
    browser.sessionStorage.removeItem(loginPost(direct));
    if (!saved || saved.length>512 || browser.opener || url.hash) return;
    const origin = browser.location.origin;
    if (!isProviderSiteOrigin(origin) || url.href !== origin+'/meta.html?'+(direct?'instagram':'meta')+'='+outcome) return;
    const failed = ['cancelled','failed'].includes(outcome);
    const refused = failed || !direct && ['no_targets','permissions'].includes(outcome);
    const resume = outcome === 'linked' || !direct && ['choose','no_instagram'].includes(outcome);
    if (!refused && !resume) return;
    const hint = JSON.parse(saved);
    const {id,channelId,revision,expiresAtMs,target,upgrade} = hint;
    if (!live(expiresAtMs,Date.now())) return;
    const fields = Object.keys(hint).length;
    if (!direct && resume && target === 'instagram' && fields === 2) return 'instagram';
    const isUpgrade = !direct && upgrade === true;
    const reference = metaHandoffReference(id,channelId,revision);
    if (!reference || fields !== (isUpgrade ? 5 : 4)) return;
    // Only an upgrade can resume immediately because its Page grant survives.
    // Missing permissions or targets require a new selection from the planner.
    if (refused && !(isUpgrade && failed)) {
      onReturn?.(id,failed ? {id,channelId,revision,expiresAtMs,direct} : null);
      return;
    }
    if (outcome === 'no_instagram' && !isUpgrade && channelId !== 'instagram') return;
    url.hash = new URL(reference,origin).hash;
  } catch { /* An invalid or expired reference never blocks the connection. */ }
}
