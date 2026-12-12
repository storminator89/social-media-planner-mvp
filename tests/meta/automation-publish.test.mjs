import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {createMetaAutomationPublisher,validateMetaAutomationPayload} from '../../modules/meta/automation-publish.mjs';
import {handleMetaMedia,handleMetaPublication,metaAutomationMediaOrigin} from '../../modules/meta/publication-http.mjs';
import {runScheduledMetaPublications} from '../../modules/meta/schedule-runner.mjs';
import {createAutomationHandler} from '../../modules/automation/http.mjs';

const siteOrigin = 'https://planner.example';
const owner = 'alice';
const principal = {siteOrigin,owner};
const now = Date.parse('2026-12-01T10:00:42.000Z');
const minute = 60_000;
const dueNow = Date.parse('2026-12-01T10:00:00.000Z');
const plannedFor = dueNow + 10 * minute;
const iso = value => new Date(value).toISOString();
const publicationId = index => index.toString(16).padStart(64,'0');
const jpeg = Uint8Array.of(255,216,255,1,2,3);

function migration(name) {
  return readFileSync(new URL(`../../drizzle/${name}.sql`,import.meta.url),'utf8');
}

function plannedPost(id,provider,due,{mediaId} = {}) {
  const text = `Kanalbeitrag ${id}`;
  return {
    id,body:text,stage:'planned',scheduleBinding:null,scheduledAt:iso(due),timezone:'UTC',
    variants:[{
      id:`${id}-variant`,channelId:provider,body:'',inheritsBody:true,format:'post',status:'planned',
      scheduledAt:iso(due),timezone:'UTC',mediaIds:mediaId ? [mediaId] : [],
    }],
  };
}

function fixture(t,{upgrade = true,graph} = {}) {
  t.mock.method(globalThis,'fetch',() => assert.fail('Meta automation tests use injected transport'));
  const DB = new D1TestAdapter();
  t.after(() => DB.sql.close());
  for (const tag of ['0013_meta_oauth','0014_meta_publications','0015_manual_publications','0016_meta_publication_history','0017_meta_scheduled_publications']) {
    DB.sql.exec(migration(tag));
  }
  if (upgrade) DB.sql.exec(migration('0019_meta_immediate_jobs'));
  if (upgrade) DB.sql.exec(migration('0020_meta_reels'));
  const connection = {
    siteId:'automation-fixture',siteOrigin,connectionId:'test-connection',revision:1,apiVersion:'v26.0',
    pageId:'123',pageName:'Takt Test',instagramAccountId:'456',instagramUsername:'takt_test',pageAccessToken:'test-token',
  };
  DB.sql.prepare('INSERT INTO planner_meta_credentials VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(connection.siteId,owner,'f'.repeat(64),connection.connectionId,connection.revision,
      '13',connection.pageId,connection.pageName,connection.instagramAccountId,connection.instagramUsername,
      now + 24 * 60 * minute,'user-sealed','page-sealed',now);
  const env = {
    DB,BUCKET:new R2TestAdapter(),TAKT_META_ENABLED:'true',TAKT_META_PUBLISHING_ENABLED:'true',
    TAKT_META_SCHEDULING_ENABLED:'true',TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED:'true',
    TAKT_META_APP_SECRET:'mock_automation_app_secret',
    TAKT_META_CONFIGURATION:JSON.stringify({
      siteId:connection.siteId,siteOrigin,appId:'213456',loginConfigId:'765432',appConfigVersion:'1',
      apiVersion:connection.apiVersion,redirectUri:siteOrigin + '/api/providers/meta/oauth/callback',
      pageId:connection.pageId,instagramAccountId:connection.instagramAccountId,
    }),
    TAKT_META_KEYRING_JSON:JSON.stringify({activeKeyId:'test',keys:{test:Buffer.alloc(32,27).toString('base64')}}),
  };
  let time = now;
  const clock = () => time;
  const loadConnection = async (_environment,request) =>
    request.owner === owner && request.siteOrigin === siteOrigin ? connection : null;
  const adapter = createMetaAutomationPublisher(env,{clock,loadConnection});
  const repository = new PlannerRepository(DB);
  const requests = [];
  function transport(request) {
    requests.push(request);
    const data = graph ? graph(request) : {id:'123_987'};
    const response = Response.json(data);
    Object.defineProperty(response,'url',{value:request.url});
    return response;
  }
  async function save(posts,revision = 0) {
    return repository.save(owner,{
      schemaVersion:3,revision,settings:{timezone:'UTC'},
      channels:['facebook','instagram'].map(platform => ({id:platform,platform,name:platform,postingSchedule:null})),
      posts,
    });
  }
  async function image(id) {
    const key = owner + '/' + id;
    await env.BUCKET.put(key,jpeg);
    await repository.addMedia(owner,{id,key,filename:'cover.jpg',mimeType:'image/jpeg',size:jpeg.length,altText:''});
  }
  async function tick(at = time) {
    time = at;
    return runScheduledMetaPublications(env,{transport,clock,loadConnection});
  }
  async function native(action,body) {
    const response = await handleMetaPublication(new Request(siteOrigin + '/api/providers/meta/publishing/' + action,{
      method:'POST',headers:{'oai-authenticated-user-id':owner,Origin:siteOrigin,'X-Planner-Request':'1','Content-Type':'application/json'},
      body:JSON.stringify(body),
    }),env,{transport,clock,loadConnection});
    return {status:response.status,body:await response.json()};
  }
  return {adapter,DB,env,connection,requests,save,image,tick,native,clock};
}

