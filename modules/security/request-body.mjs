// One deadline per body, independent of how many chunks the sender uses.
// Keep only owned bytes, never a list of chunks or a pending timer per read.
export class RequestBodyError extends Error {
  constructor(status) {
    super('Request body rejected');
    this.status = status;
  }
}

export async function readRequestBytes(request, maxBytes, timeoutMs) {
  const length = request.headers.get('Content-Length');
  if (length !== null) {
    if (!/^\d+$/.test(length)) throw new RequestBodyError(400);
    if (Number(length) > maxBytes) throw new RequestBodyError(413);
  }
  if (!request.body) {
    if (Number(length) > 0) throw new RequestBodyError(400);
    return new Uint8Array();
  }
  const reader = request.body.getReader();
  const expires = performance.now() + timeoutMs;
  let timer, abort;
  const check = () => {
    if (request.signal?.aborted) throw new RequestBodyError(400);
    if (performance.now() >= expires) throw new RequestBodyError(408);
  };
  async function read() {
    let buffer = new Uint8Array(0), used = 0;
    while (true) {
      check();
      const {value, done} = await reader.read();
      check();
      if (done) break;
      if (!(value instanceof Uint8Array)) throw new RequestBodyError(400);
      const needed = used + value.byteLength;
      if (needed > maxBytes) throw new RequestBodyError(413);
      if (length !== null && needed > Number(length)) throw new RequestBodyError(400);
      if (needed > buffer.length) {
        const capacity = Math.min(maxBytes, Math.max(8192, needed, buffer.length * 2));
        const grown = new Uint8Array(capacity);
        grown.set(buffer.subarray(0, used));
        buffer = grown;
      }
      buffer.set(value, used);
      used = needed;
    }
    if (length !== null && used !== Number(length)) throw new RequestBodyError(400);
    return buffer.subarray(0, used);
  }
  try {
    const stopped = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new RequestBodyError(408)), timeoutMs);
      abort = () => reject(new RequestBodyError(400));
      request.signal?.addEventListener('abort', abort, {once:true});
    });
    return await Promise.race([read(), stopped]);
  } catch (error) {
    // An uncooperative stream must not delay the error response.
    void reader.cancel().catch(() => {});
    throw error instanceof RequestBodyError ? error : new RequestBodyError(400);
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener('abort', abort);
    reader.releaseLock?.();
  }
}
