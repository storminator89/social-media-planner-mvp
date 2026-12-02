import {effectiveMediaItems} from './workflows/media-items.mjs';
import {metaCaptionOptionalMedia} from './data-client/planner-targets.mjs';
/** Narrow local editorial permission, not provider readiness or publication.
 * Mastodon documents status text as optional with media_ids. The current
 * publisher remains text-only. Existing import/editor rules remain separate
 * from the caption-optional submissions accepted by the authenticated Meta API. */
export function imageOnlyPlanningAllowed(post,channelId){
 if(!post.channels?.includes(channelId))return false;
 const mastodon=channelId==='mastodon';
 const apiMeta=['facebook','instagram'].includes(channelId)&&/^api-(?:publish|schedule)-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(post.id);
 if(!mastodon&&!apiMeta)return false;
 try{
   const media=effectiveMediaItems(post,channelId);
   return mastodon?media.length>0&&media.every(item=>item.type.startsWith('image/')&&item.alt.trim()):metaCaptionOptionalMedia(channelId,media);
 }catch{return false;}
}
