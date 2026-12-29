import {heartbeatAge,cloudMinutes,cloudTarget} from './cloud-config.mjs';
import {coversVideo} from './site-wakeups.mjs';
import {socialSite} from '../social/site.mjs';
import {heartbeatTable,publicationTable} from '../social/publication-store.mjs';

// Only locally queued jobs count. Native Facebook schedules already run on
// Meta's clock. Reviews, manual appointments, and claims in flight are not
// evidence of a pending local dispatch. Never fetch credentials or content.
async function metaJobs(env,owner,origin){
  const result=await env.DB.prepare(`SELECT r.provider,r.source_post_id,r.media_id,r.warning,r.automation_review,
    j.scheduled_at,j.scheduled_at_ms AS due,h.last_seen_at_ms AS seen
    FROM meta_scheduled_publications j JOIN meta_publications r
    ON r.owner_id=j.owner_id AND r.site_origin=j.site_origin AND r.id=j.id
    LEFT JOIN meta_schedule_heartbeats h ON h.site_origin=j.site_origin
    WHERE j.owner_id=? AND j.site_origin=? AND j.state='active' AND r.status IN ('review','processing')
      AND COALESCE(r.warning,'') NOT IN ('FACEBOOK_NATIVE','FACEBOOK_NATIVE_REEL')
    ORDER BY j.scheduled_at_ms,j.id LIMIT 501`).bind(owner,origin).all();
  return result.results;
}

async function socialJobs(env,provider,owner,origin){
  const {siteId,siteOrigin}=socialSite(env,provider);
  if(!siteId||siteOrigin!==origin)return [];
  const result=await env.DB.prepare(`SELECT p.provider,p.source_post_id,p.media_id,p.target_subject,p.media_type,
    p.scheduled_at,p.due_at_ms AS due,h.last_seen_at_ms AS seen
    FROM ${publicationTable(provider)} p LEFT JOIN ${heartbeatTable(provider)} h
    ON h.site_origin=p.site_origin AND h.site_id=p.site_id AND h.provider=p.provider
    WHERE p.owner_id=? AND p.site_origin=? AND p.site_id=? AND p.provider=? AND p.state='scheduled'
    ORDER BY p.due_at_ms,p.id LIMIT 501`).bind(owner,origin,siteId,provider).all();
  return result.results;
}

// One definition for the open dashboard and the background monitor. A cloud
// queue is owner-bound and can wait for its next real tick before being late.
export function dispatchRisk(env,owner,origin,job,now){
  const {provider,due,seen}=job;
  const row={...job,owner_id:owner,site_origin:origin};
  const meta=provider==='facebook'||provider==='instagram';
  const enabled=meta?env.TAKT_META_SCHEDULING_ENABLED==='true'&&env.TAKT_META_ENABLED==='true'&&env.TAKT_META_PUBLISHING_ENABLED==='true':
    env.TAKT_SOCIAL_SCHEDULING_ENABLED==='true';
  if(!enabled||!cloudTarget(env,row))return 'disabled';
  const fresh=Number.isSafeInteger(seen)&&seen>=now-heartbeatAge(env)&&seen<=now;
  if(!fresh&&!(env.TAKT_SITE_WAKEUPS&&coversVideo(env,row)))return 'offline';
  const grace=((cloudMinutes(env)||1)+1)*60000;
  return due+grace<=now?'late':null;
}

export async function deliveryHealth(env,owner,origin,now){
  if(!Number.isSafeInteger(now)||now<0||!owner)throw Error('Invalid delivery check');
  const results=await Promise.allSettled([metaJobs(env,owner,origin),...['linkedin','threads','pinterest']
    .map(provider=>socialJobs(env,provider,owner,origin))]);
  let incomplete=false;
  const byChannel=new Map();
  for(const result of results){
    if(result.status!=='fulfilled'||!Array.isArray(result.value)){incomplete=true;continue;}
    if(result.value.length>500)incomplete=true;
    for(const job of result.value.slice(0,500)){
      const {provider,due,seen}=job;
      if(!Number.isSafeInteger(due)||due<0){incomplete=true;continue;}
      const issue=dispatchRisk(env,owner,origin,job,now);
      const group=byChannel.get(provider)??{provider,pending:0,late:0,offline:0,disabled:0,next:due,seen:Number.isSafeInteger(seen)&&seen>=0&&seen<=now?seen:null};
      group.pending++;
      if(issue)group[issue]++;
      group.next=Math.min(group.next,due);
      byChannel.set(provider,group);
    }
  }
  return {checkedAt:now,incomplete,channels:[...byChannel.values()]};
}
