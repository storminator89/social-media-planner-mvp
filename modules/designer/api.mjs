import {PlannerError} from '../data/domain.mjs';
import {designLimits, inspectDesign} from '../workflows/design-model.mjs';
import {invalid, requireBody, uuid} from './request-shape.mjs';
import {versionedUpdate, versionIndex, editVersion, readVersion} from './versions.mjs';
import {brandIndex, saveBrands, storeMarket} from './brands.mjs';

const changed = () =>
  new PlannerError(
    409,
    'DESIGN_CHANGED',
    'Eine andere Sitzung hat das Design geändert oder gelöscht. Speichere deine Fassung als Kopie.'
  );
function mediaIn(data) {
  try {
    return inspectDesign(data);
  } catch {
    throw invalid();
  }
}

// This is an extra stale-tab precondition, not authentication. The owner
// always comes from trusted ingress, including on the very first write.
async function designScope(owner, origin) {
  const payload = new TextEncoder().encode(JSON.stringify(['takt-designer', owner, origin]));
  const hash = await crypto.subtle.digest('SHA-256', payload);
  return Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, '0')).join('');
}
export async function assertDesignScope(request, owner, origin) {
  if (request.headers.get('X-Planner-Design-Scope') !== (await designScope(owner, origin))) {
    throw new PlannerError(
      409,
      'DESIGN_ACCOUNT_CHANGED',
      'Das aktive Konto hat sich geändert. Bitte Takt neu öffnen.'
    );
  }
}
function summary(row) {
  // Keep the discriminator with the compact dimensions in the list index.
  // Never load every full document just to separate reusable items from designs.
  const {kind, ...size} = JSON.parse(row.size_json);
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    updatedAt: row.updated_at,
    size,
    ...(['element', 'template', 'scene'].includes(kind) ? {kind} : {}),
    count: row.page_count
  };
}
async function library(db, owner, origin) {
  const [designs, outputs, profiles] = await db.batch([
    db
      .prepare(
        `SELECT id,name,version,updated_at,size_json,page_count FROM planner_designs
      WHERE owner_id=? ORDER BY updated_at DESC,id LIMIT ?`
      )
      .bind(owner, designLimits.designs),
    db
      .prepare(
        `SELECT media_id AS mediaId,design_id AS designId,version,page
      FROM planner_design_outputs WHERE owner_id=?`
      )
      .bind(owner),
    db.prepare('SELECT version,profile FROM planner_market_profiles WHERE owner_id=?').bind(owner)
  ]);
  const row = profiles.results[0];
  return {
    scope: await designScope(owner, origin),
    designs: designs.results.map(summary),
    outputs: outputs.results,
    market: await brandIndex(db, owner, row)
  };
}
async function openDesign(db, owner, id) {
  const row = await db
    .prepare('SELECT * FROM planner_designs WHERE owner_id=? AND id=?')
    .bind(owner, id)
    .first();
  if (!row) throw new PlannerError(404, 'DESIGN_MISSING', 'Das Design ist nicht mehr verfügbar.');
  const data = JSON.parse(row.document);
  mediaIn(data);
  return {...summary(row), data};
}
// A compact index on the design itself disappears with it. Never scan or
// send whole documents to populate the photo suggestions of a new flyer.
function productPhotos(data) {
  const entries = [];
  for (const page of data.pages) {
    const visible = new Map(page.layers.filter(l => !l.hidden && l.opacity > 0).map(l => [l.id, l]));
    for (let i = 0; i < 6; i++) {
      const name = visible.get('item' + i + '-name')?.text?.trim();
      const source = visible.get('item' + i + '-photo')?.source;
      if (name && name.length <= 100 && source?.startsWith('media:')) entries.push([name, source.slice(6)]);
    }
  }
  return JSON.stringify(entries);
}
async function recentProducts(db, owner) {
  const {results} = await db
    .prepare(
      `SELECT json_extract(p.value,'$[0]') AS name,m.id AS mediaId
    FROM planner_designs d JOIN json_each(d.product_photos) p
    JOIN planner_media m ON m.owner_id=d.owner_id AND m.id=json_extract(p.value,'$[1]')
    WHERE d.owner_id=? AND d.product_photos<>'[]'
    ORDER BY d.updated_at DESC,d.id,p.key LIMIT 600`
    )
    .bind(owner)
    .all();
  return {photos: results};
}
async function writeDesign(db, owner, id, body, clock, restore = null) {
  requireBody(body, ['version', 'data']);
  const {version: previous, data} = body;
  if (previous !== null && !uuid(previous)) throw invalid();
  const ids = mediaIn(data);
  if (ids.length) {
    const row = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM planner_media WHERE owner_id=?
      AND mime_type IN ('image/jpeg','image/webp','image/png') AND id IN (SELECT value FROM json_each(?))`
      )
      .bind(owner, JSON.stringify(ids))
      .first();
    if (row.n !== ids.length)
      throw new PlannerError(
        400,
        'DESIGN_IMAGE_MISSING',
        'Mindestens ein Bild ist in dieser Mediathek nicht verfügbar.'
      );
  }
  const version = crypto.randomUUID(),
    updatedAt = new Date(clock()).toISOString();
  const values = [
    version,
    updatedAt,
    data.name,
    JSON.stringify(data.kind ? {...data.size, kind: data.kind} : data.size),
    data.pages.length,
    data.kind ? '[]' : productPhotos(data),
    JSON.stringify(data)
  ];
  let result;
  if (previous === null) {
    result = await db
      .prepare(
        `INSERT INTO planner_designs(owner_id,id,version,updated_at,name,size_json,page_count,product_photos,document)
      SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM planner_designs WHERE owner_id=?)<?
      ON CONFLICT(owner_id,id) DO NOTHING`
      )
      .bind(owner, id, ...values, owner, designLimits.designs)
      .run();
  } else {
    const update = db
      .prepare(
        `UPDATE planner_designs SET version=?,updated_at=?,name=?,size_json=?,page_count=?,product_photos=?,document=?
      WHERE owner_id=? AND id=? AND version=? AND COALESCE(json_extract(size_json,'$.kind'),'design')=?
        AND (? IS NULL OR EXISTS(SELECT 1 FROM planner_design_history h
          WHERE h.owner_id=planner_designs.owner_id AND h.design_id=planner_designs.id AND h.version=?))`
      )
      .bind(...values, owner, id, previous, data.kind || 'design', restore, restore);
    result = data.kind
      ? await update.run()
      : await versionedUpdate(db, update, {owner, id, previous, version, updatedAt, restore});
  }
  if (result.meta?.changes !== 1) {
    if (previous === null) {
      const row = await db
        .prepare('SELECT COUNT(*) AS n FROM planner_designs WHERE owner_id=?')
        .bind(owner)
        .first();
      if (row.n >= designLimits.designs)
        throw new PlannerError(
          413,
          'DESIGN_LIMIT',
          'Bitte Platz bei den Designs, Vorlagen oder Elementen schaffen.'
        );
    }
    throw changed();
  }
  return {id, version, updatedAt};
}
async function removeDesign(db, owner, id, body) {
  requireBody(body, ['version']);
  if (!uuid(body.version)) throw invalid();
  const result = await db
    .prepare('DELETE FROM planner_designs WHERE owner_id=? AND id=? AND version=?')
    .bind(owner, id, body.version)
    .run();
  if (result.meta?.changes !== 1) throw changed();
  return {removed: true};
}

// Only register a complete, account-owned set of immutable rendered images.
// Repeated acknowledgements of the same export are safe. Older exports
// continue to point to the design without being reused as its current version.
async function registerOutputs(db, owner, id, body) {
  requireBody(body, ['version', 'items']);
  const {version, items} = body;
  if (!uuid(version) || !Array.isArray(items) || items.length < 1 || items.length > designLimits.pages)
    throw invalid();
  for (const item of items) {
    requireBody(item, ['page', 'mediaId']);
    if (
      !uuid(item.mediaId) ||
      !Number.isInteger(item.page) ||
      item.page < 0 ||
      item.page >= designLimits.pages
    )
      throw invalid();
  }
  if (
    new Set(items.map(i => i.mediaId)).size !== items.length ||
    new Set(items.map(i => i.page)).size !== items.length
  )
    throw invalid();
  const result = await db
    .prepare(
      `WITH eligible AS (
    SELECT d.owner_id,m.id AS media_id,d.id AS design_id,d.version,
      json_extract(i.value,'$.page') AS page
    FROM planner_designs d JOIN json_each(?) i
    JOIN planner_media m ON m.owner_id=d.owner_id AND m.id=json_extract(i.value,'$.mediaId')
    LEFT JOIN planner_design_outputs o ON o.owner_id=m.owner_id AND o.media_id=m.id
    WHERE d.owner_id=? AND d.id=? AND d.version=? AND m.mime_type IN ('image/jpeg','image/png')
      AND json_extract(d.size_json,'$.kind') IS NULL
      AND json_extract(i.value,'$.page')<d.page_count
      AND (o.media_id IS NULL OR (o.design_id=d.id AND o.version=d.version AND o.page=json_extract(i.value,'$.page')))
  )
  INSERT INTO planner_design_outputs(owner_id,media_id,design_id,version,page)
  SELECT owner_id,media_id,design_id,version,page FROM eligible WHERE (SELECT COUNT(*) FROM eligible)=?
  ON CONFLICT(owner_id,media_id) DO UPDATE SET page=excluded.page`
    )
    .bind(JSON.stringify(items), owner, id, version, items.length)
    .run();
  if (result.meta?.changes !== items.length) throw changed();
  return {linked: true};
}
export async function designRequest(request, db, {owner, url, path, read, clock}) {
  if (url.search) throw invalid();
  if (path === '/designs' && request.method === 'GET') return library(db, owner, url.origin);
  if (path === '/designs/product-photos' && request.method === 'GET') {
    await assertDesignScope(request, owner, url.origin);
    return recentProducts(db, owner);
  }
  if (path === '/designs/brands' && request.method === 'PUT') {
    await assertDesignScope(request, owner, url.origin);
    return saveBrands(db, owner, await read(64 * 1024));
  }
  if (path === '/designs/market' && request.method === 'PUT') {
    await assertDesignScope(request, owner, url.origin);
    return storeMarket(db, owner, await read(4096));
  }
  const history = /^\/designs\/([a-f0-9-]{36})\/history(?:\/([a-f0-9-]{36})(\/restore)?)?$/.exec(path);
  if (history && uuid(history[1]) && (!history[2] || uuid(history[2]))) {
    const [, id, target, restore] = history;
    await assertDesignScope(request, owner, url.origin);
    if (!restore && request.method === 'GET') {
      if (!target) return versionIndex(db, owner, id);
      const data = await readVersion(db, owner, id, target);
      mediaIn(data);
      return {id, version: target, data};
    }
    if (restore && request.method === 'PUT') {
      const body = await read(512);
      requireBody(body, ['version']);
      if (!uuid(body.version) || body.version === target) throw invalid();
      const data = await readVersion(db, owner, id, target);
      if (data.kind) throw invalid();
      return writeDesign(db, owner, id, {version: body.version, data}, clock, target);
    }
    if (target && !restore && (request.method === 'PUT' || request.method === 'DELETE'))
      return editVersion(db, owner, id, target, await read(2048), request.method === 'DELETE', clock);
    throw new PlannerError(405, 'METHOD_NOT_ALLOWED', 'Aktion für diese Version nicht verfügbar.');
  }
  const match = /^\/designs\/([a-f0-9-]{36})(\/outputs)?$/.exec(path);
  if (!match || !uuid(match[1])) throw new PlannerError(404, 'NOT_FOUND', 'Unbekanntes Design.');
  const [, id, outputs] = match;
  await assertDesignScope(request, owner, url.origin);
  if (!outputs && request.method === 'GET') return openDesign(db, owner, id);
  if (outputs && request.method === 'PUT') return registerOutputs(db, owner, id, await read(4096));
  if (!outputs && request.method === 'PUT')
    return writeDesign(db, owner, id, await read(designLimits.bytes + 256), clock);
  if (!outputs && request.method === 'DELETE') return removeDesign(db, owner, id, await read(512));
  throw new PlannerError(405, 'METHOD_NOT_ALLOWED', 'Aktion für dieses Design nicht verfügbar.');
}
