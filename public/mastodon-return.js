import {handoffReference} from './mastodon-handoff.js';

const ttl=300000;
const profiles='takt.mastodon.profile-return';
const publishing='takt.mastodon.publishing-return';
const handoff='takt.mastodon.profile-linked';
const profilePage='/mastodon.html';
const publishingPage='/mastodon-publish.html';
const key=stage=>stage==='profile'?profiles:stage==='publishing'?publishing:stage==='handoff'?handoff:null;

// Session storage is optional and untrusted. Never carry the text, account,
// OAuth request or redirect destination between the two independent grants.
export function rememberMastodonDraft(browser,stage,reference,now=Date.now()) {
  try {
    const storage=browser.sessionStorage;
    storage.removeItem(profiles);
    storage.removeItem(publishing);
    storage.removeItem(handoff);
    if (!key(stage) || !reference || !Number.isSafeInteger(now) || now<0 || !Number.isSafeInteger(now+ttl)) return;
    // A retry or the transition from profile to writing inherits the original
    // deadline. Only a fresh planner selection starts a new five-minute window.
    const {id,revision}=reference;
    const expiresAtMs=Object.hasOwn(reference,'expiresAtMs')||stage==='handoff'?reference.expiresAtMs:now+ttl;
    if(!mastodonDraftHash({id,revision,expiresAtMs},now)) return;
    storage.setItem(key(stage),JSON.stringify({id,revision,expiresAtMs}));
  } catch { /* Without tab storage, reconnect normally and reopen the saved post from the queue. */ }
}

export function takeMastodonDraft(browser,stage,url,now=Date.now(),onReturn) {
  try {
    const storage=browser.sessionStorage;
    const raw=storage.getItem(key(stage));
    storage.removeItem(profiles);
    storage.removeItem(publishing);
    storage.removeItem(handoff);
    const page=stage==='profile'?profilePage:publishingPage;
    if (!key(stage) || typeof raw!=='string' || !raw || raw.length>220 || browser.opener || url.protocol!=='https:') return null;
    const callback=browser.location.origin+page+'?outcome=';
    const value=JSON.parse(raw);
    if (!value || Object.keys(value).sort().join(',')!=='expiresAtMs,id,revision' ||
        !mastodonDraftHash(value,now)) return null;
    if (stage==='handoff') {
      return url.href===browser.location.origin+publishingPage+mastodonDraftHash(value,now)?value:null;
    }
    if (url.href===callback+'linked') return value;
    // A refusal never loads the editor. Only a fresh, explicit consent on
    // this page can carry the same reference into another attempt.
    if (url.href===callback+'cancelled') onReturn?.(value.id,Object.freeze(value));
    return null;
  } catch { return null; }
}

export function mastodonDraftHash(reference,now=Date.now()) {
  if (!reference || !Number.isSafeInteger(now) || now<0 || !Number.isSafeInteger(reference.expiresAtMs) ||
      reference.expiresAtMs<=now || reference.expiresAtMs-now>ttl) return null;
  try { return handoffReference(reference.id,reference.revision); } catch { return null; }
}
