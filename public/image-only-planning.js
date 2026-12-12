import {effectiveMediaItems} from './workflows/media-items.mjs';
import {redditTitleOnlyAllowed} from './data-client/reddit-rules.mjs';
import {blueskyCaptionOptionalMedia,metaCaptionOptionalMedia,pinterestCaptionOptionalMedia,tiktokCaptionOptionalMedia,youtubeCaptionOptionalMedia} from './data-client/planner-targets.mjs';
/** Planning rules for variants with a title or media in place of a body. */
export function imageOnlyPlanningAllowed(post,channelId){
 if(!post.channels?.includes(channelId))return false;
 const mastodon=channelId==='mastodon';
 const bluesky=channelId==='bluesky'&&!post.cover;
 const pinterest=channelId==='pinterest'&&!post.cover;
 const youtube=channelId==='youtube'&&!post.cover;
 const tiktok=channelId==='tiktok'&&!post.cover;
 const reddit=channelId==='reddit'&&!post.cover;
 const apiMeta=['facebook','instagram'].includes(channelId)&&/^api-(?:publish|schedule)-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(post.id);
 if(!mastodon&&!apiMeta&&!bluesky&&!pinterest&&!youtube&&!tiktok&&!reddit)return false;
 try{
   const media=effectiveMediaItems(post,channelId);
   if(bluesky)return blueskyCaptionOptionalMedia(media);
   if(pinterest)return pinterestCaptionOptionalMedia(media);
   if(youtube)return youtubeCaptionOptionalMedia(media,post.title);
   if(tiktok)return tiktokCaptionOptionalMedia(media);
   if(reddit)return redditTitleOnlyAllowed(media,post.title);
   return mastodon?media.length>0&&media.every(item=>item.type.startsWith('image/')&&item.alt.trim()):metaCaptionOptionalMedia(channelId,media);
 }catch{return false;}
}
