import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditorialCommitter} from '../../public/editorial-commits.js';
import {planDrafts} from '../../public/plan-proposals.js';
import {zonedInstant} from '../../public/model.js';

const now = new Date('2027-01-03T07:00:00Z');
const review = {revision: 12, zone: 'Europe/Berlin'};
const drafts = () =>
  planDrafts(
    [1, 2].map(n => ({
      local: '2027-01-0' + (n + 5) + 'T14:00',
      title: 'Titel ' + n,
      text: 'Beitrag ' + n,
      selected: true,
      variantTexts: {x: 'Text ' + n}
    })),
    ['facebook', 'x'],
    review.zone,
    [],
    now
  );

function setup({posts = [], onSave = async () => true} = {}) {
  const events = [];
  const context = {
    busy: false,
    requireReceipt: true,
    zone: review.zone,
    state: {posts, revision: review.revision, channels: ['facebook', 'x'].map(id => ({id, enabled: true}))}
  };
  const writes = [];
  const api = createEditorialCommitter({
    read: () => context,
    now: () => now,
    setSaving: value => {
      context.busy = value;
      events.push(value ? 'locked' : 'released');
    },
    async persist(state, options) {
      writes.push(options);
      events.push('persist');
      const saved = structuredClone(state);
      saved.revision++;
      for (const post of saved.posts)
        if (post.status === 'scheduled') {
          post.scheduledInstant = zonedInstant(post.scheduledAt, post.timeZone).toISOString();
        }
      const ok = await onSave(saved);
      if (ok) context.state = saved;
      return ok;
    }
  });
  return {api, context, writes, events};
}

test('editorial commits lock once, validate the entire receipt and bind only the approved brand', async () => {
  const ready = Promise.withResolvers();
  const {api, context, writes, events} = setup({onSave: () => ready.promise});
  const proposed = drafts();
  const brands = {
    id: 'one',
    async bind(ids, brand) {
      assert.deepEqual(
        ids,
        proposed.map(p => p.id)
      );
      assert.equal(brand, 'one');
      assert.equal(context.busy, true);
      assert.equal(context.state.revision, 13);
      events.push('brand');
    }
  };
  const pending = api.add({...review, drafts: proposed, brands, scheduled: true});
  brands.id = 'two';
  await assert.rejects(api.add({...review, drafts: proposed}), /Planung geändert/);
  ready.resolve(true);
  const {assigned, state} = await pending;
  assert.equal(assigned, true);
  assert.deepEqual(writes, [{requireReceipt: true}]);
  assert.deepEqual(events, ['locked', 'persist', 'brand', 'released']);
  assert.ok(state.posts.every(p => p.status === 'scheduled'));
  assert.ok(proposed.every(p => p.status === 'draft'));
  await assert.rejects(api.add({...review, drafts: proposed}), /Planung geändert/);
  assert.equal(writes.length, 1);
});

test('missing, duplicate or corrupted receipt rows never resolve the review or assign a brand', async t => {
  for (const change of [
    posts => posts.pop(),
    posts => posts.push(posts[0]),
    posts => posts[0].channels.splice(0, 1),
    posts => (posts[1].title = 'other'),
    posts => (posts[1].text = 'other'),
    posts => (posts[0].variantTexts.x = 'other'),
    posts => posts[1].mediaItems.push({id: 'extra'}),
    posts => (posts[1].scheduledInstant = '2027-01-06T14:00:00.000Z')
  ]) {
    const {api, context, writes} = setup({
      onSave: async ({posts}) => {
        change(posts);
        return true;
      }
    });
    const bind = t.mock.fn();
    await assert.rejects(
      api.add({...review, drafts: drafts(), scheduled: true, brands: {id: 'b', bind}}),
      /Speicherung nicht bestätigt/
    );
    assert.equal(bind.mock.callCount(), 0);
    assert.equal(context.busy, false);
    assert.equal(writes.length, 1);
  }
});

test('a planner save failure and a subsequent brand failure have different recovery paths', async () => {
  for (const ok of [false, true]) {
    const {api, context, writes} = setup({onSave: async () => ok});
    const brands = {
      id: 'brand',
      async bind() {
        throw Error('offline');
      }
    };
    const save = api.add({...review, drafts: drafts(), brands});
    if (!ok) await assert.rejects(save, /Speicherung nicht bestätigt/);
    else assert.equal((await save).assigned, false);
    assert.equal(context.state.posts.length, ok ? 2 : 0);
    assert.equal(context.busy, false);
    assert.equal(writes.length, 1);
  }
});

test('a campaign schedules only the selected draft and verifies its UTC instant', async () => {
  const original = drafts(),
    ids = [original[1].id];
  const {api, context, events} = setup({posts: original});
  const result = await api.schedule({...review, ids});
  assert.equal(result.expected.length, 1);
  assert.equal(result.expected[0].scheduledInstant, '2027-01-07T13:00:00.000Z');
  assert.equal(context.state.posts[0].status, 'draft');
  assert.equal(context.state.posts[1].status, 'scheduled');
  assert.deepEqual(events, ['locked', 'persist', 'released']);
});

test('a stale zone, duplicate IDs and invalid source stages never reach planner storage', async () => {
  const {api, context, writes} = setup();
  const [p] = drafts();
  for (const options of [
    {zone: 'UTC', drafts: [p]},
    {drafts: [p, p]},
    {drafts: []},
    {drafts: [{...p, status: 'scheduled'}]}
  ]) {
    await assert.rejects(api.add({...review, ...options}), /Planung geändert/);
    assert.equal(context.busy, false);
  }
  assert.equal(writes.length, 0);
});
