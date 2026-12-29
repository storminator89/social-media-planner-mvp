import {dispatchRisk} from '../automation/delivery-health.mjs';
import {cloudMinutes} from '../automation/cloud-config.mjs';
import {inspectApprovals, inspectMeta, inspectSocial} from './inspection.mjs';

const day = 86400000;
const terminal = new Set(['rejected', 'expired', 'blocked', 'unconfirmed']);
const providers = new Set(['facebook', 'instagram', 'linkedin', 'threads', 'pinterest']);
const switches = {
  instagram: 'TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED',
  linkedin: 'TAKT_LINKEDIN_PUBLISHING_ENABLED',
  pinterest: 'TAKT_PINTEREST_PUBLISHING_ENABLED',
  threads: 'TAKT_THREADS_PUBLISHING_ENABLED'
};
const isTime = n => Number.isSafeInteger(n) && n >= 0 && n < 8640000000000000;

// Never treat a claimed write as safe to repeat. A fresh in-flight claim can
// complete in another worker, so allow it a grace period before warning.
function issue(env, scope, row) {
  const {owner, origin, now, failed} = scope;
  if (terminal.has(row.state) || row.state === 'approval') return row.state;
  if (row.state === 'sending' || row.state === 'preparing')
    return now - row.changed >= 600000 ? 'unconfirmed' : null;
  const timer = dispatchRisk(env, owner, origin, row, now);
  if (timer === 'disabled' || (switches[row.provider] && env[switches[row.provider]] !== 'true'))
    return 'disabled';
  if (row.state === 'scheduled') {
    if (!isTime(row.accessUntil) || row.accessUntil <= now) return 'connection';
    if (row.accessUntil <= row.due) return 'expiring';
    if (!row.matches) return 'changed';
  }
  if (timer) return timer;
  if (failed && row.due <= now && row.state === 'scheduled') return 'delayed';
  return null;
}

function publicAlert(row, reason) {
  return {
    id: row.id,
    provider: row.provider,
    reason,
    due: row.due,
    changed: row.changed,
    postId: row.source_post_id,
    channelId: row.source_channel_id
  };
}

export async function inspectDeliveries(env, {owner, origin, now, failed = false, approvals = true}) {
  if (!owner || !origin || !isTime(now)) throw Error('ALERT_SCOPE');
  const scope = {owner, origin, now, failed, since: now - 7 * day};
  // Separate reads keep a broken channel from suppressing the others.
  const reads = [
    inspectMeta(env, scope),
    ...['linkedin', 'threads', 'pinterest'].map(p => inspectSocial(env, p, scope))
  ];
  if (approvals) reads.push(inspectApprovals(env, scope, now + day));
  const results = await Promise.allSettled(reads);
  const alerts = [];
  let incomplete = false,
    pending = 0,
    next = null;
  for (const result of results) {
    if (result.status !== 'fulfilled' || !Array.isArray(result.value)) {
      incomplete = true;
      continue;
    }
    if (result.value.length > 500) incomplete = true;
    for (const row of result.value.slice(0, 500)) {
      if (
        !providers.has(row.provider) ||
        !isTime(row.due) ||
        !isTime(row.changed) ||
        Date.parse(row.scheduled_at) !== row.due
      ) {
        incomplete = true;
        continue;
      }
      if (row.state === 'scheduled' || row.state === 'processing') {
        pending++;
        next = next === null ? row.due : Math.min(next, row.due);
      }
      const reason = issue(env, scope, row);
      if (reason) alerts.push(publicAlert(row, reason));
    }
  }
  const rank = a => (a.reason === 'approval' ? 2 : terminal.has(a.reason) || a.due <= now ? 0 : 1);
  alerts.sort((a, b) => rank(a) - rank(b) || a.due - b.due || a.provider.localeCompare(b.provider));
  return {checkedAt: now, minutes: cloudMinutes(env) || null, incomplete, pending, next, alerts};
}

// A new device should not buzz for last week's history. Still show those
// receipts in the signed-in inbox, and send current risks immediately.
export function notificationIssues(report, device) {
  return report.alerts.filter(alert => {
    if (alert.reason === 'approval') return device.approvals === 1;
    return !terminal.has(alert.reason) || alert.changed >= device.created_at_ms;
  });
}
