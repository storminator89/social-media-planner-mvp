import { CHANNELS, validatePost } from './model.js';
import { createPlannerClient, PlannerClientError } from './data-client/client.mjs';
import { LIMITS, validId } from './data-client/domain.mjs';
import { createTaktStore } from './data-client/takt-adapter.mjs';
import { normalizeIdeaTags } from './workflows/ideas.mjs';

const videoTypes = new Set(['video/mp4', 'video/webm']);
const knownRejections = new Set([
  'REVISION_CONFLICT', 'STATE_SCHEMA_CHANGED', 'SIGN_IN_REQUIRED', 'CROSS_ORIGIN_REQUEST',
  'INVALID_STATE', 'INVALID_JSON', 'PAYLOAD_TOO_LARGE', 'JSON_REQUIRED', 'INVALID_MEDIA',
  'MEDIA_LIMIT', 'MEDIA_UNAVAILABLE', 'UNSUPPORTED_MEDIA', 'INVALID_HEADER', 'UNKNOWN_MEDIA'
]);
const maximumAttempts = 3;
const maximumRemembered = 12;

function fail(message, code = 'INVALID_STUDIO_DRAFT', status = 400) {
  throw new PlannerClientError(message, status, code);
}

function draftText(value, limit, field) {
  if (typeof value !== 'string' || value.length > limit || !value.isWellFormed()) {
    fail(`${field} darf höchstens ${limit.toLocaleString('de-DE')} Zeichen enthalten.`);
  }
  return value;
}

// File type, size and the separate accessibility description are checked on every upload.
export function studioVideoCaptionOptional(channels,title) {
  return channels.length > 0 && channels.every(id => id === 'tiktok' ||
    id === 'youtube' && typeof title === 'string' && !!title.trim());
}

function prepareInput({
  id, title = '', caption = '', channels = [], channelTexts = {}, tags = [], file = null, altText = ''
} = {}) {
  validId(id, 'Entwurfs-ID');
  if (!Array.isArray(channels) || new Set(channels).size !== channels.length ||
      channels.some(id => !CHANNELS.some(channel => channel.id === id))) {
    fail('Wähle gültige Zielkanäle für den Entwurf.');
  }
  if (!channelTexts || typeof channelTexts !== 'object' || Array.isArray(channelTexts)) {
    fail('Überprüfe die Texte für die ausgewählten Kanäle.');
  }
  const variantTexts = Object.fromEntries([...channels].sort().filter(id => Object.hasOwn(channelTexts, id))
    .map(id => [id, draftText(channelTexts[id], LIMITS.body, 'Kanaltext')]));
  const text = draftText(caption, LIMITS.body, 'Beitragstext');
  if (!text.trim() && !Object.values(variantTexts).some(value => value.trim()) &&
      !(file && studioVideoCaptionOptional(channels,title))) {
    fail('Ergänze einen Beitragstext oder einen Text für einen ausgewählten Kanal.');
  }
  if (file !== null) {
    if (!(file instanceof File) || !videoTypes.has(file.type) || !file.name || file.name.length > 255 ||
        file.size < 1 || file.size > LIMITS.uploadBytes) {
      fail('Wähle ein MP4- oder WebM-Video bis 20 MiB.');
    }
    if (!channels.length) fail('Wähle einen Zielkanal für das Video.');
    if (!draftText(altText, 2000, 'Videobeschreibung').trim()) {
      fail('Ergänze eine Beschreibung für das Video.');
    }
  }
  return {
    id, file, altText: file ? altText : '',
    fields: {
      title: draftText(title, 200, 'Titel'),
      text,
      tags: normalizeIdeaTags(tags),
      channels: [...channels].sort(),
      variantTexts
    }
  };
}

export function storedMedia(receipt, file, alt) {
  if (!receipt || typeof receipt.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(receipt.id) ||
      receipt.url !== `/api/planner/media/${receipt.id}` || receipt.size !== file.size ||
      receipt.altText !== alt || receipt.filename !== file.name || receipt.mimeType !== file.type) {
    fail('Der Medien-Upload wurde nicht eindeutig bestätigt.', 'STUDIO_UPLOAD_UNCONFIRMED', 503);
  }
  return { id: receipt.id, url: receipt.url, alt, name: receipt.filename, type: receipt.mimeType };
}

