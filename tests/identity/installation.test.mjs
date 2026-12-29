import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp, readFile, writeFile, rm, stat, readdir, symlink} from 'node:fs/promises';
import {planDomain, installDomain, operatorInvite, updateDomain} from '../../scripts/domain/installation.mjs';
import {digest} from '../../modules/identity/policy.mjs';
import {origin, originB, stamp} from './support.mjs';

async function temp(t) {
  const root = await mkdtemp(join(tmpdir(), 'takt-tenant-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  return root;
}
async function migrate(t, base) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys = ON');
  const files = (await readdir(base)).sort();
  for (const name of files) db.exec(await readFile(join(base, name), 'utf8'));
  return db;
}

test('provision two isolated Workers with unique storage keys, private files and working migrations', async t => {
  const root = await temp(t);
  const a = await planDomain({origin, name: 'Atelier West', 'database-id': randomUUID()});
  const b = await planDomain({
    origin: originB,
    name: 'Atelier Ost',
    registration: 'open',
    'database-id': randomUUID()
  });
  assert.equal(a.config.vars.TAKT_REGISTRATION, 'invite');
  assert.equal(b.config.vars.TAKT_REGISTRATION, 'open');
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.database, b.database);
  assert.notEqual(a.bucket, b.bucket);
  assert.equal(a.redirect, origin + '/auth/google/callback');
  const keys = [];
  for (const plan of [a, b]) {
    const {count, fresh} = await installDomain(plan, root);
    assert.ok(count >= 46 && fresh);
    const dir = join(root, plan.directory),
      file = join(dir, 'storage-keys.json');
    if (process.platform !== 'win32') {
      assert.equal((await stat(dir)).mode & 0o777, 0o700);
      assert.equal((await stat(file)).mode & 0o777, 0o600);
    }
    const config = JSON.parse(await readFile(join(dir, 'wrangler.json'), 'utf8'));
    assert.equal(config.main, '../../dist/domain/index.js');
    assert.deepEqual(config.triggers.crons, ['* * * * *']);
    assert.deepEqual(config.routes, [{pattern: plan.host, custom_domain: true}]);
    assert.ok(!config.workers_dev && !config.preview_urls && !config.observability.enabled);
    assert.doesNotMatch(JSON.stringify(config), /VAULT_KEY|PUSH_KEY|CLIENT_SECRET/);
    const vault = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(Buffer.from(vault.TAKT_AI_VAULT_KEY, 'base64').length, 32);
    assert.ok(JSON.parse(vault.TAKT_DELIVERY_PUSH_KEY).d);
    keys.push(vault);
    assert.equal((await installDomain(plan, root)).fresh, false);
    assert.equal(await updateDomain(plan.origin, root), count);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), vault);
    const db = await migrate(t, join(dir, 'migrations'));
    assert.deepEqual(
      {...db.prepare('SELECT * FROM domain_installation').get()},
      {id: 1, site_id: plan.id, origin: plan.origin}
    );
    const bootstrap = await operatorInvite(plan.origin, root, stamp);
    const link = new URL((await readFile(join(root, bootstrap.link), 'utf8')).trim());
    assert.equal(link.origin, plan.origin);
    assert.equal(link.search, '');
    const token = link.hash.split('=')[1];
    const command = await readFile(join(root, bootstrap.sql), 'utf8');
    assert.ok(token.length === 43 && !command.includes(token));
    db.exec(command);
    const row = db.prepare('SELECT * FROM domain_invites').get();
    assert.equal(row.role, 'operator');
    assert.equal(row.invite_hash, await digest(token));
    assert.equal(row.expires_ms, stamp + 3600000);
    const newer = await operatorInvite(plan.origin, root, stamp + 500);
    db.exec(await readFile(join(root, newer.sql), 'utf8'));
    assert.equal(
      db.prepare('SELECT count(*) AS n FROM domain_invites WHERE invite_hash=?').get(row.invite_hash).n,
      0
    );
  }
  assert.notEqual(keys[0].TAKT_AI_VAULT_KEY, keys[1].TAKT_AI_VAULT_KEY);
  assert.notEqual(keys[0].TAKT_DELIVERY_PUSH_KEY, keys[1].TAKT_DELIVERY_PUSH_KEY);
});

test('reject accidental D1 reuse, route changes, unknown modes and symlinked deployment directories', async t => {
  const root = await temp(t);
  const id = randomUUID(),
    plan = await planDomain({origin, 'database-id': id});
  await installDomain(plan, root);
  await assert.rejects(installDomain(await planDomain({origin: originB, 'database-id': id}), root));
  await assert.rejects(planDomain({origin, registration: 'world'}));
  await assert.rejects(planDomain({origin, legal: 'javascript:alert(1)'}));
  await assert.rejects(planDomain({origin: 'https://example.org/../../private'}));
  await assert.rejects(planDomain({origin, 'database-id': 'wrong-directory'}));
  const filename = join(root, plan.directory, 'wrangler.json');
  const config = JSON.parse(await readFile(filename, 'utf8'));
  config.routes[0].pattern = '*.atelier.example';
  await writeFile(filename, JSON.stringify(config));
  await assert.rejects(updateDomain(origin, root));
  await assert.rejects(operatorInvite(origin, root));
  if (process.platform !== 'win32') {
    const other = await temp(t);
    await symlink(root, join(other, '.takt-domains'));
    await assert.rejects(installDomain(plan, other));
  }
});

test('sync adds the public Designer asset binding to old domain configurations without replacing customer settings', async t => {
  const root = await temp(t);
  const plan = await planDomain({origin, name: 'Designer', registration: 'open', 'database-id': randomUUID()});
  await installDomain(plan, root);
  const path = join(root, plan.directory, 'wrangler.json');
  const get = async () => JSON.parse(await readFile(path, 'utf8'));
  const config = await get();
  assert.equal(config.assets.binding, 'DESIGN_ASSETS');
  assert.equal(config.assets.directory, '../../public/designer/assets');
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.assets.html_handling, 'none');
  const legacy = structuredClone(config);
  delete legacy.assets;
  legacy.vars.TAKT_CUSTOM = 'a customer setting';
  await writeFile(path, JSON.stringify(legacy));
  await updateDomain(origin, root);
  assert.deepEqual(await get(), {...legacy, assets: config.assets});
  await updateDomain(origin, root);
  assert.deepEqual(await get(), {...legacy, assets: config.assets});
  const own = {...legacy, assets: {directory: './customer-assets'}};
  await writeFile(path, JSON.stringify(own));
  await assert.rejects(updateDomain(origin, root), /DESIGN_ASSETS/);
  assert.deepEqual(await get(), own);
});
