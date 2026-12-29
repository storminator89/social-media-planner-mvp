import test from 'node:test';
import assert from 'node:assert/strict';
import {receive} from './receiver.mjs';
import {validPushEndpoint} from '../../modules/alerts/web-push.mjs';
import {browser, endpoint, now, setup} from './support.mjs';

test('standard VAPID + encrypted browser payload, no account, content or URL in notification', async t => {
  const {get, enrollment, api, messages, sql, tick} = setup(t);
  const client = browser();
  const {publicKey} = await get();
  assert.equal(Buffer.from(publicKey, 'base64url').length, 65);
  await enrollment(client.subscription);
  const ack = await api('POST', {endpoint}, {path: '/test'});
  assert.deepEqual(await ack.json(), {accepted: true});
  assert.equal(messages[0].headers.get('TTL'), '120');
  assert.deepEqual(await receive(messages[0], client, publicKey, now), {v: 1, type: 'test'});
  sql.exec('DROP TABLE social_schedule_heartbeats');
  await tick();
  assert.equal(messages[1].headers.get('Topic'), 'takt-delivery');
  assert.equal(messages[1].headers.get('TTL'), '3600');
  assert.deepEqual(await receive(messages[1], client, publicKey, now), {
    v: 1,
    type: 'issues',
    count: 1,
    urgent: true
  });
});

test('Workers without redirect:error send once and refuse a redirect without exposing the subscription', async t => {
  const {enrollment, api} = setup(t);
  await enrollment(browser().subscription);
  const NativeRequest = globalThis.Request;
  const sent = [];
  const transport = async request => {
    sent.push(request);
    return Response.redirect('https://other.invalid/', 307);
  };
  try {
    globalThis.Request = class extends NativeRequest {
      constructor(url, init) {
        if (init?.redirect === 'error') throw new TypeError('unsupported redirect option');
        super(url, init);
      }
    };
    const result = await api('POST', {endpoint}, {path: '/test', transport});
    assert.equal(result.status, 503);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, endpoint);
    assert.equal(sent[0].redirect, 'manual');
    assert.equal(sent[0].headers.get('Cache-Control'), 'no-store, no-cache');
  } finally {
    globalThis.Request = NativeRequest;
  }
});

test('accept only known browser push origins and bounded subscription paths', () => {
  const firefox = 'https://updates.push.services.mozilla.com/wpush/v2/testBrowserSubscription_123';
  const edge = 'https://wns2-by2p.notify.windows.com/w/?token=validEncoded%2Btoken%3D%3D';
  const apple = 'https://web.push.apple.com/exampleRegistration_12345';
  for (const value of [endpoint, edge, apple, firefox, endpoint.replace('fcm/send', 'wp')]) {
    assert.equal(validPushEndpoint(value), true);
  }
  for (const value of [
    null,
    {},
    'https://planner.example/api/planner/state',
    endpoint + '#data',
    endpoint + '?q=x',
    endpoint + '?',
    endpoint.replace('https', 'http'),
    endpoint.replace('googleapis.com', 'googleapis.com.example'),
    endpoint.replace('fcm.googleapis.com', 'fcm.googleapis.com:444'),
    endpoint.replace('fcm.googleapis.com', 'user:password@fcm.googleapis.com'),
    'https://fcm.googleapis.com/other-path',
    firefox.replace('v2', 'v7'),
    edge + '&other=1',
    apple + '\\more',
    apple + '/file',
    endpoint + 'x'.repeat(3100)
  ])
    assert.equal(validPushEndpoint(value), false);
});