function input(post,revision,index,mode = 'publish') {
  const variant = post.variants[0];
  return {
    ...principal,provider:variant.channelId,text:post.body,mediaId:variant.mediaIds[0] ?? null,
    source:{postId:post.id,channelId:variant.channelId,revision},publicationId:publicationId(index),mode,
  };
}

test('due-now API acceptance persists one job and Facebook is sent once by the native cron', async t => {
  const h = fixture(t);
  const post = plannedPost('immediate','facebook',dueNow);
  const saved = await h.save([post]);
  const command = input(post,saved.revision,1);
  assert.deepEqual(await h.adapter.preflight(principal),{
    enabled:true,runnerReady:false,providers:{facebook:true,instagram:true},
  });
  const unready = await h.adapter.publish(command);
  assert.deepEqual(unready,{status:503,body:{error:{code:'META_SCHEDULING_UNAVAILABLE'}}});
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS count FROM meta_scheduled_publications').get().count,0);
  await h.tick();
  assert.equal((await h.adapter.preflight(principal)).runnerReady,true);
  const accepted = await Promise.all([h.adapter.publish(command),h.adapter.publish(command)]);
  assert.deepEqual(accepted[0],accepted[1]);
  assert.equal(accepted[0].status,200);
  assert.equal(accepted[0].body.state,'scheduled');
  assert.equal(accepted[0].body.scheduledAt,iso(dueNow));
  assert.equal(accepted[0].body.postId,post.id);
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS count FROM meta_scheduled_publications WHERE dispatch_immediate=1').get().count,1);
  assert.equal(h.requests.length,0);
  assert.deepEqual(await h.adapter.status(command),accepted[0]);
  assert.deepEqual(await h.adapter.status({...command,owner:'bob'}),{status:404,body:{error:{code:'REVIEW_NOT_FOUND'}}});
  assert.deepEqual(await h.adapter.publish({...command,text:'Different'}),{status:409,body:{error:{code:'META_AUTOMATION_CONFLICT'}}});

  await Promise.all([h.tick(now + 1000),h.tick(now + 1000)]);
  const receipt = await h.adapter.status(command);
  assert.equal(receipt.body.state,'published');
  assert.equal(receipt.body.remoteId,'123_987');
  assert.equal(h.requests.length,1);
  assert.equal(h.requests[0].url,'https://graph.facebook.com/v26.0/123/feed');
  await h.tick(now + 5 * minute);
  assert.deepEqual(await h.adapter.publish(command),receipt);
  assert.equal(h.requests.length,1);
});

