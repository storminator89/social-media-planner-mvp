import {prepareDraftSeries} from '../workflows/draft-series.mjs';
import {prepareDateShift} from '../workflows/date-shift.mjs';
import {prepareDraftReplace} from '../workflows/draft-replace.mjs';
import {prepareDraftLabels} from '../workflows/draft-labels.mjs';
import {prepareReturnDrafts} from '../workflows/return-drafts.mjs';
import {prepareQueueReflow} from '../workflows/queue-reflow.mjs';
import {prepareQueueSwap} from '../workflows/queue-swap.mjs';
import {prepareQueuePriority} from '../workflows/queue-priority.mjs';
import {prepareDraftBatch} from '../workflows/draft-batch.mjs';
import {DATA_SCHEMA_VERSION, LIMITS, planningBytes, validateState} from './domain.mjs';
import {validateScheduleChanges} from '../workflows/posting-schedules.mjs';
import {canonicalSnapshot, error, sameData, scheduling} from './planner-receipts.mjs';
import {galleryItem} from './planner-projection.mjs';

function payload({revision, settings, channels, posts}) {
  return {schemaVersion: DATA_SCHEMA_VERSION, revision, settings, channels, posts};
}

function checkSize(intended, kind) {
  if (new TextEncoder().encode(JSON.stringify(intended)).byteLength > LIMITS.planBytes) {
    error(
      kind === 'BATCH' ? 'Die Stapelplanung überschreitet die Speichergrenze.' : 'Speichergrenze erreicht.',
      kind + '_LIMIT',
      413
    );
  }
}

function archiveSelection(snapshot, postIds) {
  if (
    !Array.isArray(postIds) ||
    !postIds.length ||
    postIds.length > 100 ||
    postIds.some(id => typeof id !== 'string') ||
    new Set(postIds).size !== postIds.length
  ) {
    error('Wähle eindeutige gespeicherte Entwürfe.', 'ARCHIVE_SELECTION_REQUIRED');
  }
  canonicalSnapshot(snapshot, 'ARCHIVE_STATE_CHANGED');
  const intended = structuredClone(payload(snapshot));
  const media = new Map(snapshot.media.map(m => [m.id, m]));
  const entries = postIds.map(postId => {
    const post = intended.posts.find(p => p.id === postId);
    if (
      !post ||
      post.stage !== 'draft' ||
      post.scheduledAt !== null ||
      post.scheduleBinding !== null ||
      post.variants.some(
        v => v.status !== 'draft' || v.scheduledAt !== null || v.publishedAt !== null || v.publishedUrl !== null
      )
    ) {
      error('Nur gespeicherte Entwürfe ohne Termin sind möglich.', 'ARCHIVE_DRAFT_REQUIRED');
    }
    post.stage = 'archived';
    const channels = post.variants.map(v => ({
      channelId: v.channelId,
      text: v.body,
      inheritsBody: v.inheritsBody,
      mediaItems: v.mediaIds.map(id => {
        if (!media.has(id)) error('Ein gespeichertes Medium fehlt.', 'ARCHIVE_STATE_CHANGED');
        return galleryItem(media.get(id));
      })
    }));
    return {postId, title: post.title, text: post.body, tags: [...post.tags], channels};
  });
  scheduling(() => validateState(intended));
  if (planningBytes(intended, Number.isSafeInteger(snapshot.capabilities?.archiveCount)) > LIMITS.planBytes) {
    error('Speichergrenze erreicht.', 'ARCHIVE_LIMIT', 413);
  }
  return {intended, entries};
}

