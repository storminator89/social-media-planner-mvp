import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {createYouTubeHandoff, youtubeReceiptId} from '../../public/youtube-handoff.js';
import {createEditorialHandoff} from '../../public/planner-handoff.js';

const hash = '#youtube-planner=sample&channel=youtube&revision=3';
const receipt = 'z'.repeat(43);

function fixture(t) {
  const browser = new EventTarget();
  const documentTarget = new EventTarget();
  const dialog = new EventTarget();
  dialog.close = () => {
    dialog.open = false;
    dialog.dispatchEvent(new Event('close'));
  };
  const page = {
    view: 'queue',
    state: {revision: 3},
    plannerLoaded: true,
    hosted: true,
    journal: {phase: 'ready'},
    queueMode: 'journal',
    store: {plannerRevision: 3}
  };
  const notify = t.mock.fn(),
    refreshJournal = t.mock.fn();
  const node = {focus: t.mock.fn(), addEventListener() {}};
  const query = selector =>
    selector === '#info-dialog' ? dialog : selector === 'dialog[open]' ? (dialog.open ? dialog : null) : node;
  documentTarget.querySelector = selector => (selector === 'dialog[open]' ? query(selector) : null);
  const showInfo = t.mock.fn(() => {
    dialog.open = true;
  });
  const connectionsPanel = {
    showPlannerUpload: t.mock.fn(async () => true),
    showYoutubeReceipt: t.mock.fn(async () => true)
  };
  return {
    page,
    dialog,
    node,
    options: {
      browser,
      documentTarget,
      notify,
      connectionsPanel,
      refreshJournal,
      query,
      showInfo,
      read: () => page,
      goView: view => {
        page.view = view;
      }
    }
  };
}

for (const event of ['pagehide', 'hashchange', 'close']) {
  test(
    'YouTube transfer stops on ' + event + ' without opening an upload or blocking the next attempt',
    async t => {
      const {options, dialog} = fixture(t);
      const stalled = Promise.withResolvers();
      const loadVideo = t.mock.fn(() => stalled.promise);
      const api = createYouTubeHandoff({...options, loadVideo, loadConnection: async () => ({ok: true})});
      const pending = api.openYoutubePlanner(hash);
      await api.openYoutubePlanner(hash);
      await api.openYoutubeReceipt(receipt);
      assert.equal(loadVideo.mock.callCount(), 1);
      assert.equal(options.connectionsPanel.showYoutubeReceipt.mock.callCount(), 0);
      if (event === 'close') dialog.close();
      else options.browser.dispatchEvent(new Event(event));
      await pending;
      assert.equal(loadVideo.mock.calls[0].arguments[1].signal.aborted, true);
      assert.equal(options.notify.mock.callCount(), 0);
      stalled.resolve({readiness: {id: 'connected'}, draft: {title: 'Test'}});
      await flush();
      assert.equal(options.connectionsPanel.showPlannerUpload.mock.callCount(), 0);
      dialog.close();
      await api.openYoutubePlanner(hash);
      assert.deepEqual(options.connectionsPanel.showPlannerUpload.mock.calls[0].arguments, [
        {id: 'connected'},
        {title: 'Test'}
      ]);
    }
  );
}

test('invalid references never read media and a late read cannot apply to a changed planner', async t => {
  const {options, page, dialog} = fixture(t),
    pending = Promise.withResolvers();
  const loadVideo = t.mock.fn(() => pending.promise);
  const api = createYouTubeHandoff({...options, loadVideo});
  for (const ref of [hash.replace('revision=3', 'revision=4'), hash + '&url=external', 'invalid']) {
    await api.openYoutubePlanner(ref);
    dialog.close();
  }
  assert.equal(loadVideo.mock.callCount(), 0);
  const waiting = api.openYoutubePlanner(hash);
  page.state = {revision: 4};
  pending.resolve({readiness: {}, draft: {}});
  await waiting;
  assert.equal(options.connectionsPanel.showPlannerUpload.mock.callCount(), 0);
  assert.equal(options.showInfo.mock.calls.at(-1).arguments[0], 'Video nicht verfügbar');
});

test('YouTube receipt links only open an existing receipt and dismissal reads the ledger once', async t => {
  const {options, page} = fixture(t),
    {browser, documentTarget} = options;
  const target = '#youtube-upload=' + receipt;
  assert.equal(youtubeReceiptId(target), receipt);
  assert.equal(youtubeReceiptId(target + '&id=2'), undefined);
  const loadConnection = t.mock.fn(async () => ({ready: true}));
  const api = createYouTubeHandoff({
    ...options,
    loadConnection,
    loadVideo: () => assert.fail('unexpected video load')
  });
  browser.location = {hash: target, search: '?other=true'};
  browser.history = {replaceState: t.mock.fn()};
  page.view = 'home';
  api.openYoutubeReference();
  assert.equal(loadConnection.mock.callCount(), 0);
  browser.location.search = '';
  api.openYoutubeReference();
  await flush();
  assert.equal(page.view, 'queue');
  assert.equal(browser.history.replaceState.mock.calls[0].arguments[2], '#queue');
  assert.deepEqual(options.connectionsPanel.showYoutubeReceipt.mock.calls[0].arguments, [{ready: true}, receipt]);
  documentTarget.matches = selector => selector === 'dialog.youtube-upload-dialog';
  documentTarget.open = true;
  documentTarget.dispatchEvent(new Event('close'));
  assert.equal(options.refreshJournal.mock.callCount(), 0);
  documentTarget.open = false;
  documentTarget.dispatchEvent(new Event('close'));
  assert.deepEqual(
    options.refreshJournal.mock.calls.map(c => c.arguments),
    [[{keepKnown: true}]]
  );
});

for (const action of ['close', 'change', 'complete']) {
  test('manual handoff scopes account and journal reads to the active selection during ' + action, async t => {
    const {options, page, dialog} = fixture(t);
    const history = Promise.withResolvers(),
      login = Promise.withResolvers(),
      update = t.mock.fn();
    const mount = t.mock.fn(() => update);
    const readLogins = t.mock.fn(() => login.promise);
    const readJournalSnapshot = t.mock.fn(() => history.promise);
    const open = createEditorialHandoff({
      ...options,
      siteOrigin: 'https://planner.example',
      currentZone: () => 'UTC',
      mount,
      readLogins,
      readJournalSnapshot,
      choicesFor: () => [{provider: 'facebook'}, {provider: 'linkedin'}]
    });
    open('sample', 'facebook');
    const config = mount.mock.calls[0].arguments[2];
    assert.deepEqual(config.manualReference, {postId: 'sample', revision: 3});
    assert.deepEqual(readLogins.mock.calls[0].arguments[0], ['facebook']);
    assert.deepEqual(readJournalSnapshot.mock.calls[0].arguments[1], ['linkedin']);
    const signal = readJournalSnapshot.mock.calls[0].arguments[2];
    assert.equal(signal, readLogins.mock.calls[0].arguments[1].signal);
    if (action === 'change') page.state = {revision: 4};
    if (action === 'close') dialog.close();
    history.resolve({readyProviders: [], social: [], mastodon: []});
    login.resolve();
    await flush();
    assert.equal(update.mock.callCount(), action === 'complete' ? 2 : 0);
    if (action === 'complete') config.onManualChanged();
    if (dialog.open) dialog.close();
    assert.equal(signal.aborted, true);
    assert.equal(options.refreshJournal.mock.callCount(), action === 'complete' ? 1 : 0);
  });
}
