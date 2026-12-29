import test from 'node:test';
import assert from 'node:assert/strict';
import {createSitesHandler} from '../../worker/handler.mjs';
import {setup, browser, endpoint, now, origin, owner, hour, planned, social, meta} from './support.mjs';

test('closed tab: a real hosted tick detects a missed publication even when all runners are offline', async t => {
  const {env, sql, enrollment, get, clock, pushTransport, messages, advance} = setup(t);
  env.TAKT_LINKEDIN_SETUP_OWNER = owner;
  env.TAKT_CLOUD_QUEUE_MINUTES = '60';
  await enrollment(browser().subscription);
  advance(1000);
  meta(sql, {state: 'expired', due: now - 3 * hour, changed: clock()});
  const app = createSitesHandler({clock, pushTransport});
  const invoke = () =>
    app.fetch(
      new Request(origin + '/api/cloud/tick', {method: 'POST', headers: {'X-Takt-Queue': 'tick-v1'}}),
      env
    );
  assert.equal((await invoke()).status, 503);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].headers.get('Urgency'), 'high');
  const status = await get();
  assert.equal(status.minutes, 60);
  assert.equal(status.devices[0].notified, clock());
  assert.equal(status.alerts[0].reason, 'expired');
  advance(hour);
  await invoke();
  assert.equal(messages.length, 1);
  assert.equal(sql.prepare('SELECT state FROM meta_scheduled_publications').get().state, 'expired');
});

test('native cron inspects a partial failure, returns the original runner error and never retries a post', async t => {
  const {env, sql, enrollment, clock, pushTransport, messages} = setup(t);
  await enrollment(browser().subscription);
  const error = new Error('original');
  async function runMetaSchedule() {
    meta(sql, {status: 'unconfirmed'});
    throw error;
  }
  const app = createSitesHandler({clock, pushTransport, runMetaSchedule});
  await assert.rejects(app.scheduled(null, env), e => e === error);
  assert.equal(messages.length, 1);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM meta_publications').get().n, 1);
  sql.exec('DROP TABLE delivery_alert_devices');
  await createSitesHandler({clock, pushTransport, runMetaSchedule: async () => 0}).scheduled(null, env);
  assert.equal(messages.length, 1);
});

test('concurrent ticks reserve once, aggregate, only resend new or reappearing risks', async t => {
  const {sql, tick, enrollment, messages, advance, get} = setup(t);
  await enrollment(browser().subscription);
  meta(sql, {status: 'unconfirmed'});
  social(sql, {state: 'rejected'});
  const total = () => sql.prepare('SELECT state FROM social_publications').get().state;
  await Promise.all([tick(), tick(), tick()]);
  assert.equal(messages.length, 1);
  assert.equal(total(), 'rejected');
  assert.equal((await get()).alerts.length, 2);
  sql.exec("UPDATE social_publications SET state='cancelled'");
  advance(60000);
  await tick();
  assert.equal(messages.length, 1);
  sql.exec("UPDATE social_publications SET state='rejected'");
  advance(60000);
  await tick();
  assert.equal(messages.length, 2);
  advance(hour);
  await tick();
  assert.equal(messages.length, 2);
});

test('opt-in 24 h approval and stale history: respecting per-device settings and account isolation', async t => {
  const {tick, enrollment, messages, advance, sql} = setup(t);
  planned(sql, {due: now + 25 * hour});
  meta(sql, {status: 'rejected', changed: now - 5000});
  social(sql, {user: 'bob', state: 'unconfirmed', key: 'bob'});
  const second = endpoint + '-other';
  await enrollment(browser().subscription, true);
  await enrollment(browser(second).subscription, false);
  await tick();
  assert.equal(messages.length, 0);
  advance(hour);
  await tick();
  assert.deepEqual(
    messages.map(x => x.url),
    [endpoint]
  );
  assert.equal(messages[0].headers.get('Urgency'), 'normal');
  await tick();
  assert.equal(messages.length, 1);
  social(sql, {state: 'unconfirmed', changed: now + hour});
  await tick();
  assert.equal(messages.length, 3);
  assert.deepEqual(
    messages
      .slice(1)
      .map(x => x.url)
      .sort(),
    [endpoint, second]
  );
});

test('stale subscriptions expire, failed pushes retry at next check and preserve device/issue isolation', async t => {
  const {sql, get, tick, advance, enrollment, messages} = setup(t);
  const expired = await enrollment(browser(endpoint + '-gone').subscription);
  const offline = await enrollment(browser().subscription);
  social(sql, {state: 'expired'});
  await tick({
    pushTransport: async r => {
      if (r.url === endpoint) throw Error('temporary');
      return new Response(null, {status: 410});
    }
  });
  const report = await get();
  assert.deepEqual(
    report.devices.map(d => d.id),
    [offline]
  );
  assert.notEqual(expired, offline);
  assert.ok(report.devices[0].failed);
  assert.equal(report.devices[0].notified, null);
  advance(hour);
  await tick();
  assert.equal(messages.length, 1);
  assert.equal((await get()).devices[0].failed, false);
  advance(hour);
  await tick();
  assert.equal(messages.length, 1);
});

test('partial inspection preserves existing alerts and sends only one monitor warning', async t => {
  const {sql, get, tick, enrollment, messages} = setup(t);
  await enrollment(browser().subscription);
  social(sql, {state: 'blocked'});
  await tick();
  sql.exec('ALTER TABLE social_schedule_heartbeats RENAME TO temp_heartbeat');
  await tick();
  await tick();
  assert.ok((await get()).incomplete);
  assert.equal(messages.length, 2);
  sql.exec('ALTER TABLE temp_heartbeat RENAME TO social_schedule_heartbeats');
  await tick();
  assert.equal(messages.length, 2);
});

test('tampered or swapped subscription storage never becomes a new destination', async t => {
  const {sql, get, tick, enrollment, messages} = setup(t);
  await enrollment(browser().subscription);
  await enrollment(browser(endpoint + '-2').subscription);
  social(sql, {state: 'blocked'});
  sql.exec("UPDATE delivery_alert_devices SET owner_id='bob'");
  await tick({owner: 'bob'});
  assert.equal(messages.length, 0);
  social(sql, {state: 'expired', key: 'other', user: 'bob'});
  await tick({owner: 'bob'});
  assert.equal(messages.length, 0);
  assert.equal((await get()).devices.length, 0);
  assert.equal(sql.prepare('SELECT SUM(delivery_error) AS n FROM delivery_alert_devices').get().n, 2);
});
