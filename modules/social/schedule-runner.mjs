import {dueBatch} from '../automation/due-batch.mjs';
import {threadsPublishingReady} from '../oauth/social-http.mjs';
import {linkedInPublishingReady} from './linkedin.mjs';
import {pinterestPublishingReady} from './pinterest.mjs';
import {dispatch,publishingTargets,socialSite} from './publishing.mjs';
import {finish,lateWindow,heartbeatTable,publicationTable} from './publication-store.mjs';

async function runChannel(env,provider,{clock,transport,owner,origin}) {
  const {siteId,siteOrigin}=socialSite(env,provider);
  if (!siteOrigin || !siteId || (origin && origin!==siteOrigin)) return;
  const ready={linkedin:linkedInPublishingReady,threads:threadsPublishingReady,pinterest:pinterestPublishingReady}[provider];
  if (!await ready(env,siteOrigin)) return;
  const db=env.DB;
  const now=clock();
  const due=await dueBatch(async (liveOnly,limit)=>{
    const rows=await db.prepare(`SELECT * FROM ${publicationTable(provider)} WHERE site_origin=? AND site_id=? AND provider=?
      ${owner?"AND owner_id=? AND (provider<>'linkedin' OR target_subject GLOB 'urn:li:organization:[1-9]*')":''}
      AND state='scheduled' AND due_at_ms<=? ${liveOnly?'AND due_at_ms>?':''} ORDER BY due_at_ms,id LIMIT ?`)
      .bind(siteOrigin,siteId,provider,...(owner?[owner]:[]),now,...(liveOnly?[now-lateWindow]:[]),limit).all();
    return rows.results;
  },row=>row.due_at_ms<=now-lateWindow);
  await db.prepare(`INSERT INTO ${heartbeatTable(provider)} (site_origin,site_id,provider,last_seen_at_ms) VALUES (?,?,?,?)
    ON CONFLICT(site_origin,site_id,provider) DO UPDATE SET last_seen_at_ms=MAX(last_seen_at_ms,excluded.last_seen_at_ms)`)
    .bind(siteOrigin,siteId,provider,now).run();
  let failed=false;
  for (const row of due) {
    try {
      const current=clock();
      if (current>=row.due_at_ms+lateWindow) {
        await finish(db,row,'scheduled','expired',current);
        continue;
      }
      const target=await publishingTargets[provider](env,{owner:row.owner_id,siteOrigin,transport,clock,
        organizationId:provider==='linkedin'&&row.target_subject.startsWith('urn:li:organization:')?row.target_subject.slice(20):null});
      await dispatch(db,row,target,clock,env);
    } catch { failed=true; }
  }
  if (failed) throw Error('SOCIAL_SCHEDULE_INCOMPLETE');
  return due.length;
}

export async function runScheduledSocialPublications(env,{owner,origin,transport=req=>globalThis.fetch(req),clock=Date.now}={}) {
  if (env?.TAKT_SOCIAL_SCHEDULING_ENABLED!=='true') return;
  const channels=Object.keys(publishingTargets);
  const runs=await Promise.allSettled(channels.map(provider=>runChannel(env,provider,{clock,transport,owner,origin})));
  if (runs.some(result=>result.status==='rejected')) throw Error('SOCIAL_SCHEDULE_INCOMPLETE');
  return Object.fromEntries(channels.flatMap((name,i)=>runs[i].value===undefined?[]:[[name,runs[i].value]]));
}
