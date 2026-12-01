import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import test from 'node:test';
import {INSTAGRAM_API_VERSION} from '../../modules/instagram/contract.mjs';
import {createInstagramPublisher, InstagramPublishError} from '../../modules/meta/instagram-publish.mjs';

const graph = `https://graph.facebook.com/${INSTAGRAM_API_VERSION}`;
const mediaOrigin = 'https://planner.example';
const imagePath = `/api/providers/meta/media/${'a'.repeat(64)}`;
const accountId = '17841405822304914';
const containerId = '17889455560051444';
const remoteId = '17920238422030506';
const pageAccessToken = 'fixture-page-token';
const caption = 'Kultur & Stadt\nEin Blick auf die Ausstellung. ☀️';
const account = {accountId, pageAccessToken};
const draft = {...account, imagePath, caption};
const publish = {...account, containerId};

function response(request, body, init) {
  const result = Response.json(body, init);
  Object.defineProperty(result, 'url', {value: request.url});
  return result;
}

function publisher(fetchImpl, options = {}) {
  return createInstagramPublisher({enabled: true, mediaOrigin, fetchImpl, ...options});
}

function error(code, stage, outcomeUnknown = false) {
  return {name: 'InstagramPublishError', code, stage, outcomeUnknown};
}

test('Facebook Login publisher creates, reads and publishes a single image through exact provider operations', async () => {
  const calls = [];
  const adapter = publisher(async req => {
    calls.push({url: req.url, method: req.method, form: req.body ? Object.fromEntries(await req.formData()) : null});
    assert.equal(req.credentials, 'omit');
    assert.equal(req.redirect, 'manual');
    assert.equal(req.referrerPolicy, 'no-referrer');
    assert.equal(req.headers.get('authorization'), `Bearer ${pageAccessToken}`);
    assert.equal(req.headers.get('accept'), 'application/json');
    assert.equal(req.headers.get('cache-control'), 'no-store');
    assert.ok(!req.url.includes(pageAccessToken));
    const body = [{id: containerId}, {id: containerId, status_code: 'FINISHED'}, {id: remoteId}][calls.length - 1];
    return response(req, body);
  });

  assert.deepEqual(await adapter.createContainer(draft), {containerId});
  assert.deepEqual(await adapter.getContainerStatus(publish), {status: 'FINISHED'});
  assert.deepEqual(await adapter.publishContainer(publish), {remoteId, warning: null});
  assert.deepEqual(calls, [
    {url: `${graph}/${accountId}/media`, method: 'POST', form: {image_url: mediaOrigin + imagePath, caption}},
    {url: `${graph}/${containerId}?fields=status_code`, method: 'GET', form: null},
    {url: `${graph}/${accountId}/media_publish`, method: 'POST', form: {creation_id: containerId}},
  ]);
});

test('adapter requires the explicit gate, a canonical HTTPS origin and explicit fetch', () => {
  const fetchImpl = () => assert.fail('Unexpected provider request');
  for (const enabled of [undefined, false, 'true', 1]) {
    assert.throws(() => publisher(fetchImpl, {enabled}), error('INSTAGRAM_PUBLISH_DISABLED', null));
  }
  for (const origin of [undefined, 'http://planner.example', 'https://planner.example/', 'https://planner.example/path',
    'https://planner.example?x=1', 'https://planner.example#hash', 'https://user@planner.example', 'https://planner.example:9443',
    'https://127.0.0.1', 'https://[::1]', 'https://test.localhost', 'https://test.local', 'https://PLANNER.example']) {
    assert.throws(() => publisher(fetchImpl, {mediaOrigin: origin}), error('INSTAGRAM_PUBLISH_CONFIG_INVALID', null));
  }
  assert.throws(() => publisher(), InstagramPublishError);
  assert.throws(() => publisher(fetchImpl, {timeoutMs: 30001}), error('INSTAGRAM_PUBLISH_CONFIG_INVALID', null));
});

