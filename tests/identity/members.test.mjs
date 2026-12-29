import test from 'node:test';
import assert from 'node:assert/strict';
import {makeFixture, opaque} from './support.mjs';
import {meta, social} from '../alerts/support.mjs';
import {fixture} from '../data/support.mjs';

const path = '/auth/members';
const update = (f, auth, member, action = 'block') =>
  f.submit(path, {member: member.id, version: member.version, action, proof: auth.proof}, auth);

test('a successful lock is confirmed even when D1 counts the session deletions made by the trigger', async t => {
  const f = await makeFixture(t);
  const operator = await f.signIn({invite: await f.makeInvite('operator')});
  f.google.options.claims = {sub: 'writer', email_verified: true, email: 'writer@example.org'};
  const first = await f.signIn();
  const second = await f.signIn();
  const {
    members: [member]
  } = await (await f.fetch(path, operator)).json();

  // Match D1's total changes, including trigger side effects. SQLite's
  // statement.run().changes by itself only counts the updated account.
  const total = f.sql.prepare('SELECT total_changes() AS n');
  const prepare = f.env.DB.prepare.bind(f.env.DB);
  f.env.DB.prepare = query => {
    const statement = prepare(query);
    const run = statement.run.bind(statement);
    statement.run = async () => {
      const before = total.get().n;
      const result = await run();
      result.meta.changes = total.get().n - before;
      return result;
    };
    return statement;
  };
  const before = total.get().n;
  assert.equal((await update(f, operator, member)).status, 204);
  assert.equal(total.get().n - before, 3);
  for (const auth of [first, second]) assert.equal((await f.fetch('/auth/status', auth)).status, 401);
  assert.equal((await update(f, operator, member)).status, 409);
  assert.equal((await update(f, operator, {...member, version: member.version + 1}, 'enable')).status, 204);
});

test('the operator can lock only members, invalidating all sessions and queued jobs without touching prior deliveries', async t => {
  const f = await makeFixture(t);
  const admin = await f.signIn({invite: await f.makeInvite('operator')});
  f.google.options.claims = {sub: 'colleague', email_verified: true, email: 'colleague@example.org'};
  const a = await f.signIn(),
    b = await f.signIn();
  const operator = f.sql.prepare("SELECT owner_id FROM domain_accounts WHERE role='operator'").get().owner_id;
  assert.equal((await f.fetch(path, a)).status, 403);
  assert.equal((await f.fetch(path, {cookie: admin.cookie})).status, 403);
  assert.equal((await f.fetch(path + '?after=bad', admin)).status, 400);
  const {members, more} = await (await f.fetch(path, admin)).json();
  assert.equal(members.length, 1);
  assert.equal(more, false);
  const [member] = members,
    user = member.id;
  assert.deepEqual(member, {id: user, version: 1, email: 'colleague@example.org', blocked: false});
  assert.equal((await update(f, a, member)).status, 403);
  assert.notEqual((await update(f, admin, {id: operator, version: 1})).status, 204);
  assert.equal(
    (
      await f.fetch('/api/planner/state', {
        ...a,
        method: 'PUT',
        body: JSON.stringify(fixture()),
        headers: {'X-Planner-Request': '1', 'Content-Type': 'application/json'}
      })
    ).status,
    200
  );

  meta(f.sql, {id: 'takt', user});
  meta(f.sql, {id: 'sent', user, status: 'published'});
  meta(f.sql, {id: 'native', user, warning: 'FACEBOOK_NATIVE'});
  social(f.sql, {id: 'linkedin', provider: 'linkedin', user});
  social(f.sql, {id: 'published', state: 'published', user});
  social(f.sql, {id: 'other', user: operator});
  f.sql
    .prepare(
      `INSERT INTO delivery_alert_devices(id,site_id,site_origin,owner_id,sealed,approvals,created_at_ms)
    VALUES(?,?,?,?,?,0,?)`
    )
    .run(opaque(), f.env.TAKT_SITE_ID, f.site, user, opaque(), f.clock());
  assert.equal((await update(f, admin, member)).status, 204);
  assert.equal((await update(f, admin, member)).status, 409);
  for (const auth of [a, b]) assert.equal((await f.fetch('/api/planner/state', auth)).status, 401);
  assert.equal((await f.finish(await f.begin())).headers.get('Location'), '/anmelden?notice=denied');
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM delivery_alert_devices').get().n, 0);
  assert.deepEqual(
    {...f.sql.prepare("SELECT state,reason FROM meta_scheduled_publications WHERE id LIKE '%taktfacebook'").get()},
    {state: 'cancelled', reason: 'CANCELLED_BY_USER'}
  );
  assert.equal(
    f.sql.prepare("SELECT count(*) AS n FROM meta_scheduled_publications WHERE state='active'").get().n,
    2
  );
  assert.equal(
    f.sql.prepare("SELECT state FROM social_publications WHERE provider='linkedin'").get().state,
    'cancelled'
  );
  assert.equal(
    f.sql.prepare("SELECT state FROM social_publications WHERE source_post_id='published'").get().state,
    'published'
  );
  assert.equal(
    f.sql.prepare("SELECT state FROM social_publications WHERE source_post_id='other'").get().state,
    'scheduled'
  );
  const current = (await (await f.fetch(path, admin)).json()).members[0];
  assert.ok(current.blocked);
  assert.equal((await update(f, admin, current, 'enable')).status, 204);
  assert.equal((await f.fetch('/api/planner/state', a)).status, 401);
  assert.equal((await (await f.fetch('/api/planner/state', await f.signIn())).json()).posts[0].title, 'Start');
  assert.equal((await (await f.fetch('/api/planner/state', admin)).json()).posts.length, 0);
  assert.equal(
    f.sql.prepare("SELECT state FROM social_publications WHERE provider='linkedin'").get().state,
    'cancelled'
  );
});

test('operator listing is paged, operator access does not confer planner or private AI knowledge access', async t => {
  const f = await makeFixture(t);
  f.env.TAKT_AI_VAULT_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
  const admin = await f.signIn({invite: await f.makeInvite('operator')});
  f.google.options.claims.sub = 'member';
  const user = await f.signIn();
  for (let n = 0; n < 21; n++) {
    f.sql
      .prepare(
        "INSERT INTO domain_accounts (owner_id,subject_hash,email,role,created_ms,last_login_ms) VALUES(?,?,?,'member',?,?)"
      )
      .run('g_' + opaque(), opaque(), 'name-' + n + '@example.org', f.clock(), f.clock());
  }
  const first = await (await f.fetch(path, admin)).json();
  assert.ok(first.more);
  assert.equal(first.members.length, 20);
  const second = await (await f.fetch(path + '?after=' + first.members.at(-1).id, admin)).json();
  assert.ok(!second.more);
  assert.equal(new Set(first.members.concat(second.members).map(item => item.id)).size, 22);
  const knowledge = '/api/ai/knowledge';
  const blank = await (await f.fetch(knowledge, user)).json();
  const data = {version: blank.version, notes: {...blank.notes, company: 'Unternehmenswissen'}};
  const result = await f.fetch(knowledge, {
    ...user,
    method: 'POST',
    headers: {'X-Planner-Request': '1', 'Content-Type': 'application/json'},
    body: JSON.stringify(data)
  });
  assert.equal(result.status, 200);
  assert.equal((await (await f.fetch(knowledge, admin)).json()).notes.company, '');
  assert.equal((await (await f.fetch(knowledge, user)).json()).notes.company, data.notes.company);
});