test('Meta preflight checks media storage for both Instagram routes and leaves Facebook text enabled', async t => {
  const h = fixture(t);
  const bucket = h.env.BUCKET;
  for (const direct of [false,true]) {
    if (direct) {
      h.env.TAKT_SITE_ORIGIN = siteOrigin;
      h.env.TAKT_META_CONFIGURATION = JSON.stringify({...JSON.parse(h.env.TAKT_META_CONFIGURATION),instagramAccountId:null});
      h.env.TAKT_INSTAGRAM_LOGIN_ENABLED = 'true';
    }
    let granted = false;
    const adapter = createMetaAutomationPublisher(h.env,{clock:h.clock,loadConnection:async (_env,{provider}) =>
      provider==='instagram' ? granted ? {instagramAccountId:'789'} : null : h.connection});
    assert.equal((await adapter.preflight(principal)).providers.instagram,!direct);
    granted = true;
    for (const binding of [undefined,{}, {get:true}, bucket]) {
      h.env.BUCKET = binding;
      assert.deepEqual((await adapter.preflight(principal)).providers,{facebook:true,instagram:binding===bucket});
    }
  }
  assert.equal(h.requests.length,0);
});

test('missing media storage rejects new and previously reviewed jobs, preserves receipts and Facebook text', async t => {
  const h = fixture(t);
  await h.image('cover');
  const photo = plannedPost('photo','instagram',plannedFor,{mediaId:'cover'});
  const text = plannedPost('text','facebook',dueNow);
  const saved = await h.save([photo,text]);
  const command = input(photo,saved.revision,1,'schedule');
  const {provider,mediaId,source} = command;
  const preview = {provider,mediaId,source,text:photo.body};
  const review = await h.native('preview',preview);
  assert.equal(review.body.state,'review');
  // The missing heartbeat leaves a valid, unarmed API review for the next attempt.
  assert.equal((await h.adapter.publish(command)).body.error.code,'META_SCHEDULING_UNAVAILABLE');
  await h.tick();
  const bucket = h.env.BUCKET;
  h.env.BUCKET = {get:true};
  const unavailable = {status:400,body:{error:{code:'META_MEDIA_UNAVAILABLE'}}};
  assert.deepEqual(await h.native('preview',preview),unavailable);
  for (const action of ['schedule','submit']) {
    assert.deepEqual(await h.native(action,{id:review.body.id,confirm:true}),unavailable);
  }
  assert.deepEqual(await h.adapter.publish(command),unavailable);
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM meta_scheduled_publications').get().n,0);
  assert.equal(h.requests.length,0);
  h.env.BUCKET = bucket;
  const accepted = await h.adapter.publish(command);
  assert.equal(accepted.body.state,'scheduled');
  delete h.env.BUCKET;
  assert.deepEqual(await h.adapter.publish(command),accepted);
  assert.deepEqual(await h.adapter.status(command),accepted);
  const facebook = input(text,saved.revision,2);
  assert.equal((await h.adapter.publish(facebook)).body.state,'scheduled');
  await h.tick();
  assert.equal((await h.adapter.status(facebook)).body.state,'published');
  assert.equal(h.requests.length,1);
  assert.equal(h.requests[0].url,'https://graph.facebook.com/v26.0/123/feed');
});

