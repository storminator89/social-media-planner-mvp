import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {D1TestAdapter, R2TestAdapter} from '../data/support.mjs';
import {MANUAL_PUBLICATION_PATH} from '../../modules/data/manual-publication.mjs';
import {resolveMetaOAuthRuntime} from '../../modules/meta/oauth-contract.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';

const origin = 'https://planner.example';
const publishing = '/api/providers/meta/publishing/';
const plannerState = '/api/planner/state';
const owner = 'alice';
const today = Date.parse('2026-12-01T10:00:00.000Z');
const minute = 60_000;
const due = today + 12 * minute;
const timezone = 'Europe/Berlin';
const apiVersion = 'v26.0';
const pageId = '104830012039816';
const instagramId = '17890123456789012';
const facebookPostId = `${pageId}_133785208712415`;
const appSecret = 'mock_scheduler_app_secret';
const pageToken = 'mock-scheduler-page-token';
const proof = createHmac('sha256', appSecret).update(pageToken).digest('hex');
const jpeg = Uint8Array.of(255, 216, 255, 224, 0, 16, 74, 70, 73, 70);
const iso = millis => new Date(millis).toISOString();
const confirm = id => ({id, confirm: true});

function readMigration(path) {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

function migratedDb() {
  const {entries} = JSON.parse(readMigration('../../drizzle/meta/_journal.json'));
  assert.equal(entries[0].tag, '0001_planner');
  // The D1 fixture applies the same first migration as hosted storage.
  assert.equal(readMigration('../../server/0001_planner.sql'), readMigration('../../drizzle/0001_planner.sql'));
  assert.ok(entries.some(({tag}) => tag === '0017_meta_scheduled_publications'));
  const db = new D1TestAdapter({through: 1});
  for (const {tag} of entries.slice(1)) db.sql.exec(readMigration(`../../drizzle/${tag}.sql`));
  return db;
}

async function seedCredentials(env) {
  const {db, cipher, config} = await resolveMetaOAuthRuntime(env, origin);
  const connectionId = crypto.randomUUID();
  const revision = 1;
  const userId = '87654321';
  const expiresAtMs = today + 24 * 60 * minute;
  const context = {
    siteId: config.siteId, ownerId: owner, provider: 'meta',
    configFingerprint: config.configFingerprint, contextFingerprint: config.contextFingerprint,
  };
  const seal = (purpose, subject, token) => cipher.seal(
    {...context, connectionId: `${connectionId}:${purpose}`},
    {revision, epoch: revision, subject, scopes: config.scopes, expiresAtMs},
    token,
  );
  const [userEnvelope, pageEnvelope] = await Promise.all([
    seal('user', userId, 'mock-scheduler-user-token'), seal('page', pageId, pageToken),
  ]);
  db.sql.prepare(`INSERT INTO planner_meta_credentials
    (site_id,owner_id,config_fingerprint,connection_id,revision,user_id,page_id,page_name,instagram_account_id,
     instagram_username,expires_at_ms,user_envelope,page_envelope,updated_at_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(config.siteId, owner, config.configFingerprint, connectionId, revision, userId, pageId, 'Stadtgarten',
      instagramId, 'stadtgarten', expiresAtMs, JSON.stringify(userEnvelope), JSON.stringify(pageEnvelope), today);
}

function graphResponse(request, body, status = 200) {
  const response = Response.json(body, {status});
  Object.defineProperty(response, 'url', {value: request.url});
  return response;
}

async function harness(t, mockResponse = request => graphResponse(request, {id: facebookPostId}),{discover=false}={}) {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Scheduling tests run offline'));
  const DB = migratedDb();
  t.after(() => DB.sql.close());
  const env = {
    DB, BUCKET: new R2TestAdapter(), TAKT_META_ENABLED: 'true', TAKT_META_PUBLISHING_ENABLED: 'true',
    TAKT_META_SCHEDULING_ENABLED: 'true', TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED: 'true',
    TAKT_META_APP_SECRET: appSecret,
    TAKT_META_CONFIGURATION: JSON.stringify({
      siteId: 'schedule-fixture', siteOrigin: origin, appId: '213456', loginConfigId: '765432', appConfigVersion: '1',
      apiVersion, redirectUri: origin + '/api/providers/meta/oauth/callback', pageId, instagramAccountId: instagramId,
    }),
    TAKT_META_KEYRING_JSON: JSON.stringify({activeKeyId: 'fixture', keys: {fixture: Buffer.alloc(32, 27).toString('base64')}}),
  };
  if(discover) {
    const {pageId,instagramAccountId,...config}=JSON.parse(env.TAKT_META_CONFIGURATION);
    env.TAKT_META_CONFIGURATION=JSON.stringify(config);
  } else await seedCredentials(env);
  let time = today;
  const clock = () => time;
  const calls = [];
  const handler = createSitesHandler({clock, oauthTransport: request => {
    calls.push(request);
    return mockResponse(request, calls.length);
  }});
  const tick = (at = time) => {
    time = at;
    return handler.scheduled({scheduledTime: time, cron: '* * * * *'}, env);
  };
  const fetch = (path, {method = 'GET', body, principal = owner, headers = {}} = {}) => {
    const request = new Request(new URL(path, origin), {
      method,
      headers: {
        ...(principal === null ? {} : {'oai-authenticated-user-id': principal}),
        ...(method === 'GET' ? {} : {Origin: origin, 'X-Planner-Request': '1', 'Content-Type': 'application/json'}),
        ...headers,
      },
      body: body === undefined || body instanceof Uint8Array ? body : JSON.stringify(body),
    });
    return handler.fetch(request, env);
  };
  async function json(path, options) {
    const response = await fetch(path, options);
    return {status: response.status, data: await response.json()};
  }
  const post = (action, body, options) => json(publishing + action, {...options, method: 'POST', body});
  const status = (id, options) => json(publishing + 'status?id=' + id, options);
  const schedule = options => json(publishing + 'schedule', options);
  const history = options => json(publishing + 'history', options);
  async function save(state) {
    const result = await json(plannerState, {method: 'PUT', body: state});
    assert.equal(result.status, 200, JSON.stringify(result.data));
    return result.data;
  }
  return {env, DB, calls, tick, fetch, json, post, status, schedule, history, save, setTime:value=>time=value};
}

function plannedPost(id, text, {provider = 'facebook', scheduledAt = due, mediaId = null, stage = 'planned'} = {}) {
  return {
    id, body: 'Basisbeitrag ' + id, stage, scheduleBinding: null, timezone,
    scheduledAt: stage === 'planned' ? iso(scheduledAt + minute) : null,
    variants: [{
      id: `${id}-${provider}`, channelId: `channel-${provider}`, body: text, inheritsBody: false, format: 'post',
      status: stage, scheduledAt: stage === 'planned' ? iso(scheduledAt) : null, timezone,
      mediaIds: mediaId === null ? [] : [mediaId],
    }],
  };
}

const initialState = posts => ({
  schemaVersion: 3, revision: 0, settings: {timezone}, posts,
  channels: ['facebook', 'instagram'].map(platform => ({
    id: `channel-${platform}`, platform, name: platform, postingSchedule: null,
  })),
});

function previewInput(saved, postId) {
  const [variant] = saved.posts.find(row => row.id === postId).variants;
  const {platform} = saved.channels.find(channel => channel.id === variant.channelId);
  return {
    provider: platform, text: variant.body, mediaId: variant.mediaIds[0] ?? null,
    source: {postId, channelId: variant.channelId, revision: saved.revision},
  };
}

async function preview(h, input) {
  const {status, data} = await h.post('preview', input);
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.state, 'review');
  assert.equal(data.text, input.text);
  return data;
}

async function arm(h, review) {
  const {status, data} = await h.post('schedule', confirm(review.id));
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.state, 'scheduled');
  assert.equal(data.scheduledAt, review.schedule.scheduledAt);
  return data;
}

async function armInstagramPicture(h) {
  const picture = await h.json('/api/planner/media', {
    method: 'POST', body: jpeg, headers: {'Content-Type': 'image/jpeg', 'X-Planner-File-Name': 'garten.jpg'},
  });
  assert.equal(picture.status, 201);
  const saved = await h.save(initialState([plannedPost('instagram', 'Bild aus dem Stadtgarten', {
    provider: 'instagram', mediaId: picture.data.id,
  })]));
  await h.tick();
  const review = await preview(h, previewInput(saved, 'instagram'));
  await arm(h, review);
  return review;
}

test('only an explicitly armed, exact saved variant produces an owned receipt at its due time', async t => {
  const h = await harness(t);
  const text = '  Gespeicherter Facebook-Kanaltext 💡\n';
  const saved = await h.save(initialState([
    plannedPost('review-and-arm', text),
    plannedPost('review-only', 'Kein Auftrag'),
    plannedPost('no-appointment', 'Ohne Termin', {stage: 'draft'}),
  ]));
  const candidate = previewInput(saved, 'review-and-arm');
  const ready = await h.schedule();
  assert.deepEqual(ready, {status: 200, data: {enabled: true, runnerReady: false, jobs: [], hasMore: false}});

  const coldPreview = await preview(h, candidate);
  assert.equal(coldPreview.schedule, undefined);
  assert.equal(coldPreview.scheduleIssue, 'offline');
  const unavailable = await h.post('schedule', confirm(coldPreview.id));
  assert.deepEqual(unavailable, {status: 503, data: {error: {code: 'META_SCHEDULING_UNAVAILABLE'}}});
  h.env.TAKT_META_SCHEDULING_ENABLED = 'false';
  assert.equal((await preview(h, candidate)).scheduleIssue, 'disabled');
  for (const input of [previewInput(saved, 'no-appointment'), {provider:'facebook',text:'Frei',mediaId:null}]) {
    const unscheduled = await preview(h, input);
    assert.equal('schedule' in unscheduled, false);
    assert.equal('scheduleIssue' in unscheduled, false);
  }
  h.env.TAKT_META_SCHEDULING_ENABLED = 'true';
  await h.tick();
  assert.equal((await h.schedule()).data.runnerReady, true);

  for (const changed of [
    {...candidate, text: text.trim()},
    {...candidate, source: {...candidate.source, revision: saved.revision - 1}},
    {...candidate, source: {...candidate.source, channelId: 'channel-instagram'}},
  ]) {
    const failure = await h.post('preview', changed);
    assert.deepEqual(failure, {status: 409, data: {error: {code: 'META_SOURCE_CHANGED'}}});
  }
  const review = await preview(h, candidate);
  assert.deepEqual(review.schedule, {scheduledAt: iso(due), timezone});
  assert.equal('scheduleIssue' in review, false);
  const reviewOnly = await preview(h, previewInput(saved, 'review-only'));
  assert.equal((await preview(h, previewInput(saved, 'no-appointment'))).schedule, undefined);
  assert.deepEqual((await h.schedule()).data.jobs, []);
  assert.equal((await h.post('schedule', {id: review.id, confirm: false})).status, 400);

  const armed = await arm(h, review);
  const duplicate = await preview(h, candidate);
  assert.equal(duplicate.scheduleIssue, 'unavailable');
  assert.equal('schedule' in duplicate, false);
  assert.deepEqual(await h.post('schedule', confirm(review.id)), {status: 200, data: armed});
  assert.deepEqual(await h.post('submit', confirm(review.id)), {status: 200, data: armed});
  assert.equal((await h.status(review.id, {principal: 'bob'})).status, 404);
  assert.deepEqual((await h.schedule({principal: 'bob'})).data.jobs, []);
  assert.deepEqual((await h.schedule()).data.jobs, [armed]);
  assert.equal(h.calls.length, 0);

  await h.tick(due - 1);
  assert.equal(h.calls.length, 0);
  assert.equal((await h.status(review.id)).data.state, 'scheduled');
  await h.tick(due);
  assert.equal(h.calls.length, 1);
  const [request] = h.calls;
  assert.equal(request.url, `https://graph.facebook.com/${apiVersion}/${pageId}/feed`);
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.get('Authorization'), `Bearer ${pageToken}`);
  assert.deepEqual(Object.fromEntries(await request.formData()), {message: text, published: 'true', appsecret_proof: proof});
  const receipt = {...armed, state: 'published', recordedAt: iso(due), remoteId: facebookPostId};
  assert.deepEqual(await h.status(review.id), {status: 200, data: receipt});
  assert.equal((await h.status(reviewOnly.id)).data.state, 'review');
  assert.deepEqual((await h.schedule()).data.jobs, [receipt]);
  assert.deepEqual((await h.history()).data.receipts, [{
    id: review.id, provider: 'facebook', state: 'published', recordedAt: iso(due), remoteId: facebookPostId,
    targetLabel: 'Stadtgarten', postId: 'review-and-arm', variantId: 'review-and-arm-facebook',
    channelId: 'channel-facebook', sourceMatches: true,
  }]);
  assert.deepEqual((await h.json(plannerState)).data, saved);
  await h.tick(due + minute);
  assert.equal(h.calls.length, 1);
});

