import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {MANUAL_PUBLICATION_PATH} from '../../modules/data/manual-publication.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {createLocalHandler} from '../../server/handler.mjs';
import {LocalDatabase} from '../../server/storage.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {D1TestAdapter, fixture} from './support.mjs';

const origin = 'https://planner.example';
const local = 'http://localhost:3000';
const confirmedAt = '2026-12-01T13:15:30.123Z';
const clock = () => Date.parse(confirmedAt);
const plannerPath = '/api/planner/state';
const receiptPath = MANUAL_PUBLICATION_PATH;
const write = {postId: 'post-1', channelId: 'instagram', expectedPlannerRevision: 1, url: null};
const migration = new URL('../../drizzle/0015_manual_publications.sql', import.meta.url);

function client(handler, env, base = origin, defaultOwner = 'alice') {
  return (path = receiptPath, {method = 'GET', owner = defaultOwner, body, headers = {}} = {}) => {
    const request = new Request(base + path, {method, headers: {
      ...(owner ? {'oai-authenticated-user-id': owner} : {}),
      ...(body === undefined ? {} : {Origin: base, 'X-Planner-Request': '1', 'Content-Type': 'application/json'}),
      ...headers,
    }, body: body === undefined ? undefined : JSON.stringify(body)});
    return handler.fetch(request, env);
  };
}

function hosted(t, {installMigration = true} = {}) {
  const DB = new D1TestAdapter();
  t.after(() => DB.sql.close());
  if (installMigration) DB.sql.exec(readFileSync(migration, 'utf8'));
  return {DB, request: client(createSitesHandler({clock, oauthTransport() { assert.fail('Unexpected provider request'); }}), {DB})};
}

async function failure(response, status, code) {
  assert.equal(response.status, status);
  const data = await response.json();
  assert.equal(data.error.code, code);
}

