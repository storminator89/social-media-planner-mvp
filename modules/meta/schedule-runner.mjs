import {directInstagramReady} from '../oauth/social-http.mjs';
import {metaNow,resolveMetaOAuthRuntime} from './oauth-contract.mjs';
import {runScheduledPublicationAttempt} from './publication-execution.mjs';
import {finishScheduleJob,listDueScheduleJobs,markScheduleHeartbeat} from './schedule-store.mjs';

function configuredSiteOrigin(source) {
  if (typeof source !== 'string' || source.length > 4096) return null;
  try {
    return JSON.parse(source)?.siteOrigin ?? null;
  } catch {
    return null;
  }
}

/** Native event or authenticated cloud queue. A durable publication claim, not this invocation, owns a write attempt. */
export async function runScheduledMetaPublications(env, {
  owner,origin,transport = request => globalThis.fetch(request), clock = Date.now, loadConnection, runAttempt = runScheduledPublicationAttempt
} = {}) {
  if (env?.TAKT_META_ENABLED !== 'true' || env.TAKT_META_PUBLISHING_ENABLED !== 'true' ||
      env.TAKT_META_SCHEDULING_ENABLED !== 'true') return;
  const siteOrigin = configuredSiteOrigin(env.TAKT_META_CONFIGURATION) ?? env.TAKT_SITE_ORIGIN;
  if (origin && origin!==siteOrigin) return;
  const runtime = await resolveMetaOAuthRuntime(env,siteOrigin);
  if (!runtime && !await directInstagramReady(env,siteOrigin)) return;

  const now = metaNow(clock);
  const due = await listDueScheduleJobs(env.DB,siteOrigin,now,owner);
  await markScheduleHeartbeat(env.DB,siteOrigin,now);
  let incomplete = false;
  for (const job of due) {
    try {
      // Start-time checks use the current clock, including after earlier jobs in this batch.
      const current = metaNow(clock);
      if (current >= job.deadline_at_ms) {
        await finishScheduleJob(env.DB,job,{state:'expired',reason:'META_SCHEDULE_MISSED',now:current});
      } else {
        await runAttempt(env,job,{transport,clock,loadConnection});
      }
    } catch {
      // A failure may follow a provider write. Do not retry or release the publication claim here.
      incomplete = true;
    }
  }
  if (incomplete) throw Error('A scheduled Meta attempt could not be completed.');
  return due.length;
}