test('scheduled reviews and confirmations use the saved variant lead time and the exact grant expiry', async t => {
  const h = await harness(t);
  await h.tick();
  const day = 24 * 60 * minute;
  const cases = [
    ['past', -minute, 'too_soon', 'META_SCHEDULE_TOO_SOON'],
    ['short', minute - 1, 'too_soon', 'META_SCHEDULE_TOO_SOON'],
    ['far', 30 * day + 1, 'too_late', 'META_SCHEDULE_TOO_FAR'],
    ['limit', 30 * day, 'access_expires', 'META_SCHEDULE_ACCESS_EXPIRES'],
    ['expiry', day, 'access_expires', 'META_SCHEDULE_ACCESS_EXPIRES'],
  ];
  const saved = await h.save(initialState([
    ...cases.map(([id, offset]) => plannedPost(id, id, {scheduledAt: today + offset})),
    plannedPost('latest', 'Kurz vor Ablauf', {scheduledAt: today + day - 1}),
    plannedPost('earliest', 'Genau eine Minute', {scheduledAt: today + minute}),
  ]));
  for (const [id,,issue,code] of cases) {
    const review = await preview(h, previewInput(saved, id));
    assert.equal(review.scheduleIssue, issue, id);
    assert.deepEqual(Object.keys(review).sort(), ['expiresAtMs','id','media','provider','scheduleIssue','state','target','text']);
    assert.deepEqual(await h.post('schedule', confirm(review.id)), {status:409,data:{error:{code}}});
  }
  const earliest = await preview(h, previewInput(saved, 'earliest'));
  assert.equal(earliest.schedule.scheduledAt, iso(today + minute));
  await h.tick(today + 1);
  assert.deepEqual(await h.post('schedule', confirm(earliest.id)), {status:409,data:{error:{code:'META_SCHEDULE_TOO_SOON'}}});
  assert.deepEqual((await h.schedule()).data.jobs, []);
  const latest = await preview(h, previewInput(saved, 'latest'));
  assert.equal(latest.schedule.scheduledAt, iso(today + day - 1));
  await arm(h, latest);
  assert.equal(h.calls.length, 0);
});

