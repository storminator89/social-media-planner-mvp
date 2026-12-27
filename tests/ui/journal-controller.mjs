import {createJournalController} from '../../public/journal-controller.js';
import {readPublicationSnapshot} from '../../public/publication-history.js';

export function attachJournalController(ctx) {
  ctx.readJournalSnapshot = (plannerState, providers, signal) =>
    readPublicationSnapshot(plannerState, {
      providers,
      signal,
      hosted: ctx.config?.enableHostedProviderCallbacks === true,
      manual: ctx.manualPublications,
      load: {
        meta: ctx.loadMetaHistory,
        schedule: ctx.loadMetaSchedule,
        social: ctx.loadSocialHistory,
        bluesky: ctx.loadBlueskyHistory,
        youtube: ctx.loadYouTubeHistory,
        mastodon: ctx.loadMastodonHistory
      }
    });
  const controller = (ctx.journalController = createJournalController({
    getState: () => ctx.state,
    getJournal: () => ctx.journal,
    setJournal: journal => {
      ctx.journal = journal;
    },
    read: ctx.readJournalSnapshot,
    render: () => ctx.renderJournalChange(),
    loadRoutes: (snapshot, signal) =>
      ctx.config?.enableHostedProviderCallbacks ? ctx.loadQueueRoutes(snapshot, signal) : undefined
  }));
  ctx.refreshJournal ??= controller.refresh;
  ctx.resetJournal = controller.reset;
}
