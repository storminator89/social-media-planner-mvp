import test from 'node:test';
import assert from 'node:assert/strict';
import {makeFixture, origin, originB, opaque} from './support.mjs';
import {fixture, png} from '../data/support.mjs';
import {domainHost, isolatedMedia} from '../../modules/identity/policy.mjs';
import worker from '../../dist/domain/index.js';
import sites from '../../dist/server/index.js';

const state = '/api/planner/state',
  media = '/api/planner/media';
const write = (auth, body = fixture()) => ({
  ...auth,
  method: 'PUT',
  headers: {'X-Planner-Request': '1', 'Content-Type': 'application/json'},
  body: JSON.stringify(body)
});
const read = async (f, auth) => (await f.fetch(state, auth)).json();

test('the public domain build cannot accept a Sites identity or expose private APIs, setup or signed-in pages', async t => {
  const f = await makeFixture(t);
  const spoof = {
    'oai-authenticated-user-id': 'victim',
    'oai-authenticated-user-email': 'victim@example.org',
    'X-Forwarded-Host': 'other.example',
    Authorization: 'Bearer spoof',
    'X-Takt-Window': opaque()
  };
  for (const path of [
    state,
    '/api/planner/workspaces',
    '/api/planner/delivery-alerts',
    '/api/automation/setup',
    '/api/ai/knowledge',
    '/api/providers/meta/status',
    '/mcp',
    '/api/planner/media/fake'
  ]) {
    const res = await worker.fetch(new Request(origin + path, {headers: spoof}), f.env);
    assert.equal(res.status, 401, path);
    assert.match(res.headers.get('Cache-Control'), /no-store/);
  }
  for (const path of [
    '/signin-with-chatgpt',
    '/signout-with-chatgpt',
    '/api/cloud/tick',
    '/api/cloud/morning-check'
  ]) {
    assert.equal((await worker.fetch(new Request(origin + path, {headers: spoof}), f.env)).status, 404);
  }
  const doc = await worker.fetch(new Request(origin + '/studio.html', {headers: spoof}), f.env);
  assert.match(await doc.text(), /Mit Google fortfahren/);
  const existing = await sites.fetch(new Request(origin), f.env);
  assert.equal(existing.status, 401);
  assert.match(await existing.text(), /Mit ChatGPT anmelden/);
  assert.equal(
    (await sites.fetch(new Request(origin + state, {headers: {cookie: (await f.signIn()).cookie}}), f.env)).status,
    401
  );
});

test('same email and post IDs do not merge accounts, even after a later email change', async t => {
  const f = await makeFixture(t);
  const a = await f.signIn();
  assert.equal((await f.fetch(state, write(a))).status, 200);
  const owner = f.sql.prepare('SELECT owner_id FROM domain_accounts').get().owner_id;
  assert.equal((await read(f, a)).posts[0].title, 'Start');
  const mediaResponse = await f.fetch(media, {
    ...a,
    method: 'POST',
    headers: {'X-Planner-Request': '1', 'Content-Type': 'image/png'},
    body: png
  });
  assert.equal(mediaResponse.status, 201);
  const id = f.sql.prepare('SELECT id FROM planner_media').get().id;
  assert.equal((await f.fetch(media + '/' + id, a)).status, 200);
  f.google.options.claims.sub = 'other-user';
  const b = await f.signIn();
  const impersonation = {...b, headers: {'oai-authenticated-user-id': owner}};
  assert.equal((await read(f, impersonation)).posts.length, 0);
  assert.equal((await f.fetch(media + '/' + id, impersonation)).status, 404);
  const second = fixture();
  second.posts[0].title = 'Zweiter Beitrag';
  assert.equal((await f.fetch(state, write(b, second))).status, 200);
  assert.equal((await read(f, impersonation)).posts[0].title, second.posts[0].title);
  delete f.google.options.claims.sub;
  f.google.options.claims.email = 'changed@example.org';
  const returned = await f.signIn();
  assert.equal((await read(f, returned)).posts[0].title, 'Start');
  assert.match(await (await f.fetch('/konto', returned)).text(), /changed@example\.org/);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM domain_accounts').get().n, 2);
});