test('uses the OAuth Graph version and adds appsecret_proof to authenticated form and query parameters', async () => {
  const appSecret = 'fixture-meta-app-secret';
  const proof = createHmac('sha256', appSecret).update(pageAccessToken).digest('hex');
  for (const apiVersion of ['v25.0', 'v26.0', 'v27.0']) {
    const calls = [];
    const adapter = publisher(async req => {
      const url = new URL(req.url);
      const body = req.body ? await req.text() : '';
      assert.equal(req.headers.get('authorization'), `Bearer ${pageAccessToken}`);
      for (const transmitted of [url.href, body]) {
        assert.ok(!transmitted.includes(pageAccessToken));
        assert.ok(!transmitted.includes(appSecret));
      }
      const form = Object.fromEntries(new URLSearchParams(body));
      calls.push({url: url.href, form});
      return response(req, [{id: containerId}, {id: containerId, status_code: 'FINISHED'}, {id: remoteId}][calls.length - 1]);
    }, {apiVersion, appSecret});

    await adapter.createContainer(draft);
    await adapter.getContainerStatus(publish);
    await adapter.publishContainer(publish);
    const root = `https://graph.facebook.com/${apiVersion}`;
    assert.deepEqual(calls, [
      {url: `${root}/${accountId}/media`, form: {image_url: mediaOrigin + imagePath, caption, appsecret_proof: proof}},
      {url: `${root}/${containerId}?fields=status_code&appsecret_proof=${proof}`, form: {}},
      {url: `${root}/${accountId}/media_publish`, form: {creation_id: containerId, appsecret_proof: proof}},
    ]);
  }
});

test('rejects unknown API versions and invalid configured app secrets without a request', () => {
  const transport = () => assert.fail('Unexpected provider request');
  const invalid = error('INSTAGRAM_PUBLISH_CONFIG_INVALID', null);
  for (const apiVersion of ['25', 'v25.1', 'v24.0', 'v28.0', 'v26.0/extra', 'v27.0?feed=true', null]) {
    assert.throws(() => publisher(transport, {apiVersion}), invalid);
  }
  for (const appSecret of ['short', 'x'.repeat(129), 'invalid app secret', '0123456789abcdef\n', null]) {
    assert.throws(() => publisher(transport, {appSecret}), invalid);
  }
});

test('local validation blocks ambiguous paths, unsuitable captions and untrusted Graph IDs before network access', async () => {
  const adapter = publisher(() => assert.fail('Unexpected provider request'));
  const invalid = error('INSTAGRAM_PUBLISH_INPUT_INVALID', 'create');
  for (const path of [`${mediaOrigin}${imagePath}`, `//planner.example${imagePath}`, `/api/planner/media/${'a'.repeat(64)}`,
    `${imagePath}/`, `${imagePath}?token=x`, `${imagePath}#x`, `${imagePath}\n`, imagePath.replace('a'.repeat(64), 'A'.repeat(64)),
    imagePath.replace('a'.repeat(64), 'a'.repeat(63)), imagePath.replace('/meta/', '/meta/../meta/'), imagePath.replace('/meta/', '/meta/%2F')]) {
    await assert.rejects(adapter.createContainer({...draft, imagePath: path}), invalid);
  }
  for (const value of ['😀'.repeat(2201), 'caption\u0000', '\ud800', undefined]) {
    await assert.rejects(adapter.createContainer({...draft, caption: value}), invalid);
  }
  for (const value of [0, '00042', '../../extend', '123?fields=token', '/123', '1'.repeat(32)]) {
    await assert.rejects(adapter.createContainer({...draft, accountId: value}), invalid);
    await assert.rejects(adapter.getContainerStatus({...publish, containerId: value}), error('INSTAGRAM_PUBLISH_INPUT_INVALID', 'status'));
    await assert.rejects(adapter.publishContainer({...publish, containerId: value}), error('INSTAGRAM_PUBLISH_INPUT_INVALID', 'publish'));
  }
  await assert.rejects(adapter.createContainer({...draft, pageAccessToken: 'value\r\nX-Header: another'}), invalid);
  await assert.rejects(adapter.publishContainer({...publish, pageAccessToken: ''}), error('INSTAGRAM_PUBLISH_INPUT_INVALID', 'publish'));
});

