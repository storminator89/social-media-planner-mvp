const id=value=>typeof value==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const validText=value=>typeof value==='string' && value.length<=1000 && value.isWellFormed() &&
  !value.includes('\0') && !!value.trim() && Array.from(value).length<=500;
const invalid=()=>{throw Error('MASTODON_SOURCE_INVALID');};

// Copy only data properties before awaiting D1. A browser reference must never
// supply the source hash, text, owner, or a different channel.
function reference(source,stored=false) {
  if (!source || typeof source!=='object' || Array.isArray(source) ||
      ![null,Object.prototype].includes(Object.getPrototypeOf(source))) return null;
  const keys=stored?['postId','channelId','revision','sourceHash']:['postId','channelId','revision'];
  if (Reflect.ownKeys(source).length!==keys.length) return null;
  const copy={};
  for (const key of keys) {
    const field=Object.getOwnPropertyDescriptor(source,key);
    if (!field?.enumerable || !Object.hasOwn(field,'value')) return null;
    copy[key]=field.value;
  }
  if (!id(copy.postId) || copy.channelId!=='mastodon' || !Number.isSafeInteger(copy.revision) || copy.revision<0 ||
      stored && (typeof copy.sourceHash!=='string' || !/^[a-f0-9]{64}$/.test(copy.sourceHash))) return null;
  return copy;
}

// A single bound JSON list stays below D1's parameter limit even for 100 receipts.
// Only the Mastodon variant must be text-only. Other channels may include files.
async function readVariants(db,owner,ids,{includeManual=false}={}) {
  if (!ids.size) return new Map();
  const result=await db.prepare(`SELECT a.revision,p.id AS post_id,p.created_at,v.id AS variant_id,
      CASE WHEN v.inherits_body=1 THEN p.body ELSE v.body END AS text
    FROM planner_variants v
    JOIN planner_profiles a ON a.owner_id=v.owner_id
    JOIN planner_posts p ON p.owner_id=v.owner_id AND p.id=v.post_id
    JOIN planner_channels c ON c.owner_id=v.owner_id AND c.id=v.channel_id
    WHERE v.owner_id=? AND v.post_id IN (SELECT value FROM json_each(?))
      AND v.channel_id='mastodon' AND c.platform='mastodon' AND c.enabled=1
      AND p.stage IN ('draft','planned') AND v.status=p.stage AND v.format='post'
      AND v.scheduled_at IS p.scheduled_at AND v.timezone=p.timezone
      AND p.cover IS NULL AND v.media_ids_json='[]'
      AND v.published_at IS NULL AND v.published_url IS NULL
      AND (? OR NOT EXISTS (SELECT 1 FROM planner_manual_publications m
        WHERE m.owner_id=v.owner_id AND m.post_id=v.post_id AND m.channel_id=v.channel_id))`)
    .bind(owner,JSON.stringify([...ids]),includeManual?1:0).all();
  if (result?.success===false || !Array.isArray(result?.results)) throw Error('MASTODON_SOURCE_UNAVAILABLE');
  const current=new Map();
  for (const row of result.results) {
    if (!ids.has(row.post_id) || current.has(row.post_id)) throw Error('MASTODON_SOURCE_UNAVAILABLE');
    if (Number.isSafeInteger(row.revision) && row.revision>=0 && id(row.variant_id) &&
        Number.isFinite(Date.parse(row.created_at)) && validText(row.text)) current.set(row.post_id,row);
  }
  return current;
}

async function hash(values) {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(values)));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

// A moved appointment or a changed headline is still the same Mastodon text.
// A replacement variant or a reused post ID must not inherit its receipt.
function fingerprint(owner,row) {
  return hash(['mastodon-source-v1',owner,row.post_id,'mastodon',row.created_at,row.variant_id,row.text]);
}

export function mastodonPostKey({siteId,ownerId},{postId,channelId}) {
  return hash(['mastodon-receipt-v1',siteId,ownerId,postId,channelId]);
}

