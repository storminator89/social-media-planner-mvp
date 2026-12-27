import test from 'node:test';
import assert from 'node:assert/strict';
import {createLatestRead} from '../../public/latest-read.js';
import {createJournalController} from '../../public/journal-controller.js';
import {readPublicationSnapshot} from '../../public/publication-history.js';
import {canCheckDue} from '../../public/publication-records.js';
import {createQueueAccounts} from '../../public/queue-accounts.js';

function setup() {
  const requests = [],
    history = [],
    routes = [];
  const session = {state: {revision: 1}, journal: {phase: 'idle'}};
  const controller = createJournalController({
    getState: () => session.state,
    getJournal: () => session.journal,
    setJournal: journal => (session.journal = journal),
    read: async (state, providers, signal) => {
      const {promise, resolve, reject} = Promise.withResolvers();
      requests.push({state, providers, signal, resolve, reject});
      return {plannerState: state, phase: 'ready', id: await promise};
    },
    render: () => history.push(session.journal),
    loadRoutes: async (snapshot, signal) => routes.push({snapshot, signal})
  });
  return {...controller, session, requests, history, routes};
}

test('replacing a refresh cancels stale transport and ignores late success and failure', async () => {
  const h = setup();
  const a = h.refresh(),
    b = h.refresh(),
    c = h.refresh();
  assert.ok(h.requests[0].signal.aborted);
  assert.ok(h.requests[1].signal.aborted);
  assert.equal(h.requests[2].signal.aborted, false);
  h.requests[2].resolve('current');
  await c;
  h.requests[1].reject(new Error('late'));
  h.requests[0].resolve('stale');
  await Promise.all([a, b]);
  assert.equal(h.session.journal.id, 'current');
  assert.deepEqual(
    h.history.map(row => row.phase),
    ['loading', 'loading', 'loading', 'ready']
  );
  assert.deepEqual(
    h.routes.map(row => row.snapshot.id),
    ['current']
  );
});

test('plan replacement and an explicit account reset invalidate a pending read', async () => {
  for (const mode of ['edit', 'reset']) {
    const h = setup();
    const pending = h.refresh();
    if (mode === 'edit') h.session.state = {revision: 2};
    else h.reset();
    h.requests[0].resolve('stale');
    await pending;
    assert.equal(h.routes.length, 0);
    assert.equal(h.session.journal.id, undefined);
    assert.equal(h.requests[0].signal.aborted, mode === 'reset');
  }
});

test('leaving a login return during readiness checks cannot navigate or mutate the previous snapshot', async () => {
  const ref = {provider: 'youtube', postId: 'a', channelId: 'youtube', revision: 4};
  const pending = Promise.withResolvers();
  const state = {revision: 4};
  const snapshot = {phase: 'ready', plannerState: state};
  const controller = new AbortController();
  const accounts = createQueueAccounts({
    session: () => ({view: 'queue', queueMode: 'plan', state, journal: snapshot}),
    hosted: true,
    getReturn: () => ref,
    clearReturn: () => assert.fail('stale login consumed'),
    location: {origin: 'https://planner.example', replace: () => assert.fail('late navigation')},
    openYoutubePlanner: () => assert.fail('late dialog'),
    renderChange: () => assert.fail('late render'),
    read: () => pending.promise
  });
  const finish = accounts.loadRoutes(snapshot, controller.signal);
  controller.abort();
  pending.resolve({youtube: {}});
  await finish;
  assert.deepEqual(Object.keys(snapshot), ['phase', 'plannerState']);
});

test('scoped history claims coverage only for queried backends and retains other successes after a synchronous failure', async () => {
  const snapshot = await readPublicationSnapshot(
    {revision: 4},
    {
      providers: ['facebook', 'instagram', 'bluesky'],
      hosted: true,
      manual: {list: async () => []},
      load: {
        meta: () => ({receipts: [{id: 'one'}]}),
        schedule: () => ({jobs: []}),
        bluesky: () => {
          throw Error('offline');
        }
      }
    }
  );
  assert.equal(canCheckDue('facebook', snapshot.historyCoverage), true);
  assert.equal(canCheckDue('instagram', snapshot.historyCoverage), true);
  assert.equal(canCheckDue('youtube', snapshot.historyCoverage), false);
  assert.equal(canCheckDue('bluesky', snapshot.historyCoverage), false);
  assert.deepEqual(snapshot.meta, [{id: 'one'}]);
  assert.deepEqual(snapshot.errors, ['Bluesky-Verlauf']);
});
test('calendar, home and queue reads cannot cancel each other', async () => {
  const first = createLatestRead(),
    second = createLatestRead(),
    pending = Promise.withResolvers();
  const current = second.run(() => pending.promise);
  const previous = first.run(() => pending.promise);
  first.cancel();
  pending.resolve('ok');
  assert.equal(await previous, undefined);
  assert.equal(await current, 'ok');
  await assert.rejects(
    first.run(async () => {
      throw Error('actual error');
    }),
    /actual error/
  );
});
