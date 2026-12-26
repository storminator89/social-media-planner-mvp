import {cloudMinutes} from './cloud-config.mjs';
import {PlannerError} from '../data/domain.mjs';
import {getPublication,publicationTable,receipt,scheduleFresh,reviewTTL} from '../social/publication-store.mjs';
import {socialSite,socialTargets,validSocialPost} from '../social/publishing.mjs';
import {createPinAutomation,pinGuards} from './pin-publish.mjs';

export const isTextProvider = id => Object.hasOwn(socialTargets,id);
export const isSocialProvider = id => isTextProvider(id) || id==='pinterest';
const offline = () => { throw Error('API_PROVIDER_NETWORK_DISABLED'); };

async function publicationId(postId,channelId) {
  const key = JSON.stringify(['takt-social-automation-v1',postId,channelId]);
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
}

// The automation Worker never sends. Only the authenticated owner, saved grant and a fresh
// heartbeat may create a job, and the scheduler must revalidate all three publication inputs.
export function createSocialAutomation(env,{owner,siteOrigin,publishEnabled},clock,transport) {
  const enabled=publishEnabled && env.TAKT_SOCIAL_AUTOMATION_ENABLED==='true' && env.TAKT_SOCIAL_SCHEDULING_ENABLED==='true';
  const pins=createPinAutomation(env,{owner,siteOrigin,enabled},clock,transport);
  async function available(provider,boardId) {
    if (!enabled || (cloudMinutes(env) && (owner!==env.TAKT_LINKEDIN_SETUP_OWNER || provider==='linkedin'))) return null;
    if (provider==='pinterest') return pins.available({boardId});
    const target=await socialTargets[provider](env,{owner,siteOrigin,transport:offline,clock});
    if (!target || !await scheduleFresh(env.DB,siteOrigin,target.siteId,provider,clock(),env)) return null;
    return target;
  }
  async function channels() {
    const providers=[...Object.keys(socialTargets),'pinterest'];
    const results=await Promise.allSettled(providers.map(provider=>available(provider)));
    return Object.fromEntries(providers.map((provider,index)=>[provider,!!results[index].value]));
  }
  async function prepare(post,input,media) {
    const plans=[];
    for (const variant of post.variants) {
      const provider=variant.channelId;
      if (!isSocialProvider(provider)) continue;
      if (isTextProvider(provider) && (variant.mediaIds.length || !validSocialPost(provider,variant.body))) {
        throw new PlannerError(422,'INVALID_SOCIAL_POST','LinkedIn und Threads unterstützen in dieser API reine Textbeiträge innerhalb des Zeichenlimits.');
      }
      const target=await available(provider,input.channels.find(channel=>channel.id===provider)?.boardId);
      const due=Date.parse(variant.scheduledAt);
      if (!target || !Number.isSafeInteger(due) || target.expiresAtMs<=Math.max(clock(),due)) {
        throw new PlannerError(409,'SOCIAL_TARGET_UNAVAILABLE','Prüfe Kontofreigabe, Laufzeit und Scheduler für den gewählten Kanal.');
      }
      const pin=provider==='pinterest'?await pins.prepare(post,variant,input,media,target):null;
      const table=publicationTable(provider);
      const id=await publicationId(post.id,provider);
      const {siteId,subject,label,revision,connectionId}=target;
      plans.push(({repo,guard,token,sourceRevision})=>{
        const now=clock();
        const columns=pin?',board_id,board_name,pin_title,pin_link,pin_alt,media_id,media_type,media_size,media_digest,source_alt,source_title':'';
        const fields=pin?[pin.boardId,pin.boardName,pin.title,pin.link,pin.alt,pin.image.id,pin.image.type,pin.image.size,
          pin.digest,pin.image.alt,post.title]:[];
        const sameContent=pin?'board_id=? AND media_digest=?':'post_text=?';
        const content=pin?[pin.boardId,pin.digest]:[variant.body];
        const checks=pin?pinGuards({siteOrigin,owner,target,pin,now,due,env}):{sql:'',values:[]};
        // Insert under the same CAS guard as the planner row and its idempotency key.
        // A second key cannot queue the same text or the same image on the same board.
        return repo.stmt(`INSERT INTO ${table}
          (id,provider,site_origin,site_id,owner_id,connection_id,connection_revision,target_subject,target_label,
          post_text,source_post_id,source_channel_id,source_variant_id,source_revision,review_until_ms,
          recorded_at_ms,due_at_ms,scheduled_at,timezone${columns},state)
          SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?${',?'.repeat(fields.length)},
            CASE WHEN EXISTS (SELECT 1 FROM ${table} WHERE site_origin=? AND site_id=? AND owner_id=?
              AND provider=? AND target_subject=? AND ${sameContent} AND (state IN ('scheduled','sending','unconfirmed')
              OR (state='published' AND recorded_at_ms>?))) ${checks.sql} THEN 'blocked' ELSE 'scheduled' END
          WHERE ${guard}`,id,provider,siteOrigin,siteId,owner,connectionId,revision,subject,label,variant.body,post.id,
          variant.channelId,variant.id,sourceRevision,now,now,due,variant.scheduledAt,variant.timezone,...fields,
          siteOrigin,siteId,owner,provider,subject,...content,now-reviewTTL,...checks.values,owner,token);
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
      const {state,scheduledAt,boardName}=receipt(row);
      return {id,...target,state,scheduledAt,...(provider==='pinterest'?{boardName}:{}),...(state==='published'?{remoteId:row.remote_id}:{})};
    } catch { return {id,...target,state:'unavailable',reason:'SOCIAL_STATUS_UNAVAILABLE'}; }
  }
  return {enabled,channels,prepare,status,boards:pins.boards};
}
