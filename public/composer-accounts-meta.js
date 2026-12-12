import {instagramUpgradeBody,readInstagramReadiness,readMetaReadiness,readMetaTargets} from './meta-auth.js';
import {socialAccountRequest} from './social-accounts.js';

const facebookPath='/api/providers/meta/oauth/';
const unknown=()=>({facebook:{state:'unknown'},instagram:{state:'unknown'}});

function summary(account,instagram,time,selection) {
  if (!account || selection===null) return {state:'unknown'};
  if (account.stage==='not_configured') return {state:'setup'};
  if (instagram && account.instagramMediaUnavailable) return {state:'storage'};
  if (selection?.expiresAtMs>time) {
    const available=!instagram||selection.targets.some(page=>page.instagramAccountId);
    return {state:available?'choose':'setup'};
  }
  const {connection,stage}=account;
  // A Page by itself is not evidence of a connected Instagram profile.
  if (instagram && !connection?.instagramAccountId) {
    if (account.instagramUpgradeEnabled && connection.expiresAtMs>time) return {state:'login'};
    if (account.instagramUpgradePending && connection.expiresAtMs>time) return {state:'afterFacebook'};
    const available=account.canStart && (account.instagramDiscoveryEnabled || account.instagramPublishingEnabled || account.direct);
    return {state:available?'login':'setup'};
  }
  if (stage==='ready') return {state:'login'};
  if (stage==='expired'||connection.expiresAtMs<=time) return {state:'renew'};
  const label=instagram?'@'+connection.instagramUsername:connection.pageName;
  if (label===connection.pageId || label===connection.id || label!==label.trim() || label.length>180 || !label.isWellFormed() ||
      /(?:https?:\/\/|(?:access_token|refresh_token|client_secret)=|^Bearer\s)/i.test(label) ||
      /[<>\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/u.test(label)) return {state:'unknown'};
  const enabled=instagram?account.instagramPublishingEnabled:account.publishingEnabled;
  return {state:enabled?'ready':'profile',label,expiresAtMs:connection.expiresAtMs};
}

export async function readComposerMeta({fetcher=globalThis.fetch,signal=new AbortController().signal,now=Date.now,providers,bind,bindLogin}={}) {
  if (signal.aborted) return unknown();
  const read=(path,validate)=>socialAccountRequest(fetcher,path,signal).then(validate).catch(()=>null);
  const meta=await read(facebookPath+'readiness',readMetaReadiness);
  if (signal.aborted) return unknown();
  // Direct Instagram is independent even if Facebook status or the Page picker failed.
  const useDirect=!meta||meta.directInstagram;
  // A fresh login check must also exclude a Page selection that opened
  // while saving. A direct Instagram login never depends on that choice.
  const checkPages=!providers||bindLogin&&(providers.includes('facebook')||!useDirect&&providers.includes('instagram'));
  const [selection,direct]=await Promise.all([
    checkPages&&meta?.canStart&&meta.accountSelection ? read(facebookPath+'targets',readMetaTargets) : undefined,
    useDirect&&(!providers||meta&&providers.includes('instagram')) ? read('/api/providers/instagram/oauth/readiness',readInstagramReadiness) : undefined
  ]);
  const time=now();
  if (signal.aborted||!Number.isSafeInteger(time)||time<0) return unknown();
  const facebook=summary(meta,false,time,selection);
  if (!meta&&direct?.stage==='not_configured') return unknown();
  const instagram=useDirect?summary(direct&&{...direct,direct:true},true,time):summary(meta,true,time,selection);
  // A direct login can still be displayed on an outage. A shortcut also
  // needs proof of which account route this site currently uses.
  if (meta&&bind) {
    bind(facebook,meta.connection,'page',meta.connection?.pageId);
    const target=useDirect?direct?.connection:meta.connection;
    bind(instagram,target,useDirect?'direct':'page',target?.pageId,target?.instagramAccountId);
  }
  if (meta&&bindLogin) {
    // Never supersede a pending Page choice. Direct Instagram is independent.
    if (meta.stage==='ready' && meta.publishingEnabled && (!meta.accountSelection || selection?.targets.length===0)) {
      bindLogin(facebook);
      if (!useDirect && (meta.instagramDiscoveryEnabled || meta.instagramPublishingEnabled)) bindLogin(instagram);
    }
    if (useDirect && direct?.stage==='ready' && direct.publishingEnabled) bindLogin(instagram,'instagram');
    if (meta.instagramUpgradeEnabled && facebook.state==='ready') {
      bindLogin(instagram,Object.freeze({...instagramUpgradeBody(meta),expiresAtMs:meta.connection.expiresAtMs}));
    }
  }
  return {facebook,instagram};
}
