import {threadsPublishingReady} from '../oauth/social-http.mjs';
import {linkedInPublishingReady} from './linkedin.mjs';
import {dispatch,socialTargets,socialSite} from './publishing.mjs';
import {finish,lateWindow} from './publication-store.mjs';

async function runChannel(env,provider,{clock,transport}) {
  const {siteId,siteOrigin}=socialSite(env,provider);
  if (!siteOrigin || !siteId) return;
  const ready=provider==='linkedin'?linkedInPublishingReady:threadsPublishingReady;
  if (!await ready(env,siteOrigin)) return;
  const db=env.DB;
  const now=clock();
  const due=await db.prepare(`SELECT * FROM social_publications WHERE site_origin=? AND site_id=? AND provider=?
    AND state='scheduled' AND due_at_ms<=? ORDER BY due_at_ms,id LIMIT 5`).bind(siteOrigin,siteId,provider,now).all();
  await db.prepare(`INSERT INTO social_schedule_heartbeats (site_origin,site_id,provider,last_seen_at_ms) VALUES (?,?,?,?)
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
      const target=await socialTargets[provider](env,{owner:row.owner_id,siteOrigin,transport,clock});
      await dispatch(db,row,target,clock);
    } catch { failed=true; }
  }
  if (failed) throw Error('SOCIAL_SCHEDULE_INCOMPLETE');
}

export async function runScheduledSocialPublications(env,{transport=req=>globalThis.fetch(req),clock=Date.now}={}) {
  if (env?.TAKT_SOCIAL_SCHEDULING_ENABLED!=='true') return;
  const channels=Object.keys(socialTargets);
  const runs=await Promise.allSettled(channels.map(provider=>runChannel(env,provider,{clock,transport})));
  if (runs.some(result=>result.status==='rejected')) throw Error('SOCIAL_SCHEDULE_INCOMPLETE');
}