test('an Instagram review cannot outlive the grant, even when it changes at the atomic insert', async t => {
  const h = await harness(t);
  const picture = await h.json('/api/planner/media', {
    method:'POST', body:jpeg, headers:{'Content-Type':'image/jpeg','X-Planner-File-Name':'garten.jpg'},
  });
  const instagram = {provider:'instagram',mediaId:picture.data.id};
  const saved = await h.save(initialState([
    plannedPost('late', 'Später', {...instagram,scheduledAt:today + 24 * 60 * minute}),
    plannedPost('race', 'Geplant', instagram),
  ]));
  await h.tick();
  const late = await preview(h, previewInput(saved, 'late'));
  assert.equal(late.scheduleIssue, 'access_expires');
  assert.equal('schedule' in late, false);
  const review = await preview(h, previewInput(saved, 'race'));
  assert.equal(review.schedule.scheduledAt, iso(due));
  const prepare = h.DB.prepare.bind(h.DB);
  let raced = false;
  h.DB.prepare = sql => {
    if (sql.startsWith('INSERT INTO meta_scheduled_publications')) {
      h.DB.sql.prepare('UPDATE planner_meta_credentials SET expires_at_ms=? WHERE owner_id=?').run(due,owner);
      raced = true;
    }
    return prepare(sql);
  };
  assert.deepEqual(await h.post('schedule', confirm(review.id)), {
    status:409, data:{error:{code:'META_SCHEDULE_ACCESS_EXPIRES'}},
  });
  assert.equal(raced, true);
  assert.deepEqual((await h.schedule()).data.jobs, []);
  assert.equal(h.calls.length, 0);
});