test('two customer domains never select each other’s database, credentials, cookies, callbacks or bucket keys', async t => {
  const left = await makeFixture(t);
  const right = await makeFixture(t, {site: originB, provider: left.google, bucket: left.env.BUCKET});
  const flow = await left.begin();
  assert.equal((await right.finish(flow)).headers.get('Location'), '/anmelden?notice=invalid');
  assert.equal(left.google.requests.length, 0);
  const a = await left.signIn(),
    b = await right.signIn();
  assert.equal((await left.fetch(state, write(a))).status, 200);
  assert.equal((await read(right, b)).posts.length, 0);
  assert.equal((await right.fetch(state, a)).status, 401);
  assert.equal((await left.fetch(state, b)).status, 401);
  assert.notEqual(
    left.sql.prepare('SELECT subject_hash FROM domain_accounts').get().subject_hash,
    right.sql.prepare('SELECT subject_hash FROM domain_accounts').get().subject_hash
  );
  const westBucket = isolatedMedia(left.env.BUCKET, left.env.TAKT_SITE_ID);
  const eastBucket = isolatedMedia(right.env.BUCKET, right.env.TAKT_SITE_ID);
  await westBucket.put('identical-key', png);
  assert.equal(await eastBucket.get('identical-key'), null);
  await eastBucket.delete('identical-key');
  assert.ok(await westBucket.get('identical-key'));
  assert.throws(() => eastBucket.get('../identical-key'));
  right.env.DB = left.env.DB;
  assert.equal((await right.fetch(state, a)).status, 503);
  await assert.rejects(right.app.scheduled({}, right.env), /Storage/);
  for (const url of [originB, 'http://west.atelier.example', origin + ':8080', origin + '.other.example']) {
    assert.equal(
      (await left.app.fetch(new Request(url + state, {headers: {cookie: a.cookie}}), left.env)).status,
      404
    );
  }
  assert.equal((await left.fetch(state, {...a, headers: {Host: 'other.example'}})).status, 404);
  assert.equal((await left.fetch(state, {...a, headers: {'X-Forwarded-Host': 'other.example'}})).status, 200);
});

test('login and planner mutations require exact origins and current tab binding, including after switching accounts', async t => {
  const f = await makeFixture(t);
  const a = await f.signIn();
  f.google.options.claims.sub = 'other-user';
  const b = await f.signIn();
  for (const source of ['null', originB, null]) {
    assert.equal((await f.fetch(state, {...write(a), source})).status, 403);
  }
  assert.equal((await f.fetch(state, write({cookie: a.cookie}))).status, 403);
  assert.equal((await f.fetch(state, {...write(a), cookie: b.cookie})).status, 401);
  assert.equal((await f.fetch(state, {...a, cookie: b.cookie})).status, 401);
  assert.equal((await f.fetch(state, {cookie: a.cookie + '; ' + b.cookie})).status, 401);
  assert.equal((await f.fetch(state, {cookie: b.cookie, headers: {'Sec-Fetch-Site': 'same-site'}})).status, 403);
  assert.equal((await read(f, a)).posts.length, 0);
  assert.equal((await read(f, b)).posts.length, 0);
});

test('incorrect Google configuration, wildcard, aliases and unpinned origins fail closed', async t => {
  const f = await makeFixture(t);
  for (const value of [
    'https://localhost',
    'https://127.0.0.1',
    'https://*.example.org',
    'https://evil@atelier.example',
    'https://other.invalid#fragment',
    'http://takt.example',
    'https://name.workers.dev',
    'https://name.chatgpt.site',
    'https://bad.example.',
    'https://takt.example/',
    'https://x.example:8443'
  ]) {
    assert.equal(domainHost(value), null);
  }
  for (const env of [
    {TAKT_GOOGLE_CLIENT_SECRET: null},
    {TAKT_GOOGLE_CLIENT_ID: 'invalid'},
    {TAKT_REGISTRATION: 'yes'},
    {TAKT_SITE_ID: 'another-site'},
    {DB: null},
    {BUCKET: null}
  ]) {
    const res = await f.app.fetch(new Request(origin + '/'), {...f.env, ...env});
    assert.equal(res.status, 503);
    assert.ok(!(await res.text()).includes(f.google.clientSecret));
  }
});
