import test from 'node:test';
import assert from 'node:assert/strict';
import {queueBatchCurrent, createQueueReviews} from '../../public/queue-reviews.js';
import {createQueueRefresh} from '../../public/queue-refresh.js';

function context() {
  const state = {revision: 12, posts: [{id: 'one'}]};
  const journal = {plannerState: state, phase: 'ready', batchLoaded: true};
  const live = {
    view: 'queue',
    queueMode: 'plan',
    channel: 'all',
    hosted: true,
    plannerLoaded: true,
    state,
    journal,
    store: {},
    query: ''
  };
  return {state, journal, live};
}

test('return from a batch login requires the same completed plan and receipt snapshot', () => {
  const {live, state, journal} = context();
  const valid = (update = {}, revision = '12') =>
    queueBatchCurrent({...live, ...update}, state, journal, revision);
  assert.equal(valid(), true);
  for (const update of [
    {view: 'home'},
    {queueMode: 'journal'},
    {channel: 'facebook'},
    {saving: true},
    {accountsBusy: true},
    {hosted: false},
    {plannerLoaded: false},
    {state: {...state}},
    {journal: {...journal}},
    {store: {mutationRequiresReload: true}}
  ]) {
    assert.equal(valid(update), false, JSON.stringify(update));
  }
  assert.equal(valid({}, '11'), false);
  journal.batchLoaded = false;
  assert.equal(valid(), false);
  journal.batchLoaded = true;
  journal.phase = 'loading';
  assert.equal(valid(), false);
  journal.phase = 'ready';
  journal.plannerState = {...state};
  assert.equal(valid(), false);
});

test('retained loading history cannot start joint review or reauthorization', () => {
  const {live, journal} = context();
  journal.phase = 'loading';
  const fail = () => assert.fail('stale batch consumed');
  const api = createQueueReviews({
    session: () => live,
    query: () => ({open: false}),
    queryAll: fail,
    notify: fail,
    browser: {},
    documentTarget: {querySelector: fail},
    renderQueueDeliveryChange: fail
  });
  api.connectBatchPost('one', '12', {outcome: 'linked', channelId: 'facebook'});
  api.reviewBatchPost('one', '12');
  api.reviewBatchPost('one', '12', null, 'immediate');
  api.reviewBatch({isConnected: true, dataset: {queueBatch: 'one', revision: '12'}});
});

test('a late delivery update retains the correct manual action for the same channel', t => {
  const {live} = context();
  const action = (manual, channel = 'facebook') => ({
    dataset: {queueDeliveryChannel: channel},
    hasAttribute: () => manual,
    focus: t.mock.fn()
  });
  const original = action(true),
    choices = [action(false), action(true, 'instagram'), action(true)];
  const group = {
    dataset: {queueDeliveryPost: 'one'},
    innerHTML: 'pending',
    contains: item => item === original,
    querySelectorAll: () => choices
  };
  const refresh = createQueueRefresh({
    session: () => live,
    documentTarget: {activeElement: original},
    queryAll: () => [group],
    currentQueueDeliveryRenderer: () => post => 'done ' + post.id,
    render: () => assert.fail('unnecessary full render')
  });
  refresh.renderQueueDeliveryChange();
  assert.equal(group.innerHTML, 'done one');
  assert.deepEqual(
    choices.map(c => c.focus.mock.callCount()),
    [0, 0, 1]
  );
  refresh.renderQueueDeliveryChange();
  assert.deepEqual(
    choices.map(c => c.focus.mock.callCount()),
    [0, 0, 1]
  );
  live.journal.plannerState = {...live.state};
  group.innerHTML = 'next';
  refresh.renderQueueDeliveryChange();
  assert.equal(group.innerHTML, 'next');
});

test('journal updates restore focus on the same filter or refresh button', t => {
  const {live} = context();
  live.queueMode = 'journal';
  const selected = [];
  const node = {id: 'journal-filter', dataset: {}, hasAttribute: () => false};
  const render = t.mock.fn();
  const update = createQueueRefresh({
    session: () => live,
    documentTarget: {activeElement: node},
    query: id => ({focus: () => selected.push(id)}),
    render
  });
  update.renderJournalChange();
  node.id = '';
  node.dataset.queueMode = 'journal';
  update.renderJournalChange();
  node.hasAttribute = name => name === 'data-journal-refresh';
  update.renderJournalChange();
  live.view = 'calendar';
  update.renderJournalChange();
  assert.equal(render.mock.callCount(), 3);
  assert.deepEqual(selected, ['#journal-filter', '[data-queue-mode="journal"]', '[data-journal-refresh]']);
});
