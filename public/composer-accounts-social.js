import {loadSocialLoginAccounts,socialAccountRequest,socialIds} from './social-accounts.js';

const handle=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const unknown=()=>Object.fromEntries(['bluesky',...socialIds].map(id=>[id,{state:'unknown'}]));

// A pinned account disables OAuth on this installation. Never fall back on
// bad or expired OAuth evidence, or when a login is already available.
async function readBluesky({fetcher,signal}) {
  const {bluesky}=await loadSocialLoginAccounts('bluesky',{fetcher,signal});
  if (bluesky.stage!=='not_configured') return bluesky;
  const data=await socialAccountRequest(fetcher,'/api/providers/bluesky/publishing/readiness',signal);
  if (data?.ready===false) return bluesky;
  if (data?.ready!==true || data.oauth!==undefined || typeof data.handle!=='string' ||
      data.handle.length>253 || !handle.test(data.handle)) return null;
  return {pinnedLabel:'@'+data.handle};
}

function summary(account,time) {
  if (account?.pinnedLabel) return {state:'ready',label:account.pinnedLabel};
  if (account?.stage==='not_configured') return {state:'setup'};
  if (account?.mediaUnavailable) return {state:'storage'};
  if (account?.stage==='ready') return {state:'login'};
  if (account?.stage==='expired') return {state:'renew'};
  if (account?.stage!=='linked') return {state:'unknown'};
  const {label,expiresAtMs}=account.connection;
  if (expiresAtMs<=time) return {state:'renew'};
  if (label!==label.trim() || label===account.connection.id || !label.isWellFormed() ||
      /[<>\x80-\x9f\u2028-\u202e\u2066-\u2069]/u.test(label)) return {state:'unknown'};
  // Preserve the verified display name for TikTok and the u/ prefix for Reddit.
  return {state:account.publishingEnabled===true?'ready':'profile',label,expiresAtMs};
}

export async function readComposerSocial({fetcher=globalThis.fetch,signal=new AbortController().signal,now=Date.now,providers,bind,bindLogin}={}) {
  if (signal.aborted) return unknown();
  const options={fetcher,signal};
  const [shared,bluesky]=await Promise.allSettled([
    !providers||providers.some(id=>socialIds.includes(id)) ? loadSocialLoginAccounts('social',options) : null,
    !providers ? readBluesky(options) : providers.includes('bluesky') ?
      loadSocialLoginAccounts('bluesky',options).then(result=>result.bluesky) : null
  ]);
  const time=now();
  if (signal.aborted || !Number.isSafeInteger(time) || time<0) return unknown();
  const result={bluesky:summary(bluesky.value,time),
    ...Object.fromEntries(socialIds.map(id=>[id,summary(shared.value?.[id],time)]))};
  // A legacy pinned handle has no grant ID or revision to verify later.
  for (const id of ['bluesky',...socialIds]) {
    const account=id==='bluesky'?bluesky.value:shared.value?.[id];
    bind?.(result[id],account?.connection);
    if (account?.stage==='ready' && account.publishingEnabled===true) bindLogin?.(result[id]);
  }
  return result;
}
