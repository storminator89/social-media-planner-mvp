import {handoffReference} from './mastodon-handoff.js';

const ttl=300000;
const profiles='takt.mastodon.profile-return';
const publishing='takt.mastodon.publishing-return';
const profilePage='/mastodon.html';
const publishingPage='/mastodon-publish.html';
const key=stage=>stage==='profile'?profiles:stage==='publishing'?publishing:null;

// Session storage is optional and untrusted. Never carry the text, account,
// OAuth request or redirect destination between the two independent grants.
export function rememberMastodonDraft(browser,stage,reference,now=Date.now()) {
  try {
    const storage=browser.sessionStorage;
    storage.removeItem(profiles);
    storage.removeItem(publishing);
    if (!key(stage) || !reference || !Number.isSafeInteger(now) || now<0 || !Number.isSafeInteger(now+ttl)) return;
    const {id,revision}=reference;
    handoffReference(id,revision);
    storage.setItem(key(stage),JSON.stringify({id,revision,expiresAtMs:now+ttl}));
  } catch { /* Without tab storage, reconnect normally and reopen the saved post from the queue. */ }
}

export function takeMastodonDraft(browser,stage,url,now=Date.now(),onReturn) {
  try {
    const storage=browser.sessionStorage;
    const raw=storage.getItem(key(stage));
    storage.removeItem(profiles);
    storage.removeItem(publishing);
    const page=stage==='profile'?profilePage:publishingPage;
    if (!key(stage) || typeof raw!=='string' || !raw || raw.length>220 || browser.opener || url.protocol!=='https:') return null;
    const callback=browser.location.origin+page+'?outcome=';
    const value=JSON.parse(raw);
    if (!value || Object.keys(value).sort().join(',')!=='expiresAtMs,id,revision' ||
        !mastodonDraftHash(value,now)) return null;
    if (url.href===callback+'linked') return value;
    // A refusal only offers a local link. It must not restore the editor or start a new grant.
    if (url.href===callback+'cancelled') onReturn?.(value.id);
    return null;
  } catch { return null; }
}

export function mastodonDraftHash(reference,now=Date.now()) {
  if (!reference || !Number.isSafeInteger(now) || now<0 || !Number.isSafeInteger(reference.expiresAtMs) ||
      reference.expiresAtMs<=now || reference.expiresAtMs-now>ttl) return null;
  try { return handoffReference(reference.id,reference.revision); } catch { return null; }
}
