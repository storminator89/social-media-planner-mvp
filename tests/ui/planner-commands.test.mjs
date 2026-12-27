import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlannerCommands, recentDraftIds, focusComposerField} from '../../public/planner-commands.js';
import {installPlannerClicks} from './planner-commands-fixture.mjs';

const event = dataset => ({target: {closest: selector => (selector === 'button' ? {dataset} : null)}});

test('one target per click, attribute priority, alias routing and current state', async () => {
  let blocked = false;
  const calls = [];
  const {field, action, handle} = createPlannerCommands(() => blocked);
  field(['ideaId', 'postId'], button => calls.push(button.dataset.ideaId ?? button.dataset.postId));
  field('view', () => calls.push('view'));
  action(['edit-image', 'remove-media'], () => calls.push('edit'));
  action('close', () => calls.push('close'));
  await handle({target: {closest: () => null}});
  await handle(event({action: 'unknown'}));
  await handle(event({action: 'constructor'}));
  await handle(event({action: '__proto__'}));
  await handle(event({postId: 'p1', view: 'calendar', action: 'close'}));
  await handle(event({ideaId: 'i1'}));
  await handle(event({ideaId: '', view: 'queue'}));
  blocked = true;
  await handle(event({postId: 'p2', action: 'remove-media'}));
  await handle(event({mediaKey: 'm', action: 'close'}));
  await handle(event({action: 'close'}));
  blocked = false;
  await handle(event({action: 'edit-image'}));
  assert.deepEqual(calls, ['p1', 'i1', 'view', 'close', 'edit']);
  assert.throws(() => action('remove-media', () => {}), /Invalid planner command/);
  assert.throws(() => field('postId', () => {}), /Invalid planner command/);
});

test('awaited commands propagate errors to their caller once', async () => {
  const router = createPlannerCommands(() => false);
  let attempts = 0;
  router.action('save', async () => {
    attempts++;
    throw new Error('test failure');
  });
  await assert.rejects(router.handle(event({action: 'save'})), /test failure/);
  assert.equal(attempts, 1);
});

test('selection ordering preserves ties unless filling slots and never mutates the source', () => {
  const rows = Object.freeze([
    {id: 'b', updatedAt: '2026-01'},
    {id: 'a', updatedAt: '2026-01'},
    {id: 'c', updatedAt: '2026-02'}
  ]);
  assert.deepEqual(recentDraftIds(rows), ['c', 'b', 'a']);
  assert.deepEqual(recentDraftIds(rows, true), ['c', 'a', 'b']);
});

test('focus helper only focuses supported, enabled fields and preserves scroll', () => {
  const calls = [];
  const $ = key => ({
    disabled: key === '#post-date',
    focus: opts => calls.push([key, opts]),
    scrollIntoView: opts => calls.push(opts)
  });
  focusComposerField($, 'date');
  focusComposerField($, 'unknown');
  focusComposerField($, 'channels');
  assert.deepEqual(calls, [
    ['#composer-channels input', {preventScroll: true}],
    {block: 'center', behavior: 'instant'}
  ]);
});

test('live controller routes each batch to the current filtered selection and reads it only on demand', async () => {
  let click,
    reads = 0;
  const calls = [];
  const ctx = {
    document: {addEventListener: (_, handler) => (click = handler)},
    relevantPosts: () => {
      reads++;
      return [
        {id: 'old', updatedAt: '2026-03'},
        {id: 'new', updatedAt: '2026-08'}
      ];
    }
  };
  const actions = {
    'batch-drafts': 'draftBatchUI',
    'label-drafts': 'draftLabelsUI',
    'replace-drafts': 'draftReplaceUI',
    'archive-drafts': 'archiveDraftsUI'
  };
  installPlannerClicks(ctx);
  for (const [action, ui] of Object.entries(actions)) {
    ctx[ui] = null;
    await click(event({action}));
    ctx[ui] = {open: ids => calls.push([ui, ...ids])};
    await click(event({action}));
  }
  assert.equal(reads, 4);
  assert.deepEqual(
    calls,
    Object.values(actions).map(ui => [ui, 'new', 'old'])
  );
});
