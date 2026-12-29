import {readFileSync} from 'node:fs';
import {generateKeyPairSync, randomBytes} from 'node:crypto';
import {D1TestAdapter, R2TestAdapter, request} from '../data/support.mjs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {runDeliveryAlerts} from '../../modules/alerts/dispatch.mjs';
import {inspectDeliveries} from '../../modules/alerts/report.mjs';

export const origin = 'https://planner.example',
  owner = 'alice',
  siteId = 'demo',
  hour = 3600000;
export const now = Date.parse('2026-12-29T09:00:00Z');
export const iso = ms => new Date(ms).toISOString();
export const endpoint = 'https://fcm.googleapis.com/fcm/send/random-browser-registration_123';
export function keyConfig() {
  const {privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const {x, y, d} = privateKey.export({format: 'jwk'});
  return JSON.stringify({x, y, d, vault: randomBytes(32).toString('base64url')});
}

export function browser(address = endpoint) {
  const pair = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const {x, y} = pair.publicKey.export({format: 'jwk'});
  const p256dh = Buffer.concat([Buffer.of(4), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString(
    'base64url'
  );
  const keys = {auth: randomBytes(16).toString('base64url'), p256dh};
  return {subscription: {endpoint: address, keys}, privateKey: pair.privateKey};
}

export function setup(t, stamp = now) {
  const DB = new D1TestAdapter();
  t?.after(() => DB.sql.close());
  const sql = DB.sql;
  for (const {tag} of JSON.parse(
    readFileSync(new URL('../../drizzle/meta/_journal.json', import.meta.url))
  ).entries.slice(8)) {
    sql.exec(readFileSync(new URL('../../drizzle/' + tag + '.sql', import.meta.url), 'utf8'));
  }
  const env = {
    DB,
    BUCKET: new R2TestAdapter(),
    TAKT_SITE_ID: siteId,
    TAKT_SITE_ORIGIN: origin,
    TAKT_DELIVERY_PUSH_KEY: keyConfig(),
    TAKT_SOCIAL_SCHEDULING_ENABLED: 'true',
    TAKT_META_ENABLED: 'true',
    TAKT_META_PUBLISHING_ENABLED: 'true',
    TAKT_META_SCHEDULING_ENABLED: 'true',
    TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED: 'true',
    TAKT_LINKEDIN_PUBLISHING_ENABLED: 'true',
    TAKT_THREADS_PUBLISHING_ENABLED: 'true',
    TAKT_PINTEREST_PUBLISHING_ENABLED: 'true',
    TAKT_META_CONFIGURATION: JSON.stringify({siteId, siteOrigin: origin})
  };
  const messages = [];
  let time = stamp;
  const clock = () => time;
  const pushTransport = async req => {
    messages.push(req);
    return new Response(null, {status: 201});
  };
  const api = (method = 'GET', body, {path = '', transport = pushTransport, ...options} = {}) =>
    handlePlannerRequest(request('/delivery-alerts' + path, {method, body, ...options}), env, {
      clock,
      pushTransport: transport
    });
  const get = async () => {
    const r = await api();
    if (!r.ok) throw Error('GET alerts: ' + r.status);
    return r.json();
  };
  const enrollment = async (subscription, approvals = true) => {
    const r = await api('PUT', {subscription, approvals});
    if (!r.ok) throw Error('PUT alerts: ' + r.status);
    return (await r.json()).id;
  };
  const check = (options = {}) => inspectDeliveries(env, {owner, origin, now: time, ...options});
  const tick = (options = {}) => runDeliveryAlerts(env, {owner, origin, clock, pushTransport, ...options});
  return {
    env,
    sql,
    api,
    get,
    enrollment,
    check,
    tick,
    clock,
    pushTransport,
    messages,
    advance: ms => (time += ms)
  };
}

export function planned(
  sql,
  {
    user = owner,
    id = 'launch',
    provider = 'threads',
    due = now + hour,
    title = '',
    body = 'Text des Beitrags'
  } = {}
) {
  sql
    .prepare('INSERT OR IGNORE INTO planner_profiles(owner_id,revision,updated_at) VALUES (?,1,?)')
    .run(user, iso(now));
  sql
    .prepare('INSERT OR IGNORE INTO planner_channels(owner_id,id,platform,name) VALUES (?,?,?,?)')
    .run(user, provider, provider, provider);
  sql
    .prepare(
      "INSERT OR IGNORE INTO planner_posts(owner_id,id,title,body,stage,scheduled_at,timezone,created_at,updated_at) VALUES (?,?,?,?,'planned',?,'UTC',?,?)"
    )
    .run(user, id, title, body, iso(due), iso(now), iso(now));
  sql
    .prepare(
      "INSERT INTO planner_variants(owner_id,id,post_id,channel_id,body,status,scheduled_at,timezone,inherits_body) VALUES (?,?,?,?,?,'planned',?,'UTC',1)"
    )
    .run(user, id + '-' + provider, id, provider, '', iso(due));
}

export function social(
  sql,
  {
    user = owner,
    site = siteId,
    provider = 'threads',
    id = 'launch',
    due = now + hour,
    state = 'scheduled',
    changed = now,
    target = 'account',
    key = id + provider,
    body = 'Text des Beitrags'
  } = {}
) {
  sql
    .prepare(
      `INSERT INTO social_publications(id,provider,site_origin,site_id,owner_id,connection_id,
    connection_revision,target_subject,target_label,post_text,source_post_id,source_variant_id,source_channel_id,source_revision,state,
    review_until_ms,recorded_at_ms,scheduled_at,due_at_ms,timezone,remote_id) VALUES (?,?,?,?,?,'secret-id',1,?,'secret-label',?,
    ?,?,?,1,?,?,?,?,?,'UTC',?)`
    )
    .run(
      key.padStart(43, '0'),
      provider,
      origin,
      site,
      user,
      target,
      body,
      id,
      id + '-' + provider,
      provider,
      state,
      changed + 300000,
      changed,
      iso(due),
      due,
      state === 'published' ? 'ok' : null
    );
}
export function meta(
  sql,
  {
    user = owner,
    id = 'print',
    provider = 'facebook',
    due = now + hour,
    state = 'active',
    status = 'review',
    warning = null,
    changed = now,
    key = id + provider,
    body = 'Text des Beitrags'
  } = {}
) {
  const created = Math.min(due - 120000, changed);
  const receipt = key.padStart(43, '0');
  sql
    .prepare(
      `INSERT INTO meta_publications(id,site_origin,owner_id,provider,connection_id,connection_revision,target_id,target_label,post_text,fingerprint,expires_at_ms,
    status,source_post_id,source_variant_id,source_channel_id,source_revision,warning,recorded_at_ms)
    VALUES (?,?,?,?,'secret-id',1,'account','secret-label',?,'match',?,?,?,?,?,1,?,?)`
    )
    .run(
      receipt,
      origin,
      user,
      provider,
      body,
      due + 60000,
      status,
      id,
      id + '-' + provider,
      provider,
      warning,
      changed
    );
  sql
    .prepare(
      `INSERT INTO meta_scheduled_publications(id,site_origin,owner_id,scheduled_at,scheduled_at_ms,deadline_at_ms,timezone,state,reason,created_at_ms,updated_at_ms)
    VALUES (?,?,?,?,?,?,'UTC',?,?,?,?)`
    )
    .run(
      receipt,
      origin,
      user,
      iso(due),
      due,
      due + 2 * hour,
      state,
      state === 'active' ? null : 'META_SCHEDULE_MISSED',
      created,
      changed
    );
}

export function grants(sql) {
  sql
    .prepare(
      `INSERT INTO planner_meta_credentials VALUES (?,'alice',?,'secret-id',1,'user','account','label','account','instagram',?,'vault','page-vault',?)`
    )
    .run(siteId, 'f'.repeat(64), now + 48 * hour, now);
  sql.prepare('INSERT INTO meta_schedule_heartbeats VALUES (?,?)').run(origin, now);
  for (const provider of ['threads', 'pinterest', 'instagram']) {
    sql
      .prepare(
        `INSERT INTO planner_social_credentials VALUES (?,'alice',?, ?,1,'secret-id','account','secret-label',?,'vault',NULL,NULL)`
      )
      .run(siteId, provider, 'a'.repeat(64), now + 48 * hour);
  }
  for (const provider of ['threads', 'linkedin']) {
    sql.prepare('INSERT INTO social_schedule_heartbeats VALUES (?,?,?,?)').run(origin, siteId, provider, now);
  }
}
