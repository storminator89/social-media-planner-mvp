import {PlannerError} from '../data/domain.mjs';
import {getPublication,receipt,scheduleFresh,reviewTTL} from '../social/publication-store.mjs';
import {socialSite,socialTargets,validSocialPost} from '../social/publishing.mjs';

export const isTextProvider = id => Object.hasOwn(socialTargets,id);
const offline = () => { throw Error('API_PROVIDER_NETWORK_DISABLED'); };

async function publicationId(postId,channelId) {
  const key = JSON.stringify(['takt-social-automation-v1',postId,channelId]);
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
}

// The automation Worker never sends. Only the authenticated owner, saved grant and a fresh
// heartbeat may create a job, and the scheduler must revalidate all three publication inputs.
export function createSocialAutomation(env,{owner,siteOrigin,publishEnabled},clock) {
  const enabled=publishEnabled && env.TAKT_SOCIAL_AUTOMATION_ENABLED==='true' && env.TAKT_SOCIAL_SCHEDULING_ENABLED==='true';
  async function available(provider) {
    if (!enabled) return null;
    const target=await socialTargets[provider](env,{owner,siteOrigin,transport:offline,clock});
    if (!target || !await scheduleFresh(env.DB,siteOrigin,target.siteId,provider,clock())) return null;
    return target;
  }
  async function channels() {
    const providers=Object.keys(socialTargets);
    const results=await Promise.allSettled(providers.map(available));
    return Object.fromEntries(providers.map((provider,index)=>[provider,!!results[index].value]));
  }
  async function prepare(post) {
    const plans=[];
    for (const variant of post.variants) {
      const provider=variant.channelId;
      if (!isTextProvider(provider)) continue;
      if (variant.mediaIds.length || !validSocialPost(provider,variant.body)) {
        throw new PlannerError(422,'INVALID_SOCIAL_POST','LinkedIn und Threads unterstützen in dieser API reine Textbeiträge innerhalb des Zeichenlimits.');
      }
      const target=await available(provider);
      const due=Date.parse(variant.scheduledAt);
      if (!target || target.expiresAtMs<=Math.max(clock(),due)) {
        throw new PlannerError(409,'SOCIAL_TARGET_UNAVAILABLE','Prüfe Kontofreigabe, Laufzeit und Scheduler für den gewählten Kanal.');
      }
      const id=await publicationId(post.id,provider);
      const {siteId,subject,label,revision,connectionId}=target;
      plans.push(({repo,guard,token,sourceRevision})=>{
        const now=clock();
        // Insert under the same CAS guard as the planner row and its idempotency key.
        // Another key for the same text must not result in two concurrent public writes.
        return repo.stmt(`INSERT INTO social_publications
          (id,provider,site_origin,site_id,owner_id,connection_id,connection_revision,target_subject,target_label,
          post_text,source_post_id,source_channel_id,source_variant_id,source_revision,review_until_ms,
          recorded_at_ms,due_at_ms,scheduled_at,timezone,state)
          SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,
            CASE WHEN EXISTS (SELECT 1 FROM social_publications WHERE site_origin=? AND site_id=? AND owner_id=?
              AND provider=? AND target_subject=? AND post_text=? AND (state IN ('scheduled','sending','unconfirmed')
              OR (state='published' AND recorded_at_ms>?))) THEN 'blocked' ELSE 'scheduled' END
          WHERE ${guard}`,id,provider,siteOrigin,siteId,owner,connectionId,revision,subject,label,variant.body,post.id,
          variant.channelId,variant.id,sourceRevision,now,now,due,variant.scheduledAt,variant.timezone,
          siteOrigin,siteId,owner,provider,subject,variant.body,now-reviewTTL,owner,token);
      });
    }
    return plans;
  }
  async function status(operation,target) {
    const {provider,channelId}=target;
    const id=await publicationId(operation.postId,channelId);
    const site=socialSite(env,provider);
    try {
      if (!site.siteId || site.siteOrigin!==siteOrigin) throw Error();
      const row=await getPublication(env.DB,{owner,siteOrigin,provider,siteId:site.siteId},id);
      if (!row || row.source_post_id!==operation.postId || row.source_channel_id!==channelId || row.state==='review') throw Error();
      const {state,scheduledAt}=receipt(row);
      return {id,...target,state,scheduledAt,...(state==='published'?{remoteId:row.remote_id}:{})};
    } catch { return {id,...target,state:'unavailable',reason:'SOCIAL_STATUS_UNAVAILABLE'}; }
  }
  return {enabled,channels,prepare,status};
}
