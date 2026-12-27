import {renderDraftLibrary, renderIdeaLibrary, renderArchivePage} from '../../public/planner-library.js';
import {renderBacklog} from '../../public/editorial-backlog.js';

export function renderLibrary(controls) {
  const posts = ['draft', 'idea', 'archived'].map(status => ({
    id: status + '"',
    title: '',
    text: 'Aktion ' + status,
    tags: [],
    channels: ['instagram'],
    status,
    mediaItems: [],
    updatedAt: '2026-10-12T10:00:00Z',
    scheduledAt: null,
    scheduledInstant: null,
    scheduleBinding: null,
    timeZone: 'UTC'
  }));
  const state = {settings: {timezone: 'UTC'}, channels: [{id: 'instagram', name: 'Instagram'}], posts};
  const model = {state, zone: 'UTC', plannerLoaded: true, channel: 'all', query: '', postTag: ''};
  const root = {};
  renderArchivePage(model, {root, store: {}, cover: () => ''}, controls);
  return {
    archive: root.innerHTML,
    backlog: renderBacklog(state, {stage: 'archived', controls}),
    ideas: renderIdeaLibrary(model, {ideaTag: '', canReuse: true}, controls),
    drafts: renderDraftLibrary(model, {posts: posts.slice(0, 1), postCard: () => '', series: ''}, controls)
  };
}
