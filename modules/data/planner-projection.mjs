import {DATA_SCHEMA_VERSION, LIMITS} from './domain.mjs';
import {ADDITIONAL_BUILT_IN_CHANNELS} from './planner-targets.mjs';
import {sameData, error, scheduling} from './planner-receipts.mjs';
import {normalizeMediaItems, normalizeChannelMediaItems} from '../workflows/media-items.mjs';
import {normalizePostingSchedule, validatePostScheduleBinding} from '../workflows/posting-schedules.mjs';

const formats = new Map();
export function wallTime(iso, zone) {
  if (!iso) return null;
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('sv-SE', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    if (formats.size >= 32) formats.delete(formats.keys().next().value);
    formats.set(zone, format);
  }
  return format.format(new Date(iso)).replace(' ', 'T');
}

export function galleryItem(media) {
  if (!media) error('Ein gespeichertes Medium fehlt.');
  return {id: media.id, url: media.url, alt: media.altText, name: media.filename, type: media.mimeType};
}

function checkVariant(post, variant) {
  if (typeof variant.inheritsBody !== 'boolean')
    error('Bei einer Kanalvariante fehlt die explizite Vererbungseinstellung.');
  const validStatus =
    post.stage === 'archived'
      ? ['draft', 'planned'].includes(variant.status)
      : variant.status === (post.stage === 'planned' ? 'planned' : 'draft');
  const ids = variant.mediaIds;
  if (
    (variant.inheritsBody && variant.body !== post.body) ||
    !validStatus ||
    variant.format !== 'post' ||
    !Array.isArray(ids) ||
    ids.length > LIMITS.mediaPerVariant ||
    new Set(ids).size !== ids.length ||
    variant.scheduledAt !== post.scheduledAt ||
    variant.timezone !== post.timezone
  ) {
    error(
      'Dieser Beitrag nutzt eigene Kanaltermine, Medien, Formate oder Status. Diese Ansicht unterstützt nur eigene Kanaltexte.'
    );
  }
}

// Reject unrepresentable state instead of flattening channel-specific data
// during the next save. A missing override and an empty override differ.
function projectPost(p, media) {
  if (!['idea', 'draft', 'planned', 'archived'].includes(p.stage)) {
    error('Der Planer enthält eine Phase, die diese Ansicht noch nicht unterstützt.');
  }
  if (p.stage === 'idea' && (p.variants.length || p.scheduledAt)) {
    error(
      'Diese Idee enthält bereits Kanalvarianten oder einen Termin. Sie wird nicht still vereinfacht.',
      'IDEA_SCHEMA_UNSUPPORTED'
    );
  }
  for (const variant of p.variants) checkVariant(p, variant);
  const channels = p.variants.map(v => v.channelId);
  const variantTexts = Object.fromEntries(p.variants.filter(v => !v.inheritsBody).map(v => [v.channelId, v.body]));
  const mediaIds = p.variants[0]?.mediaIds ?? [];
  const items = ids => ids.map(id => galleryItem(media.get(id)));
  const mediaItems = items(mediaIds);
  scheduling(() => normalizeMediaItems(mediaItems));
  let channelMediaItems;
  if (p.variants.some(v => !sameData(v.mediaIds, mediaIds))) {
    channelMediaItems = Object.fromEntries(p.variants.map(v => [v.channelId, items(v.mediaIds)]));
    scheduling(() => normalizeChannelMediaItems(channelMediaItems, channels, mediaItems));
  }
  if (!Object.hasOwn(p, 'scheduleBinding')) error('Die Queue-Bindung fehlt.', 'STATE_SCHEMA_CHANGED');
  scheduling(() => validatePostScheduleBinding(p));
  return {
    id: p.id,
    scheduleBinding: structuredClone(p.scheduleBinding),
    scheduledInstant: p.stage === 'archived' ? null : p.scheduledAt,
    title: p.title,
    tags: [...p.tags],
    text: p.body,
    variantTexts,
    channels,
    status: p.stage === 'planned' ? 'scheduled' : p.stage,
    scheduledAt: p.stage === 'archived' ? null : wallTime(p.scheduledAt, p.timezone),
    timeZone: p.timezone,
    cover: p.cover ?? null,
    mediaItems,
    ...(channelMediaItems ? {channelMediaItems} : {}),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt
  };
}

export function projectPlanner(state, definitions, currentZone) {
  if (state.schemaVersion !== DATA_SCHEMA_VERSION)
    error('Das Datenformat des Servers passt nicht zu dieser Ansicht. Bitte neu laden.', 'STATE_SCHEMA_CHANGED');
  const channelIds = new Set(definitions.map(c => c.id));
  const media = new Map(state.media.map(m => [m.id, m]));
  if (media.size !== state.media.length) error('Mehrdeutige Medienreferenz.', 'INVALID_MEDIA');
  for (const c of state.channels) {
    if (!channelIds.has(c.id))
      error('Der Planer enthält einen Kanal, den diese einfache Ansicht noch nicht unterstützt.');
  }
  const posts = state.posts.map(p => projectPost(p, media));
  // Add new built-in targets to older workspaces without changing saved channels.
  // The ordinary revision-checked save will persist the resulting selection.
  const existingChannelIds = new Set(state.channels.map(channel => channel.id));
  const newTargets = definitions.filter(
    channel => ADDITIONAL_BUILT_IN_CHANNELS.includes(channel.id) && !existingChannelIds.has(channel.id)
  );
  const loadedChannels = state.channels.length
    ? [...state.channels, ...newTargets.slice(0, Math.max(0, LIMITS.channels - state.channels.length))]
    : definitions.slice(0, LIMITS.channels);
  const channels = loadedChannels.map(c => {
    if (!Object.hasOwn(c, 'postingSchedule')) error('Posting-Zeiten fehlen.', 'STATE_SCHEMA_CHANGED');
    return {...structuredClone(c), postingSchedule: scheduling(() => normalizePostingSchedule(c.postingSchedule))};
  });
  return {
    schemaVersion: DATA_SCHEMA_VERSION,
    revision: state.revision,
    channels,
    settings: {timezone: currentZone},
    posts
  };
}
