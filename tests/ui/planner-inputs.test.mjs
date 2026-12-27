import test from 'node:test';
import assert from 'node:assert/strict';
import {bindPlannerInputs, bindPlannerUnload, hasPendingPlannerWork} from '../../public/planner-inputs.js';
import {bindComposerInputs, bindComposerChanges} from '../../public/composer-inputs.js';
import {dateKey} from '../../public/model.js';

function documentFixture() {
  const nodes = new Map();
  function query(key) {
    if (!nodes.has(key))
      nodes.set(key, {
        listeners: {},
        addEventListener(name, fn) {
          (this.listeners[name] ??= []).push(fn);
        },
        focus() {
          this.focused = true;
        },
        click() {
          this.clicked = true;
        },
        fire(type, target = this, extra = {}) {
          for (const handler of this.listeners[type] || []) handler({type, target, ...extra});
        }
      });
    return nodes.get(key);
  }
  return {query, document: query('document')};
}

test('date navigation rejects invalid rollovers and reads today in the current zone on each click', () => {
  const nodes = documentFixture(),
    dates = [],
    steps = [];
  let today = new Date('2027-01-01T12:00');
  bindPlannerInputs({
    ...nodes,
    calendar: {now: () => today, go: d => dates.push(dateKey(d)), step: n => steps.push(n)},
    idea: {}
  });
  const day = nodes.query('#jump-date');
  for (const value of ['', 'not-a-date', '2027-02-29', '2028-02-29', '2027-03-32', '2027-1-2'])
    day.fire('change', {value});
  nodes.query('#today').fire('click');
  today = new Date('2027-01-02T12:00');
  nodes.query('#today').fire('click');
  nodes.query('#previous').fire('click');
  nodes.query('#next').fire('click');
  assert.deepEqual(dates, ['2028-02-29', '2027-01-01', '2027-01-02']);
  assert.deepEqual(steps, [-1, 1]);
});

test('labels round-trip quotes, reject malformed input, and keep idea focus', () => {
  const nodes = documentFixture(),
    post = [],
    ideas = [];
  bindPlannerInputs({
    ...nodes,
    calendar: {},
    idea: {},
    change: {postTag: tag => post.push(tag), ideaTag: tag => ideas.push(tag)}
  });
  const tag = 'Zitat "Eins, zwei"';
  for (const value of [JSON.stringify(tag), '{}', 'invalid', 'null', '']) {
    nodes.query('#post-label-filter').fire('change', {value});
    nodes.document.fire('change', {id: 'idea-label-filter', value});
  }
  assert.deepEqual(post, [tag, '']);
  assert.deepEqual(ideas, post);
  assert.equal(nodes.query('#idea-label-filter').focused, true);
});

test('composer manages local alt, protected alt, cancel and selection before delegating the upload', () => {
  const nodes = documentFixture(),
    calls = [];
  const current = {media: {dataUrl: 'data:image/png;base64,QQ=='}};
  const attachments = {
    invalidatePendingImageBatch: () => calls.push('stop batch'),
    cancelSavedAlt: () => calls.push('stop alt'),
    readMedia: file => calls.push(file.name),
    readMediaBatch: batch => calls.push(batch.map(file => file.name)),
    readVideo: file => calls.push(file.name)
  };
  bindComposerInputs({
    ...nodes,
    save: status => calls.push(status),
    discard: () => calls.push('discard'),
    media: {attachments, read: () => current, updateAlt: value => calls.push(value)}
  });
  const edit = () => nodes.query('#media-editor').fire('input', {id: 'media-alt', value: 'Beschreibung'});
  edit();
  current.media = {url: '/saved', id: 'saved'};
  edit();
  current.media = {dataUrl: 'data:image/png;base64,QQ=='};
  current.channelMedia = {};
  edit();
  nodes.query('#add-video').fire('click');
  assert.equal(nodes.query('#video-file').clicked, undefined);
  current.channelMedia = null;
  for (const [selector, names] of [
    ['#media-file', []],
    ['#media-file', ['a.png']],
    ['#media-files', ['b.png', 'c.png']],
    ['#video-file', ['d.mp4']]
  ]) {
    const field = nodes.query(selector);
    field.files = names.map(name => ({name}));
    field.value = 'picked';
    field.fire('change');
    assert.equal(field.value, '');
  }
  const dialog = nodes.query('#composer');
  dialog.getBoundingClientRect = () => ({left: 10, top: 15, right: 50, bottom: 40});
  dialog.fire('click', dialog, {clientX: 20, clientY: 20});
  dialog.fire('click', dialog, {clientX: 7, clientY: 10});
  nodes.query('#save-draft').fire('click');
  nodes.query('#composer-form').fire('submit', null, {preventDefault: () => calls.push('prevented')});
  assert.deepEqual(calls, [
    'stop batch',
    'Beschreibung',
    'stop alt',
    'a.png',
    ['b.png', 'c.png'],
    'd.mp4',
    'discard',
    'draft',
    'prevented',
    'scheduled'
  ]);
});

test('a keystroke or zone preview does not trigger a second workspace update while title and time still do', () => {
  const {query} = documentFixture(),
    calls = [];
  bindComposerChanges({
    query,
    capture: () => calls.push('capture'),
    updateSplit: () => calls.push('split'),
    updateVariant: () => calls.push('variant')
  });
  const form = query('#composer-form');
  form.fire('input', {id: 'post-text'});
  form.fire('change', {id: 'post-zone'});
  assert.deepEqual(calls, []);
  assert.ok(query('#calendar-reschedule-summary').hidden);
  form.fire('input', {id: 'post-title'});
  form.fire('input', {id: 'post-time'});
  assert.deepEqual(calls, ['capture', 'split', 'variant', 'capture', 'split', 'variant']);
});

test('pending work guards unload without reading closed editors or snapshotting media', () => {
  const {query} = documentFixture(),
    window = query('window');
  const state = {
    editorSnapshot: () => assert.fail('snapshot'),
    ideaEditorSnapshot: () => assert.fail('idea snapshot')
  };
  bindPlannerUnload({window, query, read: () => state});
  let prevented = 0;
  const unload = () =>
    window.fire('beforeunload', window, {
      preventDefault() {
        prevented++;
      }
    });
  unload();
  assert.equal(prevented, 0);
  query('#composer').open = query('#idea-dialog').open = true;
  for (const task of [
    {splitPending: true},
    {imageStudio: {hasPendingWork: true}},
    {postingTimesUI: {dirty: true}},
    {channelMediaUI: {hasUnsavedInput: true}},
    {ideaReuseUI: {pending: true}}
  ]) {
    Object.assign(state, task);
    assert.equal(hasPendingPlannerWork(state), true);
    unload();
    delete state[Object.keys(task)[0]];
  }
  assert.equal(prevented, 5);
});