test('overlapping native triggers that both read the due job acquire at most one Graph write', {timeout: 5000}, async t => {
  const h = await harness(t);
  await h.tick();
  const saved = await h.save(initialState([plannedPost('parallel', 'Beide Scheduler lesen diesen Auftrag')]));
  const review = await preview(h, previewInput(saved, 'parallel'));
  await arm(h, review);

  const bothRead = Promise.withResolvers();
  let reads = 0;
  const prepare = h.DB.prepare.bind(h.DB);
  h.DB.prepare = sql => {
    const statement = prepare(sql);
    if (sql.startsWith('SELECT job.* FROM meta_scheduled_publications AS job')) {
      const all = statement.all.bind(statement);
      statement.all = async () => {
        const result = await all();
        assert.deepEqual(result.results.map(row => row.id), [review.id]);
        if (++reads === 2) bothRead.resolve();
        await bothRead.promise;
        return result;
      };
    }
    return statement;
  };
  await Promise.all([h.tick(due), h.tick(due)]);
  h.DB.prepare = prepare;
  assert.equal(reads, 2);
  assert.equal(h.calls.length, 1);
  assert.equal((await h.status(review.id)).data.state, 'published');
});

test('a provider write with an unknown outcome is never repeated by a subsequent tick', async t => {
  const h = await harness(t, () => { throw Error('Simulated connection loss after a write'); });
  await h.tick();
  const saved = await h.save(initialState([plannedPost('uncertain', 'Nur einmal senden')]));
  const review = await preview(h, previewInput(saved, 'uncertain'));
  await arm(h, review);

  await h.tick(due);
  const {data: receipt} = await h.status(review.id);
  assert.equal(receipt.state, 'unconfirmed');
  assert.equal(receipt.remoteId, undefined);
  assert.equal(receipt.recordedAt, iso(due));
  assert.equal((await h.history()).data.receipts[0].state, 'unconfirmed');
  assert.deepEqual((await h.schedule()).data.jobs, [receipt]);
  await h.tick(due + minute);
  await h.tick(due + 121 * minute);
  assert.equal(h.calls.length, 1);
  assert.deepEqual((await h.status(review.id)).data, receipt);
});

test('cancelled, edited and missed jobs keep terminal status without a Graph call', async t => {
  const h = await harness(t);
  await h.tick();
  const saved = await h.save(initialState([
    plannedPost('cancelled', 'Auftrag wird abgebrochen'),
    plannedPost('edited', 'Auftrag wird bearbeitet'),
    plannedPost('missed', 'Auftrag wird nicht rechtzeitig ausgeführt', {scheduledAt: due + minute}),
  ]));
  const jobs = {};
  for (const post of saved.posts) jobs[post.id] = await arm(h, await preview(h, previewInput(saved, post.id)));
  assert.equal((await h.post('cancel', confirm(jobs.cancelled.id), {principal: 'bob'})).status, 404);
  assert.equal((await h.post('cancel', confirm(jobs.cancelled.id))).data.state, 'cancelled');
  assert.equal((await h.post('submit', confirm(jobs.cancelled.id))).data.state, 'cancelled');

  const edited = structuredClone(saved);
  edited.posts.find(post => post.id === 'edited').variants[0].body = 'Geänderter Kanaltext';
  await h.save(edited);
  await h.tick(due);
  assert.equal((await h.status(jobs.edited.id)).data.state, 'blocked');
  assert.equal((await h.status(jobs.edited.id)).data.reason, 'META_SCHEDULE_SOURCE_CHANGED');
  assert.equal((await h.status(jobs.missed.id)).data.state, 'scheduled');
  await h.tick(due + 121 * minute);
  const result = await h.status(jobs.missed.id);
  assert.equal(result.data.state, 'expired');
  assert.equal(result.data.reason, 'META_SCHEDULE_MISSED');
  assert.equal((await h.status(jobs.cancelled.id)).data.reason, 'CANCELLED_BY_USER');
  assert.equal(h.calls.length, 0);
  assert.deepEqual((await h.history()).data.receipts, []);
  assert.deepEqual(new Set((await h.schedule()).data.jobs.map(job => job.state)), new Set(['cancelled', 'blocked', 'expired']));
});