test('one API request schedules Instagram and cron completes its container without a client poll', async t => {
  const h = fixture(t,{graph(request) {
    switch (new URL(request.url).pathname) {
      case '/v26.0/456/media': return {id:'789'};
      case '/v26.0/789': return {id:'789',status_code:'FINISHED'};
      case '/v26.0/456/media_publish': return {id:'135'};
      default: assert.fail('Unexpected Graph path');
    }
  }});
  const apiOrigin = 'https://automation.example';
  h.env.TAKT_AUTOMATION_API_ORIGIN = apiOrigin;
  assert.equal(metaAutomationMediaOrigin(h.env),apiOrigin);
  await h.image('cover');
  const post = plannedPost('instagram','instagram',plannedFor,{mediaId:'cover'});
  const saved = await h.save([post]);
  const command = input(post,saved.revision,2,'schedule');
  await h.tick();
  assert.equal((await h.adapter.publish(command)).body.state,'scheduled');
  await h.tick(plannedFor - 1);
  assert.equal(h.requests.length,0);
  await h.tick(plannedFor);
  assert.equal((await h.adapter.status(command)).body.state,'processing');
  assert.equal(h.requests.length,1);
  const ticket = (await h.requests[0].formData()).get('image_url');
  assert.equal(new URL(ticket).origin,apiOrigin);
  const relay = (url,options = {},method = 'GET') => handleMetaMedia(new Request(url,{method}),h.env,{
    clock:h.clock,siteOrigin,automationOwner:owner,...options,
  });
  const media = await relay(ticket);
  assert.equal(media.status,200);
  assert.equal(media.headers.get('Content-Type'),'image/jpeg');
  assert.deepEqual(new Uint8Array(await media.arrayBuffer()),jpeg);
  assert.equal((await relay(ticket,{automationOwner:'bob'})).status,404);
  assert.equal((await relay(ticket,{siteOrigin:'https://another-planner.example'})).status,404);
  assert.equal((await relay(ticket,{},'HEAD')).status,404);
  assert.equal((await relay(ticket + '?extra=yes')).status,404);
  assert.equal((await relay(ticket.replace(apiOrigin,'https://different.example'))).status,404);
  await h.tick(plannedFor + minute);
  assert.equal((await h.adapter.status(command)).body.remoteId,'135');
  assert.deepEqual(h.requests.map(request => request.method),['POST','GET','POST']);
  assert.equal((await h.adapter.publish(command)).body.state,'published');
  assert.equal(h.requests.length,3);

  const manual = await h.native('preview',{provider:'instagram',text:'Manueller Beitrag',mediaId:'cover'});
  assert.equal((await h.native('submit',{id:manual.body.id,confirm:true})).body.state,'processing');
  const manualTicket = (await h.requests[3].formData()).get('image_url');
  assert.equal(new URL(manualTicket).origin,apiOrigin);
  const manualImage = await relay(manualTicket);
  assert.equal(manualImage.status,200);
  assert.deepEqual(new Uint8Array(await manualImage.arrayBuffer()),jpeg);
  assert.equal((await relay(manualTicket,{automationOwner:'bob'})).status,404);

  h.env.TAKT_AUTOMATION_OWNER_ID = 'bob';
  const unmatched = await h.native('preview',{provider:'instagram',text:'Ohne Relay für diesen Arbeitsbereich',mediaId:'cover'});
  assert.equal((await h.native('submit',{id:unmatched.body.id,confirm:true})).body.state,'processing');
  const unmatchedTicket = (await h.requests[4].formData()).get('image_url');
  assert.equal(new URL(unmatchedTicket).origin,siteOrigin);
  assert.equal((await handleMetaMedia(new Request(unmatchedTicket),h.env,{clock:h.clock})).status,200);
  assert.equal((await relay(unmatchedTicket.replace(siteOrigin,apiOrigin),{automationOwner:'bob'})).status,404);
});

