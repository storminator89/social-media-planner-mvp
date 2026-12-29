import test from 'node:test';
import assert from 'node:assert/strict';
import {createWeekSession} from '../../public/week-release-session.js';

const start = Date.parse('2029-03-19T08:30:00Z');
const iso = n => new Date(n).toISOString();
const item = (index, provider = 'facebook') =>
  Object.freeze({
    provider,
    postId: 'p' + index,
    channelId: provider,
    revision: 8,
    scheduledAt: iso(start + 86400000 + index * 60000),
    timezone: 'Europe/Berlin',
    text: 'Fassung ' + index,
    media: null
  });
const entry = item => ({
  postId: item.postId,
  channelId: item.channelId,
  provider: item.provider,
  item,
  state: 'loading',
  selected: false
});
const proof = item => ({
  id: item.postId.slice(1).padStart(item.provider === 'facebook' ? 64 : 43, 'a'),
  targetLabel: 'Atelier',
  expiresAtMs: start + 120000
});
function setup(t, items, overrides = {}) {
  const writes = [],
    views = [];
  const rows = items.map(entry);
  const session = createWeekSession(rows, {
    preview: async item => proof(item),
    current: () => true,
    approve: async (item, review) => {
      writes.push({item, review});
      return {state: 'scheduled'};
    },
    now: () => start,
    onChange: view => views.push(view),
    ...overrides
  });
  t.after(() => session.close());
  return {session, writes, view: () => views.at(-1), rows};
}

test('ten saved appointments and mixed variants use one deliberate confirmation, bounded requests and no automatic retries', async t => {
  const items = Array.from({length: 10}, (_, i) => [item(i), item(i + 10, 'threads')]).flat();
  let active = 0,
    peak = 0;
  const gate = Promise.withResolvers(),
    scheduled = [];
  const {session, view} = setup(t, items, {
    approve: async (row, review) => {
      assert.equal(review.id, proof(row).id);
      scheduled.push(row);
      peak = Math.max(peak, ++active);
      await gate.promise;
      active--;
      return {state: 'scheduled'};
    }
  });
  await session.start();
  assert.equal(view().phase, 'ready');
  assert.equal(view().counts.ready, 20);
  assert.deepEqual(scheduled, []);
  session.select(null, false);
  await session.confirm();
  assert.deepEqual(scheduled, []);
  session.select(null, true);
  session.select(1, false);
  const save = session.confirm();
  assert.equal(session.saving, true);
  assert.equal(session.close(), false);
  assert.equal(peak, 3);
  session.select(1, true);
  await session.confirm();
  gate.resolve();
  await save;
  assert.equal(view().phase, 'done');
  assert.equal(view().counts.accepted, 19);
  assert.equal(peak, 3);
  assert.equal(view().rows[1].state, 'skipped');
  assert.ok(!scheduled.includes(items[1]));
  await session.confirm();
  assert.equal(new Set(scheduled).size, 19);
  assert.equal(scheduled.length, 19);
  assert.ok(view().rows.every(r => !('review' in r) && !('item' in r)));
});

test('preview expiration and loss of the current planner invalidate authorization before the next write', async t => {
  let time = start;
  const {session, writes, view} = setup(t, [item(1), item(2)], {
    now: () => time,
    preview: async target => ({
      ...proof(target),
      expiresAtMs: target.postId === 'p1' ? start + 60000 : start + 120000
    })
  });
  await session.start();
  time += 60000;
  await session.confirm();
  assert.equal(view().counts.ready, 1);
  assert.equal(writes.length, 0);
  assert.match(view().rows[0].message, /abgelaufen/);
  await session.confirm();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].item.postId, 'p2');

  let valid = true;
  const next = setup(t, [item(3)], {current: () => valid});
  await next.session.start();
  valid = false;
  await next.session.confirm();
  assert.equal(next.writes.length, 0);
  assert.match(next.view().rows[0].message, /geändert/);
});

test('eleven minute native Facebook margin is checked again after the preview', async t => {
  let time = start;
  const {session, view, writes} = setup(t, [{...item(1), scheduledAt: iso(start + 11 * 60000)}], {
    now: () => time,
    preview: async target => ({...proof(target), nativeFacebook: true})
  });
  await session.start();
  assert.equal(view().counts.selected, 1);
  time++;
  await session.confirm();
  assert.equal(writes.length, 0);
  assert.match(view().rows[0].message, /11 Minuten/);
});