test('a manual publication receipt recorded after arming blocks the scheduled Graph write', async t => {
  const h = await harness(t);
  const postId = 'manual-first';
  const saved = await h.save(initialState([plannedPost(postId, 'Bereits manuell veröffentlicht')]));
  await h.tick();
  const input = previewInput(saved, postId);
  const review = await preview(h, input);
  await arm(h, review);

  const confirmation = await h.json(MANUAL_PUBLICATION_PATH, {
    method: 'POST', body: {postId, channelId: input.source.channelId, expectedPlannerRevision: saved.revision, url: null},
  });
  assert.equal(confirmation.status, 201);
  assert.equal(confirmation.data.receipt.variantId, `${postId}-facebook`);
  const conflict = await preview(h, input);
  assert.equal(conflict.schedule, undefined);
  assert.equal(conflict.scheduleIssue, 'unavailable');

  await h.tick(due);
  const {data: receipt} = await h.status(review.id);
  assert.equal(receipt.state, 'blocked');
  assert.equal(receipt.reason, 'META_ALREADY_MANUALLY_PUBLISHED');
  assert.equal(receipt.remoteId, undefined);
  assert.equal(h.calls.length, 0);
  assert.deepEqual((await h.history()).data.receipts, []);
});

test('Instagram creates one container at the due time and publishes later with a scoped media ticket', async t => {
  const containerId = '17890123456789001';
  const instagramPostId = '17890123456789013';
  const h = await harness(t, (request, index) => {
    if (index === 1) return graphResponse(request, {id: containerId});
    if (index === 2) return graphResponse(request, {id: containerId, status_code: 'IN_PROGRESS'});
    if (index === 3) return graphResponse(request, {id: containerId, status_code: 'FINISHED'});
    if (index === 4) return graphResponse(request, {id: instagramPostId});
    assert.fail('An Instagram create or publish call was repeated');
  });
  const review = await armInstagramPicture(h);
  await h.tick(due - 1);
  assert.equal(h.calls.length, 0);
  await h.tick(due);
  assert.equal(h.calls.length, 1);
  assert.equal((await h.status(review.id)).data.state, 'processing');
  const [create] = h.calls;
  const graphUrl = `https://graph.facebook.com/${apiVersion}`;
  assert.equal(create.url, `${graphUrl}/${instagramId}/media`);
  assert.equal(create.method, 'POST');
  const createFields = await create.formData();
  assert.equal(createFields.get('caption'), 'Bild aus dem Stadtgarten');
  assert.equal(createFields.get('appsecret_proof'), proof);
  const ticket = createFields.get('image_url');
  const mediaUrl = new URL(ticket);
  assert.equal(mediaUrl.origin, origin);
  assert.match(mediaUrl.pathname, /^\/api\/providers\/meta\/media\/[a-f0-9]{64}$/);
  assert.equal(mediaUrl.search, '');
  assert.notEqual(mediaUrl.pathname.split('/').at(-1), review.id);
  const media = await h.fetch(ticket, {principal: null});
  assert.equal(media.status, 200);
  assert.equal(media.headers.get('Content-Type'), 'image/jpeg');
  assert.deepEqual(new Uint8Array(await media.arrayBuffer()), jpeg);
  assert.equal((await h.fetch(ticket + '?other=yes', {principal: null})).status, 404);

  await h.tick(due + minute - 1);
  assert.equal(h.calls.length, 1);
  await h.tick(due + minute);
  assert.equal(h.calls.length, 2);
  assert.equal((await h.status(review.id)).data.state, 'processing');
  await h.tick(due + 2 * minute);
  assert.equal(h.calls.length, 4);
  for (const status of h.calls.slice(1, 3)) {
    const url = new URL(status.url);
    assert.equal(status.method, 'GET');
    assert.equal(url.origin + url.pathname, `${graphUrl}/${containerId}`);
    assert.deepEqual(Object.fromEntries(url.searchParams), {fields: 'status_code', appsecret_proof: proof});
  }
  const publish = h.calls[3];
  assert.equal(publish.url, `${graphUrl}/${instagramId}/media_publish`);
  assert.equal(publish.method, 'POST');
  assert.deepEqual(Object.fromEntries(await publish.formData()), {creation_id: containerId, appsecret_proof: proof});
  const receipt = (await h.status(review.id)).data;
  assert.equal(receipt.state, 'published');
  assert.equal(receipt.remoteId, instagramPostId);
  assert.equal(receipt.recordedAt, iso(due + 2 * minute));
  await h.tick(due + 30 * minute);
  assert.equal(h.calls.length, 4);
  assert.equal((await h.fetch(ticket, {principal: null})).status, 404);
});

