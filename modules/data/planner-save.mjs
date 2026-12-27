import {DATA_SCHEMA_VERSION, validateState} from './domain.mjs';
import {normalizeMediaItems, normalizeChannelMediaItems} from '../workflows/media-items.mjs';
import {
  normalizePostingSchedule,
  normalizeScheduleBinding,
  scheduleRestoreDigest
} from '../workflows/posting-schedules.mjs';
import {error, sameData, scheduling, splitReceipt} from './planner-receipts.mjs';
import {wallTime} from './planner-projection.mjs';
import {prepareMedia, uploadMediaIds, verifySavedMedia} from './planner-media.mjs';

function checkImport(posts, previous, expected, requireFuture) {
  if (expected === null) return;
  const timed = new Set(posts.filter(p => p.status === 'scheduled').map(p => p.id));
  if (
    !expected ||
    typeof expected !== 'object' ||
    Array.isArray(expected) ||
    Object.entries(expected).some(
      ([id, instant]) =>
        !timed.has(id) || typeof instant !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(instant)
    )
  ) {
    error('Ungültige Import-Terminprüfung.', 'INVALID_IMPORT_EXPECTATION');
  }
  // CSV must cover every new appointment. JSON can include past appointments.
  if (requireFuture) {
    const added = posts.filter(p => p.status === 'scheduled' && !previous.has(p.id));
    if (Object.keys(expected).length !== added.length || added.some(p => !Object.hasOwn(expected, p.id))) {
      error('CSV-Terminvorschau unvollständig.', 'INVALID_IMPORT_EXPECTATION');
    }
  }
}

function checkPost(p, previous) {
  if (
    !['idea', 'draft', 'scheduled', 'archived'].includes(p.status) ||
    typeof p.text !== 'string' ||
    !Array.isArray(p.channels)
  ) {
    error('Ungültiger Beitrag.');
  }
  if (Object.hasOwn(p, 'media')) error('Veraltetes Bildfeld.');
  try {
    normalizeMediaItems(p.mediaItems);
    if (Object.hasOwn(p, 'channelMediaItems'))
      normalizeChannelMediaItems(p.channelMediaItems, p.channels, p.mediaItems);
    else if (previous?.variants.some(v => !sameData(v.mediaIds, previous.variants[0].mediaIds))) {
      error('Eigene Kanalmedien fehlen. Bitte neu laden.', 'CHANNEL_MEDIA_REQUIRED');
    }
  } catch (cause) {
    error(cause.message, 'INVALID_MEDIA');
  }
  if (p.mediaItems.length && !p.channels.length) {
    error('Ein Medium braucht mindestens einen Zielkanal. Wähle zuerst einen Kanal.', 'MEDIA_TARGET_REQUIRED');
  }
  if (Object.hasOwn(p, 'title') && typeof p.title !== 'string')
    error('Der Titel muss Text sein.', 'INVALID_POST_METADATA');
  if (Object.hasOwn(p, 'tags') && (!Array.isArray(p.tags) || p.tags.some(tag => typeof tag !== 'string'))) {
    error('Tags müssen eine Liste von Texten sein.', 'INVALID_POST_METADATA');
  }
  if (p.status === 'idea') {
    if (p.channels.length || p.scheduledAt || p.mediaItems.length || Object.keys(p.variantTexts ?? {}).length) {
      error('Eine Idee hat noch keine Kanäle, Medien, Kanaltexte oder Termine.', 'IDEA_FIELDS_UNSUPPORTED');
    }
    if (previous && previous.stage !== 'idea') {
      error(
        'Ein bestehender Beitrag kann in dieser Ansicht nicht zurück in eine Idee umgewandelt werden.',
        'IDEA_TRANSITION_UNSUPPORTED'
      );
    }
  }
  if (p.variantTexts != null && (typeof p.variantTexts !== 'object' || Array.isArray(p.variantTexts))) {
    error('Kanaltexte müssen eine Zuordnung von Kanal zu Text sein.', 'INVALID_VARIANT_TEXTS');
  }
  if (p.variantTexts == null && previous?.variants.some(v => !v.inheritsBody)) {
    error(
      'Die eigenen Kanaltexte fehlen im gespeicherten Formular. Bitte neu laden oder die Vererbung ausdrücklich zurücksetzen.',
      'VARIANT_TEXTS_REQUIRED'
    );
  }
  for (const [channelId, text] of Object.entries(p.variantTexts ?? {})) {
    if (!p.channels.includes(channelId) || typeof text !== 'string') {
      error('Jeder eigene Kanaltext braucht einen ausgewählten Kanal und einen Text.', 'INVALID_VARIANT_TEXTS');
    }
  }
  if (!Object.hasOwn(p, 'scheduleBinding') || !Object.hasOwn(p, 'scheduledInstant')) {
    error('Terminbindung oder UTC-Projektion fehlt.', 'STATE_SCHEMA_CHANGED');
  }
  scheduling(() => normalizeScheduleBinding(p.scheduleBinding));
  if (p.status !== 'scheduled' && (p.scheduleBinding !== null || p.scheduledInstant !== null || p.scheduledAt)) {
    error('Entwürfe und Ideen dürfen keine verdeckte Terminbindung behalten.', 'INVALID_SCHEDULE');
  }
}

