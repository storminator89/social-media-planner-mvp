import test from 'node:test';
import assert from 'node:assert/strict';
import {readAI, requestAI} from '../../public/ai-request.js';
import {brandHeaders, withoutBrand} from '../../public/ai-brands.js';

test('same-origin AI requests scope model and brand settings to a single operation', async t => {
  const fetcher = t.mock.fn(async () => Response.json({result: 'ok'}));
  const choice = {...brandHeaders('brand1', 'post2'), 'X-Takt-AI-Model': 'model-3'};
  await Promise.all([
    requestAI('generate', {fetcher, data: {kind: 'caption'}, headers: choice}),
    requestAI('knowledge/brands', {fetcher}),
    requestAI('describe', {fetcher, data: {image: 'sample'}, headers: withoutBrand()})
  ]);
  assert.equal(fetcher.mock.callCount(), 3);
  const calls = fetcher.mock.calls.map(call => call.arguments);
  assert.deepEqual(
    calls.map(([path, options]) => [path, options.method]),
    [
      ['/api/ai/generate', 'POST'],
      ['/api/ai/knowledge/brands', 'GET'],
      ['/api/ai/describe', 'POST']
    ]
  );
  for (const [, options] of calls) {
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['X-Planner-Request'], '1');
  }
  assert.deepEqual(calls[0][1].headers, {'X-Planner-Request': '1', ...choice, 'Content-Type': 'application/json'});
  assert.equal(calls[0][1].body, JSON.stringify({kind: 'caption'}));
  assert.deepEqual(calls[1][1].headers, {'X-Planner-Request': '1'});
  assert.equal(calls[1][1].body, undefined);
  assert.deepEqual(calls[2][1].headers, {
    'X-Planner-Request': '1',
    'Content-Type': 'application/json',
    ...withoutBrand()
  });
});

test('audio input keeps its media type and raw bytes; images and speech return intact blobs', async () => {
  const data = new Blob([Uint8Array.of(2, 0, 254)], {type: 'audio/wav'});
  const transcript = await requestAI('transcribe', {
    data,
    fetcher: async (path, options) => {
      assert.equal(path, '/api/ai/transcribe');
      assert.equal(options.body, data);
      assert.equal(options.headers['Content-Type'], 'audio/wav');
      return Response.json({result: {text: 'Hallo'}});
    }
  });
  assert.equal(transcript.result.text, 'Hallo');
  for (const [operation, type] of [
    ['image', 'image/png'],
    ['speech', 'audio/mpeg']
  ]) {
    const file = await requestAI(operation, {
      data: {},
      fetcher: async () => new Response(data, {headers: {'Content-Type': type}})
    });
    assert.equal(file.type, type);
    assert.deepEqual(await file.bytes(), await data.bytes());
  }
});

test('API status and safe messages survive, while a non-JSON body never becomes UI text', async () => {
  const fetcher = async () =>
    Response.json({error: {code: 'CONFLICT', message: 'Bitte neu laden.'}}, {status: 409});
  await assert.rejects(requestAI('image', {data: {}, fetcher}), {
    message: 'Bitte neu laden.',
    status: 409,
    code: 'CONFLICT'
  });
  const {response, value} = await readAI('weekly', {fetcher});
  assert.equal(response.status, 409);
  assert.equal(value.error.code, 'CONFLICT');
  for (const status of [200, 502])
    await assert.rejects(
      requestAI('status', {
        fetcher: async () => new Response('<html>proxy failure</html>', {status}),
        fallback: 'Keine Antwort.'
      }),
      {message: 'Keine Antwort.', status}
    );
});

test('cancellation and timeouts bound the response body and do not retry an uncertain generation', async t => {
  const never = new Promise(() => {});
  const fetcher = t.mock.fn(async () => ({ok: true, blob: () => never, json: () => never}));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(requestAI('image', {signal: controller.signal, fetcher}), {name: 'AbortError'});
  assert.equal(fetcher.mock.callCount(), 0);
  for (const path of ['generate', 'image']) {
    await assert.rejects(requestAI(path, {fetcher, data: {}, timeoutMs: 8}), {name: 'TimeoutError'});
  }
  assert.equal(fetcher.mock.callCount(), 2);
  assert.ok(fetcher.mock.calls.every(({arguments: [, options]}) => options.signal.aborted));
});

test('only relative AI operation names can reach the transport', async t => {
  const fetcher = t.mock.fn();
  for (const path of [
    '../state',
    'https://outside.invalid',
    '/generate',
    'knowledge/../status',
    'image?x=1',
    null
  ]) {
    await assert.rejects(requestAI(path, {fetcher}), /KI-Pfad/);
  }
  assert.equal(fetcher.mock.callCount(), 0);
});