// History remains authoritative after disconnect. Only a configured site and
// its trusted Sites owner may consult these keys, never a request-body identity.
export function mastodonPlannerSite(env,owner,origin) {
  if (!id(owner) || env.TAKT_MASTODON_OWNER_ID!==owner || !origin.startsWith('https://')) return null;
  try {
    const config=JSON.parse(env.TAKT_MASTODON_CONFIGURATION);
    if (Object.keys(config).sort().join(',')==='instance,siteId,siteOrigin' && config.siteOrigin===origin &&
        config.instance==='https://kanoa.de' && id(config.siteId)) return config.siteId;
  } catch { /* No hosted Mastodon ledger for this site. */ }
  return null;
}

export async function mastodonManualGuard(db,owner,postId,siteId) {
  // Bracket the fingerprint read with the same revision as the write, even if
  // there is no eligible text-only variant at the time of this read.
  const profile=await db.prepare('SELECT revision FROM planner_profiles WHERE owner_id=?').bind(owner).first();
  const row=(await readVariants(db,owner,new Set([postId]),{includeManual:true})).get(postId);
  return {
    postKey:await mastodonPostKey({siteId,ownerId:owner},{postId,channelId:'mastodon'}),
    sourceHash:row?await fingerprint(owner,row):null,
    revision:profile?.revision ?? 0
  };
}

export async function requireMastodonSource(db,owner,source,text) {
  const ref=reference(source);
  if (!id(owner) || !ref || !validText(text)) invalid();
  const row=(await readVariants(db,owner,new Set([ref.postId]))).get(ref.postId);
  if (!row || row.revision!==ref.revision || row.text!==text) throw Error('MASTODON_SOURCE_CHANGED');
  return {...ref,sourceHash:await fingerprint(owner,row)};
}

export async function matchMastodonSources(db,owner,sources) {
  if (!id(owner) || !Array.isArray(sources) || sources.length>100) invalid();
  const refs=Array.from({length:sources.length},(_,i)=>reference(Object.getOwnPropertyDescriptor(sources,i)?.value,true));
  const rows=await readVariants(db,owner,new Set(refs.filter(Boolean).map(ref=>ref.postId)));
  const hashes=new Map(await Promise.all([...rows].map(async ([key,row])=>[key,await fingerprint(owner,row)])));
  return refs.map(ref=>!!ref && hashes.get(ref.postId)===ref.sourceHash && ref.revision<=rows.get(ref.postId).revision);
}

// An edited post may no longer be eligible for a new text send. Keep its key
// even then, so an unresolved attempt cannot disappear from the active queue.
export async function activeMastodonKeys(db,{siteId,ownerId},revision) {
  if (!id(siteId) || !id(ownerId) || !Number.isSafeInteger(revision) || revision<0) invalid();
  const result=await db.prepare(`SELECT a.revision,p.id AS post_id
    FROM planner_profiles a LEFT JOIN planner_posts p
      ON p.owner_id=a.owner_id AND p.stage IN ('draft','planned')
      AND EXISTS (SELECT 1 FROM planner_variants v
        JOIN planner_channels c ON c.owner_id=v.owner_id AND c.id=v.channel_id
        WHERE v.owner_id=p.owner_id AND v.post_id=p.id AND v.channel_id='mastodon'
          AND c.platform='mastodon' AND c.enabled=1)
    WHERE a.owner_id=? LIMIT 101`).bind(ownerId).all();
  if (result?.success===false || !Array.isArray(result?.results) || result.results.length>100)
    throw Error('MASTODON_SOURCE_UNAVAILABLE');
  if (!result.results.length && revision===0) return [];
  if (result.results[0]?.revision!==revision) throw Error('MASTODON_SOURCE_CHANGED');
  const ids=new Set(result.results.map(row=>row.post_id).filter(value=>value!==null));
  if (![...ids].every(id)) throw Error('MASTODON_SOURCE_UNAVAILABLE');
  const current=await readVariants(db,ownerId,ids);
  return Promise.all([...ids].map(async postId=>{
    const row=current.get(postId);
    if (row && row.revision!==revision) throw Error('MASTODON_SOURCE_CHANGED');
    const key=await mastodonPostKey({siteId,ownerId},{postId,channelId:'mastodon'});
    return [key,row?await fingerprint(ownerId,row):null];
  }));
}
