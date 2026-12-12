import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createAutomationHandler} from '../../modules/automation/http.mjs';
import {boardReader} from '../../modules/automation/pin-publish.mjs';
import {createLocalHandler} from '../../server/handler.mjs';
import {LocalBucket, LocalDatabase} from '../../server/storage.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {png} from '../data/support.mjs';
import {automationExample} from '../../public/automation.js';

const apiOrigin = 'https://api.example.test';
const siteOrigin = 'https://planner.example.test';
const token = 'a1'.repeat(32);
const clock = () => Date.parse('2030-01-02T03:04:40Z');
const draft = {mode: 'draft', text: 'Ein neuer Beitrag', channels: [{id: 'facebook'}]};
const scheduledAt = '2030-01-03T03:05:00Z';
const postPath = '/api/v1/posts';
const boardsPath = '/api/v1/pinterest/boards';
const jpeg = Uint8Array.of(255, 216, 255, 224, 0, 16, 74, 70, 73, 70);

const digest = value => createHash('sha256').update(value).digest('hex');

function request(path, {credential = token, method = 'GET', body, key, headers} = {}) {
  const requestHeaders = new Headers(headers);
  if (credential) requestHeaders.set('Authorization', `Bearer ${credential}`);
  if (key !== undefined) requestHeaders.set('Idempotency-Key', key);
  if (body && !(body instanceof Uint8Array)) {
    requestHeaders.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }
  return new Request(apiOrigin + path, {method, headers: requestHeaders, body});
}

async function setup(t, overrides = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'takt-automation-test-'));
  const DB = new LocalDatabase(directory);
  const BUCKET = new LocalBucket(join(directory, 'media'));
  t.after(async () => {
    DB.close();
    await rm(directory, {recursive: true, force: true});
  });
  const env = {
    DB, BUCKET,
    TAKT_AUTOMATION_TOKEN_SHA256: digest(token),
    TAKT_AUTOMATION_OWNER_ID: 'alice',
    TAKT_AUTOMATION_SITE_ORIGIN: siteOrigin,
    TAKT_AUTOMATION_PUBLISH_ENABLED: 'true',
    ...overrides,
  };
  const publishing = {
    readiness: {enabled: true, runnerReady: true, providers: {facebook: true, instagram: true}},
    preflights: [], submissions: [], statusReads: [], jobs: new Map(),
  };
  const handler = createAutomationHandler({clock, createPublisher() {
    return {
      async preflight(scope) {
        publishing.preflights.push(scope);
        return publishing.readiness;
      },
      async publish(job) {
        publishing.submissions.push(job);
        const {owner, provider, publicationId, source} = job;
        if (!publishing.jobs.has(publicationId)) publishing.jobs.set(publicationId, {
          owner, id: publicationId, provider, postId: source.postId, channelId: source.channelId, state: 'scheduled',
        });
        const {owner: ignoredOwner, ...body} = publishing.jobs.get(publicationId);
        return {status: 200, body};
      },
      async status(scope) {
        publishing.statusReads.push(scope);
        const job = publishing.jobs.get(scope.publicationId);
        if (!job || job.owner !== scope.owner) return {status: 404, body: {error: {code: 'REVIEW_NOT_FOUND'}}};
        const {owner: ignoredOwner, ...body} = job;
        return {status: 200, body};
      },
    };
  }});
  const sites = createSitesHandler();
  async function planner(owner = 'alice', input) {
    const response = await sites.fetch(new Request(siteOrigin + '/api/planner/state', {
      method: input ? 'PUT' : 'GET',
      headers: {'oai-authenticated-user-id': owner, ...(input ? {
        'X-Planner-Request': '1', 'Content-Type': 'application/json', Origin: siteOrigin,
      } : {})},
      body: input ? JSON.stringify(input) : undefined,
    }), env);
    assert.equal(response.status, 200);
    return response.json();
  }
  return {env, handler, planner, publishing, fetch: (path, options) => handler.fetch(request(path, options), env)};
}

