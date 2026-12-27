import {canHandoffMastodon} from './queue-delivery.js';
import {readQueueLogins} from './queue-login.js';
import {editorialHandoff, mountEditorialHandoff} from './editorial-handoff.js';
import {socialProviders} from './publication-records.js';

export function createEditorialHandoff({
  read,
  query: $,
  showInfo,
  manualPublications,
  currentZone,
  readJournalSnapshot,
  refreshJournal,
  siteOrigin,
  readLogins = readQueueLogins,
  mount = mountEditorialHandoff,
  choicesFor = editorialHandoff
}) {
  return function openEditorialHandoff(postId, initialChannelId) {
    const {plannerLoaded, saving, hosted, state, journal, store} = read();
    if (!plannerLoaded || saving || $('dialog[open]')) return;
    const snapshot = state;
    const known = hosted && journal.plannerState === state && journal.phase === 'ready';
    const checked = known && !!journal.accountIssues;
    const options = {
      metaEnabled: checked,
      blueskyEnabled: checked,
      mastodonEnabled: known && canHandoffMastodon(snapshot, journal, postId),
      youtubeEnabled: checked,
      accountIssues: known ? journal.accountIssues : undefined,
      readyProviders: known ? journal.readyProviders : [],
      social: known ? journal.social : [],
      mastodon: known ? journal.mastodon : [],
      getStoredMediaSize: store.getStoredMediaSize
    };
    const choices = choicesFor(snapshot, postId, options);
    if (!choices.length) return;
    const revision = store.plannerRevision ?? state.revision;
    let changed = false;
    const controller = new AbortController();
    showInfo('Übergabe', '');
    $('#info-dialog').addEventListener(
      'close',
      () => {
        controller.abort();
        const {view, queueMode, journal} = read();
        if (!changed || journal.phase === 'idle') return;
        if (view === 'queue' && queueMode === 'journal') $('[data-queue-mode="journal"]')?.focus();
        void refreshJournal({keepKnown: true});
      },
      {once: true}
    );
    const updateNative = mount($('#info-content'), choices, {
      initialChannelId,
      manualClient: manualPublications,
      timeZone: currentZone(),
      manualReference: Number.isSafeInteger(revision) ? {postId, revision} : null,
      onManualChanged: () => {
        changed = true;
      }
    });
    // The content library can open a handoff without visiting the queue first.
    // Keep the manual tools usable while the server checks the connected accounts.
    if (hosted && !checked) {
      const ids = choices.map(choice => choice.provider);
      const live = () => !controller.signal.aborted && read().state === snapshot && $('#info-dialog').open;
      const sync = () => {
        if (live()) updateNative(choicesFor(snapshot, postId, options));
      };
      const providers = ids.filter(id => id === 'mastodon' || socialProviders.includes(id));
      if (!known && providers.length)
        void readJournalSnapshot(snapshot, providers, controller.signal)
          .then(history => {
            Object.assign(options, {
              mastodonEnabled: providers.includes('mastodon') && canHandoffMastodon(snapshot, history, postId),
              readyProviders: history.readyProviders,
              social: history.social,
              mastodon: history.mastodon
            });
            sync();
          })
          .catch(() => {});
      const targets = ids.filter(id => ['facebook', 'instagram', 'bluesky', 'youtube'].includes(id));
      if (targets.length) {
        const accountIssues = {};
        void readLogins(targets, {
          siteOrigin,
          signal: controller.signal,
          onIssue: (id, issue) => {
            accountIssues[id] = issue;
          }
        })
          .then(() => {
            Object.assign(options, {accountIssues, metaEnabled: true, blueskyEnabled: true, youtubeEnabled: true});
            sync();
          })
          .catch(() => {});
      }
    }
    $('#handoff-channel').focus();
  };
}
