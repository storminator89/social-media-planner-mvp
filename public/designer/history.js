// Coalesce a drag or consecutive typing, but never changes to different
// fields. Bound history by total bytes as well as action count for flyers.
export function designHistory(entry, pageIndex = 0, now = Date.now) {
  const past = [],
    future = [];
  let bytes = 0,
    last = '',
    time = 0,
    before;
  const snapshot = index => ({json: JSON.stringify(entry.data), index});
  const restore = state => {
    entry.data = JSON.parse(state.json);
    reset();
    return state.index;
  };
  function reset() {
    last = '';
    before = null;
  }
  function begin(index) {
    before = snapshot(index);
  }
  function finish(key = '') {
    if (!before || JSON.stringify(entry.data) === before.json) {
      before = null;
      return false;
    }
    const at = now();
    if (!key || key !== last || at - time > 1100) {
      past.push(before);
      bytes += before.json.length;
      while (past.length > 80 || (bytes > 4_000_000 && past.length > 1)) bytes -= past.shift().json.length;
    }
    future.length = 0;
    last = key;
    time = at;
    before = null;
    return true;
  }
  function change(index, fn, key) {
    begin(index);
    try {
      fn(entry.data);
      return finish(key);
    } catch (error) {
      restore(before);
      throw error;
    }
  }
  function undo(index = pageIndex) {
    if (!past.length) return index;
    const state = past.pop();
    bytes -= state.json.length;
    future.push(snapshot(index));
    return restore(state);
  }
  function redo(index = pageIndex) {
    if (!future.length) return index;
    const state = snapshot(index);
    bytes += state.json.length;
    past.push(state);
    return restore(future.pop());
  }
  return {
    change,
    begin,
    finish,
    reset,
    undo,
    redo,
    cancel() {
      if (before) return restore(before);
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    }
  };
}
