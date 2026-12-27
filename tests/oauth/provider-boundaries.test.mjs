import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createDeadline} from '../../modules/oauth/deadline.mjs';
import {ProviderError} from '../../modules/oauth/provider-error.mjs';
import {createHTTP} from '../../modules/oauth/provider-http.mjs';
import {parseProviderJSON} from '../../modules/oauth/provider-json.mjs';
import {createHTTP as originalHTTP, createDeadline as originalDeadline} from '../../modules/oauth/x/http.mjs';
import {XOAuthError} from '../../modules/oauth/x/contract.mjs';

test('legacy transport imports and error identity remain compatible', () => {
  assert.equal(createDeadline, originalDeadline);
  assert.equal(createHTTP, originalHTTP);
  assert.equal(ProviderError, XOAuthError);
});

test('ID handling and permitted arrays stay local to the selected response type', () => {
  const source = '[{"id":9223372036854775807,"count":3}]';
  const data = parseProviderJSON(source, {allowArray: true, stringIds: ['id']});
  assert.equal(data[0].id, '9223372036854775807');
  assert.equal(data[0].count, 3);
  assert.throws(() => parseProviderJSON(source), {code: 'RESPONSE_MALFORMED'});
  assert.throws(() => parseProviderJSON('{"id":2.5}', {stringIds: ['id']}), {code: 'RESPONSE_MALFORMED'});
  assert.equal(parseProviderJSON('{"id":2.5}').id, 2.5);
  assert.equal(Object.getPrototypeOf(data[0]), null);
});

test('invalid input preserves each identity flow’s private error type', () => {
  class LocalFailure extends Error {}
  const source = String.raw`{"outer":{"id":1,"\u0069d":2}}`;
  assert.throws(() => parseProviderJSON(source, {Failure: LocalFailure}), LocalFailure);
  assert.throws(() => parseProviderJSON(source), ProviderError);
});

test('an array is a valid response only on the designated credential-free feed', async () => {
  const deadline = createDeadline(2000);
  const request = createHTTP(outbound => {
    const response = Response.json([{id: '1'}]);
    Object.defineProperty(response, 'url', {value: outbound.url});
    return response;
  });
  const url = 'https://kanoa.de/api/v1/accounts/42/statuses?limit=21&exclude_replies=true&exclude_reblogs=true';
  try {
    const result = await request(url, {}, deadline, {publicFeed: true});
    assert.equal(result.body[0].id, '1');
    for (const [target, init, options] of [
      [url, {}, {}],
      [url, {headers: {Authorization: 'Bearer synthetic'}}, {publicFeed: true}],
      [url + '&other=1', {}, {publicFeed: true}]
    ]) {
      await assert.rejects(request(target, init, deadline, options), {code: 'RESPONSE_MALFORMED'});
    }
  } finally {
    deadline.close();
  }
});

test('shared exchanges require injected transport and stay independent of individual provider adapters', async () => {
  for (const file of [
    'web-verification',
    'provider-json',
    'provider-request',
    'provider-http',
    'provider-error',
    'deadline'
  ]) {
    const source = await readFile(new URL('../../modules/oauth/' + file + '.mjs', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /from ['"](?:node:|[^.]|\.\/x\/)/, file);
    assert.doesNotMatch(source, /\b(?:globalThis\.)?fetch\s*\(/, file);
    assert.doesNotMatch(source, /console\./, file);
  }
});

test('a real wall-clock alarm aborts work even when transport ignores the signal', {timeout: 2000}, async () => {
  const start = performance.now();
  const deadline = createDeadline(25);
  try {
    const stalled = deadline.run(new Promise(() => {}));
    await assert.rejects(stalled, {code: 'DEADLINE_EXCEEDED'});
    assert.equal(deadline.signal.aborted, true);
    assert.ok(performance.now() - start < 1000);
    assert.throws(() => deadline.check(), {code: 'DEADLINE_EXCEEDED'});
  } finally {
    deadline.close();
  }
});