test('authenticated HTTP creation, media relay and cron share one durable cross-platform receipt', async t => {
  const h = fixture(t,{graph(request) {
    switch(new URL(request.url).pathname) {
      case '/v26.0/123/feed': return {id:'123_987'};
      case '/v26.0/456/media': return {id:'789'};
      case '/v26.0/789': return {id:'789',status_code:'FINISHED'};
      case '/v26.0/456/media_publish': return {id:'135'};
      default: assert.fail('Unexpected Graph path');
    }
  }});
  h.DB.sql.exec(migration('0018_automation_requests'));
  const apiOrigin = 'https://automation.example';
  const token = 'aa'.repeat(32);
  Object.assign(h.env,{
    TAKT_AUTOMATION_OWNER_ID:owner,TAKT_AUTOMATION_SITE_ORIGIN:siteOrigin,
    TAKT_AUTOMATION_TOKEN_SHA256:createHash('sha256').update(token).digest('hex'),
    TAKT_AUTOMATION_API_ORIGIN:apiOrigin,TAKT_AUTOMATION_PUBLISH_ENABLED:'true',
  });
  const worker = createAutomationHandler({clock:h.clock,createPublisher:() => h.adapter});
  const authorization = {Authorization:`Bearer ${token}`};
  const request = (path,options) => worker.fetch(new Request(apiOrigin+path,options),h.env);
  const mediaResponse = await request('/api/v1/media',{method:'POST',
    headers:{...authorization,'Content-Type':'image/jpeg','X-Planner-Alt-Text':'Testaufnahme'},body:jpeg});
  assert.equal(mediaResponse.status,201);
  const media = await mediaResponse.json();
  const body = JSON.stringify({mode:'publish',text:'Mehrkanal-Test',channels:[
    {id:'facebook'},{id:'instagram',mediaIds:[media.id]}
  ]});
  const submit = () => request('/api/v1/posts',{method:'POST',body,
    headers:{...authorization,'Content-Type':'application/json','Idempotency-Key':'job-test'}});
  await h.tick();
  const created = await submit();
  assert.equal(created.status,202);
  const location = created.headers.get('Location');
  const queued = await created.json();
  assert.equal(queued.state,'scheduled');
  assert.equal(queued.publications.length,2);
  assert.equal(h.requests.length,0);

  await h.tick(now + 1000);
  const ticket = (await h.requests.find(item=>new URL(item.url).pathname.endsWith('/media')).formData()).get('image_url');
  const image = await worker.fetch(new Request(ticket),h.env);
  assert.equal(image.status,200);
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()),jpeg);
  assert.equal((await worker.fetch(new Request(ticket),{...h.env,TAKT_AUTOMATION_OWNER_ID:'bob'})).status,404);
  await h.tick(now + minute + 1000);
  const done = await request(location,{headers:authorization});
  const receipt = await done.json();
  assert.equal(receipt.state,'published');
  assert.deepEqual(receipt.publications.map(item=>item.remoteId),['123_987','135']);
  assert.equal(h.requests.length,4);
  const replay = await submit();
  assert.equal(replay.status,200);
  assert.deepEqual(await replay.json(),receipt);
  assert.equal(h.requests.length,4);
});

test('authenticated API schedules a Reel and cron publishes only after video processing', async t => {
  let polls = 0;
  const h = fixture(t,{graph(request) {
    switch(new URL(request.url).pathname) {
      case '/v26.0/456/media': return {id:'789'};
      case '/v26.0/789': return {id:'789',status_code:++polls === 1 ? 'IN_PROGRESS' : 'FINISHED'};
      case '/v26.0/456/media_publish': return {id:'135'};
      default: assert.fail('Unexpected Graph path');
    }
  }});
  h.DB.sql.exec(migration('0018_automation_requests'));
  const apiOrigin = 'https://automation.example';
  const token = 'aa'.repeat(32);
  Object.assign(h.env,{
    TAKT_AUTOMATION_OWNER_ID:owner,TAKT_AUTOMATION_SITE_ORIGIN:siteOrigin,
    TAKT_AUTOMATION_TOKEN_SHA256:createHash('sha256').update(token).digest('hex'),
    TAKT_AUTOMATION_API_ORIGIN:apiOrigin,TAKT_AUTOMATION_PUBLISH_ENABLED:'true',
  });
  const worker = createAutomationHandler({clock:h.clock,createPublisher:() => h.adapter});
  const authorization = {Authorization:`Bearer ${token}`};
  const request = (path,options) => worker.fetch(new Request(apiOrigin + path,options),h.env);
  const bytes = Uint8Array.of(0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0);
  const upload = await request('/api/v1/media',{method:'POST',
    headers:{...authorization,'Content-Type':'video/mp4','X-Planner-Alt-Text':'Takt-Reel'},body:bytes});
  assert.equal(upload.status,201);
  const media = await upload.json();
  await h.tick();
  const created = await request('/api/v1/posts',{method:'POST',
    headers:{...authorization,'Content-Type':'application/json','Idempotency-Key':'job-reel-test'},
    body:JSON.stringify({mode:'schedule',text:'Ein kurzes Reel',scheduledAt:iso(plannedFor),timezone:'UTC',
      channels:[{id:'instagram',mediaIds:[media.id]}]}),
  });
  assert.equal(created.status,202);
  const location = created.headers.get('Location');
  await h.tick(plannedFor);
  const container = await h.requests[0].formData();
  assert.equal(container.get('media_type'),'REELS');
  assert.equal(container.get('image_url'),null);
  const range = await worker.fetch(new Request(container.get('video_url'),{headers:{Range:'bytes=4-7'}}),h.env);
  assert.equal(range.status,206);
  assert.equal(await range.text(),'ftyp');
  await h.tick(plannedFor + minute);
  assert.equal((await (await request(location,{headers:authorization})).json()).state,'processing');
  assert.equal(h.requests.length,2);
  await h.tick(plannedFor + 2 * minute);
  const receipt = await (await request(location,{headers:authorization})).json();
  assert.equal(receipt.state,'published');
  assert.equal(receipt.publications[0].remoteId,'135');
  await h.tick(plannedFor + 3 * minute);
  assert.deepEqual(h.requests.map(item => item.method),['POST','GET','GET','POST']);
});

