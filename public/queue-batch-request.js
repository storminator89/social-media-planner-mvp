// Only account checks, board selection, saved sources, reviews and scheduled approvals.
const read = /^\/api\/providers\/(?:meta|instagram|social|linkedin|threads)\/(?:oauth|publishing)\/readiness$/;
const boards = /^\/api\/providers\/pinterest\/publishing\/boards(?:\?bookmark=(?:[-\w.!~*'()]|%[A-F0-9]{2}){1,2048})?$/;
const write = /^\/api\/providers\/(?:meta|linkedin|threads|pinterest)\/publishing\/(?:preview|schedule)$/;
const invalid = () => Error('Anfrage konnte nicht bestätigt werden.');

function allowed(path,post) {
  if (typeof path !== 'string') return false;
  if (post) return write.test(path) || path === '/api/providers/pinterest/publishing/source';
  return read.test(path) || boards.test(path) || path === '/api/providers/social/readiness';
}

export async function batchRequest(path,body,{fetcher=globalThis.fetch,signal,timeoutMs=15000}={}) {
  const post = body !== undefined;
  if (!allowed(path,post) || signal?.aborted ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw invalid();
  const headers = {Accept:'application/json','X-Planner-Request':'1'};
  if (post) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort,timeoutMs);
  const stopped = new Promise((_,reject) => {
    controller.signal.addEventListener('abort',() => reject(invalid()),{once:true});
  });
  signal?.addEventListener('abort',abort,{once:true});
  try {
    // Include JSON parsing and transports that ignore AbortSignal in the deadline.
    return await Promise.race([stopped,(async () => {
      const response = await fetcher(path,{
        method:post?'POST':'GET',headers,credentials:'same-origin',cache:'no-store',redirect:'error',
        signal:controller.signal,body:post?JSON.stringify(body):undefined
      });
      if (controller.signal.aborted || response.redirected ||
          !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw invalid();
      const value = await response.json();
      if (controller.signal.aborted) throw invalid();
      return {status:response.status,value};
    })()]);
  } catch {
    throw invalid();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort',abort);
    abort();
  }
}