test('accepts a blank caption or the full limit in Unicode code points', async () => {
  const sent = [];
  const adapter = publisher(async req => {
    sent.push((await req.formData()).get('caption'));
    return response(req, {id: containerId});
  });
  await adapter.createContainer({...draft, caption: ''});
  await adapter.createContainer({...draft, caption: '😀'.repeat(2200)});
  assert.deepEqual(sent, ['', '😀'.repeat(2200)]);
});

test('status accepts only documented values for the same container and never posts', async () => {
  const statuses = ['EXPIRED', 'ERROR', 'FINISHED', 'IN_PROGRESS', 'PUBLISHED'];
  const responses = [...statuses.map(status_code => ({id: containerId, status_code})),
    {id: remoteId, status_code: 'FINISHED'}, {id: containerId, status_code: 'UNKNOWN'}];
  let reads = 0;
  const adapter = publisher(async req => {
    assert.equal(req.method, 'GET');
    return response(req, responses[reads++]);
  });
  for (const status of statuses) assert.deepEqual(await adapter.getContainerStatus(publish), {status});
  for (let missing = 0; missing < 2; missing++) {
    await assert.rejects(adapter.getContainerStatus(publish), error('INSTAGRAM_STATUS_UNAVAILABLE', 'status'));
  }
  assert.equal(reads, 7);
});

test('a provider warning accompanies the successful media ID and never triggers another request', async () => {
  for (const warning of ['CAPTION_NOT_ATTACHED', 'USER_TAGGING_FAILURE']) {
    let writes = 0;
    const adapter = publisher(async req => {
      assert.equal(req.method, 'POST');
      writes++;
      return response(req, {id: remoteId, config_issue: warning});
    });
    assert.deepEqual(await adapter.publishContainer(publish), {remoteId, warning});
    assert.equal(writes, 1);
  }
});

test('provider rejection, redirects, malformed responses, wrong origins and oversized responses fail closed', async () => {
  for (const [result, code] of [
    [req => response(req, {error: {message: 'private-provider-details'}}, {status: 400}), 'INSTAGRAM_PROVIDER_REJECTED'],
    [req => response(req, {id: containerId, error: {message: 'private-provider-details'}}), 'INSTAGRAM_PROVIDER_REJECTED'],
    [req => response(req, {id: 456}), 'INSTAGRAM_OUTCOME_UNCONFIRMED'],
    [req => response(req, {id: containerId, oversized: 'x'.repeat(65536)}), 'INSTAGRAM_OUTCOME_UNCONFIRMED'],
    [() => Response.json({id: containerId}), 'INSTAGRAM_OUTCOME_UNCONFIRMED'],
    [() => Response.redirect('https://unexpected.example'), 'INSTAGRAM_OUTCOME_UNCONFIRMED'],
  ]) {
    let calls = 0;
    const adapter = publisher(async req => { calls++; return result(req); });
    await assert.rejects(adapter.createContainer(draft), err => {
      assert.deepEqual({name: err.name, code: err.code, stage: err.stage, outcomeUnknown: err.outcomeUnknown}, error(code, 'create', true));
      assert.equal(err.message, code);
      return true;
    });
    assert.equal(calls, 1);
  }
});

test('unconfirmed publication times out even with a stalled transport and is never retried', async () => {
  let calls = 0;
  let capturedSignal;
  const adapter = publisher(req => {
    calls++;
    capturedSignal = req.signal;
    return new Promise(() => {});
  }, {timeoutMs: 100});
  await assert.rejects(adapter.publishContainer(publish), error('INSTAGRAM_OUTCOME_UNCONFIRMED', 'publish', true));
  assert.equal(calls, 1);
  assert.equal(capturedSignal.aborted, true);
});
