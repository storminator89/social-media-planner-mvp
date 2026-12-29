import test from 'node:test';
import assert from 'node:assert/strict';
import {setup, planned, meta, social, grants, origin, now, siteId, hour, iso} from './support.mjs';

const reasons = report => report.alerts.map(x => [x.provider, x.reason]);

test('same canonical preflight as publication detects changed text, time, grant and restored schedule', async t => {
  const {sql, check, env} = setup(t);
  grants(sql);
  planned(sql);
  social(sql);
  for (const provider of ['facebook', 'instagram']) {
    planned(sql, {id: 'print', provider});
    meta(sql, {provider});
  }
  const healthy = await check();
  assert.equal(healthy.pending, 3);
  assert.equal(healthy.incomplete, false);
  assert.equal(healthy.next, now + hour);
  assert.deepEqual(reasons(healthy), []);
  sql.exec("UPDATE planner_posts SET body='Geändert', title='Privat'");
  const updated = await check();
  assert.deepEqual(reasons(updated), [
    ['facebook', 'changed'],
    ['instagram', 'changed'],
    ['threads', 'changed']
  ]);
  assert.doesNotMatch(JSON.stringify(updated), /Geändert|Privat|secret-|vault|account|alice/);
  sql.exec("UPDATE planner_posts SET body='Text des Beitrags';UPDATE planner_profiles SET revision=revision+1");
  assert.deepEqual(reasons(await check()), []);
  sql.prepare("UPDATE planner_variants SET scheduled_at=? WHERE channel_id='threads'").run(iso(now + 3 * hour));
  assert.deepEqual(reasons(await check()), [['threads', 'changed']]);
  sql.prepare("UPDATE planner_social_credentials SET expires_at_ms=? WHERE provider='threads'").run(now + hour);
  sql.exec('UPDATE planner_meta_credentials SET revision=revision+1');
  assert.deepEqual(reasons(await check()), [
    ['facebook', 'connection'],
    ['instagram', 'connection'],
    ['threads', 'expiring']
  ]);
  env.TAKT_INSTAGRAM_LOGIN_ENABLED = 'true';
  assert.deepEqual(reasons(await check()), [
    ['facebook', 'connection'],
    ['threads', 'expiring']
  ]);
  env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED = 'false';
  assert.deepEqual(reasons(await check()), [
    ['facebook', 'connection'],
    ['instagram', 'disabled'],
    ['threads', 'expiring']
  ]);
});

test('early warning distinguishes stale heartbeat, inactive channel, overdue confirmation and failed tick', async t => {
  const {sql, check, env} = setup(t);
  grants(sql);
  const due = now - 3 * 60000;
  planned(sql, {due});
  social(sql, {due});
  assert.deepEqual(reasons(await check()), [['threads', 'late']]);
  env.TAKT_CLOUD_QUEUE_MINUTES = '60';
  env.TAKT_LINKEDIN_SETUP_OWNER = 'alice';
  assert.deepEqual(reasons(await check()), []);
  assert.deepEqual(reasons(await check({failed: true})), [['threads', 'delayed']]);
  assert.deepEqual(reasons(await check({now: now + 2 * hour + 300001})), [['threads', 'offline']]);
  env.TAKT_SOCIAL_SCHEDULING_ENABLED = 'false';
  assert.deepEqual(reasons(await check()), [['threads', 'disabled']]);
});

test('LinkedIn organization jobs verify both accesses, pending personal posts do not imply cloud eligibility', async t => {
  const {sql, check, env} = setup(t);
  grants(sql);
  env.TAKT_CLOUD_QUEUE_MINUTES = '60';
  env.TAKT_LINKEDIN_SETUP_OWNER = 'alice';
  const provider = 'linkedin';
  planned(sql, {provider});
  social(sql, {provider, target: 'urn:li:organization:1234'});
  assert.deepEqual(reasons(await check()), [[provider, 'connection']]);
  for (const [site, id] of [
    [siteId, 'member'],
    ['linkedin-pages-v2.example', 'secret-id']
  ]) {
    sql
      .prepare(
        `INSERT INTO planner_provider_credentials(site_id,owner_id,provider,connection_id,config_fingerprint,
      context_fingerprint,lifecycle,revision,subject,expires_at_ms,key_id,iv,ciphertext,created_at_ms,updated_at_ms)
      VALUES (?,'alice','linkedin',?,?,?,'active',1,'account',?,'kid','iv','cipher',?,?)`
      )
      .run(site, id, 'a'.repeat(64), 'b'.repeat(64), now + 2 * hour, now, now);
  }
  assert.deepEqual(reasons(await check()), []);
  sql
    .prepare("UPDATE planner_provider_credentials SET expires_at_ms=? WHERE connection_id='member'")
    .run(now + 500);
  assert.deepEqual(reasons(await check()), [[provider, 'expiring']]);
  sql.exec("UPDATE social_publications SET target_subject='account'");
  assert.deepEqual(reasons(await check()), [[provider, 'disabled']]);
});

