import test from 'node:test';
import assert from 'node:assert/strict';
import {makeFixture, opaque, originB} from './support.mjs';
import {idleAge, sessionAge} from '../../modules/identity/policy.mjs';
import {beginSession} from '../../modules/identity/accounts.mjs';

const path = '/api/planner/state';

test('closed registration never auto-assigns privileges and the operator invitation cannot be raced', async t => {
  const f = await makeFixture(t, {registration: 'invite'});
  const invalid = await f.finish(await f.begin());
  assert.equal(invalid.headers.get('Location'), '/anmelden?notice=denied');
  const stale = await f.makeInvite('member', f.clock() - 100);
  assert.equal(
    (await f.finish(await f.begin({invite: stale}))).headers.get('Location'),
    '/anmelden?notice=denied'
  );
  const invite = await f.makeInvite('operator');
  const flow = await f.begin({invite});
  assert.ok(!flow.target.href.includes(invite));
  const result = await f.finish(flow);
  assert.equal(result.headers.get('Location'), '/');
  assert.equal(f.sql.prepare('SELECT role FROM domain_accounts').get().role, 'operator');
  f.google.options.claims.sub = 'intruder';
  assert.equal((await f.finish(await f.begin({invite}))).headers.get('Location'), '/anmelden?notice=denied');
  await f.makeInvite();
  const ticket = f.sql
    .prepare("SELECT invite_hash FROM domain_invites WHERE role='member' AND expires_ms>?")
    .get(f.clock());
  const attempts = await Promise.all(
    ['one', 'two'].map(subjectHash =>
      beginSession(
        f.env.DB,
        {registration: 'invite'},
        {subjectHash, email: 'member@example.org', inviteHash: ticket.invite_hash},
        f.clock()
      )
    )
  );
  assert.equal(attempts.filter(Boolean).length, 1);
});

test('only the operator can create and revoke links, without inheriting member data', async t => {
  const f = await makeFixture(t, {registration: 'invite'});
  const admin = await f.signIn({invite: await f.makeInvite('operator')});
  const adminPage = await (await f.fetch('/konto', admin)).text();
  assert.match(adminPage, /Einladungslink erstellen/);
  const issue = auth => f.submit('/auth/invite', {proof: auth.proof}, auth);
  const res = await issue(admin);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Cache-Control'), /no-store/);
  const {invite} = await res.json();
  assert.ok(!JSON.stringify(f.sql.prepare('SELECT * FROM domain_invites').all()).includes(invite));
  f.google.options.claims.sub = 'member';
  const user = await f.signIn({invite});
  assert.doesNotMatch(await (await f.fetch('/konto', user)).text(), /Einladungslink erstellen/);
  assert.equal((await issue(user)).status, 403);
  const another = (await (await issue(admin)).json()).invite;
  assert.equal((await f.submit('/auth/revoke-invites', {proof: user.proof}, user)).status, 403);
  assert.equal((await f.submit('/auth/revoke-invites', {proof: admin.proof}, admin)).status, 303);
  f.google.options.claims.sub = 'second-member';
  assert.equal(
    (await f.finish(await f.begin({invite: another}))).headers.get('Location'),
    '/anmelden?notice=denied'
  );
  f.env.TAKT_REGISTRATION = 'closed';
  assert.equal((await f.finish(await f.begin())).headers.get('Location'), '/anmelden?notice=denied');
  f.google.options.claims.sub = 'member';
  assert.equal((await f.fetch(path, await f.signIn())).status, 200);
});