test('due-now authorization is mode-specific and never arms a stale or future source', async t => {
  const h = fixture(t);
  const immediate = plannedPost('native','facebook',dueNow);
  const stale = plannedPost('stale','facebook',now - 2 * minute - 1000);
  const future = plannedPost('future','facebook',plannedFor);
  const saved = await h.save([immediate,stale,future]);
  await h.tick();
  const nativePreview = await h.native('preview',{
    provider:'facebook',text:immediate.body,mediaId:null,
    source:{postId:immediate.id,channelId:'facebook',revision:saved.revision},
  });
  assert.equal(nativePreview.body.schedule,undefined);
  assert.equal((await h.native('schedule',{id:nativePreview.body.id,confirm:true})).status,409);
  for (const [index,post] of [stale,future].entries()) {
    assert.deepEqual(await h.adapter.publish(input(post,saved.revision,10 + index)),{
      status:409,body:{error:{code:'META_SCHEDULE_SOURCE_CHANGED'}},
    });
  }
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS count FROM meta_scheduled_publications').get().count,0);
  assert.equal(h.requests.length,0);
});

test('the hosted migration preserves existing jobs, indexes and ordinary scheduling checks', async t => {
  const h = fixture(t,{upgrade:false});
  const post = plannedPost('before-migration','facebook',plannedFor);
  const saved = await h.save([post]);
  const command = input(post,saved.revision,3,'schedule');
  await h.tick();
  h.DB.sql.prepare(`INSERT INTO meta_publications
    (id,owner_id,site_origin,provider,connection_id,connection_revision,target_id,target_label,post_text,fingerprint,
     expires_at_ms,status,source_post_id,source_variant_id,source_channel_id,source_revision)
    VALUES (?,?,?,'facebook',?,?,?,?,?,?,?,'review',?,?,?,?)`)
    .run(command.publicationId,owner,siteOrigin,h.connection.connectionId,h.connection.revision,
      h.connection.pageId,h.connection.pageName,post.body,'legacy-reviewed-fingerprint',now+5*minute,
      post.id,post.variants[0].id,'facebook',saved.revision);
  const original = await h.native('schedule',{id:command.publicationId,confirm:true});
  assert.equal(original.body.state,'scheduled');

  h.DB.sql.exec(migration('0019_meta_immediate_jobs'));
  assert.deepEqual(await h.adapter.status(command),original);
  assert.equal(h.DB.sql.prepare('SELECT dispatch_immediate FROM meta_scheduled_publications').get().dispatch_immediate,0);
  assert.deepEqual(h.DB.sql.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.throws(() => h.DB.sql.prepare('DELETE FROM meta_publications WHERE id=?').run(command.publicationId),/FOREIGN KEY/);
  const indexes = h.DB.sql.prepare('PRAGMA index_list(meta_scheduled_publications)').all().map(row => row.name);
  assert.ok(indexes.includes('meta_scheduled_publications_due'));
  assert.ok(indexes.includes('meta_scheduled_publications_owner'));
  assert.throws(() => h.DB.sql.prepare('UPDATE meta_scheduled_publications SET scheduled_at_ms=?,deadline_at_ms=? WHERE id=?')
    .run(now,now + 7200000,command.publicationId),/CHECK constraint/);
  await h.tick(plannedFor);
  assert.equal((await h.adapter.status(command)).body.state,'published');
  assert.equal(h.requests.length,1);
});

test('a stable review survives expiry and unrelated planner edits without replacing its approved target', async t => {
  const h = fixture(t);
  const post = plannedPost('keep-source','facebook',plannedFor);
  const saved = await h.save([post]);
  const command = input(post,saved.revision,4,'schedule');
  assert.deepEqual(await h.adapter.publish(command),{status:503,body:{error:{code:'META_SCHEDULING_UNAVAILABLE'}}});
  assert.equal((await h.native('submit',{id:command.publicationId,confirm:true})).status,409);
  const shifted = await h.save([post,plannedPost('unrelated','facebook',plannedFor+minute)],saved.revision);
  await h.tick(now+6*minute);
  assert.equal((await h.native('preview',{provider:'facebook',text:'Trigger cleanup',mediaId:null})).status,200);
  assert.equal((await h.adapter.status(command)).body.state,'review');
  const accepted = await h.adapter.publish(input(post,shifted.revision,4,'schedule'));
  assert.equal(accepted.body.state,'scheduled');
  const row = h.DB.sql.prepare('SELECT source_revision,connection_revision,automation_review FROM meta_publications WHERE id=?')
    .get(command.publicationId);
  assert.equal(row.source_revision,shifted.revision);
  assert.equal(row.connection_revision,h.connection.revision);
  assert.equal(row.automation_review,1);
  assert.equal(h.requests.length,0);
  await h.tick(plannedFor);
  assert.equal((await h.adapter.status(command)).body.state,'published');
  assert.equal(h.requests.length,1);
});

test('a stale unarmed source cannot silently rebind to a different Meta connection', async t => {
  const h = fixture(t);
  const post = plannedPost('exact-target','facebook',plannedFor);
  const saved = await h.save([post]);
  const command = input(post,saved.revision,5,'schedule');
  assert.equal((await h.adapter.publish(command)).status,503);
  h.connection.revision++;
  h.DB.sql.prepare('UPDATE planner_meta_credentials SET revision=? WHERE owner_id=?').run(h.connection.revision,owner);
  await h.tick(now+6*minute);
  assert.equal((await h.native('preview',{provider:'facebook',text:'Trigger cleanup',mediaId:null})).status,200);
  assert.deepEqual(await h.adapter.publish(command),{status:409,body:{error:{code:'META_CONNECTION_CHANGED'}}});
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS count FROM meta_scheduled_publications').get().count,0);
  assert.equal(h.requests.length,0);
});

test('Meta automation preflight validates the exact selected variant text and single owned media shape', () => {
  const accepts = (provider,text,mediaIds,mediaType) => validateMetaAutomationPayload({provider,text,mediaIds,mediaType});
  assert.equal(accepts('facebook','Hallo',[]),true);
  assert.equal(accepts('facebook','',['cover'],'image/png'),true);
  assert.equal(accepts('instagram','',['cover'],'image/jpeg'),true);
  assert.equal(accepts('facebook','',[]),false);
  assert.equal(accepts('facebook','Hallo',['one','two'],'image/jpeg'),false);
  assert.equal(accepts('instagram','Hallo',[]),false);
  assert.equal(accepts('instagram','Hallo',['cover'],'image/png'),false);
  assert.equal(accepts('instagram','a'.repeat(2201),['cover'],'image/jpeg'),false);
  assert.equal(accepts('other','Hallo',[]),false);
});