test('isolated Worker requires Bearer authentication before touching storage', async () => {
  const handler = createAutomationHandler({clock});
  const env = {
    TAKT_AUTOMATION_TOKEN_SHA256: digest(token), TAKT_AUTOMATION_OWNER_ID: 'alice',
    TAKT_AUTOMATION_SITE_ORIGIN: siteOrigin,
    get DB() { assert.fail('API reached storage before authentication'); },
  };
  for (const credential of [null, 'b1'.repeat(32)]) {
    const response = await handler.fetch(request(postPath, {
      credential, method: 'POST', body: draft, key: 'denied', headers: {'oai-authenticated-user-id': 'alice'},
    }), env);
    assert.equal(response.status, 401);
    assert.match(response.headers.get('www-authenticate') ?? '', /^Bearer\b/i);
    assert.match(response.headers.get('cache-control') ?? '', /\bno-store\b/i);
    assert.doesNotMatch(await response.text(), new RegExp(token));
  }
  for (const path of ['/', '/api/planner/state', '/api/automation/setup', '/api/providers/meta/publishing/preview', '/meta.html']) {
    assert.equal((await handler.fetch(request(path, {headers: {'oai-authenticated-user-id': 'alice'}}), env)).status, 404, path);
  }
});

test('board discovery authenticates before validation and needs its own opt-in before any I/O', async () => {
  let attempts = 0;
  const unexpected = () => { attempts++; assert.fail('Unexpected I/O'); };
  const handler = createAutomationHandler({clock, pinterestTransport:unexpected, createPublisher:unexpected});
  const env = {
    TAKT_AUTOMATION_TOKEN_SHA256:digest(token), TAKT_AUTOMATION_OWNER_ID:'alice',
    TAKT_AUTOMATION_SITE_ORIGIN:siteOrigin, TAKT_AUTOMATION_PUBLISH_ENABLED:'true',
    TAKT_SOCIAL_AUTOMATION_ENABLED:'true', TAKT_SOCIAL_SCHEDULING_ENABLED:'true',
    get DB() { return unexpected(); }, get BUCKET() { return unexpected(); }
  };
  for (const credential of [null, 'ab'.repeat(32)]) {
    const response = await handler.fetch(request(boardsPath+'?bookmark=bad+value',{credential}),env);
    assert.equal(response.status,401);
    assert.match(response.headers.get('www-authenticate'),/^Bearer/);
    assert.match(response.headers.get('cache-control'),/\bno-store\b/);
  }
  for (const method of ['POST','PUT','PATCH','DELETE']) {
    const response = await handler.fetch(request(boardsPath,{method}),env);
    assert.equal(response.status,405);
    assert.equal(response.headers.get('Allow'),'GET');
  }
  for (const query of ['bookmark=','bookmark=x&bookmark=y','bookmark=x&','board=123','bookmark=x&privacy=ALL',
    'bookmark=abc%','bookmark=ab%xx','bookmark=+','bookmark=%7f','bookmark=%0D','bookmark='+'A'.repeat(2049)]) {
    const response = await handler.fetch(request(boardsPath+'?'+query),env);
    assert.equal(response.status,400);
    assert.equal((await response.json()).error.code,'PIN_BOOKMARK_INVALID');
  }
  for (const suffix of ['', '?bookmark=a%2Bb%26c%3D']) {
    const response = await handler.fetch(request(boardsPath+suffix),env);
    assert.equal(response.status,409);
    assert.equal((await response.json()).error.code,'SOCIAL_TARGET_UNAVAILABLE');
  }
  assert.equal(attempts,0);
});