function storedDraft(state, attempt) {
  const post = state.posts.find(item => item.id === attempt.id);
  if (!post) return false;
  const fields = {
    title: post.title, text: post.text, tags: post.tags, channels: [...post.channels].sort(),
    variantTexts: Object.fromEntries(Object.entries(post.variantTexts).sort(([a], [b]) => a.localeCompare(b)))
  };
  const asset = post.mediaItems[0];
  const mediaMatches = attempt.video
    ? post.mediaItems.length === 1 && attempt.media && asset.id === attempt.media.id &&
      asset.url === attempt.media.url && asset.alt === attempt.media.alt &&
      asset.name === attempt.media.name && asset.type === attempt.media.type
    : post.mediaItems.length === 0;
  if (post.status !== 'draft' || post.scheduledAt !== null || post.scheduledInstant !== null ||
      post.scheduleBinding !== null || post.cover !== null || Object.hasOwn(post, 'channelMediaItems') ||
      JSON.stringify(fields) !== JSON.stringify(attempt.fields) || !mediaMatches) {
    fail('Dieser Entwurf wurde inzwischen geändert. Öffne ihn in der Planung.', 'STUDIO_DRAFT_CHANGED', 409);
  }
  return true;
}

function checkPlanner(state, attempt) {
  if (attempt.fields.channels.some(id => !state.channels.some(channel => channel.id === id))) {
    fail('Ein Zielkanal ist im Arbeitsbereich nicht verfügbar.');
  }
  const variants = state.posts.reduce((count, item) => count + item.channels.length, attempt.fields.channels.length);
  if (state.posts.length >= LIMITS.posts || variants > LIMITS.variants) {
    fail('Das Beitrags- oder Kanallimit der Planung ist erreicht.', 'POST_LIMIT', 413);
  }
}

function draftFor(state, attempt) {
  checkPlanner(state, attempt);
  const draft = {
    id: attempt.id,
    ...attempt.fields,
    status: 'draft',
    timeZone: state.settings.timezone,
    scheduledAt: null,
    scheduledInstant: null,
    scheduleBinding: null,
    cover: null,
    mediaItems: attempt.media ? [attempt.media] : [],
    createdAt: attempt.createdAt,
    updatedAt: attempt.createdAt
  };
  const [issue] = validatePost(draft);
  if (issue) fail(issue);
  return draft;
}

function knownRejection(error) {
  return error instanceof PlannerClientError && error.status >= 400 && error.status < 500 &&
    knownRejections.has(error.code);
}

export function newStudioDraftId() {
  return 'studio-' + crypto.randomUUID();
}

