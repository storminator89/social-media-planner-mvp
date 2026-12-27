import assert from 'node:assert/strict';
import test from 'node:test';
import {handleAIRequest} from '../../modules/ai/http.mjs';

const origin = 'https://planner.example.test';
const readOnly = ['status', 'knowledge/examples', 'knowledge/palette'];
const inference = ['speech', 'transcribe', 'image', 'generate', 'describe'];
const stateful = [
  'morning',
  'weekly',
  'briefing',
  'experiments',
  'teams',
  'campaigns',
  'results',
  'radar',
  'openai',
  'knowledge',
  'knowledge/learning',
  'knowledge/brands'
];
const all = [...readOnly, ...inference, ...stateful, 'knowledge/import'];

function call(path, method, overrides = {}) {
  const headers = new Headers({Origin: origin, 'X-Planner-Request': '1', 'oai-authenticated-user-id': 'owner'});
  for (const [name, value] of Object.entries(overrides)) {
    if (value === null) headers.delete(name);
    else headers.set(name, value);
  }
  return handleAIRequest(new Request(origin + '/api/ai/' + path, {method, headers}));
}

async function rejects(path, method, headers, status, code) {
  const response = await call(path, method, headers);
  assert.equal(response?.status, status, path + ' ' + method);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await response.json()).error.code, code, path);
  return response;
}

test('every AI endpoint checks the owner before allowing any method, input or model access', async () => {
  for (const path of all) {
    await rejects(path, 'PATCH', {'oai-authenticated-user-id': null}, 401, 'SIGN_IN_REQUIRED');
    const response = await rejects(path, 'DELETE', {}, 405, 'METHOD_NOT_ALLOWED');
    assert.equal(response.headers.get('Allow'), readOnly.includes(path) ? 'GET' : 'POST', path);
    const method = readOnly.includes(path) ? 'GET' : 'POST';
    await rejects(path, method, {Origin: 'https://elsewhere.example.test'}, 403, 'CROSS_ORIGIN_REQUEST');
    await rejects(path, method, {'Sec-Fetch-Site': 'cross-site'}, 403, 'CROSS_ORIGIN_REQUEST');
    await rejects(path + '?extra=1', method, {}, 400, 'INVALID_REQUEST');
  }
});

test('AI state changes require both same-site Origin and marker, including knowledge import', async () => {
  for (const path of [...stateful, 'knowledge/import']) {
    await rejects(path, 'POST', {Origin: null}, 403, 'CROSS_ORIGIN_REQUEST');
    await rejects(path, 'POST', {'X-Planner-Request': null}, 403, 'CROSS_ORIGIN_REQUEST');
  }
  for (const path of readOnly) await rejects(path, 'POST', {}, 405, 'METHOD_NOT_ALLOWED');
  for (const path of [...inference, 'knowledge/import']) await rejects(path, 'GET', {}, 405, 'METHOD_NOT_ALLOWED');
});

test('legacy inference may omit Origin but never the request marker', async () => {
  for (const path of inference) {
    await rejects(path, 'POST', {Origin: null}, 503, 'AI_NOT_CONFIGURED');
    await rejects(path, 'POST', {Origin: null, 'X-Planner-Request': null}, 403, 'CROSS_ORIGIN_REQUEST');
  }
});

test('unknown paths fall through, review assets keep their own membership checks', async () => {
  for (const path of ['generate/', 'knowledge/other', 'openai/test', 'statusX', 'constructor'])
    assert.equal(await call(path, 'GET'), null);
  const response = await call('review-asset/invalid', 'GET', {'oai-authenticated-user-id': null});
  assert.equal(response.status, 404);
  assert.equal(await response.text(), '');
});