test('the HTTP adapter can read only the requested Pinterest board or page, never follow redirects or send a Pin', () => {
  const calls = [];
  const transport = req => calls.push(req.url);
  const base = 'https://api.pinterest.com/v5/boards';
  const single = base+'/9007199254740993';
  const first = base+'?privacy=PUBLIC&page_size=20';
  const next = first+'&bookmark=p%2Bq%3D';
  const read = boardReader(transport,{boardId:'9007199254740993'});
  const list = boardReader(transport,{bookmark:null});
  const page = boardReader(transport,{bookmark:'p+q='});
  const get = (url,options={})=>new Request(url,{redirect:'error',...options});
  const denied = (fn,req) => assert.throws(()=>fn(req),/API_PROVIDER_NETWORK_DISABLED/);
  read(get(single));
  list(get(first,{redirect:'manual'}));
  page(get(next));
  for (const url of [base+'/1',base+'/0',single+'?x=1',single+'#x',single.replace('https:','http:'),
    single.replace('.com/','.com.example/'),first,next,'https://api.pinterest.com/v5/pins']) denied(read,get(url));
  for (const options of [{redirect:'follow'},{method:'POST',body:'{}'},{method:'HEAD'},
    {headers:{cookie:'x=y'}},{headers:{'oai-authenticated-user-id':'alice'}},{signal:AbortSignal.abort()}]) {
    denied(read,get(single,options));
  }
  for (const selector of [undefined,{boardId:1},{boardId:'../pins'},{boardId:'1',bookmark:null},{bookmark:'bad value'}]) {
    denied(boardReader(transport,selector),get(base+'/1'));
  }
  denied(read,{url:single,method:'GET',redirect:'error'});
  denied(list,get(single));
  denied(list,get(next));
  denied(page,get(first));
  denied(page,get(next+'x'));
  assert.deepEqual(calls,[single,first,next]);
});

test('OpenAPI is readable without a key and advertises the isolated API paths', async () => {
  const response = await createAutomationHandler().fetch(request('/api/v1/openapi.json', {credential: null}), {});
  assert.equal(response.status, 200);
  const spec = await response.json();
  assert.match(spec.openapi, /^3\.1\./);
  const targets = spec.components.schemas.ChannelContent.properties.id.enum;
  assert.ok(targets.includes('x') && targets.includes('youtube'));
  assert.equal(spec.components.schemas.CreatePost.properties.channels.maxItems, targets.length);
  const publishing = spec.components.schemas.CreatePost.allOf.find(rule =>
    rule.if.properties.mode.enum.includes('publish') && !rule.if.properties.mode.enum.includes('plan'));
  const automatic = publishing.then.properties.channels.items.properties.id.enum;
  assert.deepEqual(automatic, spec.components.schemas.Publication.properties.provider.enum);
  assert.ok(!automatic.includes('x') && !automatic.includes('youtube'));
  assert.ok(automatic.includes('pinterest'));
  assert.ok(spec.paths[boardsPath]?.get);
  for (const path of ['/api/v1/channels', '/api/v1/media', postPath, postPath + '/{id}']) {
    assert.ok(spec.paths[path], `OpenAPI omits ${path}`);
  }
});

test('hosted API setup details are bound to the signed-in planner session', async t => {
  const {env} = await setup(t);
  const handler = createSitesHandler();
  const url = siteOrigin + '/api/automation/setup';
  assert.equal((await handler.fetch(new Request(url, {headers: {Authorization: `Bearer ${token}`}}), env)).status, 401);
  const headers = {'oai-authenticated-user-id': 'alice'};
  const result = await handler.fetch(new Request(url, {headers}), env);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), {ownerId: 'alice', siteOrigin});
  const foreign = new Request(url, {headers: {...headers, Origin: apiOrigin}});
  assert.equal((await handler.fetch(foreign, env)).status, 403);
  assert.equal((await handler.fetch(new Request(url + '?owner=bob', {headers}), env)).status, 400);
});