async function resolveInstant(p, previous, zone, expected, client) {
  let instant = null;
  if (p.scheduleBinding !== null) {
    const binding = scheduling(() => normalizeScheduleBinding(p.scheduleBinding));
    if (
      p.status !== 'scheduled' ||
      wallTime(binding.instant, zone) !== p.scheduledAt ||
      p.scheduledInstant !== binding.instant
    ) {
      error('Queue-Bindung und Termin stimmen nicht überein.', 'INVALID_BINDING');
    }
    instant = binding.instant;
  } else if (p.scheduledInstant !== null) {
    if (
      !previous ||
      previous.scheduledAt !== p.scheduledInstant ||
      previous.timezone !== zone ||
      wallTime(previous.scheduledAt, zone) !== p.scheduledAt
    ) {
      error(
        'Ein UTC-Zeitpunkt darf nur für einen unveränderten gespeicherten Termin wiederverwendet werden.',
        'UNTRUSTED_SCHEDULE_INSTANT'
      );
    }
    instant = previous.scheduledAt;
  } else if (p.scheduledAt) {
    instant = (await client.resolveTime(p.scheduledAt, zone)).scheduledAt;
  }
  if (p.status === 'scheduled' && !instant) error('Geplante Beiträge brauchen einen Zeitpunkt.');
  if (expected !== null && Object.hasOwn(expected, p.id) && instant !== expected[p.id]) {
    error(
      'Server und Importvorschau lösen den Termin unterschiedlich auf. Nichts importiert.',
      'IMPORT_TIME_CHANGED'
    );
  }
  return instant;
}

function savedPost(p, previous, timezone, scheduledAt, mediaIds) {
  const variants = p.channels.map(channelId => {
    const old = previous?.variants.find(v => v.channelId === channelId);
    const inheritsBody = !Object.hasOwn(p.variantTexts ?? {}, channelId);
    return {
      id: old?.id ?? crypto.randomUUID(),
      channelId,
      body: inheritsBody ? p.text : p.variantTexts[channelId],
      inheritsBody,
      format: 'post',
      status: p.status === 'scheduled' ? 'planned' : 'draft',
      statusNote: old?.statusNote ?? '',
      scheduledAt,
      timezone,
      mediaIds: Object.hasOwn(p, 'channelMediaItems')
        ? p.channelMediaItems[channelId].map(m => m.id)
        : [...mediaIds]
    };
  });
  return {
    id: p.id,
    scheduleBinding: structuredClone(p.scheduleBinding),
    title: Object.hasOwn(p, 'title') ? p.title : (previous?.title ?? p.text.trim().split('\n')[0].slice(0, 200)),
    body: p.text,
    stage: p.status === 'scheduled' ? 'planned' : p.status,
    tags: Object.hasOwn(p, 'tags') ? [...p.tags] : [...(previous?.tags ?? [])],
    cover: p.cover ?? null,
    scheduledAt,
    timezone,
    createdAt: previous?.createdAt ?? p.createdAt,
    variants
  };
}

function checkArchive(confirmed, posts) {
  for (const [id, post] of confirmed) {
    if (post.status === 'archived' && !sameData(post, posts.get(id)))
      error('Archivierte Beiträge bleiben unverändert.', 'ARCHIVE_READ_ONLY');
  }
  for (const [id, post] of posts) {
    if (post.status === 'archived' && confirmed.get(id)?.status !== 'archived') {
      error('Archivieren ist nur als eigene Aktion möglich.', 'ARCHIVE_READ_ONLY');
    }
  }
}

