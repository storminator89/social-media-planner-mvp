import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {createPublishedView} from '../../public/meta-published.js';
import {createPublishedComments} from '../../public/meta-comments.js';
import {createFacebookEdit} from '../../public/meta-edit.js';

function element(tag) {
  return {
    tag,
    children: [],
    dataset: {},
    hidden: false,
    textContent: '',
    value: '',
    append(...nodes) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes) {
      this.children = nodes;
    },
    addEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    hasAttribute() {
      return false;
    },
    focus() {},
    querySelector() {
      return element('input');
    },
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    }
  };
}

function fixture() {
  const keys =
    'change change-text change-dialog change-send change-check change-count change-current change-keep change-close change-note change-page change-diff published published-image published-video published-media published-name published-date published-icon published-text published-note comments comments-list comments-note comments-more comments-next inbox live-status original';
  const ui = Object.fromEntries(keys.split(' ').map(key => [key, element(key)]));
  return {
    ui,
    documentTarget: {createElement: element},
    browser: new EventTarget(),
    getReceiptId: () => id,
    isPending: () => false,
    readyToPublish: () => false
  };
}
const id = 'a'.repeat(64),
  remoteId = '123_456',
  version = 'd'.repeat(64);
const post = {id, remoteId, version, text: 'Original'};

for (const state of ['success', 'conflict', 'failed verification']) {
  test('a replaced Facebook edit ignores late ' + state + ' for the same receipt', async t => {
    const f = fixture(),
      {ui} = f;
    const pending = Promise.withResolvers();
    const updatePreview = t.mock.fn();
    const fetcher = t.mock.method(globalThis, 'fetch', async (path, options) => {
      if (path.endsWith('/update')) {
        assert.deepEqual(JSON.parse(options.body), {id, version, text: 'Änderung', confirm: true});
        return pending.promise;
      }
      return Response.json({...post, text: 'Andere Fassung'});
    });
    const editor = createFacebookEdit({...f, updatePreview});
    editor.show(post, id, remoteId);
    ui.change.onclick();
    ui['change-text'].value = 'Änderung';
    ui['change-text'].oninput();
    const submit = ui['change-send'].onclick();
    await ui['change-send'].onclick();
    assert.equal(fetcher.mock.callCount(), 1);
    editor.clear();
    assert.equal(ui['change-dialog'].open, false);
    editor.show({...post, text: 'Aktueller Stand'}, id, remoteId);
    if (state === 'success') pending.resolve(Response.json({...post, text: 'Änderung'}));
    else if (state === 'conflict')
      pending.resolve(Response.json({error: 'FACEBOOK_EDIT_CONFLICT'}, {status: 409}));
    else pending.reject(new Error('unavailable'));
    await submit;
    assert.equal(fetcher.mock.callCount(), 1);
    assert.equal(updatePreview.mock.callCount(), 0);
    assert.equal(ui['published-text'].textContent, 'Aktueller Stand');
    assert.equal(ui['live-status'].textContent, '');
    assert.equal(ui['change-check'].hidden, true);
    ui.change.onclick();
    assert.equal(ui['change-text'].value, 'Aktueller Stand');
    assert.equal(ui['change-text'].disabled, false);
  });
}

test('reloading during a conflict check cannot apply the older comparison', async t => {
  const f = fixture(),
    {ui} = f;
  const pending = Promise.withResolvers(),
    comparing = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async path => {
    if (path.endsWith('/update')) return Response.json({error: 'FACEBOOK_EDIT_CONFLICT'}, {status: 409});
    comparing.resolve();
    return pending.promise;
  });
  const editor = createFacebookEdit({...f, updatePreview() {}});
  editor.show(post, id, remoteId);
  ui.change.onclick();
  ui['change-text'].value = 'Neu';
  ui['change-text'].oninput();
  const submit = ui['change-send'].onclick();
  await comparing.promise;
  editor.clear();
  editor.show({...post, text: 'Der neue Stand'}, id, remoteId);
  pending.resolve(Response.json({...post, text: 'Neu'}));
  await submit;
  assert.equal(ui['published-text'].textContent, 'Der neue Stand');
  assert.equal(ui['change-diff'].hidden, true);
  assert.equal(ui['live-status'].textContent, '');
});

test('preview and comments are scoped to the current post even if the transport ignores cancellation', async t => {
  const f = fixture(),
    {ui} = f,
    show = createPublishedView(f);
  const old = Promise.withResolvers(),
    other = 'b'.repeat(64);
  const oldSignals = [];
  t.mock.method(globalThis, 'fetch', async (path, {signal}) => {
    const initial = path.includes(remoteId) || path.includes(id);
    if (initial) {
      oldSignals.push(signal);
      await old.promise;
    }
    if (path.includes('/comments/'))
      return Response.json({comments: [{id: 'one', text: initial ? 'Früher' : 'Heute'}]});
    return Response.json({
      id: initial ? id : other,
      remoteId: initial ? remoteId : '456_123',
      target: 'Seite',
      provider: 'facebook',
      text: initial ? 'Erster' : 'Zweiter'
    });
  });
  show(id, remoteId);
  show(other, '456_123');
  assert.equal(oldSignals.length, 2);
  assert(oldSignals.every(s => s.aborted));
  await flush();
  old.resolve();
  await flush();
  assert.equal(ui['published-text'].textContent, 'Zweiter');
  assert.deepEqual(
    ui['comments-list'].children.map(c => c.children[1].textContent),
    ['Heute']
  );
});

test('a pending or detached comment reply can never be submitted twice', async t => {
  const f = fixture(),
    {ui} = f,
    show = createPublishedComments(f),
    pending = Promise.withResolvers();
  const posts = [];
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    if (init.method === 'POST') {
      posts.push(JSON.parse(init.body));
      return pending.promise;
    }
    return Response.json({
      canPublish: true,
      comments: [
        {id: '1', text: 'Antwort?', canReply: true},
        {id: '2', text: 'Andere Frage', canReply: true}
      ]
    });
  });
  show({provider: 'facebook', remoteId, href: 'https://www.facebook.com/'});
  await flush();
  const forms = ui['comments-list'].children.map(c => c.children.find(item => item.tag === 'form'));
  assert.equal(forms.length, 2);
  const reply = async form => {
    const field = form.children[0];
    field.value = ' Ja! ';
    field.oninput();
    await form.onsubmit({preventDefault() {}});
  };
  const submit = reply(forms[0]);
  await reply(forms[0]);
  show({});
  await reply(forms[1]);
  pending.resolve(Response.json({state: 'published'}));
  await submit;
  assert.deepEqual(posts, [
    {postId: remoteId, commentId: '1', text: 'Ja!', provider: 'facebook', receipt: true, after: null}
  ]);
  assert.equal(ui['comments-list'].children.length, 0);
});
