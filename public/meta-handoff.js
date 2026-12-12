import {metaMediaSupported} from './data-client/planner-targets.mjs';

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
  const provider = state.channels?.find(item => item.id === channelId)?.platform;
  const variant = post?.variants?.find(item => item.channelId === channelId);
  if (!['draft','planned'].includes(post?.stage) || !supported.includes(provider) || !variant || typeof variant.body !== 'string') {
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
export function rememberPost(browser,handoff,direct=false,upgrade=false) {
  try {
    browser.sessionStorage.removeItem(loginPost(direct));
    if (!handoff) return;
    const reference = readMetaHandoff(handoff);
    browser.sessionStorage.setItem(loginPost(direct),JSON.stringify({...reference,
      ...!direct && upgrade && {upgrade:true},expiresAtMs:Date.now()+LOGIN_TTL}));
  } catch { /* Login also works with storage disabled. */ }
}

export function restorePost(browser,url,outcome,direct) {
  try {
    const saved = browser.sessionStorage.getItem(loginPost(direct));
    browser.sessionStorage.removeItem(loginPost(direct));
    const retryInstagram = !direct && outcome === 'no_instagram';
    if (!saved || saved.length>512 || browser.opener || url.hash) return;
    const {id,channelId,revision,expiresAtMs,target,upgrade} = JSON.parse(saved);
    // An unsuccessful upgrade leaves the previous Facebook grant intact.
    // Only that flow may resume its saved post after cancellation or failure.
    const retryUpgrade = !direct && upgrade === true && ['cancelled','failed','no_instagram'].includes(outcome);
    if (!(retryUpgrade || retryInstagram || ['choose','linked'].includes(outcome))) return;
    const now = Date.now();
    if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= now || expiresAtMs > now + LOGIN_TTL) return;
    if (!direct && target === 'instagram' && id === undefined) return 'instagram';
    if (retryInstagram && !retryUpgrade && channelId !== 'instagram') return;
    const reference = metaHandoffReference(id,channelId,revision);
    if (reference) url.hash = new URL(reference,url.origin).hash;
  } catch { /* An invalid or expired reference never blocks the connection. */ }
}
