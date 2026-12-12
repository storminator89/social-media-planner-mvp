import {linkedInTarget,validLinkedInPost} from './linkedin.mjs';
import {threadsTarget,validThreadsPost} from './threads.mjs';
import {pinterestTarget} from './pinterest.mjs';
import {pinRequest,readImage} from './pin-data.mjs';
import {claim,finish,lateWindow,sameGrant} from './publication-store.mjs';

export const socialTargets = Object.freeze({linkedin:linkedInTarget,threads:threadsTarget});
export const publishingTargets = Object.freeze({...socialTargets,pinterest:pinterestTarget});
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
      if(row.provider==='linkedin'&&row.media_id){
        const {bytes,digest,image}=await readImage(env,row.owner_id,row.media_id,'linkedin');
        if(digest!==row.media_digest||image.type!==row.media_type||image.size!==row.media_size||image.alt!==row.source_alt)
          throw Error('SOCIAL_SOURCE_CHANGED');
        request.image={bytes,type:image.type,alt:image.alt};
      }
      outcome=await target.send({...request,beforeSend});
    } catch (error) {
      if(!planned&&!claimed&&error?.message==='LINKEDIN_PAGE_UNAVAILABLE')throw error;
      // Only a failed preflight is safe to surface as a correctable error.
      if (pin && !planned && !claimed && (error?.code==='PIN_BOARD_INVALID' || error?.message!=='PINTEREST_SEND_BLOCKED')) throw error;
    }
  }
  const now=clock();
  if (claimed) {
    const state=outcome?.state==='published' && outcome.remoteId?'published':
      outcome?.state==='rejected'?'rejected':'unconfirmed';
    await finish(db,row,'sending',state,now,state==='published'?outcome.remoteId:null,outcome?.reason);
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
