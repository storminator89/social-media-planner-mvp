import test from 'node:test';
import assert from 'node:assert/strict';
import {boundedRequest, withinRequestDeadline} from '../../public/request-deadline.js';
import {boundedMastodonRequest} from '../../public/mastodon-request.js';
const never = () => new Promise(() => {});

test('pre-cancelled work never reaches the transport, even for POST', async () => {
  let calls = 0;
  const parent = new AbortController();
  parent.abort();
  await assert.rejects(
    boundedRequest(
      '/write',
      {method: 'POST', signal: parent.signal},
      {
        fetcher() {
          calls++;
        }
      }
    ),
    {name: 'AbortError'}
  );
  assert.equal(calls, 0);
});

for (const stage of ['request', 'body'])
  test('deadline also bounds uncooperative ' + stage + ' without retry', async () => {
    let calls = 0,
      active;
    const fetcher = (_, {signal}) => {
      calls++;
      active = signal;
      return stage === 'request' ? never() : {json: never};
    };
    await assert.rejects(boundedRequest('/write', {method: 'POST'}, {fetcher, timeoutMs: 8}), {
      name: 'TimeoutError'
    });
    assert.equal(calls, 1);
    assert.equal(active.aborted, true);
  });

test('caller cancellation wins over a synchronous transport error and detaches listeners', async () => {
  const parent = new AbortController();
  let count = 0;
  const signal = {
    get aborted() {
      return parent.signal.aborted;
    },
    addEventListener(...args) {
      count++;
      parent.signal.addEventListener(...args);
    },
    removeEventListener(...args) {
      count--;
      parent.signal.removeEventListener(...args);
    }
  };
  await assert.rejects(
    withinRequestDeadline(
      local => {
        parent.abort();
        assert.equal(local.aborted, true);
        throw Error('downstream');
      },
      {signal}
    ),
    {name: 'AbortError'}
  );
  assert.equal(count, 0);
});

test('request options, empty bodies, non-JSON responses and the existing Mastodon API stay compatible', async () => {
  let count = 0;
  const fetcher = async (path, options) => {
    assert.equal(path, '/test');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal instanceof AbortSignal);
    return {status: 204, json: async () => ++count};
  };
  assert.equal(boundedMastodonRequest, boundedRequest);
  for (const [json, expected] of [
    ['unless-empty', null],
    [false, null],
    [true, 1]
  ]) {
    const {response, value} = await boundedRequest('/test', {cache: 'no-store'}, {fetcher, json});
    assert.equal(response.status, 204);
    assert.equal(value, expected);
  }
});
