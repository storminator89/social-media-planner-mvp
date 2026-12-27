import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as nextTurn} from 'node:timers/promises';

// Advance both parts of the production deadline only after reaching the intended
// boundary. A busy runner must not turn a token timeout into a setup timeout.
export function callbackClock(t) {
  let elapsed = 0;
  t.mock.timers.enable({apis: ['setTimeout']});
  t.mock.method(performance, 'now', () => elapsed);
  return (milliseconds, {fireTimers = true} = {}) => {
    elapsed += milliseconds;
    if (fireTimers) t.mock.timers.tick(milliseconds);
  };
}

function pause() {
  const started = Promise.withResolvers(),
    release = Promise.withResolvers(),
    finished = Promise.withResolvers();
  return {
    async wait(work) {
      started.resolve();
      await release.promise;
      try {
        return await work();
      } finally {
        finished.resolve();
      }
    },
    async expire(pending, tick, ms) {
      await Promise.race([
        started.promise,
        pending.then(result => assert.fail('Ended before the controlled boundary: ' + result.status))
      ]);
      tick(ms);
      return pending;
    },
    async resume() {
      release.resolve();
      await finished.promise;
      await nextTurn();
    }
  };
}

export function transportDeadlineTests({setup, createFlow, fixtureResponse, tokenEndpoint, keysEndpoint}) {
  const options = {timeout: 5000};
  const callback = (c, extra = {}) => createFlow(c.db, c.config, {...c.dependencies, deadlineMs: 40, ...extra});

  test('total deadline includes a transport that ignores AbortSignal', options, async t => {
    const c = await setup(t);
    const started = Promise.withResolvers();
    c.provider.overrides.set(tokenEndpoint, () => {
      started.resolve();
      return new Promise(() => {});
    });
    const tick = callbackClock(t);
    const flow = callback(c);
    const pending = flow.completeCallback(c.context);
    await started.promise;
    tick(40);
    const result = await pending;
    assert.equal(result.status, 'exchange_outcome_unknown');
    assert.equal(result.code, 'DEADLINE_EXCEEDED');
    assert.equal(c.provider.requests.length, 1);
    assert.equal((await flow.completeCallback(c.context)).status, 'invalid_attempt');
  });

  test('total deadline includes a stalled streaming body and cancels it', options, async t => {
    const c = await setup(t);
    let cancelled = 0;
    const reading = Promise.withResolvers();
    c.provider.overrides.set(tokenEndpoint, () =>
      fixtureResponse(tokenEndpoint, null, {
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{'));
          },
          pull() {
            reading.resolve();
          },
          cancel() {
            cancelled++;
          }
        })
      })
    );
    const tick = callbackClock(t);
    const pending = callback(c).completeCallback(c.context);
    await reading.promise;
    tick(40);
    const result = await pending;
    assert.equal(result.status, 'exchange_outcome_unknown');
    assert.equal(result.code, 'DEADLINE_EXCEEDED');
    assert.equal(cancelled, 1);
    assert.equal(c.provider.requests.length, 1);
  });

  test('one deadline is shared across stages, not reset for JWKS or userinfo', options, async t => {
    const c = await setup(t);
    const tick = callbackClock(t);
    const flow = callback(c, {
      transport: async request => {
        const response = await c.provider.transport(request);
        tick(25);
        return response;
      }
    });
    const result = await flow.completeCallback(c.context);
    assert.equal(result.status, 'verification_failed');
    assert.equal(result.code, 'DEADLINE_EXCEEDED');
    assert.deepEqual(
      c.provider.requests.map(r => r.url),
      [tokenEndpoint, keysEndpoint]
    );
  });

  test('late successful exchange response never advances after deadline', options, async t => {
    const c = await setup(t),
      gate = pause();
    const tick = callbackClock(t);
    const flow = callback(c, {transport: request => gate.wait(() => c.provider.transport(request))});
    const result = await gate.expire(flow.completeCallback(c.context), tick, 40);
    assert.equal(result.status, 'exchange_outcome_unknown');
    await gate.resume();
    assert.equal(c.provider.requests.length, 1);
  });

  test(
    'required pre-exchange fence runs after claim; rejection or uncertainty never calls provider',
    options,
    async t => {
      const gate = pause();
      const tick = callbackClock(t);
      const stalling = () => gate.wait(() => true);
      for (const [beforeExchange, expected] of [
        [() => false, 'before_exchange_rejected'],
        [() => ({}), 'before_exchange_rejected'],
        [
          () => {
            throw new Error('sensitive-fence-detail');
          },
          'before_exchange_outcome_unknown'
        ],
        [stalling, 'before_exchange_outcome_unknown']
      ]) {
        const c = await setup(t);
        const flow = callback(c, {beforeExchange});
        const pending = flow.completeCallback(c.context);
        const result = beforeExchange === stalling ? await gate.expire(pending, tick, 40) : await pending;
        if (beforeExchange === stalling) await gate.resume();
        assert.equal(result.status, expected);
        assert.equal(c.provider.requests.length, 0);
        assert.equal((await flow.completeCallback(c.context)).status, 'invalid_attempt');
      }
    }
  );

  test('claim deadline cannot lead to a late provider call', options, async t => {
    const c = await setup(t),
      gate = pause();
    const original = c.db.batch.bind(c.db);
    c.db.batch = statements => gate.wait(() => original(statements));
    const tick = callbackClock(t);
    const flow = callback(c);
    const result = await gate.expire(flow.completeCallback(c.context), tick, 40);
    assert.equal(result.status, 'claim_outcome_unknown');
    await gate.resume();
    assert.equal(c.hookCalls, 0);
    assert.equal(c.provider.requests.length, 0);
    c.db.batch = original;
    assert.equal((await flow.completeCallback(c.context)).status, 'invalid_attempt');
  });
}
