// A lane belongs to a single consumer. Starting a new read cancels that
// consumer's previous one. Discard its result even if the transport ignores
// AbortSignal. Never use this for writes with an uncertain outcome.
export function createLatestRead() {
  let active;
  function cancel() {
    active?.abort();
    active = undefined;
  }
  async function run(read) {
    cancel();
    const controller = (active = new AbortController());
    try {
      const value = await read(controller.signal);
      if (active === controller) return value;
    } catch (error) {
      if (active === controller) throw error;
    } finally {
      if (active === controller) active = undefined;
    }
  }
  return {run, cancel};
}
