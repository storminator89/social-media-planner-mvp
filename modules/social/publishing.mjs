import {linkedInTarget,validLinkedInPost} from './linkedin.mjs';
import {threadsTarget,validThreadsPost} from './threads.mjs';
import {claim,finish,lateWindow,sameGrant} from './publication-store.mjs';

export const socialTargets = Object.freeze({linkedin:linkedInTarget,threads:threadsTarget});
export function validSocialPost(provider,text) {
  return provider==='linkedin'?validLinkedInPost(text):provider==='threads'&&validThreadsPost(text);
}

// The provider only calls beforeSend after validating its request and loading the credential.
// No request is made unless that callback owns the single durable claim.
export async function dispatch(db,row,target,clock) {
  const planned=row.state==='scheduled';
  let claimed=false;
  async function beforeSend() {
    const now=clock();
    if (claimed || now>=target.expiresAtMs) return false;
    claimed=await claim(db,row,target,now,'publish');
    return claimed;
  }
  let outcome;
  if (sameGrant(row,target) && validSocialPost(row.provider,row.post_text)) {
    try {
      outcome=await target.send({text:row.post_text,beforeSend});
    } catch { /* No retry, even if a transport result is lost. */ }
  }
  const now=clock();
  if (claimed) {
    const state=outcome?.state==='published' && outcome.remoteId?'published':
      outcome?.state==='rejected'?'rejected':'unconfirmed';
    await finish(db,row,'sending',state,now,state==='published'?outcome.remoteId:null);
  } else if (planned) {
    await finish(db,row,'scheduled',now>=row.due_at_ms+lateWindow?'expired':'blocked',now);
  }
  return claimed;
}

export function socialSite(env,provider) {
  if (provider==='linkedin' && env.TAKT_LINKEDIN_CONFIGURATION) {
    try {
      const {siteId,siteOrigin}=JSON.parse(env.TAKT_LINKEDIN_CONFIGURATION);
      return {siteId,siteOrigin};
    } catch { return {}; }
  }
  return {siteId:env.TAKT_SITE_ID,siteOrigin:env.TAKT_SITE_ORIGIN};
}