// Only the public preview leaves this closure. Each operation has its own
// single-use ticket, invalidated before validation and never replayed on error.
export function createPlannerPreviews({getSnapshot, isBusy, requiresReload, toUI, channels, commit}) {
  const pending = new Map();
  function checkReady() {
    if (isBusy()) error('Speicherung läuft noch.', 'BUSY');
    if (requiresReload()) error('Neu laden und Planung prüfen.', 'RELOAD_REQUIRED');
  }
  function begin(ui, kind) {
    checkReady();
    pending.delete(kind);
    const snapshot = getSnapshot();
    if (!snapshot) error('Planer zuerst laden.', 'NOT_LOADED');
    if (ui?.revision !== snapshot.revision) error('Planung geändert. Neu laden.', 'REVISION_CONFLICT', 409);
    if (!sameData(ui, toUI(snapshot))) error('Änderungen zuerst speichern.', kind + '_STATE_CHANGED');
    return snapshot;
  }
  function stage(kind, snapshot, intended, fields) {
    const preview = {token: crypto.randomUUID(), revision: snapshot.revision, ...fields};
    pending.set(kind, {preview: structuredClone(preview), intended, source: structuredClone(snapshot)});
    return preview;
  }
  function take(kind, ui, preview) {
    checkReady();
    const ticket = pending.get(kind);
    pending.delete(kind);
    if (!ticket || !sameData(preview, ticket.preview)) error('Auswahl erneut prüfen.', kind + '_PREVIEW_CHANGED');
    const snapshot = getSnapshot();
    if (
      !snapshot ||
      ui?.revision !== snapshot.revision ||
      !sameData(snapshot, ticket.source) ||
      !sameData(ui, toUI(snapshot))
    ) {
      error('Planung geändert. Auswahl erneut prüfen.', kind + '_STATE_CHANGED');
    }
    return ticket;
  }
  function cancel(kind, preview) {
    const ticket = pending.get(kind);
    if (!isBusy() && ticket && ticket.preview.token === preview?.token) pending.delete(kind);
  }

  function previewChange(kind, ui, prepare, options) {
    const snapshot = begin(ui, kind);
    if (!['PRIORITY', 'REFLOW'].includes(kind)) canonicalSnapshot(snapshot, kind + '_STATE_CHANGED');
    const {next, entries, unchanged} = scheduling(() => prepare(snapshot, options));
    const intended = payload(next);
    if (['RETURN', 'REFLOW'].includes(kind)) scheduling(() => validateState(intended));
    checkSize(intended, kind);
    if (kind === 'SHIFT') scheduling(() => validateState(intended));
    const fields = kind === 'RETURN' ? {} : options;
    return stage(kind, snapshot, intended, {...fields, entries, ...(kind === 'REFLOW' ? {unchanged} : {})});
  }

  async function applyChange(kind, ui, preview, message) {
    const {intended, preview: approved} = take(kind, ui, preview);
    const snapshot = getSnapshot();
    if (kind === 'SHIFT') {
      const {postIds, days} = approved;
      const checked = scheduling(() => prepareDateShift(snapshot, {postIds, days}));
      if (!sameData(checked.entries, approved.entries)) error('Termine erneut prüfen.', 'SHIFT_PREVIEW_CHANGED');
      scheduling(() => validateState(intended));
    }
    if (['RETURN', 'REFLOW'].includes(kind)) {
      const now = new Date().toISOString();
      if (
        kind === 'REFLOW' &&
        approved.entries.some(
          e => Date.parse(e.from.instant) <= Date.parse(now) || Date.parse(e.to.instant) <= Date.parse(now)
        )
      ) {
        error('Ein Termin ist inzwischen verstrichen. Neu prüfen.', 'PAST_TIME');
      }
      scheduling(() => validateState(intended, now));
      scheduling(() => validateScheduleChanges(intended, snapshot, now));
      checkSize(intended, kind);
    } else if (['PRIORITY', 'SHIFT', 'SWAP'].includes(kind)) {
      scheduling(() => validateScheduleChanges(intended, snapshot));
    }
    return commit(intended, message);
  }

  function stageBatch(snapshot, {next, entries, skipped}, series = false) {
    const media = new Map(snapshot.media.map(item => [item.id, item]));
    for (const entry of entries) {
      const source = next.posts.find(post => post.id === entry.postId);
      for (const variant of source.variants) {
        const limit = channels.find(channel => channel.id === variant.channelId)?.limit;
        if (limit && Array.from(variant.body).length > limit)
          error('Ein ausgewählter Kanaltext ist zu lang.', 'BATCH_CONTENT_REQUIRED');
        if (variant.mediaIds.some(id => !media.get(id)?.altText?.trim())) {
          error('Ergänze den Alternativtext des gespeicherten Bilds.', 'BATCH_CONTENT_REQUIRED');
        }
      }
    }
    const intended = payload(next);
    checkSize(intended, 'BATCH');
    return stage('BATCH', snapshot, intended, {
      entries,
      ...(skipped ? {skipped} : {}),
      ...(series ? {series: true} : {})
    });
  }

  const actions = {
    previewArchiveDrafts(ui, {postIds} = {}) {
      const snapshot = begin(ui, 'ARCHIVE');
      const {intended, entries} = archiveSelection(snapshot, postIds);
      return stage('ARCHIVE', snapshot, intended, {entries});
    },
    cancelArchiveDrafts(preview) {
      if (sameData(preview, pending.get('ARCHIVE')?.preview)) cancel('ARCHIVE', preview);
    },
    async archiveDrafts(ui, preview) {
      const {intended} = take('ARCHIVE', ui, preview);
      return commit(intended, 'Archivierung nicht bestätigt. Neu laden und prüfen.', {
        strict: true,
        archive: true
      });
    },
    previewDraftBatch(ui, {postIds, allowPartial = false} = {}) {
      const snapshot = begin(ui, 'BATCH');
      return stageBatch(
        snapshot,
        scheduling(() => prepareDraftBatch(snapshot, {postIds, allowPartial}))
      );
    },
    previewDraftSeries(ui, options) {
      if (isBusy()) error('Speicherung läuft noch.', 'BUSY');
      pending.delete('BATCH');
      const snapshot = getSnapshot();
      if (requiresReload() || !snapshot || !sameData(ui, toUI(snapshot)))
        error('Planung geändert. Bitte neu laden.', 'BATCH_STATE_CHANGED');
      const plan = scheduling(() => prepareDraftSeries(snapshot, options));
      scheduling(() => validateState(plan.next));
      return stageBatch(snapshot, plan, true);
    },
    cancelDraftSeries(preview) {
      if (pending.get('BATCH')?.preview.series) cancel('BATCH', preview);
    },
    async scheduleDraftBatch(ui, preview) {
      const {intended, preview: approved} = take('BATCH', ui, preview);
      if (!approved.entries.length) error('Für die Auswahl ist kein Termin frei.', 'BATCH_NO_SLOT');
      if (approved.series && approved.entries.some(e => Date.parse(e.instant) <= Date.now())) {
        error('Ein Termin ist inzwischen vergangen. Vorschau aktualisieren.', 'SERIES_PAST');
      }
      scheduling(() => validateScheduleChanges(intended, getSnapshot()));
      return commit(
        intended,
        'Die Stapelplanung wurde nicht eindeutig bestätigt. Bitte neu laden und Termine prüfen.'
      );
    },
    previewDraftLabels(ui, {postIds, add, remove} = {}) {
      return previewChange('LABELS', ui, prepareDraftLabels, {postIds, add, remove});
    },
    cancelDraftLabels(preview) {
      cancel('LABELS', preview);
    },
    async applyDraftLabels(ui, preview) {
      return applyChange('LABELS', ui, preview, 'Label-Änderung nicht bestätigt. Neu laden und Labels prüfen.');
    },
    previewDraftReplace(ui, {postIds, find, replace, scope} = {}) {
      return previewChange('REPLACE', ui, prepareDraftReplace, {postIds, find, replace, scope});
    },
    cancelDraftReplace(preview) {
      cancel('REPLACE', preview);
    },
    async applyDraftReplace(ui, preview) {
      return applyChange('REPLACE', ui, preview, 'Textänderung nicht bestätigt. Neu laden und Texte prüfen.');
    },
    previewQueuePriority(ui, {postId, channelId} = {}) {
      return previewChange('PRIORITY', ui, prepareQueuePriority, {postId, channelId});
    },
    cancelQueuePriority(preview) {
      cancel('PRIORITY', preview);
    },
    async prioritizeQueue(ui, preview) {
      return applyChange('PRIORITY', ui, preview, 'Priorisierung nicht bestätigt. Neu laden und Termine prüfen.');
    },
    previewDateShift(ui, {postIds, days} = {}) {
      return previewChange('SHIFT', ui, prepareDateShift, {postIds, days});
    },
    cancelDateShift(preview) {
      cancel('SHIFT', preview);
    },
    async shiftDates(ui, preview) {
      return applyChange('SHIFT', ui, preview, 'Verschiebung nicht bestätigt. Neu laden und Termine prüfen.');
    },
    previewQueueSwap(ui, {postIds, channelId} = {}) {
      return previewChange('SWAP', ui, prepareQueueSwap, {postIds, channelId});
    },
    cancelQueueSwap(preview) {
      cancel('SWAP', preview);
    },
    async swapQueue(ui, preview) {
      return applyChange('SWAP', ui, preview, 'Tausch nicht bestätigt. Neu laden und Termine prüfen.');
    },
    previewReturnDrafts(ui, {postIds} = {}) {
      return previewChange('RETURN', ui, prepareReturnDrafts, {postIds});
    },
    cancelReturnDrafts(preview) {
      cancel('RETURN', preview);
    },
    async returnDrafts(ui, preview) {
      return applyChange('RETURN', ui, preview, 'Entwürfe nicht bestätigt. Neu laden und Termine prüfen.');
    },
    previewQueueReflow(ui, {channelId} = {}) {
      return previewChange('REFLOW', ui, prepareQueueReflow, {channelId});
    },
    cancelQueueReflow(preview) {
      cancel('REFLOW', preview);
    },
    async reflowQueue(ui, preview) {
      return applyChange('REFLOW', ui, preview, 'Neuplanung nicht bestätigt. Neu laden und Termine prüfen.');
    }
  };
  return {actions, clear: () => pending.clear()};
}