test('cancelling Instagram processing revokes the media ticket and prevents later polling or publishing', async t => {
  const h = await harness(t, (request, index) => {
    assert.equal(index, 1);
    return graphResponse(request, {id: '17890123456789001'});
  });
  const review = await armInstagramPicture(h);
  await h.tick(due);
  assert.equal((await h.status(review.id)).data.state, 'processing');
  const ticket = (await h.calls[0].formData()).get('image_url');
  assert.equal((await h.fetch(ticket, {principal: null})).status, 200);

  const {status, data: cancelled} = await h.post('cancel', confirm(review.id));
  assert.equal(status, 200);
  assert.equal(cancelled.state, 'cancelled');
  assert.equal((await h.fetch(ticket, {principal: null})).status, 404);
  await h.tick(due + minute);
  await h.tick(due + 2 * minute);
  assert.deepEqual((await h.post('advance', confirm(review.id))).data, cancelled);
  assert.deepEqual((await h.status(review.id)).data, cancelled);
  assert.equal(h.calls.length, 1);
});

test('a Facebook send approved during Instagram consent keeps its grant and completes exactly once',async t=>{
  const oauth='/api/providers/meta/oauth/';
  const profile={id:pageId,name:'Stadtgarten',tasks:['CREATE_CONTENT']};
  const userToken='mock-scheduler-user-token';
  let onVerify=async()=>{};
  const h=await harness(t,async request=>{
    const url=new URL(request.url);
    const path=url.pathname.slice(apiVersion.length+1);
    const reply=body=>graphResponse(request,body);
    assert.equal(url.origin,'https://graph.facebook.com');
    if (path==='/oauth/access_token')return reply({token_type:'bearer',expires_in:3600,
      access_token:url.searchParams.has('code')?'mock-scheduler-short-token':userToken});
    if (path==='/debug_token')return reply({data:{is_valid:true,app_id:'213456',expires_at:today/1000+3600,
      ...(url.searchParams.get('input_token')===userToken?{type:'USER',user_id:'87654321',
        scopes:['pages_show_list','pages_read_engagement','pages_manage_posts','instagram_basic','instagram_content_publish']}:
        {type:'PAGE',profile_id:pageId})}});
    if (path==='/me/accounts')return reply({data:[profile]});
    if (path==='/'+pageId)return reply({...profile,access_token:pageToken});
    if (path==='/me'){
      await onVerify();
      return reply({id:pageId});
    }
    assert.equal(path,'/'+pageId+'/feed');
    assert.equal(request.method,'POST');
    assert.equal(request.headers.get('Authorization'),'Bearer '+pageToken);
    return reply({id:facebookPostId});
  },{discover:true});
  async function begin(body){
    const res=await h.fetch(oauth+'start',{method:'POST',body});
    assert.equal(res.status,200);
    const cookie=res.headers.get('set-cookie').split(';')[0];
    const state=new URL((await res.json()).authorizationUrl).searchParams.get('state');
    return async()=>{
      const result=await h.fetch(oauth+'callback?state='+state+'&code=mock-scheduler-code',{
        headers:{Cookie:cookie,'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'}
      });
      assert.equal(result.status,303);
      return new URL(result.headers.get('location')).searchParams.get('meta');
    };
  }
  const login=async body=>(await begin(body))();
  const readiness=async()=> (await h.json(oauth+'readiness')).data;
  assert.equal(await login({}),'linked');
  const existing=await readiness();
  assert.equal(existing.instagramUpgradeEnabled,true);
  assert.equal(existing.connection.instagramAccountId,null);
  const upgrade={target:'instagram',connectionId:existing.connection.id,revision:existing.connection.revision};

  await h.tick();
  const saved=await h.save(initialState([plannedPost('race','Freigegebener Beitrag'),plannedPost('earlier','Entwurf')]));
  // If the job was approved before the redirect arrives, do not even exchange the code.
  const complete=await begin(upgrade);
  const first=await preview(h,previewInput(saved,'earlier'));
  await arm(h,first);
  const calls=h.calls.length;
  assert.equal(await complete(),'failed');
  assert.equal((await h.post('cancel',confirm(first.id))).data.state,'cancelled');
  assert.equal((await readiness()).instagramUpgradeEnabled,true);
  assert.equal(await complete(),'failed');
  assert.equal(h.calls.length,calls);
  // A new approval can also arrive after code exchange but before saving the grant.
  const review=await preview(h,previewInput(saved,'race'));
  assert.equal((await readiness()).instagramUpgradeEnabled,true);
  profile.instagram_business_account={id:instagramId,username:'stadtgarten'};
  onVerify=async()=>{
    onVerify=async()=>{};
    await arm(h,review);
  };
  assert.equal(await login(upgrade),'failed');
  assert.equal((await h.status(review.id)).data.state,'scheduled');
  const pending=await readiness();
  assert.deepEqual(pending.connection,existing.connection);
  assert.equal(pending.instagramUpgradeEnabled,undefined);
  assert.equal(pending.instagramUpgradePending,true);
  const start=await h.json(oauth+'start',{method:'POST',body:upgrade});
  assert.equal(start.status,409);
  assert.equal(start.data.error.code,'META_PUBLICATION_PENDING');

  await h.tick(due);
  await h.tick(due+minute);
  assert.equal((await h.status(review.id)).data.state,'published');
  assert.equal(h.calls.filter(r=>r.method==='POST').length,1);
  assert.equal((await readiness()).instagramUpgradeEnabled,true);
  assert.equal(await login(upgrade),'linked');
  const added=await readiness();
  assert.equal(added.connection.pageId,existing.connection.pageId);
  assert.equal(added.connection.instagramAccountId,instagramId);
  assert.equal(added.connection.revision,existing.connection.revision+1);
  assert.equal(added.instagramPublishingEnabled,true);
  assert.equal((await h.status(review.id)).data.state,'published');
});

