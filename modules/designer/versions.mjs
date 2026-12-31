import {PlannerError} from '../data/domain.mjs';
import {invalid, requireBody, uuid} from './request-shape.mjs';

const limits = Object.freeze({named: 8, namedOverall: 40, automatic: 16, automaticOverall: 120});
const historyChanged = () =>
  new PlannerError(
    409,
    'DESIGN_HISTORY_CHANGED',
    'Der Versionsverlauf hat sich geändert. Bitte erneut öffnen.'
  );
const noDesign = () => new PlannerError(404, 'DESIGN_MISSING', 'Das Design ist nicht mehr verfügbar.');
const missing = () =>
  new PlannerError(404, 'DESIGN_VERSION_MISSING', 'Diese Version ist nicht mehr verfügbar.');
const regular = "json_extract(size_json,'$.kind') IS NULL";
const live = `SELECT 1 FROM planner_designs WHERE owner_id=? AND id=? AND version=? AND ${regular}`;
const fields =
  'owner_id,design_id,version,updated_at,archived_at,name,size_json,page_count,document,label,checkpoint';
const fromLive = 'd.owner_id,d.id,d.version,d.updated_at,?,d.name,d.size_json,d.page_count,d.document';

// All statements share the same transaction. A lost comparison must not
// create a spurious version or prune another tab's checkpoints. The fresh
// revision is chosen by the server, never supplied by a caller.
export async function versionedUpdate(db, statement, {owner, id, previous, version, updatedAt, restore}) {
  const cutoff = new Date(Date.parse(updatedAt) - 10 * 60 * 1000).toISOString();
  const archive = db
    .prepare(
      `INSERT INTO planner_design_history(${fields})
    SELECT ${fromLive},NULL,CASE WHEN ?=1 OR NOT EXISTS(
      SELECT 1 FROM planner_design_history h WHERE h.owner_id=d.owner_id AND h.design_id=d.id
      AND h.checkpoint=1 AND h.archived_at>?
    ) OR EXISTS(
      SELECT 1 FROM planner_design_outputs o WHERE o.owner_id=d.owner_id AND o.design_id=d.id AND o.version=d.version
    ) THEN 1 ELSE 0 END
    FROM planner_designs d WHERE owner_id=? AND id=? AND version=? AND ${regular}
    AND (? IS NULL OR EXISTS(SELECT 1 FROM planner_design_history h WHERE h.owner_id=d.owner_id AND h.design_id=d.id AND h.version=?))
    ON CONFLICT(owner_id,design_id,version) DO NOTHING`
    )
    .bind(updatedAt, restore ? 1 : 0, cutoff, owner, id, previous, restore, restore);
  // One rolling autosave, plus regular, exported and pre-restore checkpoints.
  // Never count named versions against the automatic retention window.
  const prune = (condition, ...args) =>
    db
      .prepare(
        `DELETE FROM planner_design_history
     WHERE owner_id=? AND label IS NULL AND (${condition}) AND EXISTS (${live})`
      )
      .bind(owner, ...args, owner, id, version);
  const [, result] = await db.batch([
    archive,
    statement,
    prune('design_id=? AND checkpoint=0 AND version<>?', id, previous),
    prune(
      `seq IN (SELECT seq FROM planner_design_history
      WHERE owner_id=? AND design_id=? AND label IS NULL ORDER BY seq DESC LIMIT -1 OFFSET ?)`,
      owner,
      id,
      limits.automatic
    ),
    prune(
      `seq IN (SELECT seq FROM planner_design_history
      WHERE owner_id=? AND label IS NULL ORDER BY seq DESC LIMIT -1 OFFSET ?)`,
      owner,
      limits.automaticOverall
    )
  ]);
  return result;
}

