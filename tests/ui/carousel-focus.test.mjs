import {installPlannerClicks} from './planner-commands-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source = readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
const begin = source.indexOf('function refreshMediaFocus('),
  end = source.indexOf('\nfunction ', begin + 1),
  body = source.slice(begin, end);
function harness({action, disabled = false, selected = true} = {}) {
  let focused = null;
  const events = [];
  const button = {
      dataset: {action},
      disabled,
      focus: opts => {
        focused = 'action';
        assert.equal(opts.preventScroll, true);
      }
    },
    thumb = {dataset: {mediaKey: 'selected'}, focus: () => (focused = 'thumb')},
    add = {focus: () => (focused = 'add')};
  const c = vm.createContext({
    composerImages: {selectedKey: 'selected'},
    document: {querySelectorAll: query => (query.includes('data-action') ? [button] : selected ? [thumb] : [])},
    $: () => add,
    renderMediaEditor: () => events.push('media'),
    renderPreview: () => events.push('preview')
  });
  vm.runInContext(body, c);
  return {
    c,
    events,
    get focused() {
      return focused;
    }
  };
}
test('thumbnail selection restores selected thumbnail after replacing both DOM regions', () => {
  const h = harness();
  h.c.refreshMediaFocus();
  assert.deepEqual(h.events, ['media', 'preview']);
  assert.equal(h.focused, 'thumb');
});
for (const action of ['move-media-left', 'move-media-right', 'next-media', 'previous-media'])
  test(`${action} retains enabled action focus, falling back to selected thumbnail at boundary`, () => {
    const h = harness({action});
    h.c.refreshMediaFocus(action);
    assert.equal(h.focused, 'action');
    const edge = harness({action, disabled: true});
    edge.c.refreshMediaFocus(action);
    assert.equal(edge.focused, 'thumb');
  });
test('removing final image restores add-image focus', () => {
  const h = harness({selected: false});
  h.c.refreshMediaFocus();
  assert.equal(h.focused, 'add');
});
test('all thumbnail navigation/reorder/remove handlers use focus-preserving refresh', async () => {
  const events = [];
  const composerImages = {
    rows: [{key: 'a'}, {key: 'b'}, {key: 'c'}],
    index: 1,
    select: key => events.push('select ' + key),
    move: index => events.push('move ' + index),
    remove: () => events.push('remove'),
    selected: {id: 'saved'}
  };
  let click;
  const context = vm.createContext({
    document: {
      addEventListener: (type, fn) => {
        if (type === 'click') click = fn;
      }
    },
    composerImages,
    composerCover: 'forms',
    composerMedia: null,
    composerMissingMedia: false,
    saving: false,
    savedAltEdit: null,
    mediaLoading: false,
    mediaGeneration: 0,
    attachments: {reset() {}, pendingBatch:null},
    invalidatePendingImageBatch() {},
    cancelSavedAlt() {},
    updateSaveAvailability() {},
    $: () => ({}),
    refreshMediaFocus: action => events.push(action ?? 'refresh')
  });
  installPlannerClicks(context, source);
  for (const dataset of [
    {mediaKey: 'b'},
    ...['previous-media', 'next-media', 'move-media-left', 'move-media-right', 'remove-media'].map(action => ({
      action
    }))
  ]) {
    await click({target: {closest: () => ({dataset})}});
  }
  assert.deepEqual(events, [
    'select b',
    'refresh',
    'select a',
    'previous-media',
    'select c',
    'next-media',
    'move -1',
    'move-media-left',
    'move 1',
    'move-media-right',
    'remove',
    'refresh'
  ]);
  assert.equal(context.composerCover, null);
  assert.equal(context.composerMedia, composerImages.selected);
});
