import {threadsPublishingReady} from '../oauth/social-http.mjs';
import {linkedInPublishingReady} from './linkedin.mjs';
import {pinterestPublishingReady} from './pinterest.mjs';
import {dispatch,publishingTargets,socialSite} from './publishing.mjs';
import {finish,lateWindow,heartbeatTable,publicationTable} from './publication-store.mjs';

async function runChannel(env,provider,{clock,transport}) {
  const {siteId,siteOrigin}=socialSite(env,provider);
  if (!siteOrigin || !siteId) return;
  const ready={linkedin:linkedInPublishingReady,threads:threadsPublishingReady,pinterest:pinterestPublishingReady}[provider];
  if (!await ready(env,siteOrigin)) return;
  const db=env.DB;
  const now=clock();
  const due=await db.prepare(`SELECT * FROM ${publicationTable(provider)} WHERE site_origin=? AND site_id=? AND provider=?
    AND state='scheduled' AND due_at_ms<=? ORDER BY due_at_ms,id LIMIT 5`).bind(siteOrigin,siteId,provider,now).all();
  await db.prepare(`INSERT INTO ${heartbeatTable(provider)} (site_origin,site_id,provider,last_seen_at_ms) VALUES (?,?,?,?)
    ON CONFLICT(site_origin,site_id,provider) DO UPDATE SET last_seen_at_ms=MAX(last_seen_at_ms,excluded.last_seen_at_ms)`)
    .bind(siteOrigin,siteId,provider,now).run();
  let failed=false;
  for (const row of due.results) {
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
}

export async function runScheduledSocialPublications(env,{transport=req=>globalThis.fetch(req),clock=Date.now}={}) {
  if (env?.TAKT_SOCIAL_SCHEDULING_ENABLED!=='true') return;
  const channels=Object.keys(publishingTargets);
  const runs=await Promise.allSettled(channels.map(provider=>runChannel(env,provider,{clock,transport})));
  if (runs.some(result=>result.status==='rejected')) throw Error('SOCIAL_SCHEDULE_INCOMPLETE');
}
