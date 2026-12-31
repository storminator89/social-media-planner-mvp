// Coalesce fast slider updates. At most one job is computing and the
// next job always reflects the latest settings. Discard stale responses.
export function traceRunner(frame, done) {
  let worker = null,
    local = false,
    sent = false,
    closed = false,
    seq = 0,
    busy = false,
    next = null,
    timer,
    idle;
  function finish(id, data) {
    if (closed) return;
    clearTimeout(timer);
    busy = false;
    if (id === seq) done(data);
    if (next) start();
  }
  function start() {
    if (closed || busy || !next) return;
    busy = true;
    const job = next;
    next = null;
    const fallback = async () => {
      if (closed) return;
      clearTimeout(timer);
      worker?.terminate();
      worker = null;
      local = true;
      try {
        const {tracePicture} = await import('./trace-engine.js');
        if (!closed) finish(job.id, job.id === seq ? {result: tracePicture(frame, job.options)} : {});
      } catch (error) {
        finish(job.id, {error: error.message});
      }
    };
    if (local) {
      void fallback();
      return;
    }
    try {
      if (!worker) worker = new Worker(new URL('./trace-worker.js', import.meta.url), {type: 'module'});
      worker.onmessage = ({data}) => {
        if (data.id === job.id) finish(job.id, data);
      };
      worker.onerror = e => {
        e.preventDefault();
        void fallback();
      };
      worker.onmessageerror = fallback;
      worker.postMessage(sent ? job : {...job, frame});
      sent = true;
      timer = setTimeout(() => void fallback(), 15000);
    } catch {
      void fallback();
    }
  }
  return {
    run(options, delay = 0) {
      if (closed) return;
      clearTimeout(idle);
      next = {id: ++seq, options: {...options}};
      idle = setTimeout(start, delay);
    },
    close() {
      closed = true;
      seq++;
      next = null;
      clearTimeout(timer);
      clearTimeout(idle);
      worker?.terminate();
      worker = null;
    }
  };
}
