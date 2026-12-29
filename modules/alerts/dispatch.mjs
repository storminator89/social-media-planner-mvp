import {cloudMinutes} from '../automation/cloud-config.mjs';
import {readyDevices, reserve, complete} from './devices.mjs';
import {alertKeys, endpointId, openSubscription} from './keys.mjs';
import {notificationIssues, inspectDeliveries} from './report.mjs';
import {sendPush} from './web-push.mjs';

export async function deliverToDevice(db, context, keys, device, transport, message, issues = null) {
  const lease = await reserve(db, context, device, issues === null);
  if (!lease) return 'busy';
  let outcome = 'quiet';
  if (message) {
    try {
      const subscription = await openSubscription(keys, device);
      outcome = await sendPush(keys, subscription, message, context.now, transport);
    } catch {
      outcome = 'failed';
    }
  }
  await complete(db, context, device.id, lease, outcome, issues);
  return outcome;
}

async function notify(db, context, keys, device, transport, report) {
  const previous = new Set(JSON.parse(device.last_issues));
  const current = notificationIssues(report, device);
  // One short notification per run, even for an entire week. Track issues
  // individually so fixing A does not send another alert about unchanged B.
  const snapshot = current.slice(0, 500);
  const seen = await Promise.all(
    snapshot.map(alert =>
      endpointId(
        JSON.stringify([
          alert.provider,
          alert.id || [alert.postId, alert.channelId, alert.due],
          alert.reason === 'delayed' ? 'late' : alert.reason
        ])
      )
    )
  );
  if (report.incomplete || current.length > snapshot.length) seen.push('incomplete');
  const additions = seen.filter(id => !previous.has(id));
  // A partial read must not erase the other channels' baseline.
  const issues = report.incomplete ? [...new Set([...seen, ...previous])].slice(0, 1000) : seen;
  const urgent = snapshot.some((alert, i) => alert.reason !== 'approval' && !previous.has(seen[i]));
  const payload = additions.length
    ? {v: 1, type: 'issues', count: additions.length, urgent: urgent || report.incomplete}
    : null;
  return deliverToDevice(db, context, keys, device, transport, payload, issues);
}

// Called after the real scheduler, including its partial-failure path. No
// client clock, browser session, owner from a tool argument or extra timer.
// The optional alert channel cannot invalidate a completed publishing run.
export async function runDeliveryAlerts(
  env,
  {owner, origin, clock = Date.now, pushTransport, failed = false} = {}
) {
  if (!env?.TAKT_DELIVERY_PUSH_KEY || !env.DB?.prepare) return;
  origin ??= env.TAKT_SITE_ORIGIN;
  if (cloudMinutes(env)) owner ??= env.TAKT_LINKEDIN_SETUP_OWNER;
  const keys = await alertKeys(env, origin, owner);
  if (!keys) return;
  const now = clock();
  const context = {origin, owner, siteId: keys.siteId, now};
  const devices = await readyDevices(env.DB, context);
  const checks = new Map();
  for (const device of devices) {
    if (checks.has(device.owner_id)) continue;
    const approvals = devices.some(d => d.owner_id === device.owner_id && d.approvals === 1);
    checks.set(device.owner_id, inspectDeliveries(env, {owner: device.owner_id, origin, now, failed, approvals}));
  }
  await Promise.allSettled(
    devices.map(async device => {
      const report = await checks.get(device.owner_id);
      return notify(env.DB, {...context, owner: device.owner_id}, keys, device, pushTransport, report);
    })
  );
}
