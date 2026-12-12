import {handoffReference,parseHandoff} from './mastodon-handoff.js';

const key='takt.mastodon.editor-review';
const page='/mastodon-publish.html';
const lifetime=30000;
const positive=value=>Number.isSafeInteger(value)&&value>0;
const active=browser=>browser.location.protocol==='https:'&&!browser.opener&&!browser.document.hidden;

// Only an internal editor click sets this one-use hint. The account name,
// content and URL never enter tab storage. Both row versions change on relink.
export function rememberMastodonReview(browser,href,proof,now=Date.now()){
 try{
  const storage=browser.sessionStorage;
  storage.removeItem(key);
  if(!active(browser)||typeof href!=='string'||!href.startsWith(page+'#')||typeof proof!=='string'||
     !Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(now+lifetime))return false;
  const match=/^mastodon:[A-Za-z0-9_]{1,100}:([1-9]\d{0,15}):([1-9]\d{0,15})$/.exec(proof);
  if(!match)return false;
  const profileRevision=Number(match[1]),grantRevision=Number(match[2]);
  const {id,revision}=parseHandoff(href.slice(page.length));
  if(!positive(profileRevision)||!positive(grantRevision)||!positive(revision)||href!==page+handoffReference(id,revision))return false;
  storage.setItem(key,JSON.stringify({id,revision,profileRevision,grantRevision,expiresAtMs:now+lifetime}));
  return true;
 }catch{return false;}
}

export function takeMastodonReview(browser,url,now=Date.now()){
 try{
  const storage=browser.sessionStorage;
  const raw=storage.getItem(key);
  storage.removeItem(key);
  if(typeof raw!=='string'||!raw||raw.length>320||!active(browser)||url.href!==browser.location.href||
     !Number.isSafeInteger(now)||now<0)return null;
  const hint=JSON.parse(raw);
  if(Object.keys(hint).sort().join(',')!=='expiresAtMs,grantRevision,id,profileRevision,revision')return null;
  const {id,revision,profileRevision,grantRevision,expiresAtMs}=hint;
  if(!positive(revision)||!positive(profileRevision)||!positive(grantRevision)||!positive(expiresAtMs)||
     expiresAtMs<=now||expiresAtMs-now>lifetime||
     url.href!==browser.location.origin+page+handoffReference(id,revision))return null;
  return Object.freeze(hint);
 }catch{return null;}
}
