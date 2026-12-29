import {cloudMinutes} from './cloud-config.mjs';
import {runDeliveryAlerts} from '../alerts/dispatch.mjs';
import {coversVideo,wakeupFor} from './site-wakeups.mjs';
import {runScheduledPublicationAttempt} from '../meta/publication-execution.mjs';
import {schedulingEnabled} from '../meta/publication-contract.mjs';
import {scheduleReceipt} from '../meta/schedule-store.mjs';
import {dispatch,publishingTargets,socialSite} from '../social/publishing.mjs';
import {receipt} from '../social/publication-store.mjs';

// The hosted caller supplies no content, credentials, destination, clock or
// approval. All of these come from Takt's own records or the Worker runtime.
export async function siteDispatch(env,{owner,origin,clock=Date.now,transport=request=>globalThis.fetch(request),pushTransport},args,execute=false) {
  const {postId,scheduledAt,channel}=args;
  const slot=wakeupFor(env,postId,scheduledAt);
  if(!owner || !slot || origin!==env.TAKT_SITE_ORIGIN || !['facebook','linkedin'].includes(channel))return {state:'unavailable'};
  const fb=channel==='facebook';
  const site=socialSite(env,'linkedin');
  if(fb?!schedulingEnabled(env):env.TAKT_SOCIAL_SCHEDULING_ENABLED!=='true'||site.siteOrigin!==origin||!site.siteId)return {state:'disabled'};
  const due=Date.parse(scheduledAt);
  const load=()=>fb?env.DB.prepare(`SELECT j.*,r.status,r.warning,r.provider,r.automation_review,r.media_id,
      r.source_post_id,r.source_variant_id,r.source_channel_id,r.recorded_at_ms,r.remote_id,r.target_label
      FROM meta_scheduled_publications j JOIN meta_publications r
      ON j.id=r.id AND j.owner_id=r.owner_id AND j.site_origin=r.site_origin
      WHERE j.owner_id=? AND j.site_origin=? AND r.provider='facebook' AND r.source_post_id=? AND j.scheduled_at=?
        AND r.media_id=? AND r.warning='FACEBOOK_REEL' AND j.scheduled_at_ms=?
      ORDER BY (j.state='active') DESC,j.created_at_ms DESC LIMIT 1`).bind(owner,origin,postId,scheduledAt,slot.mediaId,due).first():
    env.DB.prepare(`SELECT * FROM social_publications WHERE owner_id=? AND site_origin=? AND provider='linkedin'
      AND source_post_id=? AND scheduled_at=? AND media_id=? AND due_at_ms=? AND site_id=? AND state<>'review'
      AND target_subject LIKE 'urn:li:organization:%' ORDER BY recorded_at_ms DESC LIMIT 1`)
      .bind(owner,origin,postId,scheduledAt,slot.mediaId,due,site.siteId).first();
  const row=await load();
  if(!row||(!coversVideo(env,row,scheduledAt) && (execute||!cloudMinutes(env))))return {state:'not_approved'};
  const now=clock();
  if(execute && Number.isSafeInteger(now) && now>=due && now<due+3600000) {
    let failed=true;
    try {
      if(fb && row.state==='active' && ['review','processing'].includes(row.status)){
        await runScheduledPublicationAttempt(env,row,{clock,transport});
      }else if(!fb && row.state==='scheduled'){
        const target=await publishingTargets.linkedin(env,{owner,siteOrigin:origin,clock,transport,
          organizationId:row.target_subject.slice('urn:li:organization:'.length)});
        await dispatch(env.DB,row,target,clock,env);
      }
      failed=false;
    } finally {
      await runDeliveryAlerts(env,{owner,origin,clock,pushTransport,failed}).catch(()=>{});
    }
  }
  const current=execute?await load():row;
  const status=fb?scheduleReceipt(current,current):receipt(current);
  const remoteUrl=fb && status.state==='published' && /^\d+$/.test(status.remoteId)?
    'https://www.facebook.com/reel/'+status.remoteId+'/':status.remoteUrl??null;
  return {state:status.state==='scheduled' && now>=due+(cloudMinutes(env)?7200000:3600000)?'missed':status.state,
    channel,scheduledAt,target:status.targetLabel,remoteUrl};
}
