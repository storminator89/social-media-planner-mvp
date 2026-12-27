import {withinRequestDeadline} from './request-deadline.js';

const binary = new Set(['image', 'speech']);
const inference = new Set([...binary, 'generate', 'describe', 'transcribe']);

// The caller owns the selected brand and model. Never share them between
// dialogs, cache a response, or repeat a chargeable request on timeout.
export async function readAI(
  path,
  {data, headers, signal, timeoutMs = inference.has(path) ? 120000 : 24000, fetcher = globalThis.fetch} = {}
) {
  if (typeof path !== 'string' || !/^[a-z][a-z-]*(?:\/[a-z][a-z-]*)?$/.test(path))
    throw Error('Ungültiger KI-Pfad.');
  const send = data !== null && data !== undefined;
  const file = send && data instanceof Blob;
  return withinRequestDeadline(
    async requestSignal => {
      const response = await fetcher('/api/ai/' + path, {
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        method: send ? 'POST' : 'GET',
        signal: requestSignal,
        headers: {
          ...headers,
          'X-Planner-Request': '1',
          ...(send ? {'Content-Type': file ? data.type : 'application/json'} : {})
        },
        body: send ? (file ? data : JSON.stringify(data)) : undefined
      });
      const value =
        response.ok && binary.has(path) ? await response.blob() : await response.json().catch(() => null);
      return {response, value};
    },
    {signal, timeoutMs, timeoutMessage: 'Die Anfrage hat zu lange gedauert. Bitte prüfe den aktuellen Stand.'}
  );
}

export async function requestAI(path, {fallback = 'KI-Anfrage fehlgeschlagen.', ...options} = {}) {
  const {response, value} = await readAI(path, options);
  if (!response.ok || value == null) {
    const error = value?.error;
    const message = typeof error?.message === 'string' && error.message ? error.message : fallback;
    throw Object.assign(Error(message), {code: error?.code, status: response.status});
  }
  return value;
}