test('loopback preview implements the same API and saves into the local planner', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'takt-automation-loopback-test-'));
  const origin = 'http://127.0.0.1:8080';
  const local = createLocalHandler({directory, siteOrigin: origin, automationTokenHash: digest(token), clock});
  t.after(async () => {
    local.close();
    await rm(directory, {recursive: true, force: true});
  });
  const send = options => local.fetch(new Request(origin + postPath, options));
  assert.equal((await send({method: 'POST'})).status, 401);
  const created = await send({method: 'POST', headers: {
    Authorization: `Bearer ${token}`, 'Idempotency-Key': 'local-fixture', 'Content-Type': 'application/json',
  }, body: JSON.stringify(draft)});
  assert.equal(created.status, 201);
  const {id} = await created.json();
  const app = await local.fetch(new Request(origin + '/api/planner/state'));
  assert.equal(app.status, 200);
  assert.equal((await app.json()).posts[0].id, id);
});

test('channel listing and draft creation stay in the configured owner workspace', async t => {
  const {fetch, handler, env, planner, publishing} = await setup(t);
  const discovery = await fetch('/api/v1/channels');
  assert.equal(discovery.status, 200);
  const {channels} = await discovery.json();
  assert.ok(channels.some(({id, provider, enabled}) => id === 'facebook' && provider === 'facebook' && enabled));

  const result = await fetch(postPath, {
    method: 'POST', key: 'owner-draft', body: draft, headers: {'oai-authenticated-user-id': 'bob'},
  });
  assert.equal(result.status, 201);
  const document = await result.json();
  const location = result.headers.get('location');
  assert.equal(location, `${postPath}/${document.id}`);
  assert.equal(document.state, 'draft');
  assert.equal(document.mode, 'draft');
  assert.deepEqual(document.publications, []);
  const alice = await planner();
  assert.equal(alice.posts[0].id, document.id);
  assert.equal(alice.posts[0].body, draft.text);
  assert.equal(alice.posts[0].stage, 'draft');
  assert.equal((await planner('bob')).posts.length, 0);
  assert.equal(publishing.submissions.length, 0);

  const changedOwner = {...env, TAKT_AUTOMATION_OWNER_ID: 'bob'};
  assert.equal((await handler.fetch(request(location, {headers: {'oai-authenticated-user-id': 'alice'}}), changedOwner)).status, 404);
  assert.equal((await fetch(location)).status, 200);
  assert.equal((await planner()).revision, alice.revision, 'GET must not mutate planner revision');
});

