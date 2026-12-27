import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepareComposerPost,
  planWithSubmission,
  persistSubmission,
  savedPostMatches,
  afterSubmission
} from '../../public/composer-submission.js';

const identity = {now: '2027-01-03T08:12:34.567Z', createId: () => 'new'};
const input = () => ({
  status: 'draft',
  rawTags: 'Tipps',
  channels: ['facebook', 'linkedin'],
  clock: {forSave: () => ({})},
  date: '',
  time: '',
  zone: 'Europe/Berlin',
  text: 'Titel',
  variants: {facebook: 'Eigener Text', bluesky: 'Archiviert'},
  items: [],
  previous: null,
  channelMedia: null,
  cover: null,
  initialEditor: '{}'
});

test('one channel selection drives timing, variants and independent media copies', () => {
  const data = input();
  let observed;
  data.clock.forSave = args => {
    observed = args;
    return {};
  };
  data.channelMedia = {linkedin: [{id: 'p', alt: 'Foto'}], facebook: [{id: 'q', alt: 'Anderes Foto'}]};
  const {post} = prepareComposerPost(data, identity);
  assert.deepEqual(observed.channels, ['facebook', 'linkedin']);
  assert.deepEqual(post.variantTexts, {facebook: 'Eigener Text'});
  assert.deepEqual(post.mediaItems, data.channelMedia.facebook);
  assert.deepEqual(post.channelMediaItems, data.channelMedia);
  data.channelMedia.facebook[0].alt = 'Anders';
  assert.equal(post.mediaItems[0].alt, 'Anderes Foto');
  assert.equal(post.channelMediaItems.facebook[0].alt, 'Anderes Foto');
  assert.equal(post.id, 'new');
  assert.equal(post.createdAt, identity.now);
});

test('invalid input points back to the failed field without reserving a new ID', () => {
  const args = {
    createId() {
      assert.fail('premature identifier');
    }
  };
  const data = input();
  data.clock.forSave = () => {
    throw Error('Zeit');
  };
  assert.equal(prepareComposerPost({...data, rawTags: '"Offen'}, args).field, 'tags');
  assert.deepEqual(prepareComposerPost(data, args), {field: 'time', error: 'Zeit'});
});

test('a failed brand assignment is a committed post and never repeats the plan write', async () => {
  const {post} = prepareComposerPost(input(), identity);
  const state = {posts: [{id: 'other'}]};
  const calls = [];
  const brand = {
    id: 'a',
    bind: async ids => {
      calls.push(ids);
      throw Error('offline');
    }
  };
  const submit = {state, post, brand, requireReceipt: true};
  const result = await persistSubmission(submit, async (next, options) => {
    calls.push(options);
    assert.deepEqual(next.posts, [...state.posts, post]);
    return true;
  });
  assert.equal(result, 'brand-pending');
  assert.deepEqual(calls, [{requireReceipt: true}, ['new']]);
  assert.equal(state.posts.length, 1);
  assert.equal(await persistSubmission(submit, async () => false), 'failed');
  assert.equal(calls.length, 2);
  assert.deepEqual(planWithSubmission({posts: [post]}, {...post, text: 'Neu'}).posts, [{...post, text: 'Neu'}]);
});

test('receipts accept reordered JSON keys without accepting a change of destination, order or identity', () => {
  const {post} = prepareComposerPost(input(), identity);
  post.channelMediaItems = {
    facebook: [],
    linkedin: [
      {id: 'a', alt: 'first'},
      {id: 'b', alt: 'second'}
    ]
  };
  const saved = structuredClone(post);
  saved.channelMediaItems = {
    linkedin: [
      {alt: 'first', id: 'a'},
      {alt: 'second', id: 'b'}
    ],
    facebook: []
  };
  assert.equal(savedPostMatches(saved, post), true);
  assert.equal(savedPostMatches({...saved, id: 'other'}, post), false);
  assert.equal(savedPostMatches({...saved, channels: ['facebook', 'reddit']}, post), false);
  saved.channelMediaItems.linkedin.reverse();
  assert.equal(savedPostMatches(saved, post), false);
});

test('show drafts, dated plans and per-account queues in the intended display zone', () => {
  const {post} = prepareComposerPost(input(), identity);
  const draft = afterSubmission({...post, channels: ['linkedin']}, null, 'connections');
  assert.deepEqual([draft.view, draft.resetChannel, draft.queueStatus], ['queue', 'linkedin', 'draft']);
  const schedule = {
    ...post,
    status: 'scheduled',
    scheduledAt: '2027-01-03T23:45',
    scheduledInstant: '2027-01-03T23:45:00.000Z',
    timeZone: 'UTC'
  };
  const next = afterSubmission(schedule, post, 'drafts', 'Europe/Berlin');
  assert.deepEqual([next.view, next.day, next.resetChannel], ['calendar', '2027-01-04', null]);
  assert.equal(afterSubmission(post, {status: 'idea'}, 'ideas').resetChannel, 'all');
});
