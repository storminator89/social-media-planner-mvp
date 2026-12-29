import {runScheduledMetaPublications} from '../modules/meta/schedule-runner.mjs';
import {runScheduledSocialPublications} from '../modules/social/schedule-runner.mjs';
import {runDeliveryAlerts} from '../modules/alerts/dispatch.mjs';

// A failed channel cannot prevent an independent queue from running in the same cron tick.
export async function runSchedules(env,{pushTransport,...options}={},meta=runScheduledMetaPublications) {
  const runs=await Promise.allSettled([meta(env,options),runScheduledSocialPublications(env,options)]);
  const failed=runs.find(result=>result.status==='rejected');
  const {owner,origin,clock}=options;
  await runDeliveryAlerts(env,{owner,origin,clock,pushTransport,failed:!!failed}).catch(()=>{});
  if (failed) throw failed.reason;
  return {...(runs[0].value===undefined?{}:{meta:runs[0].value}),...runs[1].value};
}
