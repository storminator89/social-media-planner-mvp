import {ProviderError} from './provider-error.mjs';

// One monotonic deadline covers state claim, all HTTP exchanges, streaming,
// and cryptography. A stalled or abort-ignoring transport cannot delay the result.
// Checks after every await also prevent late completions from advancing the flow.
export function createDeadline(milliseconds, Failure = ProviderError) {
  const controller = new AbortController(),
    expires = performance.now() + milliseconds;
  let expired = false,
    rejectTimeout;
  const timeout = new Promise((_, rejectPromise) => {
    rejectTimeout = rejectPromise;
  });
  timeout.catch(() => {});
  function expire() {
    if (!expired) {
      expired = true;
      controller.abort();
      rejectTimeout(new Failure('DEADLINE_EXCEEDED'));
    }
  }
  const timer = setTimeout(expire, milliseconds);
  function check() {
    if (expired || performance.now() >= expires) {
      expire();
      throw new Failure('DEADLINE_EXCEEDED');
    }
  }
  return {
    signal: controller.signal,
    check,
    async run(promise) {
      check();
      const value = await Promise.race([promise, timeout]);
      check();
      return value;
    },
    close() {
      clearTimeout(timer);
      controller.abort();
    }
  };
}
