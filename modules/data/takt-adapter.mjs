import {normalizeChannelMediaItems} from '../workflows/media-items.mjs';
import {DATA_SCHEMA_VERSION, LIMITS, validateState, planningBytes} from './domain.mjs';
import {scheduleRestoreDigest} from '../workflows/posting-schedules.mjs';
import {createPlannerClient} from './client.mjs';
import {prepareSave, verifySave} from './planner-save.mjs';
import {projectPlanner, galleryItem} from './planner-projection.mjs';
import {
  error,
  scheduling,
  sameData,
  splitReceipt,
  snapshotBookkeepingValid,
  confirmsChange,
  uncertainWrite
} from './planner-receipts.mjs';
import {createPlannerPreviews} from './planner-previews.mjs';

/** Optional bridge for the simple Takt UI. Its zone must be visible in the UI.
 * normalizeState must preserve media.id/url from this adapter, not require dataUrl.
 * Unsupported richer state is rejected rather than silently flattened on save.
 */
export function createTaktStore({
  activeOnly = false,
  client = createPlannerClient({activeOnly}),
  timezone,
  channels,
  onTimezone = () => {}
}) {
  if (!timezone) error('Eine sichtbare IANA-Zeitzone ist erforderlich.', 'TIMEZONE_REQUIRED');
  new Intl.DateTimeFormat('de', {timeZone: timezone}).format();
  let snapshot = null,
    currentZone = timezone,
    busy = false,
    reloadReason = null,
    pendingDelete = null;
  const uploadedImages = new Map();
  const requiresReload = () => reloadReason !== null;
  const toUI = state => projectPlanner(state, definitions, currentZone);
  const previews = createPlannerPreviews({
    getSnapshot: () => snapshot,
    isBusy: () => busy,
    requiresReload,
    toUI,
    channels,
    commit
  });

  // The UI's short Undo needs canonical metadata absent from its projection.
  // Session-local, bounded, expiring cache. Only confirmed deletes enter it.
  const deletedPosts = new Map();
  function pruneDeleted() {
    for (const [id, item] of deletedPosts) if (item.expiresAt <= Date.now()) deletedPosts.delete(id);
  }
  function rememberDeleted(before, saved) {
    const present = new Set(saved.posts.map(post => post.id));
    for (const post of before.posts)
      if (!present.has(post.id))
        deletedPosts.set(post.id, {post: structuredClone(post), expiresAt: Date.now() + 60000});
    for (const id of present) deletedPosts.delete(id);
    while (deletedPosts.size > 100) deletedPosts.delete(deletedPosts.keys().next().value);
  }
  const definitions = channels.map(c => ({
    id: c.id,
    platform: c.platform ?? c.id,
    name: c.name,
    handle: c.handle ?? '',
    color: c.color ?? '#64748b',
    enabled: true,
    connectionStatus: 'manual',
    postingSchedule: null
  }));
  // Keep the freshly archived rows until the exact write receipt has been
  // checked. Subsequent saves must only carry the active working set.
  let archiveCache = null;
  // The UI projection omits status notes and some media. Compare both the
  // visible draft and the canonical state before deriving a new mutation.
  function requireSavedState(ui, code, message, {checkBookkeeping = false} = {}) {
    if (busy) error('Speicherung läuft noch.', 'BUSY');
    if (requiresReload()) error(message, 'RELOAD_REQUIRED');
    if (!snapshot) error('Planer zuerst laden.', 'NOT_LOADED');
    if (ui?.revision !== snapshot.revision) error('Planung geändert. Neu laden.', 'REVISION_CONFLICT', 409);
    if (!sameData(ui, toUI(snapshot))) error('Änderungen zuerst speichern.', code);
    const verified = scheduling(() => validateState(snapshot));
    if (
      (checkBookkeeping && !snapshotBookkeepingValid(snapshot)) ||
      !sameData(splitReceipt(snapshot), splitReceipt({...verified, media: snapshot.media}))
    )
      error('Planung zuerst neu laden.', code);
  }

  function activeSnapshot(saved) {
    if (!Number.isSafeInteger(saved.capabilities?.archiveCount)) return saved;
    archiveCache = null;
    return {...saved, posts: saved.posts.filter(post => post.stage !== 'archived')};
  }

  // Every canonical mutation has the same busy fence and verification step.
  // An ambiguous result blocks later changes until a verified reload succeeds.
  async function commit(intended, message, {strict = false, archive = false} = {}) {
    busy = true;
    let saved,
      received = false;
    try {
      try {
        saved = await client.save(intended);
        received = true;
        if (!confirmsChange(saved, snapshot, intended, strict)) error(message, 'INVALID_RESPONSE');
        toUI(saved);
      } catch (cause) {
        if (uncertainWrite(cause, received)) reloadReason = message;
        throw cause;
      }
      snapshot = archive ? activeSnapshot(saved) : saved;
      currentZone = saved.settings.timezone;
      onTimezone(currentZone);
      return toUI(snapshot);
    } finally {
      busy = false;
    }
  }

  async function restoreUndo(loaded) {
    const candidates = await Promise.all(
      [...deletedPosts.values()]
        .filter(item => item.post.scheduleBinding && item.expiresAt > Date.now())
        .map(async item => ({...item, digest: await scheduleRestoreDigest(item.post)}))
    );
    if (pendingDelete && pendingDelete.expiresAt > Date.now()) {
      candidates.push(...pendingDelete.candidates.map(item => ({...item, expiresAt: pendingDelete.expiresAt})));
    }
    deletedPosts.clear();
    for (const candidate of candidates) {
      const proof = loaded.restoreProofs?.find(
        item =>
          item.postId === candidate.post.id &&
          item.payloadDigest === candidate.digest &&
          item.expiresAt * 1000 > Date.now()
      );
      if (proof && !loaded.posts.some(post => post.id === candidate.post.id)) {
        deletedPosts.set(candidate.post.id, {
          post: structuredClone(candidate.post),
          expiresAt: Math.min(candidate.expiresAt, proof.expiresAt * 1000)
        });
      }
    }
  }

  let usageSource, usage;
  return {
    ...previews.actions,
    get timezone() {
      return currentZone;
    },
    get mutationRequiresReload() {
      return requiresReload();
    },
    get plannerRevision() {
      return snapshot?.revision ?? null;
    },
    get archiveCount() {
      return snapshot?.capabilities?.archiveCount ?? null;
    },
    get usage() {
      if (!snapshot) return null;
      if (usageSource === snapshot) return usage;
      const {posts, media, capabilities} = snapshot;
      usageSource = snapshot;
      return (usage = Object.freeze({
        posts: posts.length,
        variants: posts.reduce((n, p) => n + p.variants.length, 0),
        planBytes: planningBytes(snapshot),
        mediaCount: media.length,
        mediaTotalBytes: media.reduce((n, m) => n + m.size, 0),
        limits: capabilities?.limits ?? LIMITS
      }));
    },
    async readArchive({query, channel, tag, offset, signal, cache = true}) {
      if (!snapshot || busy || requiresReload()) error('Planung neu laden.', 'RELOAD_REQUIRED');
      const current = snapshot;
      const page = await client.archive({query, channel, tag, offset, revision: current.revision}, signal);
      if (signal?.aborted || snapshot !== current || page?.revision !== current.revision)
        error('Planung geändert. Bitte neu laden.', 'REVISION_CONFLICT', 409);
      if (
        !Array.isArray(page.posts) ||
        page.posts.length > 12 ||
        !Number.isSafeInteger(page.total) ||
        page.total < page.posts.length ||
        page.offset !== offset ||
        page.limit !== 12 ||
        !Array.isArray(page.tags) ||
        page.tags.some(t => typeof t !== 'string') ||
        page.posts.some(p => p.stage !== 'archived')
      )
        error('Archivantwort ungültig.', 'INVALID_RESPONSE');
      const source = {...current, posts: page.posts};
      const verified = validateState(source);
      if (!sameData(splitReceipt(source), splitReceipt({...verified, media: source.media})))
        error('Archivdaten nicht bestätigt.', 'INVALID_RESPONSE');
      const posts = toUI(source).posts;
      if (cache) archiveCache = {source: current, posts: page.posts};
      return {...page, posts};
    },
    get galleryVideos() {
      return (snapshot?.media ?? [])
        .filter(m => ['video/mp4', 'video/webm'].includes(m.mimeType))
        .map(galleryItem);
    },
    get galleryImages() {
      return (snapshot?.media ?? [])
        .filter(
          m =>
            (['image/jpeg', 'image/webp', 'image/png'].includes(m.mimeType) && m.altText?.trim()) ||
            (m.mimeType === 'image/png' && /^Takt-KI-.*\.png$/.test(m.filename))
        )
        .map(galleryItem);
    },
    rememberGalleryImage(media) {
      if (!snapshot || busy) error('Mediathek bitte neu laden.', 'BUSY');
      usageSource = null;
      const index = snapshot.media.findIndex(m => m.id === media.id);
      if (index === -1) snapshot.media.unshift(structuredClone(media));
      else snapshot.media[index] = structuredClone(media);
    },
    getStoredMediaSize(id) {
      return snapshot?.media.find(item => item.id === id)?.size ?? null;
    },
    async load() {
      if (busy) error('Speicherung läuft noch.', 'BUSY');
      busy = true;
      try {
        pruneDeleted();
        const loaded = await client.load();
        if (requiresReload()) {
          const verified = scheduling(() => validateState(loaded));
          if (
            !Number.isSafeInteger(loaded.revision) ||
            loaded.revision < 0 ||
            !snapshotBookkeepingValid(loaded, snapshot) ||
            !sameData(splitReceipt(loaded), splitReceipt({...verified, media: loaded.media}))
          ) {
            error('Ladeantwort nicht bestätigt.', 'INVALID_RESPONSE');
          }
        }
        const zone = loaded.revision === 0 ? timezone : loaded.settings.timezone;
        const state = projectPlanner(loaded, definitions, zone);
        await restoreUndo(loaded);
        // Only reuse an upload while its receipt is still present in storage.
        const media = new Map(loaded.media.map(item => [item.id, item]));
        for (const [key, item] of uploadedImages) {
          if (!sameData(media.get(item.id), item)) uploadedImages.delete(key);
        }
        previews.clear();
        pendingDelete = null;
        archiveCache = null;
        reloadReason = null;
        snapshot = loaded;
        currentZone = zone;
        onTimezone(currentZone);
        return state;
      } finally {
        busy = false;
      }
    },
    /** Change only referenced, canonical media IDs on an unchanged saved draft. */
    async changeChannelMedia(ui, {postId, channelMediaItems} = {}) {
      requireSavedState(ui, 'CHANNEL_MEDIA_STATE_CHANGED', 'Neu laden und Planung prüfen.');
      const source = snapshot.posts.find(p => p.id === postId);
      if (
        !source ||
        source.stage !== 'draft' ||
        source.scheduledAt !== null ||
        source.scheduleBinding !== null ||
        source.variants.length < 2 ||
        source.variants.some(
          v => v.status !== 'draft' || v.scheduledAt !== null || v.publishedAt !== null || v.publishedUrl !== null
        )
      )
        error(
          'Nur gespeicherte Entwürfe mit mehreren Kanälen unterstützen eigene Medien.',
          'CHANNEL_MEDIA_NOT_ALLOWED'
        );
      const selected = source.variants.map(v => v.channelId);
      const primary = Object.getOwnPropertyDescriptor(channelMediaItems ?? {}, selected[0])?.value;
      let map;
      try {
        map = normalizeChannelMediaItems(channelMediaItems, selected, primary);
      } catch (cause) {
        error(cause.message, 'INVALID_MEDIA');
      }
      const referenced = new Set(snapshot.posts.flatMap(p => p.variants.flatMap(v => v.mediaIds)));
      for (const item of Object.values(map).flat()) {
        const m = snapshot.media.find(m => m.id === item.id);
        if (
          !m ||
          !referenced.has(item.id) ||
          !item.alt.trim() ||
          !sameData([item.url, item.alt, item.name, item.type], [m.url, m.altText, m.filename, m.mimeType])
        )
          error('Medienreferenz oder Metadaten nicht bestätigt.', 'INVALID_MEDIA');
      }
      const intended = structuredClone(snapshot);
      delete intended.media;
      delete intended.capabilities;
      delete intended.restoreProofs;
      delete intended.updatedAt;
      intended.posts
        .find(p => p.id === postId)
        .variants.forEach(v => {
          v.mediaIds = map[v.channelId].map(item => item.id);
        });
      const canonical = scheduling(() => validateState(intended));
      if (new TextEncoder().encode(JSON.stringify(canonical)).byteLength > LIMITS.planBytes)
        error('Speichergrenze erreicht.', 'CHANNEL_MEDIA_LIMIT', 413);
      return commit(canonical, 'Kanalmedien nicht bestätigt. Neu laden und prüfen.');
    },
    /** Reuse one saved idea without consuming its identity or reconstructing history. */
    async reuseIdea(ui, {postId} = {}) {
      requireSavedState(ui, 'IDEA_STATE_CHANGED', 'Neu laden und Entwürfe prüfen.', {checkBookkeeping: true});
      const source = snapshot.posts.find(p => p.id === postId);
      if (
        !source ||
        source.stage !== 'idea' ||
        source.variants.length ||
        source.scheduledAt !== null ||
        source.scheduleBinding !== null ||
        source.cover !== null ||
        (!source.title.trim() && !source.body.trim())
      )
        error('Nur eine gespeicherte Idee ohne Kanäle, Medien oder Termin ist möglich.', 'IDEA_REQUIRED');
      if (snapshot.posts.length >= LIMITS.posts)
        error('Die Planung ist voll. Bitte Beiträge archivieren.', 'IDEA_LIMIT');
      const ids = new Set(snapshot.posts.flatMap(p => [p.id, ...p.variants.map(v => v.id)])),
        copyId = crypto.randomUUID();
      if (ids.has(copyId)) error('Neue ID nicht verfügbar.', 'IDEA_ID_COLLISION');
      const intended = structuredClone(snapshot);
      delete intended.media;
      delete intended.capabilities;
      delete intended.restoreProofs;
      delete intended.updatedAt;
      const now = new Date().toISOString();
      intended.posts.push({
        ...structuredClone(source),
        id: copyId,
        stage: 'draft',
        createdAt: now,
        updatedAt: now
      });
      // Validate without using its normalized copy: existing records stay exact.
      scheduling(() => validateState(intended));
      if (new TextEncoder().encode(JSON.stringify(intended)).byteLength > LIMITS.planBytes)
        error('Speichergrenze erreicht.', 'IDEA_LIMIT', 413);
      const state = await commit(intended, 'Neuer Entwurf nicht bestätigt. Neu laden und prüfen.', {strict: true});
      return {state, copyId};
    },
    /** Canonical archive actions; the read-only UI never supplies variant history. */
    async archiveAction(ui, {postId, action} = {}) {
      requireSavedState(ui, 'ARCHIVE_STATE_CHANGED', 'Neu laden und Archiv prüfen.');
      const source =
        snapshot.posts.find(p => p.id === postId) ??
        (action === 'copy' && archiveCache?.source === snapshot
          ? archiveCache.posts.find(p => p.id === postId)
          : null);
      if (
        !source ||
        !['archive', 'copy'].includes(action) ||
        (action === 'archive' ? !['draft', 'planned'].includes(source.stage) : source.stage !== 'archived')
      )
        error('Archivaktion nicht verfügbar.', 'ARCHIVE_NOT_ALLOWED');
      const intended = structuredClone(snapshot);
      delete intended.media;
      delete intended.capabilities;
      delete intended.restoreProofs;
      delete intended.updatedAt;
      let copyId = null;
      if (action === 'archive') {
        const post = intended.posts.find(p => p.id === postId);
        post.stage = 'archived';
        post.scheduleBinding = null;
      } else {
        if (
          snapshot.posts.length >= LIMITS.posts ||
          snapshot.posts.reduce((n, p) => n + p.variants.length, 0) + source.variants.length > LIMITS.variants
        )
          error('Beitrags- oder Variantenlimit erreicht.', 'ARCHIVE_LIMIT');
        const ids = new Set(snapshot.posts.flatMap(p => [p.id, ...p.variants.map(v => v.id)]));
        const fresh = () => {
          const id = crypto.randomUUID();
          if (ids.has(id)) error('Neue ID nicht verfügbar.', 'ARCHIVE_ID_COLLISION');
          ids.add(id);
          return id;
        };
        const copy = structuredClone(source);
        copy.id = fresh();
        copyId = copy.id;
        copy.stage = 'draft';
        copy.scheduleBinding = null;
        copy.scheduledAt = null;
        copy.createdAt = new Date().toISOString();
        copy.variants = copy.variants.map(v => ({
          ...v,
          id: fresh(),
          status: 'draft',
          scheduledAt: null,
          publishedAt: null,
          publishedUrl: null,
          statusNote: ''
        }));
        intended.posts.push(copy);
      }
      const canonical = scheduling(() => validateState(intended));
      if (planningBytes(canonical, Number.isSafeInteger(snapshot.capabilities?.archiveCount)) > LIMITS.planBytes)
        error('Speichergrenze erreicht.', 'ARCHIVE_LIMIT', 413);
      const state = await commit(canonical, 'Archivaktion nicht bestätigt. Neu laden und prüfen.', {
        archive: true
      });
      return {state, copyId};
    },
    /** Split only an unchanged, saved draft. Never reconstruct moved variants
     * from the UI: that projection deliberately omits canonical status notes. */
    async splitDraft(ui, {postId} = {}) {
      if (requiresReload()) error(reloadReason, 'RELOAD_REQUIRED');
      if (busy) error('Speicherung läuft noch.', 'BUSY');
      if (!snapshot) error('Planer zuerst laden.', 'NOT_LOADED');
      if (ui?.revision !== snapshot.revision)
        error('Die Planung wurde inzwischen geändert. Bitte neu laden.', 'REVISION_CONFLICT', 409);
      if (!sameData(ui, toUI(snapshot)))
        error('Speichere deine Änderungen vor dem Aufteilen.', 'SPLIT_STATE_CHANGED');
      const source = snapshot.posts.find(post => post.id === postId);
      if (
        !source ||
        source.stage !== 'draft' ||
        source.scheduledAt !== null ||
        source.scheduleBinding !== null ||
        source.variants.length < 2 ||
        source.variants.some(
          v => v.status !== 'draft' || v.scheduledAt !== null || v.publishedAt !== null || v.publishedUrl !== null
        )
      )
        error(
          'Nur gespeicherte Entwürfe ohne Termin mit mehreren Kanälen lassen sich aufteilen.',
          'SPLIT_NOT_ALLOWED'
        );
      if (
        snapshot.posts.length + source.variants.length - 1 > LIMITS.posts ||
        snapshot.posts.reduce((count, post) => count + post.variants.length, 0) > LIMITS.variants
      )
        error('Das Beitrags- oder Variantenlimit würde überschritten.', 'SPLIT_LIMIT');
      const ids = new Set(snapshot.posts.map(post => post.id));
      const pieces = source.variants.map((variant, index) => {
        const id = index === 0 ? source.id : crypto.randomUUID();
        if (index && ids.has(id))
          error('Eine neue Beitrags-ID konnte nicht erstellt werden.', 'SPLIT_ID_COLLISION');
        ids.add(id);
        return {...structuredClone(source), id, variants: [structuredClone(variant)]};
      });
      const intended = {
        schemaVersion: DATA_SCHEMA_VERSION,
        revision: snapshot.revision,
        settings: structuredClone(snapshot.settings),
        channels: structuredClone(snapshot.channels),
        posts: snapshot.posts.flatMap(post => (post.id === source.id ? pieces : [structuredClone(post)]))
      };
      if (new TextEncoder().encode(JSON.stringify(intended)).byteLength > LIMITS.planBytes)
        error('Die aufgeteilten Entwürfe überschreiten die Speichergrenze.', 'SPLIT_LIMIT', 413);
      return commit(intended, 'Die Aufteilung wurde nicht eindeutig bestätigt. Bitte neu laden und prüfen.');
    },
    async save(ui, {expectedInstants = null, requireFuture = false} = {}) {
      if (requiresReload()) error(reloadReason, 'RELOAD_REQUIRED');
      if (busy) error('Speicherung läuft noch.', 'BUSY');
      if (!snapshot) error('Planer zuerst laden.', 'NOT_LOADED');
      busy = true;
      try {
        pruneDeleted();
        const plan = await prepareSave(
          ui,
          {expectedInstants, requireFuture},
          {
            snapshot,
            definitions,
            deletedPosts,
            client,
            uploads: uploadedImages,
            toUI,
            zone: currentZone
          }
        );
        // Resolve all rows before testing a time-sensitive CSV preview again.
        if (requireFuture) {
          const now = Date.now();
          if (Object.values(plan.expected).some(instant => Date.parse(instant) <= now)) {
            error('Ein CSV-Termin ist inzwischen vergangen. Nichts importiert.', 'IMPORT_TIME_ELAPSED');
          }
        }
        let saved,
          received = false;
        try {
          saved = await client.save(plan.intended);
          received = true;
          verifySave(saved, plan, snapshot, toUI);
        } catch (cause) {
          if (uncertainWrite(cause, received)) {
            if (plan.channelMedia)
              reloadReason = 'Speicherung nicht bestätigt. Bitte neu laden und Kanalmedien prüfen.';
            if (plan.expected !== null)
              reloadReason = 'Der Import wurde nicht eindeutig bestätigt. Bitte neu laden und Einträge prüfen.';
            if (plan.deletedCandidates.length && !pendingDelete) {
              pendingDelete = {candidates: plan.deletedCandidates.slice(0, 100), expiresAt: Date.now() + 60000};
            }
          }
          throw cause;
        }
        pendingDelete = null;
        rememberDeleted(snapshot, saved);
        snapshot = saved;
        currentZone = saved.settings.timezone;
        onTimezone(currentZone);
        return toUI(saved);
      } finally {
        // Uploads can succeed independently even if the final write fails.
        usageSource = null;
        busy = false;
      }
    }
  };
}
