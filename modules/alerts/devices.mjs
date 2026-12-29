import {endpointId, sealSubscription} from './keys.mjs';

const scope = 'site_origin=? AND site_id=? AND owner_id=?';
const match = ({origin, siteId, owner}) => [origin, siteId, owner];
const claimed = result => result?.success !== false && result?.meta?.changes === 1;

export async function listDevices(db, context) {
  const rows = await db
    .prepare(
      `SELECT id,approvals,created_at_ms,checked_at_ms,notified_at_ms,tested_at_ms,delivery_error
    FROM delivery_alert_devices WHERE ${scope} ORDER BY created_at_ms DESC`
    )
    .bind(...match(context))
    .all();
  return rows.results.map(row => ({
    id: row.id,
    approvals: row.approvals === 1,
    joined: row.created_at_ms,
    checked: row.checked_at_ms,
    notified: row.notified_at_ms,
    tested: row.tested_at_ms,
    failed: row.delivery_error === 1
  }));
}

export async function subscribe(db, context, keys, subscription, approvals) {
  const id = await endpointId(subscription.endpoint);
  const sealed = await sealSubscription(keys, context.owner, id, subscription);
  // A shared browser cannot silently transfer a subscription between owners.
  // Limit and deduplicate inside the grant write, including concurrent tabs.
  const result = await db
    .prepare(
      `INSERT INTO delivery_alert_devices
    (id,site_origin,site_id,owner_id,sealed,approvals,created_at_ms)
    SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM delivery_alert_devices WHERE ${scope} AND id<>?)<5
    ON CONFLICT(id) DO UPDATE SET sealed=excluded.sealed,approvals=excluded.approvals,
      lease_id=NULL,lease_until_ms=NULL
      WHERE ${scope}`
    )
    .bind(id, ...match(context), sealed, Number(approvals), context.now, ...match(context), id, ...match(context))
    .run();
  return claimed(result) ? id : null;
}

export async function unsubscribe(db, context, id) {
  await db
    .prepare(`DELETE FROM delivery_alert_devices WHERE ${scope} AND id=?`)
    .bind(...match(context), id)
    .run();
}

export async function readyDevices(db, {origin, siteId, owner, now}) {
  // Bound provider traffic even on multi-owner cron deployments. Running the
  // oldest checks first prevents a busy account from monopolising the batch.
  const rows = await db
    .prepare(
      `SELECT * FROM delivery_alert_devices WHERE site_origin=? AND site_id=?
    ${owner ? 'AND owner_id=?' : ''} AND (lease_until_ms IS NULL OR lease_until_ms<=?)
    ORDER BY checked_at_ms,id LIMIT 5`
    )
    .bind(origin, siteId, ...(owner ? [owner] : []), now)
    .all();
  return rows.results;
}

export async function findDevice(db, context, id) {
  return db
    .prepare(`SELECT * FROM delivery_alert_devices WHERE ${scope} AND id=?`)
    .bind(...match(context), id)
    .first();
}

// Claim only a device unchanged since our snapshot. Nothing in this store can
// claim or mutate a publication. Abandoned leases expire after a bounded wait.
export async function reserve(db, context, device, test = false) {
  const {now} = context;
  const lease = crypto.randomUUID();
  const result = await db
    .prepare(
      `UPDATE delivery_alert_devices SET lease_id=?,lease_until_ms=?
      ${test ? ',tested_at_ms=?' : ''}
    WHERE ${scope} AND id=? AND sealed=? AND checked_at_ms IS ? AND (lease_until_ms IS NULL OR lease_until_ms<=?)
      ${test ? 'AND (tested_at_ms IS NULL OR tested_at_ms<=?)' : ''}`
    )
    .bind(
      lease,
      now + 60000,
      ...(test ? [now] : []),
      ...match(context),
      device.id,
      device.sealed,
      device.checked_at_ms,
      now,
      ...(test ? [now - 60000] : [])
    )
    .run();
  return claimed(result) ? lease : null;
}

export async function complete(db, context, id, lease, outcome, issues = null) {
  const where = `${scope} AND id=? AND lease_id=?`;
  const filter = [...match(context), id, lease];
  if (outcome === 'expired') {
    await db
      .prepare(`DELETE FROM delivery_alert_devices WHERE ${where}`)
      .bind(...filter)
      .run();
    return;
  }
  const test = issues === null;
  const failed = outcome === 'failed';
  // A rejected, interrupted or timed-out push leaves the prior baseline intact
  // for the next regular run. A test never acknowledges production alerts.
  await db
    .prepare(
      `UPDATE delivery_alert_devices SET lease_id=NULL,lease_until_ms=NULL,
    checked_at_ms=COALESCE(?,checked_at_ms),notified_at_ms=COALESCE(?,notified_at_ms),
    delivery_error=COALESCE(?,delivery_error),last_issues=COALESCE(?,last_issues)
    WHERE ${where}`
    )
    .bind(
      test ? null : context.now,
      !test && outcome === 'accepted' ? context.now : null,
      outcome === 'quiet' ? null : Number(failed),
      test || failed ? null : JSON.stringify(issues),
      ...filter
    )
    .run();
}