export function createStudioDraftStore({ client = createPlannerClient({activeOnly:true}), clock = Date.now } = {}) {
  const planner = () => createTaktStore({ client, channels: CHANNELS, timezone: 'Europe/Berlin' });
  const remembered = new Map();
  const videoIdentities = new WeakMap();
  let saving = false;

  function remember({file, ...input}) {
    if (file && !videoIdentities.has(file)) videoIdentities.set(file, Symbol());
    const video = file ? videoIdentities.get(file) : null;
    const prior = remembered.get(input.id);
    if (prior) {
      if (prior.video !== video || prior.altText !== input.altText ||
          JSON.stringify(prior.fields) !== JSON.stringify(input.fields)) {
        fail('Dieser Speichervorgang gehört zu einem anderen Entwurfsstand.', 'STUDIO_DRAFT_CHANGED', 409);
      }
      return prior;
    }
    const attempt = { ...input, video, size: file?.size, createdAt: new Date(clock()).toISOString() };
    remembered.set(input.id, attempt);
    if (remembered.size > maximumRemembered) remembered.delete(remembered.keys().next().value);
    return attempt;
  }

  async function loadStudioChannels() {
    const state = await planner().load();
    return state.channels.map(({ id, name, enabled }) => ({ id, name, enabled }));
  }

  async function saveStudioDraft(input) {
    if (saving) fail('Der Entwurf wird bereits gespeichert.', 'BUSY', 409);
    const prepared = prepareInput(input);
    const attempt = remember(prepared);
    const store = planner();
    const confirmed = () => {
      attempt.confirmed = true;
      attempt.revision = store.plannerRevision;
      return { id: attempt.id };
    };
    saving = true;
    try {
      let state = await store.load();
      if (storedDraft(state, attempt)) return confirmed();
      if (attempt.confirmed || attempt.uncertainSave) {
        fail('Prüfe den letzten Speichervorgang in den Takt-Entwürfen.', 'STUDIO_SAVE_UNCONFIRMED', 503);
      }
      if (prepared.file && !attempt.media) {
        // The channel and capacity checks precede any upload. Validate the complete
        // draft only with its actual saved video, which can replace the caption.
        checkPlanner(state, attempt);
        if (attempt.uncertainUpload) {
          fail('Der letzte Video-Upload wartet auf Bestätigung.', 'STUDIO_UPLOAD_UNCONFIRMED', 503);
        }
        try {
          attempt.media = storedMedia(await client.uploadMedia(prepared.file, attempt.altText), prepared.file, attempt.altText);
        } catch (error) {
          if (knownRejection(error)) throw error;
          attempt.uncertainUpload = true;
          fail('Der Video-Upload ist unklar. Du kannst das Video im Studio herunterladen.', 'STUDIO_UPLOAD_UNCONFIRMED', 503);
        }
        state = await store.load();
      }
      for (let index = 0; index < maximumAttempts; index++) {
        if (storedDraft(state, attempt)) return confirmed();
        const draft = draftFor(state, attempt);
        try {
          const result = await store.save({ ...state, posts: [...state.posts, draft] });
          if (storedDraft(result, attempt)) return confirmed();
          fail('Der Entwurf fehlt in der Serverantwort.', 'INVALID_RESPONSE', 503);
        } catch (error) {
          if (knownRejection(error) && error.code !== 'REVISION_CONFLICT') throw error;
          if (!knownRejection(error)) attempt.uncertainSave = true;
          state = await store.load();
          if (storedDraft(state, attempt)) return confirmed();
          if (attempt.uncertainSave) {
            fail('Der Ausgang der Speicherung ist unklar. Prüfe die Takt-Entwürfe.', 'STUDIO_SAVE_UNCONFIRMED', 503);
          }
        }
      }
      fail('Die Planung wurde gleichzeitig geändert. Versuche die Speicherung erneut.', 'REVISION_CONFLICT', 409);
    } finally {
      saving = false;
    }
  }

  // Only a confirmed draft may link to the upload review. Keep the optional
  // provider code off the initial Studio page and never send media from here.
  async function studioTikTokHandoff(id, {loadHistory, listManual} = {}) {
    const attempt = remembered.get(id);
    if (!attempt?.confirmed || !attempt.media || attempt.size > 8 * 1024 * 1024 ||
        !attempt.fields.channels.includes('tiktok')) return null;
    try {
      const {loadSocialHistory} = await import('./publication-journal.js');
      const {readyProviders, receipts, hasMore} = await (loadHistory ?? loadSocialHistory)();
      if (!readyProviders.includes('tiktok') || hasMore !== false) return null;
      const {createManualPublicationClient} = await import('./manual-publication.js');
      const {editorialHandoff} = await import('./editorial-handoff.js');
      const store = planner();
      const [manual, state] = await Promise.all([listManual ? listManual() : createManualPublicationClient().list(), store.load()]);
      if (state.revision !== attempt.revision || !storedDraft(state, attempt) ||
          store.getStoredMediaSize(attempt.media.id) !== attempt.size ||
          manual.some(row => row.postId === id && row.channelId === 'tiktok')) return null;
      const [choice] = editorialHandoff(state, id, {
        readyProviders, social: receipts, channelId: 'tiktok', getStoredMediaSize: store.getStoredMediaSize
      });
      return choice?.provider === 'tiktok' ? choice.socialHref ?? null : null;
    } catch {
      // Offline or unavailable provider history never invalidates the saved draft.
      return null;
    }
  }

  return { loadStudioChannels, saveStudioDraft, studioTikTokHandoff };
}

export const { loadStudioChannels, saveStudioDraft, studioTikTokHandoff } = createStudioDraftStore();
