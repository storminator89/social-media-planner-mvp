import {createLatestRead} from './latest-read.js';

// Queue history and account checks represent the same plan revision. A
// replacement refresh or a reset must invalidate both steps together.
export function createJournalController({getState, getJournal, setJournal, read, render, loadRoutes}) {
  const requests = createLatestRead();
  let generation = 0;

  function reset() {
    generation++;
    requests.cancel();
    setJournal({phase: 'idle'});
  }
  function refresh({keepKnown = false} = {}) {
    generation++;
    return requests.run(async signal => {
      const plannerState = getState();
      const journal = getJournal();
      const prior = keepKnown && journal.plannerState === plannerState ? journal : {};
      const loading = {...prior, phase: 'loading', plannerState, errors: []};
      const current = expected => !signal.aborted && getState() === plannerState && getJournal() === expected;
      setJournal(loading);
      render();
      if (!current(loading)) return;
      const snapshot = await read(plannerState, null, signal);
      if (!current(loading)) return;
      setJournal(snapshot);
      render();
      if (current(snapshot)) await loadRoutes(snapshot, signal);
      return current(snapshot) ? snapshot : null;
    });
  }
  return {
    get generation() {
      return generation;
    },
    refresh,
    reset
  };
}
