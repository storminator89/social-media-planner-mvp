import {openExperiments} from './experiments.js';
import {openCampaigns} from './campaigns.js';
import {openRelease} from './release.js';
import {showDaily} from './daily.js';
import {showWeeklyHome} from './ai-weekly.js';
import {openAIPlan} from './ai-plan.js';
import {openAIDesk} from './ai-desk.js';
import {zonedNow} from './model.js';
import {createEditorialCommitter} from './editorial-commits.js';
import {proposalTime} from './plan-proposals.js';

export function createPlannerEditorial({
  read,
  query,
  setSaving,
  persist,
  blocked,
  openComposer,
  showWeek,
  render,
  notify,
  refreshMorning
}) {
  const commits = createEditorialCommitter({read, setSaving, persist});

  function refreshBriefing() {
    const {view, hosted, state, zone} = read();
    if (view === 'home' && hosted)
      void showDaily(query('#daily-tasks'), {posts: state.posts, zone, campaigns: showCampaigns});
  }

  function editProposal(id, requireAppointment = false) {
    if (blocked()) return;
    const {state, zone} = read();
    const post = state.posts.find(post => post.id === id);
    if (!post) return;
    const appointment = proposalTime(post, zone);
    if (requireAppointment && !appointment) return;
    openComposer(id, appointment?.local.slice(0, 10), false, appointment ? {timeZone: zone, appointment} : null);
  }

  function showCampaigns(source = null, selected = null, experiments = false) {
    if (blocked()) return;
    const {state, zone} = read();
    let revision = state.revision;
    const open = experiments ? openExperiments : source?.bundle ? openRelease : openCampaigns;
    open({
      posts: state.posts,
      zone,
      channels: state.channels,
      source,
      selected,
      plan: openEditorialPlan,
      changed: refreshBriefing,
      show: id => showCampaigns(null, id),
      experiments: () => showCampaigns(null, null, true),
      edit: id => editProposal(id),
      async commit(drafts, brands) {
        const result = await commits.add({drafts, brands, revision, zone});
        revision = result.state.revision;
        if (!result.assigned) notify('Entwürfe gespeichert. Bitte die Marke im Editor erneut wählen.');
        render();
        return result.state.posts;
      },
      async schedule(ids) {
        const {expected} = await commits.schedule({ids, revision, zone});
        const first = expected.map(post => post.scheduledInstant).sort()[0];
        showWeek(zonedNow(zone, new Date(first)));
        notify(ids.length + ' Termine im Kalender · kein automatischer Versand');
      }
    });
  }

  function openEditorialPlan(openWeek = false, radar = null) {
    if (blocked()) return;
    const {state, channel, zone} = read();
    const {revision, channels, posts} = state;
    openAIPlan({
      zone,
      channels,
      channel,
      posts,
      openWeek,
      radar,
      warn: notify,
      refreshWeekly: action => {
        if (action === 'enable') notify('Wochenplan aktiviert. Vorschläge erscheinen in der Übersicht.');
        if (read().view === 'home') {
          void showWeeklyHome(query('#weekly-home'), openEditorialPlan);
          refreshMorning();
        }
      },
      setup: () => openAIDesk({mode: 'settings', source: '', target: null}),
      async commit(drafts, brands, scheduled) {
        const first = drafts.map(post => proposalTime(post, zone).local).sort()[0];
        const {assigned} = await commits.add({drafts, brands, revision, zone, scheduled});
        showWeek(new Date(first.slice(0, 10) + 'T12:00'));
        notify(
          assigned
            ? drafts.length + (scheduled ? ' eingeplant' : ' Entwürfe im Kalender') + ' · kein Versand'
            : 'Beiträge gespeichert. Markenzuordnung bitte in den Beiträgen prüfen.'
        );
      }
    });
  }
  return {openEditorialPlan, refreshBriefing, showCampaigns, editProposal, scheduleProposals: commits.schedule};
}