test('Facebook accepts an explicit native schedule without a worker, never retries or cancels locally',async t=>{
  let published=false;
  const h=await harness(t,req=>graphResponse(req,{id:facebookPostId,is_published:published}));
  delete h.env.TAKT_META_SCHEDULING_ENABLED;
  h.env.TAKT_FACEBOOK_NATIVE_SCHEDULING_ENABLED='true';
  const saved=await h.save(initialState([plannedPost('native','Später'),plannedPost('early','Früh',{scheduledAt:today+9*minute})]));
  const early=await preview(h,previewInput(saved,'early'));
  assert.equal(early.scheduleIssue,'facebook_too_soon');
  assert.equal((await h.post('schedule',confirm(early.id))).status,409);
  const review=await preview(h,previewInput(saved,'native'));
  assert.equal(review.schedule.nativeFacebook,true);
  assert.equal(h.calls.length,0);
  assert.equal((await arm(h,review)).nativeFacebook,true);
  await arm(h,review);
  assert.equal((await h.post('cancel',confirm(review.id))).status,409);
  assert.equal(h.calls.length,1);
  const request=h.calls[0];
  assert.ok(request.url.endsWith('/'+pageId+'/feed'));
  const form=await request.formData();
  assert.equal(form.get('published'),'false');
  assert.equal(form.get('scheduled_publish_time'),String(due/1000));
  assert.equal(form.get('appsecret_proof'),proof);
  h.env.TAKT_META_SCHEDULING_ENABLED='true';
  await h.tick(due);
  assert.equal(h.calls.length,1);
  assert.equal((await h.status(review.id)).data.state,'scheduled');
  published=true;
  assert.equal((await h.schedule()).data.jobs[0].state,'published');
  assert.equal((await h.status(review.id)).data.remoteId,facebookPostId);
  assert.deepEqual(h.calls.map(r=>r.method),['POST','GET','GET']);
});

test('native scheduled photos stay unpublished and an ambiguous feed response is never retried',async t=>{
  const h=await harness(t,(req,index)=>index===1?graphResponse(req,{id:'123456789'}):graphResponse(req,{},500));
  delete h.env.TAKT_META_SCHEDULING_ENABLED;
  h.env.TAKT_FACEBOOK_NATIVE_SCHEDULING_ENABLED='true';
  const picture=await h.json('/api/planner/media',{method:'POST',body:jpeg,headers:{'Content-Type':'image/jpeg','X-Planner-File-Name':'garten.jpg'}});
  const saved=await h.save(initialState([plannedPost('picture','Garten',{mediaId:picture.data.id})]));
  const review=await preview(h,previewInput(saved,'picture'));
  for(let i=0;i<2;i++)assert.equal((await h.post('schedule',confirm(review.id))).data.state,'unconfirmed');
  assert.equal(h.calls.length,2);
  const upload=await h.calls[0].formData(),feed=await h.calls[1].formData();
  assert.equal(upload.get('published'),'false');
  assert.equal(feed.get('published'),'false');
  assert.equal(feed.get('attached_media[0]'),'{"media_fbid":"123456789"}');
  assert.equal(feed.get('message'),'Garten');
});

test('Sites wake-up only sends the approved Facebook Reel once, then polls without re-uploading',async t=>{
  const video='45125987';
  const h=await harness(t,(req,index)=>graphResponse(req,index===1?
    {video_id:video,upload_url:'https://rupload.facebook.com/video-upload/'+apiVersion+'/'+video}:
    index<=3?{success:true}:{id:video,status:{video_status:'ready',publishing_phase:{status:'complete'}}}));
  const mp4=Buffer.from('00000018667479706d703432000000006d703432','hex');
  const media=await h.json('/api/planner/media',{method:'POST',body:mp4,headers:{'Content-Type':'video/mp4','X-Planner-File-Name':'clip.mp4'}});
  assert.equal(media.status,201);
  const postId='clip',scheduledAt=iso(due),mediaId=media.data.id;
  const saved=await h.save(initialState([plannedPost(postId,'Suchen',{mediaId})]));
  Object.assign(h.env,{TAKT_SITE_ORIGIN:origin,TAKT_FACEBOOK_NATIVE_SCHEDULING_ENABLED:'true',TAKT_SITE_WAKEUPS:JSON.stringify([{postId,mediaId,scheduledAt}])});
  const run=async(principal=owner)=>{
    const res=await h.json('/mcp',{method:'POST',principal,body:{jsonrpc:'2.0',id:1,method:'tools/call',
      params:{name:'run_due_post',arguments:{postId,scheduledAt,channel:'facebook'}}}});
    return res.data.result.structuredContent;
  };
  assert.equal((await run()).state,'not_approved');
  const review=await preview(h,previewInput(saved,postId));
  assert.ok(review.schedule,JSON.stringify(review));
  await arm(h,review);
  assert.equal((await run()).state,'scheduled');
  h.setTime(due);
  assert.equal((await run('other')).state,'not_approved');
  assert.equal(h.calls.length,0);
  assert.equal((await run()).state,'processing');
  assert.equal(h.calls.length,3);
  assert.equal((await run()).state,'published');
  assert.equal((await run()).remoteUrl,'https://www.facebook.com/reel/'+video+'/');
  assert.equal(h.calls.length,4);
});