test('failed or ambiguous approvals never trigger another request, and only the identical receipt reconciles a loss', async t => {
  const items = [1, 2, 3, 4, 5, 6].map(i => item(i));
  const jobs = items.map(v => ({
    ...proof(v),
    state: 'scheduled',
    scheduledAt: v.scheduledAt,
    timezone: v.timezone,
    postId: v.postId,
    channelId: v.channelId,
    provider: v.provider
  }));
  jobs[1].targetLabel = 'Anderes Konto';
  jobs[2].postId = 'other';
  jobs[3].scheduledAt = iso(start);
  jobs[4].id = 'd'.repeat(64);
  let attempts = 0,
    reads = 0;
  const {session, view} = setup(t, items, {
    approve: async target => {
      attempts++;
      if (target.postId === 'p6') return {state: 'blocked', message: 'Konto abgelaufen.'};
      throw Error('private');
    },
    readBack: async () => {
      reads++;
      return {phase: 'ready', schedule: {jobs}};
    }
  });
  await session.start();
  await session.confirm();
  assert.deepEqual(
    view().rows.map(r => r.state),
    ['scheduled', 'pending', 'pending', 'pending', 'pending', 'blocked']
  );
  assert.doesNotMatch(JSON.stringify(view()), /private/);
  assert.equal(view().counts.accepted, 1);
  assert.equal(view().counts.unknown, 4);
  assert.ok(
    view()
      .rows.slice(0, 5)
      .every(row => row.href.startsWith('/meta.html#receipt='))
  );
  await session.confirm();
  assert.equal(attempts, 6);
  assert.equal(reads, 1);
});

test('changing a shared destination rebuilds only matching previews and never loses an explicit opt-out', async t => {
  const items = [item(1), item(2, 'linkedin'), item(3, 'linkedin')];
  const previews = [];
  const {session, writes, view} = setup(t, items, {
    pickers: [
      {
        provider: 'linkedin',
        label: 'Absender',
        options: [
          {id: 'one', name: 'A'},
          {id: 'two', name: 'B'}
        ],
        value: ''
      }
    ],
    preview: async (item, {target}) => {
      previews.push(item);
      return {...proof(item), targetLabel: target?.name || 'Facebook'};
    }
  });
  await session.start();
  assert.equal(view().counts.ready, 1);
  assert.equal(view().counts.issues, 2);
  await session.chooseTarget('linkedin', 'unknown');
  assert.deepEqual(previews, [items[0]]);
  await session.chooseTarget('linkedin', 'one');
  session.select(2, false);
  await session.chooseTarget('linkedin', 'two');
  assert.deepEqual(previews, [items[0], items[1], items[2], items[1], items[2]]);
  assert.equal(view().counts.selected, 2);
  await session.confirm();
  assert.deepEqual(
    writes.map(r => r.review.targetLabel),
    ['Facebook', 'B']
  );
});

test('a late response after closing a review cannot repaint, reselect or submit anything', async t => {
  const gate = Promise.withResolvers();
  let active;
  const {session, writes, view} = setup(t, [item(1)], {
    preview: async (target, {signal}) => {
      active = signal;
      await gate.promise;
      return proof(target);
    }
  });
  const opening = session.start();
  assert.equal(session.close(), true);
  assert.equal(active.aborted, true);
  gate.resolve();
  await opening;
  await session.confirm();
  assert.equal(writes.length, 0);
  assert.equal(view().phase, 'checking');
});

test('duplicate preview IDs and explicit scheduling issues are never approved', async t => {
  const {session, writes, view} = setup(t, [item(1), item(2), item(3)], {
    preview: async target =>
      target.postId === 'p3' ? {...proof(target), issue: 'Zeitdienst offline.'} : proof(item(1))
  });
  await session.start();
  assert.equal(view().counts.ready, 0);
  assert.equal(view().counts.issues, 3);
  await session.confirm();
  assert.equal(writes.length, 0);
});