test('sign out on one device or all devices is CSRF-protected and cancels matching push registrations', async t => {
  const f = await makeFixture(t);
  const a = await f.signIn(),
    b = await f.signIn();
  const owner = f.sql.prepare('SELECT owner_id FROM domain_accounts').get().owner_id;
  const device = opaque(),
    extra = opaque();
  for (const id of [device, extra])
    f.sql
      .prepare(
        `INSERT INTO delivery_alert_devices
    (id,site_id,site_origin,owner_id,sealed,approvals,created_at_ms) VALUES (?,?,?,?,?,0,?)`
      )
      .run(id, f.env.TAKT_SITE_ID, f.site, owner, opaque(), f.clock());
  assert.equal((await f.fetch('/auth/logout', a)).status, 405);
  assert.equal((await f.submit('/auth/logout', {proof: b.proof}, a)).status, 403);
  assert.equal((await f.submit('/auth/logout', {proof: a.proof}, {...a, source: originB})).status, 403);
  const logout = await f.submit('/auth/logout', {proof: a.proof, device}, a);
  assert.equal(logout.status, 303);
  assert.doesNotMatch(logout.headers.get('Clear-Site-Data'), /cookies/);
  assert.match(logout.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal((await f.fetch(path, a)).status, 401);
  assert.equal((await f.fetch(path, b)).status, 200);
  assert.equal(f.sql.prepare('SELECT id FROM delivery_alert_devices').get().id, extra);
  const c = await f.signIn();
  assert.equal((await f.submit('/auth/logout-all', {proof: b.proof}, b)).status, 303);
  assert.equal(f.sql.prepare('SELECT id FROM delivery_alert_devices').get(), undefined);
  assert.equal((await f.fetch(path, b)).status, 401);
  assert.equal((await f.fetch(path, c)).status, 401);
});

test('idle, absolute, concurrent and disabled sessions fail closed and housekeeping preserves planning data', async t => {
  const f = await makeFixture(t);
  const active = [];
  for (let n = 0; n < 6; n++) active.push(await f.signIn());
  assert.equal((await f.fetch(path, active[0])).status, 401);
  for (const auth of active.slice(1)) assert.equal((await f.fetch(path, auth)).status, 200);
  f.advance(idleAge);
  assert.equal((await f.fetch(path, active[5])).status, 401);
  const current = await f.signIn();
  for (let gap = idleAge / 2; gap < sessionAge; gap += idleAge / 2) {
    f.advance(idleAge / 2);
    assert.equal((await f.fetch(path, current)).status, 200);
  }
  f.advance(idleAge / 2);
  assert.equal((await f.fetch(path, current)).status, 401);
  await f.app.scheduled({}, f.env);
  assert.equal(f.sql.prepare('SELECT count(*) AS total FROM domain_sessions').get().total, 0);
  assert.equal(f.sql.prepare('SELECT count(*) AS total FROM domain_accounts').get().total, 1);
  const user = await f.signIn();
  f.sql.exec('UPDATE domain_accounts SET disabled_ms=1');
  assert.equal((await f.fetch(path, user)).status, 401);
  assert.equal((await f.finish(await f.begin())).headers.get('Location'), '/anmelden?notice=denied');
});

test('login bursts and oversized bodies are bounded, never keep raw IP addresses or forward to the provider', async t => {
  const f = await makeFixture(t);
  const headers = {'CF-Connecting-IP': '192.0.2.18', 'Content-Type': 'application/x-www-form-urlencoded'};
  assert.equal((await f.submit('/auth/google', {x: 'a'.repeat(1500)})).status, 400);
  for (let i = 0; i < 30; i++) assert.equal((await f.submit('/auth/google', {}, {headers})).status, 303);
  assert.equal((await f.submit('/auth/google', {}, {headers})).status, 429);
  assert.ok(!JSON.stringify(f.sql.prepare('SELECT * FROM domain_login_limits').all()).includes('192.0.2.18'));
  f.advance(600000);
  await f.app.scheduled({}, f.env);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM domain_authorizations').get().n, 0);
  assert.equal(f.google.requests.length, 0);
  assert.equal((await f.submit('/auth/google', {}, {headers})).status, 303);
});

test('an existing Google account can redeem the offline operator grant exactly once without a new owner', async t => {
  const f = await makeFixture(t);
  const a = await f.signIn();
  const original = f.sql.prepare('SELECT owner_id,role FROM domain_accounts').get();
  assert.equal(original.role, 'member');
  assert.equal((await f.fetch('/auth/members', a)).status, 403);
  const ticket = await f.makeInvite('operator');
  const admin = await f.signIn({invite: ticket});
  const after = f.sql.prepare('SELECT owner_id,role FROM domain_accounts').get();
  assert.equal(after.owner_id, original.owner_id);
  assert.equal(after.role, 'operator');
  assert.equal((await f.fetch('/auth/status', a)).status, 401);
  assert.equal((await f.fetch('/auth/members', admin)).status, 200);
  f.google.options.claims.sub = 'intruder';
  assert.equal(
    (await f.finish(await f.begin({invite: ticket}))).headers.get('Location'),
    '/anmelden?notice=denied'
  );
});
