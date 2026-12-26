import {cloudMinutes} from './cloud-config.mjs';
// A registered Sites wake-up covers one exact post, asset and UTC instant.
// This is availability only. It never grants approval to publish.
export function wakeupFor(env,postId,scheduledAt) {
  if(typeof env?.TAKT_SITE_WAKEUPS!=='string'||typeof postId!=='string'||!/^[\w-]{1,100}$/.test(postId))return null;
  try {
    const slots=JSON.parse(env.TAKT_SITE_WAKEUPS);
    if(!Array.isArray(slots))return null;
    return slots.find(s=>s?.postId===postId && s.scheduledAt===scheduledAt &&
      new Date(scheduledAt).toISOString()===scheduledAt && typeof s.mediaId==='string' && /^[\w-]{1,100}$/.test(s.mediaId))??null;
  }catch{return null;}
}

export function coversVideo(env,row,scheduledAt=row.scheduled_at){
  if(cloudMinutes(env))return false;
  const slot=wakeupFor(env,row.source_post_id,scheduledAt);
  return !!slot && row.media_id===slot.mediaId && row.site_origin===env.TAKT_SITE_ORIGIN &&
    ((row.provider==='facebook' && row.warning==='FACEBOOK_REEL' && row.automation_review===0) ||
     (row.provider==='linkedin' && row.media_type==='video/mp4' && /^urn:li:organization:[1-9]\d{0,18}$/.test(row.target_subject)));
}