export async function versionIndex(db, owner, id) {
  const [design, list, total] = await db.batch([
    db
      .prepare(`SELECT version FROM planner_designs WHERE owner_id=? AND id=? AND ${regular}`)
      .bind(owner, id),
    db
      .prepare(
        `SELECT version,updated_at AS updatedAt,label,name,size_json,page_count AS count,
      EXISTS(SELECT 1 FROM planner_design_outputs o WHERE o.owner_id=h.owner_id
        AND o.design_id=h.design_id AND o.version=h.version) AS exported
      FROM planner_design_history h WHERE owner_id=? AND design_id=? ORDER BY seq DESC`
      )
      .bind(owner, id),
    db
      .prepare('SELECT count(*) AS n FROM planner_design_history WHERE owner_id=? AND label IS NOT NULL')
      .bind(owner)
  ]);
  const head = design.results[0];
  if (!head) throw noDesign();
  const versions = list.results.map(({size_json, exported, ...row}) => ({
    ...row,
    size: JSON.parse(size_json),
    exported: !!exported
  }));
  return {version: head.version, versions, limits, namedOverall: total.results[0].n};
}

export async function readVersion(db, owner, id, version) {
  const row = await db
    .prepare(`SELECT document FROM planner_design_history WHERE owner_id=? AND design_id=? AND version=?`)
    .bind(owner, id, version)
    .first();
  if (!row) throw missing();
  return JSON.parse(row.document);
}

function checkLabel(text) {
  if (
    typeof text !== 'string' ||
    text.length > 60 ||
    !text.trim() ||
    text.trim() !== text ||
    !text.isWellFormed() ||
    /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(text)
  )
    throw invalid();
}

// The current version can be named before the next autosave archives it.
// For older versions only the label is mutable. Match both the current
// document and the previously displayed label to avoid clobbering changes.
export async function editVersion(db, owner, id, target, body, remove, clock) {
  requireBody(body, remove ? ['version', 'previous'] : ['version', 'previous', 'label']);
  const {version, previous, label} = body;
  if (!uuid(version)) throw invalid();
  if (previous !== null) checkLabel(previous);
  if (!remove) checkLabel(label);
  const cap = `(SELECT COUNT(*) FROM planner_design_history WHERE owner_id=? AND design_id=? AND label IS NOT NULL)<?
    AND (SELECT COUNT(*) FROM planner_design_history WHERE owner_id=? AND label IS NOT NULL)<?`;
  const capArgs = [owner, id, limits.named, owner, limits.namedOverall];
  let query;
  if (remove) {
    query = db
      .prepare(
        `DELETE FROM planner_design_history WHERE owner_id=? AND design_id=? AND version=?
      AND label IS ? AND EXISTS (${live})`
      )
      .bind(owner, id, target, previous, owner, id, version);
  } else if (target === version && previous === null) {
    query = db
      .prepare(
        `INSERT INTO planner_design_history(${fields})
      SELECT ${fromLive},?,1 FROM planner_designs d WHERE owner_id=? AND id=? AND version=? AND ${regular}
      AND ${cap} ON CONFLICT(owner_id,design_id,version) DO NOTHING`
      )
      .bind(new Date(clock()).toISOString(), label, owner, id, version, ...capArgs);
  } else {
    query = db
      .prepare(
        `UPDATE planner_design_history SET label=?,checkpoint=1 WHERE owner_id=? AND design_id=? AND version=?
      AND label IS ? AND EXISTS (${live}) AND (label IS NOT NULL OR (${cap}))`
      )
      .bind(label, owner, id, target, previous, owner, id, version, ...capArgs);
  }
  const result = await query.run();
  if (result.meta?.changes !== 1) {
    if (!remove && previous === null) {
      const index = await versionIndex(db, owner, id);
      if (
        index.version === version &&
        (index.namedOverall >= limits.namedOverall ||
          index.versions.filter(v => v.label).length >= limits.named)
      )
        throw new PlannerError(413, 'DESIGN_HISTORY_LIMIT', 'Bitte zuerst eine benannte Version löschen.');
    }
    throw historyChanged();
  }
  return {version, target, label: remove ? null : label};
}
