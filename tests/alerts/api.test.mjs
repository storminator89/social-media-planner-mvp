import test from 'node:test';
import assert from 'node:assert/strict';
import {setup, browser, endpoint, now, origin} from './support.mjs';

test('registration is secure, owner-bound, encrypted at rest and reversible', async t => {
  const {api, get, enrollment, sql, messages, env} = setup(t);
  const {subscription} = browser();
  const id = await enrollment(subscription, false);
  assert.equal(id, await enrollment(subscription));
  const result = await get();
  assert.deepEqual(result.devices, [
    {id, approvals: true, joined: now, checked: null, notified: null, tested: null, failed: false}
  ]);
  const forBob = await api('GET', null, {owner: 'bob'});
  assert.deepEqual((await forBob.json()).devices, []);
  const record = sql.prepare('SELECT * FROM delivery_alert_devices').get();
  const vault = JSON.parse(env.TAKT_DELIVERY_PUSH_KEY);
  for (const secret of [vault.d, vault.vault, endpoint, ...Object.values(subscription.keys)]) {
    assert.ok(!JSON.stringify(result).includes(secret));
    assert.ok(!JSON.stringify(record).includes(secret));
  }
  assert.equal((await api('PUT', {subscription, approvals: false}, {owner: 'bob'})).status, 409);
  assert.equal((await api('POST', {endpoint}, {path: '/test', owner: 'bob'})).status, 404);
  assert.equal((await api('DELETE', {id}, {owner: 'bob'})).status, 200);
  assert.equal((await get()).devices.length, 1);
  env.TAKT_SITE_ID = 'other';
  assert.deepEqual((await get()).devices, []);
  env.TAKT_SITE_ID = 'demo';
  delete env.TAKT_DELIVERY_PUSH_KEY;
  assert.equal((await get()).publicKey, null);
  assert.equal((await api('PUT', {subscription, approvals: false})).status, 503);
  assert.equal((await api('DELETE', {id})).status, 200);
  assert.deepEqual((await get()).devices, []);
  assert.equal(messages.length, 0);
});

test('push endpoints require same-origin planner auth and bounded schemas', async t => {
  const {api, get, messages, env} = setup(t);
  const {subscription} = browser();
  const options = {subscription, approvals: true};
  assert.equal((await api('GET', null, {owner: null})).status, 401);
  assert.equal((await api('PUT', options, {headers: {Origin: 'https://elsewhere.example'}})).status, 403);
  assert.equal((await api('PUT', options, {headers: {'X-Planner-Request': '0'}})).status, 403);
  assert.equal((await api('GET', null, {path: '?owner=alice'})).status, 400);
  assert.equal((await api('POST', options)).status, 405);
  assert.equal((await api('GET', null, {path: '/test'})).status, 405);
  assert.equal((await api('DELETE', {id: 1})).status, 400);
  for (const input of [
    {},
    {...options, owner: 'alice'},
    {...options, approvals: 0},
    {...options, subscription: {...subscription, topic: 'extra'}},
    {...options, subscription: {endpoint: origin, keys: subscription.keys}},
    {...options, subscription: {endpoint, keys: {...subscription.keys, auth: 'x'}}},
    {
      ...options,
      subscription: {endpoint, keys: {...subscription.keys, p256dh: Buffer.alloc(65, 4).toString('base64url')}}
    }
  ])
    assert.equal((await api('PUT', input)).status, 400);
  assert.equal((await api('PUT', {body: 'x'.repeat(6500)})).status, 413);
  assert.deepEqual((await get()).devices, []);
  env.TAKT_CLOUD_QUEUE_MINUTES = '60';
  env.TAKT_LINKEDIN_SETUP_OWNER = 'bob';
  assert.equal((await get()).publicKey, null);
  assert.equal((await api('PUT', options)).status, 503);
  env.TAKT_SITE_ORIGIN = 'https://other.example';
  assert.equal((await api()).status, 503);
  assert.equal(messages.length, 0);
});

test('device limit is per owner, idempotent and can release a slot', async t => {
  const {api, enrollment, get} = setup(t);
  const enrollments = Array.from({length: 6}, (_, i) => browser(endpoint + i).subscription);
  const ids = await Promise.all(enrollments.slice(0, 5).map(subscription => enrollment(subscription)));
  const last = {subscription: enrollments[5], approvals: false};
  assert.equal((await api('PUT', last)).status, 409);
  assert.equal(await enrollment(enrollments[0]), ids[0]);
  assert.equal((await api('DELETE', {id: ids[1]})).status, 200);
  assert.equal((await api('PUT', last)).status, 200);
  assert.equal((await get()).devices.length, 5);
});

test('test alerts require current endpoint, limit rate and drop expired devices', async t => {
  const {api, enrollment, get, messages, advance} = setup(t);
  const {subscription} = browser();
  const send = transport => api('POST', {endpoint}, {path: '/test', transport});
  assert.equal((await send()).status, 404);
  await enrollment(subscription);
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 429);
  assert.equal(messages.length, 1);
  assert.equal((await get()).devices[0].tested, now);
  advance(60001);
  assert.equal((await send(async () => new Response(null, {status: 404}))).status, 410);
  assert.deepEqual((await get()).devices, []);
});
