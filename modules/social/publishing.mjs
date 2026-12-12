import {linkedInTarget,validLinkedInPost} from './linkedin.mjs';
import {threadsTarget,validThreadsPost} from './threads.mjs';
import {pinterestTarget} from './pinterest.mjs';
import {pinRequest} from './pin-data.mjs';
import {claim,finish,lateWindow,sameGrant} from './publication-store.mjs';

export const socialTargets = Object.freeze({linkedin:linkedInTarget,threads:threadsTarget});
export const publishingTargets = Object.freeze({...socialTargets,
  pinterest:(env,scope)=>env.BUCKET?.get?pinterestTarget(env,scope):null
});
export function validSocialPost(provider,text) {
  return provider==='linkedin'?validLinkedInPost(text):provider==='threads'&&validThreadsPost(text);
}

// The provider only calls beforeSend after validating its request and loading the credential.
// No request is made unless that callback owns the single durable claim.
export async function dispatch(db,row,target,clock,env,submission=null) {
  const planned=row.state==='scheduled';
  let claimed=false;
  async function beforeSend() {
    const now=clock();
    if (claimed || now>=target.expiresAtMs) return false;
    claimed=await claim(db,row,target,now,'publish');
    return claimed;
  }
  let outcome;
  const pin=row.provider==='pinterest';
  const reddit=row.provider==='reddit' && !planned && !!submission?.post;
  if (sameGrant(row,target) && (reddit || pin || validSocialPost(row.provider,row.post_text))) {
    try {
      const request=reddit?submission:pin?await pinRequest(env,row):{text:row.post_text};
      outcome=await target.send({...request,beforeSend});
    } catch (error) {
      // Only a failed preflight is safe to surface as a correctable error.
      if (pin && !planned && !claimed && (error?.code==='PIN_BOARD_INVALID' || error?.message!=='PINTEREST_SEND_BLOCKED')) throw error;
    }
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
