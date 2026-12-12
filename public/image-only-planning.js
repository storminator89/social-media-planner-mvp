import {effectiveMediaItems} from './workflows/media-items.mjs';
import {blueskyCaptionOptionalMedia,metaCaptionOptionalMedia,pinterestCaptionOptionalMedia} from './data-client/planner-targets.mjs';
/** Planning rules for image-only variants. Sending checks the saved media separately. */
export function imageOnlyPlanningAllowed(post,channelId){
 if(!post.channels?.includes(channelId))return false;
 const mastodon=channelId==='mastodon';
 const bluesky=channelId==='bluesky'&&!post.cover;
 const pinterest=channelId==='pinterest'&&!post.cover;
 const apiMeta=['facebook','instagram'].includes(channelId)&&/^api-(?:publish|schedule)-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(post.id);
 if(!mastodon&&!apiMeta&&!bluesky&&!pinterest)return false;
 try{
   const media=effectiveMediaItems(post,channelId);
   if(bluesky)return blueskyCaptionOptionalMedia(media);
   if(pinterest)return pinterestCaptionOptionalMedia(media);
   return mastodon?media.length>0&&media.every(item=>item.type.startsWith('image/')&&item.alt.trim()):metaCaptionOptionalMedia(channelId,media);
 }catch{return false;}
}
