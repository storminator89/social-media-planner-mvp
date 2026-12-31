import {PlannerError} from '../data/domain.mjs';
import {designFonts} from '../workflows/design-model.mjs';
import {invalid, requireBody, uuid} from './request-shape.mjs';

const limit = 20;
const conflict = () =>
  new PlannerError(
    409,
    'MARKET_CHANGED',
    'Eine andere Sitzung hat die Marken geändert. Bitte öffne den Designer erneut.'
  );
const has = (record, key) => !!record && Object.hasOwn(record, key);
const isLogo = s => typeof s === 'string' && /^media:[\w-]{1,100}$/.test(s);
const allowedMedia = `SELECT id FROM planner_media WHERE owner_id=?
  AND mime_type IN ('image/jpeg','image/webp','image/png')
  AND id IN (SELECT value FROM json_each(?))`;

function validate(profile, kit) {
  requireBody(profile, [
    'brand',
    'address',
    'logo',
    'colors',
    ...(kit ? ['id', 'variants'] : []),
    ...(has(profile, 'fonts') ? ['fonts'] : []),
    ...(has(profile, 'matte') ? ['matte'] : [])
  ]);
  const {brand, address, logo, colors, fonts, variants} = profile;
  for (const s of [brand, address, logo]) {
    if (typeof s !== 'string' || s.length > 140 || !s.isWellFormed() || /[\u0000-\u001f\u007f]/.test(s))
      throw invalid();
  }
  if (
    !brand.trim() ||
    (logo && !isLogo(logo)) ||
    !Array.isArray(colors) ||
    colors.length > (kit ? 8 : 2) ||
    colors.some(c => typeof c !== 'string' || !/^#[\da-f]{6}$/i.test(c))
  )
    throw invalid();
  if (has(profile, 'matte') && (!logo || !['light', 'dark'].includes(profile.matte))) throw invalid();
  if (has(profile, 'fonts')) {
    requireBody(fonts, ['title', 'name', 'price']);
    if (Object.values(fonts).some(id => typeof id !== 'string' || !Object.hasOwn(designFonts, id)))
      throw invalid();
  }
  if (
    kit &&
    (!uuid(profile.id) ||
      !Array.isArray(variants) ||
      variants.length > 2 ||
      variants.some(v => !isLogo(v) || v === logo) ||
      new Set(variants).size !== variants.length)
  )
    throw invalid();
}
function mediaIds(kits) {
  return [
    ...new Set(
      kits
        .flatMap(k => [k.logo, ...k.variants])
        .filter(Boolean)
        .map(s => s.slice(6))
    )
  ];
}
function payload(version, active, kits) {
  const found = kits.find(k => k.id === active);
  const profile = found ? {...found} : null;
  if (profile) {
    delete profile.id;
    delete profile.variants;
  }
  return {version, profile, ...(kits.length ? {active, kits} : {})};
}
// Read the original single market profile in place. Its revision doubles
// as its initial stable ID. A read never implicitly migrates a record.
export async function brandIndex(db, owner, row) {
  const v = row?.version ?? null;
  const raw = row && JSON.parse(row.profile);
  if (!raw) return payload(v, null, []);
  const {kits, active} = raw.schema === 2 ? raw : {kits: [{...raw, id: v, variants: []}], active: v};
  const ids = mediaIds(kits);
  if (ids.length) {
    // Logos can be removed in the media library. A deleted file must
    // neither break the selector nor be inserted into a new design.
    const {results} = await db.prepare(allowedMedia).bind(owner, JSON.stringify(ids)).all();
    const available = new Set(results.map(r => 'media:' + r.id));
    for (const kit of kits) {
      if (kit.logo && !available.has(kit.logo)) {
        kit.logo = '';
        delete kit.matte;
      }
      kit.variants = kit.variants.filter(v => available.has(v));
    }
  }
  return payload(v, active, kits);
}
export async function saveBrands(db, owner, body) {
  requireBody(body, ['version', 'active', 'kits']);
  const {version: previous, active, kits} = body;
  if ((previous !== null && !uuid(previous)) || !Array.isArray(kits) || kits.length > limit) throw invalid();
  for (const kit of kits) validate(kit, true);
  const ids = new Set(kits.map(k => k.id));
  if (ids.size !== kits.length || (active !== null && !ids.has(active))) throw invalid();
  const version = crypto.randomUUID();
  const json = JSON.stringify({schema: 2, active, kits});
  const media = mediaIds(kits);
  const check = `(SELECT COUNT(*) FROM (${allowedMedia}))=?`;
  const args = [owner, JSON.stringify(media), media.length];
  // Check all primary and alternative logos inside the same conditional
  // statement as the revision write. No partially updated collections.
  const result =
    previous === null
      ? await db
          .prepare(
            `INSERT INTO planner_market_profiles(owner_id,version,profile)
     SELECT ?,?,? WHERE ${check} ON CONFLICT(owner_id) DO NOTHING`
          )
          .bind(owner, version, json, ...args)
          .run()
      : await db
          .prepare(
            `UPDATE planner_market_profiles SET version=?,profile=?
     WHERE owner_id=? AND version=? AND ${check}`
          )
          .bind(version, json, owner, previous, ...args)
          .run();
  if (result.meta?.changes !== 1) {
    if (media.length) {
      const res = await db.prepare(allowedMedia).bind(owner, JSON.stringify(media)).all();
      if (res.results.length !== media.length) throw invalid();
    }
    throw conflict();
  }
  return payload(version, active, kits);
}

// Retain the quick action in weekly offers and older clients. It may
// change the default but must never drop another branch of the library.
export async function storeMarket(db, owner, body) {
  requireBody(body, ['version', 'profile']);
  const {version, profile} = body;
  if (version !== null && !uuid(version)) throw invalid();
  if (profile !== null) validate(profile, false);
  const row = await db
    .prepare('SELECT version,profile FROM planner_market_profiles WHERE owner_id=?')
    .bind(owner)
    .first();
  if ((row?.version ?? null) !== version) throw conflict();
  const saved = await brandIndex(db, owner, row);
  const kits = saved.kits || [];
  if (!profile) return saveBrands(db, owner, {version, active: null, kits});
  const same = k => k.brand === profile.brand && k.address === profile.address;
  const previous = kits.find(k => k.id === saved.active && same(k)) || kits.find(same);
  const id = previous?.id ?? crypto.randomUUID();
  const variants = (previous?.variants || []).filter(v => v !== profile.logo);
  const next = {...profile, id, variants};
  if (previous && profile.colors.length === 2) next.colors = [...profile.colors, ...previous.colors.slice(2)];
  if (previous) kits[kits.indexOf(previous)] = next;
  else if (kits.length < limit) kits.push(next);
  else throw new PlannerError(409, 'BRAND_LIMIT', 'Du hast bereits 20 Marken. Bitte bearbeite eine davon.');
  return saveBrands(db, owner, {version, active: id, kits});
}
