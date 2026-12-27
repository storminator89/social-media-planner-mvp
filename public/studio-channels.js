import {channelIconName, createActionIcon} from './takt-icons.js';
import {CHANNELS} from './model.js';
import {createTaktStore} from './data-client/takt-adapter.mjs';
import {channelDisclosure} from './composer-shelf.js';
import {loadStudioChannels, studioTikTokHandoff} from './studio-drafts.js';

import {createLatestRead} from './latest-read.js';

const loadPlanner = () => createTaktStore({channels: CHANNELS, timezone: 'Europe/Berlin'}).load();

// An idea is a prompt. A draft can also supply captions and enabled targets.
// Resolve access at completion, since someone may start editing during the read.
export async function readStudioSource({search, canImport, load = loadPlanner, list = loadStudioChannels}) {
  const params = new URLSearchParams(search);
  const draftId = params.get('draft');
  const ideaId = draftId || params.get('idea');
  if (!ideaId || !/^[A-Za-z0-9_-]{1,100}$/.test(ideaId) || !canImport()) return {channels: await list()};
  const {channels, posts} = await load();
  const idea = posts.find(
    post => post.id === ideaId && (draftId ? ['draft', 'scheduled'].includes(post.status) : post.status === 'idea')
  );
  if (!idea || !canImport()) return {channels};
  const title = idea.title?.trim();
  const text = idea.text.trim();
  const prompt =
    !title || text.split('\n', 1)[0].trim() === title ? text : [title, text].filter(Boolean).join('\n\n');

  const source = {prompt: prompt.slice(0, 2000).toWellFormed()};
  if (draftId) {
    source.title = title?.slice(0, 120).toWellFormed() ?? '';
    source.caption = text.slice(0, 2200).toWellFormed();
    source.selected = idea.channels.filter(id => channels.some(c => c.id === id && c.enabled));
  }
  return {channels, source};
}

export function createStudioChannels({byId, updateControls, invalidateSave, editing}) {
  const root = byId('studio-channels');
  const document = root.ownerDocument;
  let channels = [];
  const selected = new Set();
  const channelTexts = new Map();

  const updateChannelCount = channelDisclosure(
    byId('studio-channels'),
    document.querySelector('.studio-platforms legend span')
  );

  function channelList(list) {
    channels = list;
    const controls = channels.map(channel => {
      const label = document.createElement('label');
      label.className = 'studio-channel';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = channel.id;
      checkbox.dataset.inactive = String(!channel.enabled);
      checkbox.disabled = !channel.enabled;
      checkbox.checked = channel.enabled && selected.has(channel.id);
      const icon = createActionIcon(channelIconName(channel.platform ?? channel.id));
      const platform = CHANNELS.find(item => item.id === (channel.platform ?? channel.id));
      if (platform) icon.style.color = platform.color;
      const name = document.createElement('span');
      name.textContent = label.title = channel.name;
      label.append(checkbox, icon, name);
      return label;
    });
    byId('studio-channels').replaceChildren(...controls);
    updateChannelCount();
    updateControls();
  }

  function canImport() {
    return !editing() && !byId('studio-short').hidden && !byId('studio-prompt').value;
  }
  async function refreshChannels() {
    let result;
    try {
      result = await readStudioSource({search: location.search, canImport});
    } catch {
      result = {channels: CHANNELS.map(({id, name}) => ({id, name, enabled: true}))};
    }
    const {source} = result;
    if (source && canImport()) {
      byId('studio-prompt').value = source.prompt;
      if (source.selected) {
        byId('studio-duration').value = '30';
        byId('studio-title').value = source.title;
        byId('studio-caption').value = source.caption;
        if (source.selected.length) {
          selected.clear();
          for (const id of source.selected) selected.add(id);
        }
      }
    }
    channelList(result.channels);
    showChannelTexts();
  }

  function showChannelTexts() {
    const controls = channels
      .filter(channel => selected.has(channel.id))
      .map(channel => {
        const label = document.createElement('label');
        label.className = 'studio-field';
        label.textContent = channel.name;
        const input = document.createElement('textarea');
        input.rows = 2;
        input.maxLength = 4000;
        input.placeholder = 'Basistext übernehmen';
        input.value = channelTexts.get(channel.id) ?? '';
        input.addEventListener('input', () => {
          channelTexts.set(channel.id, input.value);
          invalidateSave();
        });
        label.append(input);
        return label;
      });
    byId('studio-channel-texts').replaceChildren(...controls);
    byId('studio-channel-details').hidden = !controls.length;
    if (controls.some(label => label.querySelector('textarea').value.trim()))
      byId('studio-channel-details').open = true;
  }

  byId('studio-channels').addEventListener('change', event => {
    if (event.target.checked) selected.add(event.target.value);
    else selected.delete(event.target.value);
    showChannelTexts();
    invalidateSave();
  });

  return {
    get channels() {
      return channels;
    },
    selected,
    channelTexts,
    refreshChannels,
    showChannelTexts
  };
}

// Retire the upload link synchronously, including while its replacement is
// loading. A tab returning from TikTok may already have uploaded the movie.
export function createStudioReview({link, eligibleDraft, lookup = studioTikTokHandoff}) {
  const review = createLatestRead();
  return async function refresh() {
    review.cancel();
    link.hidden = true;
    link.removeAttribute('href');
    const id = eligibleDraft();
    if (!id) return;
    const href = await review.run(() => lookup(id)).catch(() => null);
    if (!href || id !== eligibleDraft()) return;
    link.href = href;
    link.hidden = false;
  };
}
