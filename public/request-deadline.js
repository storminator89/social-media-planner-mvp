const failure = (name, message) => Object.assign(new Error(message), {name});

// One deadline covers both the request and its response body. Callers must
// finish parsing inside run. A timeout does not imply a failed write, so this
// layer never retries. The race also bounds transports that ignore abort.
export async function withinRequestDeadline(
  run,
  {signal, timeoutMs = 8000, timeoutMessage = 'Zeitlimit erreicht.'} = {}
) {
  const cancelled = () => failure('AbortError', 'Anfrage abgebrochen.');
  if (signal?.aborted) throw cancelled();
  const controller = new AbortController();
  let stop;
  const stopped = new Promise((_, reject) => {
    stop = error => {
      reject(error);
      controller.abort();
    };
  });
  const abort = () => stop(cancelled());
  signal?.addEventListener('abort', abort, {once: true});
  const timer = setTimeout(() => stop(failure('TimeoutError', timeoutMessage)), timeoutMs);
  try {
    // Convert synchronous throws to rejection too. A custom transport can
    // abort its parent and throw before returning a promise.
    const request = new Promise(resolve => resolve(run(controller.signal)));
    return await Promise.race([stopped, request]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    controller.abort();
  }
}

export function boundedRequest(url, options = {}, {json = true, timeoutMs, fetcher = globalThis.fetch} = {}) {
  return withinRequestDeadline(
    async signal => {
      const response = await fetcher(url, {...options, signal});
      const read = json && !(json === 'unless-empty' && response.status === 204);
      const value = read ? await response.json() : null;
      return {response, value};
    },
    {signal: options.signal, timeoutMs}
  );
}