test('private cloud tick handles multiple approved jobs, no calendar-only posts or duplicate writes',async t=>{
  const h=await harness(t,(request,n)=>graphResponse(request,{id:pageId+'_'+(123456789+n)}));
  const service=createSitesHandler({clock:()=>time,oauthTransport:async request=>{
    h.calls.push(request);
    return graphResponse(request,{id:pageId+'_'+(123456789+h.calls.length)});
  }});
  let time=today;
  const tick=(headers={},body=undefined)=>service.fetch(new Request(origin+'/api/cloud/tick',{
    method:'POST',headers:{'X-Takt-Queue':'tick-v1',...headers},body}),h.env);
  assert.equal((await tick()).status,403);
  Object.assign(h.env,{TAKT_SITE_ORIGIN:origin,TAKT_CLOUD_QUEUE_MINUTES:'15',TAKT_LINKEDIN_SETUP_OWNER:owner});
  for(const headers of [{Origin:origin},{Cookie:'a=1'},{'oai-authenticated-user-id':owner},{'X-Takt-Queue':'invalid'}])
    assert.equal((await tick(headers)).status,403);
  assert.equal((await tick({},'{}')).status,403);
  assert.equal((await tick({'Content-Length':'0'},new Uint8Array())).status,200);
  const state=await h.save(initialState(['one','two','three','four'].map(id=>plannedPost(id,'beitrag '+id))));
  assert.equal((await (await tick()).json()).examined.meta,0);
  h.setTime(today+7*minute);
  assert.equal((await h.schedule()).data.runnerReady,true);
  for(const id of ['one','two','three']){
    const review=await preview(h,previewInput(state,id));
    await arm(h,review);
    if(id==='three')assert.equal((await h.post('cancel',confirm(review.id))).status,200);
  }
  assert.equal((await (await tick()).json()).examined.meta,0);
  time=due;
  h.env.TAKT_LINKEDIN_SETUP_OWNER='other';
  assert.equal((await (await tick()).json()).examined.meta,0);
  h.env.TAKT_LINKEDIN_SETUP_OWNER=owner;
  assert.equal(h.calls.length,0);
  const results=await Promise.all([tick(),tick()]);
  for(const res of results)assert.equal(res.status,200);
  assert.equal(h.calls.length,2);
  assert.equal((await (await tick()).json()).examined.meta,0);
  assert.equal(h.calls.length,2);
  h.setTime(due+36*minute);
  assert.equal((await h.schedule()).data.runnerReady,false);
});

test('private cloud · Facebook Reel at 12:30 is scheduled on Meta once and remains unpublished until confirmed',async t=>{
  const video='45125987',slot=Date.parse('2026-12-01T12:30:00+01:00');
  const h=await harness(t,(req,index)=>graphResponse(req,index===1?
    {video_id:video,upload_url:'https://rupload.facebook.com/video-upload/'+apiVersion+'/'+video}:
    index<=3?{success:true}:{id:video,status:{video_status:'ready',publishing_phase:{
      status:'completed',publish_status:index===4?'scheduled':'published'}}}));
  Object.assign(h.env,{TAKT_SITE_ORIGIN:origin,TAKT_LINKEDIN_SETUP_OWNER:owner,TAKT_CLOUD_QUEUE_MINUTES:'60',
    TAKT_FACEBOOK_NATIVE_SCHEDULING_ENABLED:'true'});
  const media=await h.json('/api/planner/media',{method:'POST',body:Buffer.from('00000018667479706d703432000000006d703432','hex'),
    headers:{'Content-Type':'video/mp4','X-Planner-File-Name':'clip.mp4'}});
  const saved=await h.save(initialState([['scheduled',slot],['early',today+10*minute],['late',today+30*86400000]]
    .map(([id,scheduledAt])=>plannedPost(id,'Video '+id,{mediaId:media.data.id,scheduledAt}))));
  assert.equal((await preview(h,previewInput(saved,'early'))).scheduleIssue,'facebook_too_soon');
  assert.equal((await preview(h,previewInput(saved,'late'))).scheduleIssue,'reel_too_far');
  const review=await preview(h,previewInput(saved,'scheduled'));
  assert.equal(review.media.kind,'reel');
  assert.equal(review.schedule.nativeFacebook,true);
  assert.equal(h.calls.length,0);
  assert.equal((await arm(h,review)).nativeFacebook,true);
  assert.equal((await arm(h,review)).state,'scheduled');
  assert.equal(h.calls.length,3);
  const finish=await h.calls[2].formData();
  assert.equal(finish.get('video_state'),'SCHEDULED');
  assert.equal(finish.get('scheduled_publish_time'),String(slot/1000));
  assert.equal((await h.post('cancel',confirm(review.id))).status,409);
  assert.equal((await h.status(review.id)).data.state,'scheduled');
  await h.tick(slot);
  assert.equal(h.calls.length,4);
  const receipt=(await h.status(review.id)).data;
  assert.equal(receipt.state,'published');
  assert.equal(receipt.remoteId,video);
  assert.equal(receipt.warning,'FACEBOOK_REEL');
  assert.equal(h.calls.filter(c=>c.method==='POST').length,3);
});