test('hosted manual confirmations are owner-scoped, canonicalized and replay safe without planner mutations', async t => {
  const {request} = hosted(t);
  for (const owner of ['alice', 'bob']) {
    assert.equal((await request(plannerPath, {owner, method: 'PUT', body: fixture()})).status, 200);
  }
  const plannerBefore = await (await request(plannerPath)).json();
  const input = {...write, url: 'https://Social.example/p/Öffentlich'};
  const results = await Promise.all([request(undefined, {method: 'POST', body: input}), request(undefined, {method: 'POST', body: input})]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
  const [{receipt}, duplicate] = await Promise.all(results.map(result => result.json()));
  assert.match(receipt.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(receipt, {id: receipt.id, postId: 'post-1', variantId: 'variant-1', channelId: 'instagram', confirmedAt,
    url: 'https://social.example/p/%C3%96ffentlich'});
  assert.deepEqual(duplicate, {receipt});
  assert.deepEqual(await (await request()).json(), {receipts: [receipt]});
  assert.deepEqual(await (await request(undefined, {owner: 'bob'})).json(), {receipts: []});
  assert.deepEqual(await (await request(plannerPath)).json(), plannerBefore);
  await failure(await request(undefined, {method: 'POST', body: write}), 409, 'MANUAL_RECEIPT_CONFLICT');

  const correction = {postId: 'post-1', channelId: 'instagram', receiptId: receipt.id};
  await failure(await request(undefined, {method: 'DELETE', body: correction, owner: 'bob'}), 409, 'MANUAL_RECEIPT_CONFLICT');
  const removed = await request(undefined, {method: 'DELETE', body: correction});
  assert.equal(removed.status, 204);
  assert.equal(await removed.text(), '');
  const replaced = await (await request(undefined, {method: 'POST', body: write})).json();
  assert.notEqual(replaced.receipt.id, receipt.id);
  await failure(await request(undefined, {method: 'DELETE', body: correction}), 409, 'MANUAL_RECEIPT_CONFLICT');
  assert.deepEqual(await (await request()).json(), {receipts: [replaced.receipt]});
});

test('manual receipts are bound to an exact saved draft or planned variant and survive edits independently', async t => {
  const {request} = hosted(t);
  const data = fixture();
  const add = (id, stage) => ({...structuredClone(data.posts[0]), id, stage,
    variants: [{...data.posts[0].variants[0], id: `variant-${id}`} ]});
  data.posts.push(add('draft', 'draft'), add('idea', 'idea'), add('archived', 'archived'));
  assert.equal((await request(plannerPath, {method: 'PUT', body: data})).status, 200);
  await failure(await request(undefined, {method: 'POST', body: {...write, expectedPlannerRevision: 0}}), 409, 'REVISION_CONFLICT');
  for (const postId of ['not-saved', 'idea', 'archived']) {
    await failure(await request(undefined, {method: 'POST', body: {...write, postId}}), 404, 'MANUAL_VARIANT_NOT_FOUND');
  }
  await failure(await request(undefined, {method: 'POST', body: {...write, channelId: 'not-selected'}}), 404, 'MANUAL_VARIANT_NOT_FOUND');
  for (const postId of ['post-1', 'draft']) {
    assert.equal((await request(undefined, {method: 'POST', body: {...write, postId}})).status, 201);
  }
  const original = await (await request()).json();
  const planner = await (await request(plannerPath)).json();
  planner.posts = planner.posts.filter(post => post.id !== 'draft');
  const edited = planner.posts.find(post => post.id === 'post-1');
  edited.body = 'Revision zwei';
  edited.variants[0].id = 'replacement-variant';
  assert.equal((await request(plannerPath, {method: 'PUT', body: planner})).status, 200);
  await failure(await request(undefined, {method: 'POST', body: write}), 409, 'REVISION_CONFLICT');
  await failure(await request(undefined, {method: 'POST', body: {...write, expectedPlannerRevision: 2}}), 409, 'MANUAL_RECEIPT_CONFLICT');
  assert.deepEqual(await (await request()).json(), original);
  const removed = original.receipts.find(receipt => receipt.postId === 'draft');
  assert.equal((await request(undefined, {method: 'DELETE', body: {postId: removed.postId, channelId: removed.channelId, receiptId: removed.id}})).status, 204);
});

test('hosted endpoints deny malformed, ambiguous or non-owner requests and fail closed before DDL', async t => {
  const {request} = hosted(t);
  await failure(await request(undefined, {owner: null}), 401, 'SIGN_IN_REQUIRED');
  await failure(await request(undefined, {headers: {Origin: 'https://foreign.example'}}), 403, 'CROSS_ORIGIN_REQUEST');
  await failure(await request(undefined, {method: 'POST', body: write, headers: {'X-Planner-Request': ''}}), 403, 'CROSS_ORIGIN_REQUEST');
  await failure(await request(undefined, {method: 'POST', body: write, headers: {Origin: 'https://foreign.example'}}), 403, 'CROSS_ORIGIN_REQUEST');
  await failure(await request(undefined, {method: 'POST', body: write, headers: {'Sec-Fetch-Site': 'cross-site'}}), 403, 'CROSS_ORIGIN_REQUEST');
  await failure(await request(undefined, {method: 'POST', body: write, headers: {'Content-Type': 'text/plain'}}), 415, 'JSON_REQUIRED');
  await failure(await request(receiptPath + '?owner=bob'), 400, 'INVALID_MANUAL_RECEIPT');
  await failure(await request(undefined, {method: 'HEAD'}), 405, 'METHOD_NOT_ALLOWED');
  await failure(await request(undefined, {method: 'POST', body: {...write, ownerId: 'bob'}}), 400, 'INVALID_MANUAL_RECEIPT');
  await failure(await request(undefined, {method: 'POST', body: {...write, url: 'a'.repeat(8192)}}), 413, 'PAYLOAD_TOO_LARGE');
  for (const url of ['', 'http://social.example/', 'https://user:pass@social.example/p/1', 'javascript:alert(1)', '//social.example/p/1', 'https://social.example/a b']) {
    await failure(await request(undefined, {method: 'POST', body: {...write, url}}), 400, 'INVALID_MANUAL_RECEIPT');
  }
  const uninstalled = hosted(t, {installMigration: false});
  await failure(await uninstalled.request(), 503, 'MANUAL_PUBLICATIONS_UNAVAILABLE');
  assert.equal(uninstalled.DB.sql.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='planner_manual_publications'").get().n, 0);
});

test('local upgrade adds receipt storage without changing saved planner state and preserves receipts after restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'takt-manual-receipts-'));
  let handler;
  t.after(async () => { handler?.close(); await rm(directory, {recursive: true, force: true}); });
  const legacy = new LocalDatabase(directory);
  const planner = new PlannerRepository(legacy);
  const owner = 'local-preview-workspace';
  const before = await planner.save(owner, fixture());
  legacy.sql.exec('DROP TABLE planner_design_history; DROP TABLE planner_design_outputs; DROP TABLE planner_designs; DROP TABLE planner_market_profiles; DROP TABLE planner_desk; DROP TABLE planner_automation_requests; DROP TABLE planner_manual_publications; DELETE FROM local_migrations WHERE version>=9;');
  legacy.close();

  handler = createLocalHandler({directory, clock});
  let request = client(handler, undefined, local, null);
  assert.deepEqual(await (await request()).json(), {receipts: []});
  assert.equal((await request(undefined, {owner: 'spoofed'})).status, 400);
  assert.equal((await handler.fetch(new Request('http://localhost:5999' + receiptPath))).status, 421);
  const result = await request(undefined, {method: 'POST', body: write});
  assert.equal(result.status, 201);
  const {receipt} = await result.json();
  handler.close();
  handler = createLocalHandler({directory, clock});
  request = client(handler, undefined, local, null);
  assert.deepEqual(await (await request()).json(), {receipts: [receipt]});
  const after = await (await request(plannerPath)).json();
  assert.deepEqual(after.posts, before.posts);
  assert.equal(after.revision, before.revision);
});