test('Pinterest, Meta and social outcomes are read privately and old, cancelled, native and in-flight work is excluded', async t => {
  const {sql, check, advance} = setup(t);
  meta(sql, {id: 'native', status: 'processing', warning: 'FACEBOOK_NATIVE'});
  meta(sql, {id: 'native-r', status: 'processing', warning: 'FACEBOOK_NATIVE_REEL'});
  meta(sql, {id: 'blocked', state: 'blocked'});
  meta(sql, {id: 'late', provider: 'instagram', state: 'expired'});
  meta(sql, {id: 'sent', status: 'published'});
  meta(sql, {id: 'sending', status: 'preparing'});
  meta(sql, {id: 'other', user: 'other', state: 'blocked'});
  social(sql, {id: 'stale', state: 'expired', changed: now - 8 * 24 * hour});
  social(sql, {id: 'previous', state: 'rejected', changed: now - 10000});
  social(sql, {id: 'previous', state: 'published', key: 'confirmed'});
  social(sql, {id: 'drop', state: 'cancelled'});
  social(sql, {id: 'other-site', state: 'expired', site: 'other'});
  social(sql, {id: 'denied', state: 'rejected', provider: 'linkedin'});
  social(sql, {id: 'unclear', state: 'unconfirmed'});
  social(sql, {id: 'being-sent', state: 'sending'});
  sql
    .prepare(
      `INSERT INTO pinterest_publications(id,provider,site_origin,site_id,owner_id,connection_id,connection_revision,
      target_subject,target_label,post_text,board_id,board_name,pin_title,pin_alt,media_id,media_type,media_size,media_digest,source_alt,
      source_post_id,source_variant_id,source_channel_id,source_revision,state,review_until_ms,recorded_at_ms,scheduled_at,due_at_ms,timezone)
    VALUES (?,'pinterest',?,?,'alice','secret-id',1,'account','label','post','board','private','title','alt','media','image/jpeg',1,?,'alt',
      'pin','pin-pinterest','pinterest',1,'rejected',?,?,?,?, 'UTC')`
    )
    .run('p'.repeat(43), origin, siteId, 'b'.repeat(64), now, now, iso(now + hour), now + hour);
  const data = await check();
  assert.equal(data.incomplete, false);
  assert.deepEqual(reasons(data), [
    ['facebook', 'blocked'],
    ['instagram', 'expired'],
    ['linkedin', 'rejected'],
    ['pinterest', 'rejected'],
    ['threads', 'unconfirmed']
  ]);
  advance(600001);
  assert.equal((await check()).alerts.filter(a => a.reason === 'unconfirmed').length, 3);
});

test('only unsatisfied planned slots inside the next 24 hours need a reminder, never an approved native or manual release', async t => {
  const {sql, check} = setup(t);
  const providers = ['facebook', 'instagram', 'linkedin', 'threads', 'pinterest', 'x'];
  for (const provider of providers) planned(sql, {id: 'post', provider, due: now + 24 * hour});
  planned(sql, {user: 'other', id: 'other'});
  planned(sql, {id: 'later', due: now + 24 * hour + 60000});
  planned(sql, {id: 'past', due: now - 60000});
  planned(sql, {id: 'draft'});
  sql.exec("UPDATE planner_posts SET stage='draft' WHERE id='draft'");
  meta(sql, {id: 'post', status: 'processing', warning: 'FACEBOOK_NATIVE', due: now + 24 * hour});
  sql
    .prepare(
      "INSERT INTO planner_manual_publications VALUES ('alice','manual','post','post-threads','threads',?,NULL)"
    )
    .run(iso(now));
  assert.deepEqual(reasons(await check()), [
    ['instagram', 'approval'],
    ['linkedin', 'approval'],
    ['pinterest', 'approval']
  ]);
  assert.deepEqual(reasons(await check({approvals: false})), []);
  sql.exec('DROP TABLE pinterest_publications');
  assert.ok((await check()).incomplete);
});

test('warnings distinguish a grant expiring before dispatch from a grant that has expired', async t => {
  const {sql, check} = setup(t);
  grants(sql);
  planned(sql, {id: 'print', provider: 'facebook'});
  meta(sql, {provider: 'facebook'});
  const expireAt = sql.prepare('UPDATE planner_meta_credentials SET expires_at_ms=?');
  expireAt.run(now + hour + 1);
  assert.deepEqual(reasons(await check()), []);
  expireAt.run(now + hour);
  assert.deepEqual(reasons(await check()), [['facebook', 'expiring']]);
  expireAt.run(now);
  assert.deepEqual(reasons(await check()), [['facebook', 'connection']]);
  assert.ok(!JSON.stringify(await check()).includes('accessUntil'));
});

test('a different published post with the same text only matters during the actual duplicate window', async t => {
  const {sql, check} = setup(t);
  grants(sql);
  planned(sql);
  social(sql);
  social(sql, {id: 'older', state: 'published'});
  assert.deepEqual(reasons(await check()), []);
  sql
    .prepare("UPDATE social_schedule_heartbeats SET last_seen_at_ms=? WHERE provider='threads'")
    .run(now + hour - 1000);
  assert.deepEqual(reasons(await check({now: now + hour - 1000})), []);
  sql.prepare("UPDATE social_publications SET recorded_at_ms=? WHERE state='published'").run(now + hour - 2000);
  assert.deepEqual(reasons(await check({now: now + hour - 1000})), [['threads', 'changed']]);
});
