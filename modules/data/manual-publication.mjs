import {PlannerError, validId} from './domain.mjs';
import {mastodonManualGuard} from '../mastodon/planner-source.mjs';

export const MANUAL_PUBLICATION_PATH = '/api/planner/publications/manual';
const receiptIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const receiptColumns = 'id, post_id, variant_id, channel_id, confirmed_at, url';
const savedTarget = `FROM planner_variants AS v
  JOIN planner_posts AS p ON p.owner_id = v.owner_id AND p.id = v.post_id
  WHERE v.owner_id = ? AND v.post_id = ? AND v.channel_id = ? AND p.stage IN ('draft', 'planned')`;

const statement = (db, sql, ...values) => db.prepare(sql).bind(...values);

function receiptDTO(row) {
  return {id: row.id, postId: row.post_id, variantId: row.variant_id,
    channelId: row.channel_id, confirmedAt: row.confirmed_at, url: row.url};
}

function invalid(message) {
  throw new PlannerError(400, 'INVALID_MANUAL_RECEIPT', message);
}

function requireFields(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== fields.length || !fields.every(key => Object.hasOwn(value, key))) {
    invalid('Ungültige Angaben zur manuellen Veröffentlichung.');
  }
}

function httpsLink(value) {
  if (value === null) return null;
  const message = 'Der Veröffentlichungslink muss HTTPS ohne Zugangsdaten verwenden.';
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value) ||
      !value.isWellFormed() || /[\s\x00-\x1f\x7f\\]/u.test(value)) invalid(message);
  let url;
  try { url = new URL(value); } catch { invalid(message); }
  if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 2048) invalid(message);
  return url.href;
}

function receiptConflict() {
  throw new PlannerError(409, 'MANUAL_RECEIPT_CONFLICT', 'Die Bestätigung hat sich geändert. Bitte neu laden und prüfen.');
}

function checkRevision(actual,expected) {
  if (actual !== expected) {
    throw new PlannerError(409, 'REVISION_CONFLICT', 'Der Planer wurde inzwischen geändert. Bitte neu laden.');
  }
}

function mutationCount(result) {
  const count = result?.meta?.changes;
  if (result?.success === false || (count !== 0 && count !== 1)) throw new Error('Unconfirmed receipt write');
  return count;
}

export async function listManualPublications(db, owner) {
  const result = await statement(db, `SELECT ${receiptColumns} FROM planner_manual_publications
    WHERE owner_id = ? ORDER BY confirmed_at DESC, id`, owner).all();
  return result.results.map(receiptDTO);
}

/** Record an explicit confirmation of the saved, current channel variant. The
 * revision check, write and readback use one D1 batch transaction. Receipt rows
 * deliberately do not join live variants when read, so edits preserve history.
 */
export async function confirmManualPublication(db, owner, body, clock, {mastodonSiteId=null}={}) {
  requireFields(body, ['postId', 'channelId', 'expectedPlannerRevision', 'url']);
  const target = [owner, validId(body.postId), validId(body.channelId)];
  const revision = body.expectedPlannerRevision;
  if (!Number.isSafeInteger(revision) || revision < 0) invalid('Die gespeicherte Planerversion fehlt.');
  const url = httpsLink(body.url);
  const id = crypto.randomUUID();
  const confirmedAt = new Date(clock()).toISOString();
  // The planner revision binds the variant hash. Check the native ledger at
  // insertion time so a concurrent reservation and a manual receipt cannot win together.
  const native = mastodonSiteId && target[2]==='mastodon'
    ? await mastodonManualGuard(db,owner,target[1],mastodonSiteId) : null;
  if (native) checkRevision(native.revision,revision);
  const guard = native ? `
      AND NOT EXISTS (SELECT 1 FROM mastodon_publications
        WHERE site_id=? AND owner_id=v.owner_id AND planner_key=? AND state='outcome_unknown')
      AND NOT EXISTS (SELECT 1 FROM mastodon_publications
        WHERE site_id=? AND owner_id=v.owner_id AND planner_variant=? AND state='published')` : '';
  const keys = native ? [mastodonSiteId,native.postKey,mastodonSiteId,native.sourceHash] : [];
  const [profile, variant, write, read] = await db.batch([
    statement(db, 'SELECT revision FROM planner_profiles WHERE owner_id = ?', owner),
    statement(db, `SELECT v.id ${savedTarget}`, ...target),
    statement(db, `INSERT INTO planner_manual_publications
      (owner_id, id, post_id, variant_id, channel_id, confirmed_at, url)
      SELECT v.owner_id, ?, v.post_id, v.id, v.channel_id, ?, ? ${savedTarget}
      AND EXISTS (SELECT 1 FROM planner_profiles WHERE owner_id = ? AND revision = ?)${guard}
      ON CONFLICT (owner_id, post_id, channel_id) DO NOTHING`, id, confirmedAt, url, ...target, owner, revision, ...keys),
    statement(db, `SELECT ${receiptColumns} FROM planner_manual_publications
      WHERE owner_id = ? AND post_id = ? AND channel_id = ?`, ...target),
  ]);
  checkRevision(profile.results[0]?.revision ?? 0,revision);
  const currentVariant = variant.results[0];
  if (!currentVariant) {
    throw new PlannerError(404, 'MANUAL_VARIANT_NOT_FOUND', 'Für diesen Kanal wurde kein passender Beitrag gespeichert.');
  }
  const created = mutationCount(write) === 1;
  const row = read.results[0];
  if (native && !created && !row) {
    throw new PlannerError(409, 'MASTODON_RECEIPT_CONFLICT', 'Prüfe den Mastodon-Versand im Verlauf.');
  }
  if (!row || (created && row.id !== id)) throw new Error('Receipt readback unavailable');
  if (row.variant_id !== currentVariant.id || row.url !== url) receiptConflict();
  return {receipt: receiptDTO(row), created};
}

export async function removeManualPublication(db, owner, body) {
  requireFields(body, ['postId', 'channelId', 'receiptId']);
  const {receiptId} = body;
  if (typeof receiptId !== 'string' || !receiptIdPattern.test(receiptId)) invalid('Ungültige Bestätigungs-ID.');
  const result = await statement(db, `DELETE FROM planner_manual_publications
    WHERE owner_id = ? AND post_id = ? AND channel_id = ? AND id = ?`,
    owner, validId(body.postId), validId(body.channelId), receiptId).run();
  if (mutationCount(result) !== 1) receiptConflict();
}