test('the eleven-channel example survives upload, calendar save, replay and reload without any publishing access', async t => {
  const {fetch, planner, publishing} = await setup(t,{TAKT_AUTOMATION_PUBLISH_ENABLED:'false'});
  const {channels} = await (await fetch('/api/v1/channels')).json();
  assert.equal(channels.length,11);
  assert.ok(channels.every(channel=>channel.enabled && !channel.canPublish));
  const ids = channels.map(channel=>channel.id);
  const media = new Map();
  for (const [name,type,bytes] of [
    ['uploaded-media-id','image/jpeg',jpeg],
    ['uploaded-video-id','video/mp4',Uint8Array.of(0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0)]
  ]) {
    const upload = await fetch('/api/v1/media',{method:'POST',body:bytes,headers:{
      'Content-Type':type, 'X-Planner-File-Name':type==='video/mp4'?'studio.mp4':'studio.jpg',
      'X-Planner-Alt-Text':'Unser%20Studio'
    }});
    assert.equal(upload.status,201);
    media.set(name,(await upload.json()).id);
  }
  for (const mode of ['draft','plan']) {
    const {command} = automationExample(mode,ids,clock());
    const key = command.match(/Idempotency-Key: ([a-z0-9._:-]{1,128})"/)?.[1];
    assert.ok(key);
    const body = JSON.parse(command.match(/--data '([^']+)'$/)[1],(_,value)=>media.get(value)??value);
    const create = () => fetch(postPath,{method:'POST',body,key});
    const result = await create();
    assert.equal(result.status,201);
    const repeated = await create();
    assert.equal(repeated.status,200);
    const receipt = await result.json();
    assert.deepEqual(await repeated.json(),receipt);
    assert.deepEqual(receipt.publications,[]);
    assert.equal(receipt.planner.sourceMatches,true);
    const saved = (await planner()).posts.find(post=>post.id===receipt.id);
    assert.equal(saved.stage,mode==='draft'?'draft':'planned');
    assert.deepEqual(saved.variants.map(item=>item.channelId),body.channels.map(item=>item.id));
    for (const {channelId,mediaIds} of saved.variants) {
      const expected = ['tiktok','youtube'].includes(channelId) ? 'uploaded-video-id' :
        ['pinterest','instagram'].includes(channelId) ? 'uploaded-media-id' : null;
      assert.deepEqual(mediaIds,expected ? [media.get(expected)] : []);
    }
  }
  assert.equal((await planner()).posts.length,2);
  assert.deepEqual(publishing.preflights,[]);
  assert.deepEqual(publishing.submissions,[]);
});

test('one idempotency key wins concurrent creation and rejects a different payload', async t => {
  const {fetch, planner, publishing} = await setup(t);
  const options = {method: 'POST', key: 'same-operation', body: draft};
  const responses = await Promise.all([fetch(postPath, options), fetch(postPath, options)]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 201]);
  const [first, second] = await Promise.all(responses.map(response => response.json()));
  assert.equal(first.id, second.id);
  const changed = await fetch(postPath, {...options, body: {...draft, text: 'Ein anderer Beitrag'}});
  assert.equal(changed.status, 409);
  const stored = await planner();
  assert.equal(stored.posts.length, 1);
  assert.equal(stored.posts[0].body, draft.text);
  assert.equal(stored.revision, 1);
  assert.equal(publishing.submissions.length, 0);
});

test('planner deletion retains the idempotency receipt and never recreates the post', async t => {
  const {fetch, planner, publishing} = await setup(t);
  const options = {method: 'POST', key: 'delete-and-replay', body: draft};
  const created = await fetch(postPath, options);
  assert.equal(created.status, 201);
  const [{id}, snapshot] = await Promise.all([created.json(), planner()]);
  const saved = await planner('alice', {...snapshot, posts: []});

  const read = await fetch(`${postPath}/${id}`);
  assert.equal(read.status, 200);
  assert.equal((await read.json()).planner.stage, 'deleted');
  const replay = await fetch(postPath, options);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).id, id);
  assert.equal((await planner()).revision, saved.revision);
  assert.equal((await planner()).posts.length, 0);
  assert.equal(publishing.submissions.length, 0);
});

test('binary upload stays private and can be attached to a canonical planned post', async t => {
  const {fetch, handler, env, planner, publishing} = await setup(t);
  const options = {method: 'POST', body: png, headers: {
    'Content-Type': 'image/png',
    'X-Planner-File-Name': encodeURIComponent('Studio-Foto.png'),
    'X-Planner-Alt-Text': encodeURIComponent('Eine Testgrafik'),
  }};
  const badType = await fetch('/api/v1/media', {...options, headers: {...options.headers, 'Content-Type': 'image/jpeg'}});
  assert.equal(badType.status, 415);
  const uploaded = await fetch('/api/v1/media', options);
  assert.equal(uploaded.status, 201);
  const media = await uploaded.json();
  assert.equal(media.mimeType, 'image/png');
  assert.equal(media.filename, 'Studio-Foto.png');
  assert.equal(media.altText, 'Eine Testgrafik');
  assert.ok(typeof media.id === 'string' && media.id.length > 0);
  const body = {
    mode: 'plan', text: 'Plan für morgen', scheduledAt, timezone: 'Europe/Berlin',
    channels: [{id: 'facebook', text: 'Fassung für Facebook', mediaIds: [media.id]}],
  };
  const foreign = await handler.fetch(request(postPath, {method: 'POST', key: 'foreign-media', body}), {
    ...env, TAKT_AUTOMATION_OWNER_ID: 'bob',
  });
  assert.ok(foreign.status >= 400 && foreign.status < 500, 'foreign media must not be attachable');
  const planned = await fetch(postPath, {method: 'POST', key: 'owned-media', body});
  assert.equal(planned.status, 201);
  const document = await planned.json();
  assert.equal(document.state, 'planned');
  assert.deepEqual(document.publications, []);
  const state = await planner();
  assert.equal(state.posts[0].id, document.id);
  assert.equal(Date.parse(state.posts[0].scheduledAt), Date.parse(scheduledAt));
  assert.equal(state.posts[0].variants[0].body, 'Fassung für Facebook');
  assert.deepEqual(state.posts[0].variants[0].mediaIds, [media.id]);
  assert.equal(publishing.submissions.length, 0);
});