export async function prepareSave(
  input,
  {expectedInstants, requireFuture},
  {snapshot, definitions, deletedPosts, client, uploads, toUI, zone}
) {
  if (typeof requireFuture !== 'boolean' || (requireFuture && expectedInstants === null))
    error('Ungültige CSV-Terminprüfung.', 'INVALID_IMPORT_EXPECTATION');
  if (
    input?.schemaVersion !== DATA_SCHEMA_VERSION ||
    !Array.isArray(input.posts) ||
    !Array.isArray(input.channels)
  ) {
    error('Dieses Formular verwendet ein altes Planungsformat. Bitte neu laden.', 'UI_SCHEMA_UNSUPPORTED');
  }
  if (input.revision !== snapshot.revision)
    error('Die geladene Planungsrevision wurde verändert. Bitte neu laden.', 'REVISION_CONFLICT', 409);
  // A time resolution or upload can yield. Keep the confirmed values private
  // so that edits made during the request cannot change this write.
  const ui = structuredClone(input);
  const expected = structuredClone(expectedInstants);
  const previous = new Map(snapshot.posts.map(p => [p.id, p]));
  const lookup = id => previous.get(id) ?? deletedPosts.get(id)?.post;
  checkImport(ui.posts, previous, expected, requireFuture);
  const channelIds = new Set(definitions.map(c => c.id));
  const channels = ui.channels.map(c => {
    if (!c || !channelIds.has(c.id) || !Object.hasOwn(c, 'postingSchedule'))
      error('Ein Kanal oder seine Posting-Zeiten fehlen.', 'INVALID_SCHEDULE');
    return {...c, postingSchedule: scheduling(() => normalizePostingSchedule(c.postingSchedule))};
  });
  const selected = new Map();
  for (const post of ui.posts) {
    if (!post || typeof post.id !== 'string' || selected.has(post.id)) error('Ungültiger Beitrag.');
    checkPost(post, lookup(post.id));
    selected.set(post.id, post);
  }
  const confirmed = new Map(toUI(snapshot).posts.map(post => [post.id, post]));
  checkArchive(confirmed, selected);
  const timezone = ui.settings?.timezone ?? zone;
  const zones = new Set([timezone]);
  new Intl.DateTimeFormat('de', {timeZone: timezone});
  const prepared = await prepareMedia(ui.posts, confirmed, snapshot, uploads);
  const posts = [];
  for (const p of ui.posts) {
    if (p.status === 'archived') {
      posts.push(structuredClone(previous.get(p.id)));
      continue;
    }
    const postZone = p.timeZone ?? timezone;
    if (!zones.has(postZone)) {
      new Intl.DateTimeFormat('de', {timeZone: postZone});
      zones.add(postZone);
    }
    const old = lookup(p.id);
    const instant = await resolveInstant(p, old, postZone, expected, client);
    const ids = await uploadMediaIds(prepared.get(p.id), snapshot, uploads, client);
    posts.push(savedPost(p, old, postZone, instant, ids));
  }
  const deletedCandidates = await Promise.all(
    snapshot.posts
      .filter(p => p.scheduleBinding && !selected.has(p.id))
      .map(async post => ({post: structuredClone(post), digest: await scheduleRestoreDigest(post)}))
  );
  const intended = scheduling(() =>
    validateState({
      schemaVersion: DATA_SCHEMA_VERSION,
      revision: ui.revision,
      settings: {...snapshot.settings, timezone},
      channels,
      posts
    })
  );
  const receipt = splitReceipt({...intended, media: snapshot.media});
  const channelMedia = ui.posts.some(p => Object.hasOwn(p, 'channelMediaItems'));
  return {intended, receipt, posts, deletedCandidates, channelMedia, expected};
}

export function verifySave(saved, {intended, receipt, posts}, snapshot, toUI) {
  if (
    !saved ||
    saved.revision !== intended.revision + 1 ||
    !saved.settings ||
    typeof saved.settings.timezone !== 'string'
  ) {
    error('Ungültige Serverantwort.', 'INVALID_RESPONSE');
  }
  let matches = false;
  try {
    matches = sameData(splitReceipt({...validateState(saved), media: saved.media}), receipt);
  } catch {
    /* A malformed response cannot acknowledge a write. */
  }
  if (!matches)
    error(
      'Die Speicherung wurde nicht eindeutig bestätigt. Bitte neu laden und Einträge prüfen.',
      'INVALID_RESPONSE'
    );
  toUI(saved);
  verifySavedMedia(posts, snapshot, saved);
}
