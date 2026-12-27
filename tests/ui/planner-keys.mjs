import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindPlannerInputs} from '../../public/planner-inputs.js';

const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');

export function verifyModalKeys(id) {
  assert.ok(html.includes('<dialog id="' + id + '"'), id);
  const dialog = {id, open: true},
    calls = [];
  const search = {getClientRects: () => [{}], focus: () => calls.push('search')};
  let keydown, view;
  const doc = {
    addEventListener(type, handler) {
      if (type === 'keydown') keydown = handler;
    },
    activeElement: {closest: () => null},
    querySelector(selector) {
      if (selector === 'dialog[open]') return dialog.open ? dialog : null;
      if (selector === '#search') return search;
      assert.fail('Unexpected selector ' + selector);
    }
  };
  bindPlannerInputs({
    document: doc,
    query: () => ({addEventListener() {}}),
    read: () => ({view}),
    calendar: {},
    openComposer: () => calls.push('composer'),
    idea: {open: () => calls.push('idea')}
  });
  function press(key, nextView = 'calendar') {
    view = nextView;
    keydown({key, preventDefault: () => calls.push('prevent')});
  }
  press('n');
  press('/');
  press('n', 'ideas');
  assert.deepEqual(calls, []);
  dialog.open = false;
  press('n');
  press('/');
  press('n', 'ideas');
  assert.deepEqual(calls, ['prevent', 'composer', 'prevent', 'search', 'prevent', 'idea']);
}