test('publication mode arms a stable provider job, then GET only reports its durable state', async t => {
  const {fetch, publishing, planner} = await setup(t);
  const body = {...draft, mode: 'publish'};
  const options = {method: 'POST', key: 'push-001', body};
  const claimed = await fetch(postPath, options);
  assert.equal(claimed.status, 202);
  const document = await claimed.json();
  const location = claimed.headers.get('location');
  assert.equal(location, `${postPath}/${document.id}`);
  assert.equal(document.publications.length, 1);
  const [publication] = document.publications;
  assert.equal(publication.state, 'scheduled');
  assert.equal(publication.provider, 'facebook');
  assert.equal(publication.channelId, 'facebook');
  assert.match(publication.id, /^[a-f0-9]{64}$/);
  assert.equal(publishing.submissions[0].mode, 'publish');
  assert.equal(publishing.submissions[0].owner, 'alice');
  assert.equal(publishing.submissions[0].siteOrigin, siteOrigin);
  assert.equal(publishing.submissions[0].source.postId, document.id);
  assert.equal(publishing.submissions[0].text, draft.text);
  assert.equal(publishing.jobs.size, 1);
  assert.equal(claimed.headers.get('retry-after'), '15');

  const replay = await fetch(postPath, options);
  assert.ok([200, 202].includes(replay.status));
  assert.equal((await replay.json()).publications[0].id, publication.id);
  assert.equal(publishing.jobs.size, 1, 'replay must not claim a new provider job');
  const pending = await fetch(location);
  assert.equal(pending.status, 200);
  assert.equal(pending.headers.get('retry-after'), '15');
  const sendsBeforeRead = publishing.submissions.length;
  const revisionBeforeRead = (await planner()).revision;
  Object.assign(publishing.jobs.get(publication.id), {state: 'published', remoteId: 'facebook-post-1'});
  const read = await fetch(location);
  assert.equal(read.status, 200);
  const confirmation = await read.json();
  assert.equal(confirmation.publications[0].state, 'published');
  assert.equal(confirmation.publications[0].remoteId, 'facebook-post-1');
  assert.equal(publishing.submissions.length, sendsBeforeRead);
  assert.equal((await planner()).revision, revisionBeforeRead);
});

test('one scheduled contribution arms distinct Facebook and Instagram variants', async t => {
  const {fetch, publishing, planner} = await setup(t);
  const uploaded = await fetch('/api/v1/media', {method: 'POST', body: jpeg, headers: {
    'Content-Type': 'image/jpeg', 'X-Planner-File-Name': 'plan.jpg', 'X-Planner-Alt-Text': 'Studio',
  }});
  assert.equal(uploaded.status, 201);
  const {id: mediaId} = await uploaded.json();
  const created = await fetch(postPath, {method: 'POST', key: 'combined-meta', body: {
    mode: 'schedule', text: 'Ein Blick ins Studio', scheduledAt, channels: [
      {id: 'facebook'},
      {id: 'instagram', text: '', mediaIds: [mediaId]},
    ],
  }});
  assert.equal(created.status, 202);
  const {id, publications} = await created.json();
  assert.equal(publications.length, 2);
  assert.equal(new Set(publications.map(item => item.id)).size, 2);
  const submissions = new Map(publishing.submissions.map(item => [item.provider, item]));
  assert.equal(submissions.get('facebook').text, 'Ein Blick ins Studio');
  assert.equal(submissions.get('instagram').text, '');
  assert.equal(submissions.get('instagram').mediaId, mediaId);
  for (const submission of submissions.values()) {
    assert.equal(submission.source.postId, id);
    assert.equal(submission.mode, 'schedule');
  }
  const state = await planner();
  assert.equal(state.posts.length, 1);
  assert.equal(Date.parse(state.posts[0].scheduledAt), Date.parse(scheduledAt));
  assert.equal(state.posts[0].variants.length, 2);
});

test('X and YouTube support drafts and calendar plans without arming an automated send', async t => {
  const {fetch, publishing, planner} = await setup(t);
  // A stray capability from a different publisher must never turn on these targets.
  Object.assign(publishing.readiness.providers, {x: true, youtube: true});
  const {channels} = await (await fetch('/api/v1/channels')).json();
  for (const id of ['x', 'youtube']) {
    const channel = channels.find(item => item.id === id);
    assert.equal(channel.provider, id);
    assert.equal(channel.enabled, true);
    assert.equal(channel.canPublish, false);
    for (const mode of ['draft', 'plan', 'schedule', 'publish']) {
      const sending = mode === 'schedule' || mode === 'publish';
      const body = {mode, text: 'Ein Beitrag', channels: sending ? [{id: 'facebook'}, {id}] : [{id}]};
      if (mode === 'plan' || mode === 'schedule') body.scheduledAt = scheduledAt;
      const result = await fetch(postPath, {method: 'POST', key: 'planner-only-' + id + '-' + mode, body});
      const data = await result.json();
      if (sending) {
        assert.equal(result.status, 422);
        assert.equal(data.error.code, 'PUBLISH_CHANNEL_UNSUPPORTED');
      } else {
        assert.equal(result.status, 201);
        assert.equal(data.planner.stage, mode === 'draft' ? 'draft' : 'planned');
        assert.deepEqual(data.publications, []);
      }
    }
  }
  assert.equal((await planner()).posts.length, 4);
  assert.deepEqual(publishing.submissions, []);
  assert.deepEqual(publishing.statusReads, []);
});

test('unsupported platforms and unavailable runners do not create or arm a post', async t => {
  const {fetch, publishing, planner} = await setup(t);
  const scheduled = {...draft, mode: 'schedule', scheduledAt};
  const unsupported = await fetch(postPath, {
    method: 'POST', key: 'non-meta', body: {...scheduled, channels: [{id: 'linkedin'}]},
  });
  assert.ok(unsupported.status >= 400 && unsupported.status < 500);
  publishing.readiness.runnerReady = false;
  const unavailable = await fetch(postPath, {method: 'POST', key: 'runner-not-ready', body: scheduled});
  assert.equal(unavailable.status, 503);
  assert.equal((await planner()).posts.length, 0);
  assert.equal(publishing.submissions.length, 0);
});

test('the generated automation artifact serves only its standalone contract', async () => {
  const worker = (await import('../../dist/automation/index.js')).default;
  assert.deepEqual(Object.keys(worker), ['fetch']);
  const response = await worker.fetch(request('/api/v1/openapi.json', {credential: null}), {});
  assert.equal(response.status, 200);
  assert.ok((await response.json()).paths[postPath]);
  for (const path of ['/', '/api/planner/state', '/api/automation/setup', '/api/providers/meta/publishing/schedule']) {
    assert.equal((await worker.fetch(request(path, {headers: {'oai-authenticated-user-id': 'alice'}}), {})).status, 404, path);
  }
});
