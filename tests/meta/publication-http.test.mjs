import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter, R2TestAdapter, png} from '../data/support.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {confirmManualPublication} from '../../modules/data/manual-publication.mjs';
import {handleMetaMedia, handleMetaPublication} from '../../modules/meta/publication-http.mjs';

const origin = 'https://planner.example';
const base = origin + '/api/providers/meta/publishing/';
const jpeg = Uint8Array.of(255,216,255,1,2,3);
const now = 1796000000000;
const migrations = ['0013_meta_oauth','0014_meta_publications','0015_manual_publications','0016_meta_publication_history','0017_meta_scheduled_publications','0019_meta_immediate_jobs','0020_meta_reels'];

function graphResponse(request, value, status = 200) {
  const response = Response.json(value, {status});
  Object.defineProperty(response, 'url', {value: request.url});
  return response;
}

function harness({fetch: transport = () => assert.fail('Unexpected Meta request')} = {}) {
  const DB = new D1TestAdapter();
  for (const tag of migrations) {
    const sql = readFileSync(new URL(`../../drizzle/${tag}.sql`,import.meta.url), 'utf8');
    for (const statement of sql.split('--> statement-breakpoint')) DB.sql.prepare(statement).run();
  }
  const env = {DB, BUCKET:new R2TestAdapter(), TAKT_META_ENABLED:'true', TAKT_META_PUBLISHING_ENABLED:'true',
    TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED:'true'};
  const connection = {siteId:'planner', siteOrigin:origin, connectionId:'connection', revision:1, apiVersion:'v26.0',
    pageId:'123', pageName:'Takt Test', instagramAccountId:'456', instagramUsername:'takt_test', pageAccessToken:'test-token'};
  let time = now;
  const clock = () => time;
  DB.sql.prepare('INSERT INTO planner_meta_credentials VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('planner','alice','f'.repeat(64),'connection',1,'13','123','Takt Test','456','takt_test',now+3600000,'user-sealed','page-sealed',now);
  const loadConnection = async (_env,{owner, siteOrigin}) => owner === 'alice' && siteOrigin === origin &&
    DB.sql.prepare('SELECT expires_at_ms FROM planner_meta_credentials WHERE owner_id=?').get(owner)?.expires_at_ms > clock() ? connection : null;
  async function send(action, body, {owner='alice', requestOrigin=origin, headers={}}={}) {
    const request = new Request(base + action, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {'oai-authenticated-user-id':owner, Origin:requestOrigin, 'X-Planner-Request':'1', 'Content-Type':'application/json', ...headers},
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const response = await handleMetaPublication(request,env,{loadConnection,transport,clock});
    return {status:response.status, data:await response.json()};
  }
  async function image(id, bytes, mimeType, owner = 'alice') {
    const key = owner + '/' + id;
    await env.BUCKET.put(key, bytes);
    await new PlannerRepository(DB).addMedia(owner, {id,key,filename:mimeType === 'video/mp4' ? 'clip.mp4' : mimeType === 'image/png' ? 'cover.png' : 'cover.jpg',
      mimeType,size:bytes.length,altText:'Titelbild'});
  }
  return {env, connection, send, image, clock, move: value => {time += value;}};
}

async function preview(h, provider, text, mediaId = null) {
  const {status,data:review} = await h.send('preview',{provider,text,mediaId});
  assert.equal(status,200);
  assert.equal(review.state,'review');
  assert.equal(review.provider,provider);
  assert.equal(review.text,text);
  assert.ok(review.expiresAtMs > h.clock());
  return review;
}

const confirm = id => ({id,confirm:true});

test('reviewed Instagram MP4 becomes a Reel with a signed, ranged, owner-bound media link', async () => {
  const clip = Uint8Array.of(0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0);
  const apiOrigin = 'https://automation.example';
  let link;
  const calls = [];
  const h = harness({fetch: async request => {
    calls.push(request.method);
    switch(new URL(request.url).pathname){
      case '/v26.0/456/media': {
        const form=await request.formData();
        assert.equal(form.get('media_type'),'REELS');
        assert.equal(form.has('image_url'),false);
        assert.equal(form.get('caption'),'Neues Reel');
        link=form.get('video_url');
        return graphResponse(request,{id:'789'});
      }
      case '/v26.0/789': return graphResponse(request,{id:'789',status_code:'FINISHED'});
      case '/v26.0/456/media_publish': return graphResponse(request,{id:'2031'});
      default: assert.fail('Unexpected Meta route');
    }
  }});
  h.env.TAKT_AUTOMATION_API_ORIGIN=apiOrigin;
  await h.image('video',clip,'video/mp4');
  assert.equal((await h.send('preview',{provider:'facebook',text:'Falscher Kanal',mediaId:'video'})).data.media.kind,'reel');
  const review = await preview(h,'instagram','Neues Reel','video');
  assert.deepEqual(review.media,{id:'video',name:'clip.mp4',kind:'reel'});
  assert.equal(calls.length,0);
  assert.equal((await h.send('submit',confirm(review.id))).data.state,'processing');
  assert.equal(new URL(link).origin,apiOrigin);
  const relay=(method,headers,owner='alice')=>handleMetaMedia(new Request(link,{method,headers}),h.env,{
    clock:h.clock,siteOrigin:origin,automationOwner:owner
  });
  assert.equal((await relay('GET',{},'bob')).status,404);
  const head = await relay('HEAD');
  assert.equal(head.status,200);
  assert.equal(head.headers.get('Content-Type'),'video/mp4');
  assert.equal(head.headers.get('Content-Length'),String(clip.length));
  assert.equal((await head.arrayBuffer()).byteLength,0);
  const range = await relay('GET',{Range:'bytes=4-7'});
  assert.equal(range.status,206);
  assert.equal(range.headers.get('Content-Range'),'bytes 4-7/16');
  assert.deepEqual(new Uint8Array(await range.arrayBuffer()),clip.slice(4,8));
  assert.equal((await relay('GET',{Range:'bytes=20-'})).status,416);
  assert.equal((await h.send('advance',confirm(review.id))).data.remoteId,'2031');
  assert.equal((await h.send('advance',confirm(review.id))).data.state,'published');
  assert.deepEqual(calls,['POST','GET','POST']);
  await h.env.BUCKET.put('alice/video',Uint8Array.from(clip,(_,i)=>i));
  assert.equal((await relay('GET')).status,404);
});

test('Meta history links only the exact owned saved variant and reports when its content changes', async () => {
  let graphWrites = 0;
  const h = harness({fetch: async request => {
    graphWrites++;
    h.move(345);
    return graphResponse(request,{id:'123_987',post_id:'123_987'});
  }});
  const repo = new PlannerRepository(h.env.DB);
  const text = '  Gespeicherter Kanaltext\n';
  await h.image('cover',jpeg,'image/jpeg');
  const sharedState = {
    schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},
    channels:[{id:'facebook-studio',platform:'facebook',name:'Studio',postingSchedule:null}],
    posts:[{id:'post-1',stage:'draft',scheduleBinding:null,body:text,variants:[
      {id:'variant-1',channelId:'facebook-studio',body:'ignored override',inheritsBody:true,format:'post',mediaIds:['cover']}
    ]}]
  };
  const saved = await repo.save('alice',sharedState);
  const source = {postId:'post-1',channelId:'facebook-studio',revision:saved.revision};
  const input = {provider:'facebook',text,mediaId:'cover',source};
  for (const change of [{text:text.trim()},{mediaId:null},{provider:'instagram'},
    {source:{...source,postId:'missing'}},{source:{...source,revision:source.revision-1}}]) {
    assert.deepEqual(await h.send('preview',{...input,...change}),{status:409,data:{error:{code:'META_SOURCE_CHANGED'}}});
  }
  assert.equal((await h.send('preview',{...input,source:{...source,variantId:'forged'}})).status,400);
  const {status,data:review} = await h.send('preview',input);
  assert.equal(status,200);
  assert.equal(review.state,'review');
  assert.deepEqual((await h.send('history')).data,{receipts:[],hasMore:false});
  assert.equal(graphWrites,0);

  assert.equal((await h.send('submit',confirm(review.id))).data.state,'published');
  assert.deepEqual(await repo.load('alice'),saved);
  const receipt = {id:review.id,provider:'facebook',state:'published',postId:'post-1',variantId:'variant-1',
    channelId:'facebook-studio',recordedAt:new Date(h.clock()).toISOString(),remoteId:'123_987',targetLabel:'Takt Test',sourceMatches:true};
  assert.deepEqual(await h.send('history'),{status:200,data:{receipts:[receipt],hasMore:false}});
  assert.deepEqual(await h.send('history',undefined,{owner:'bob'}),{status:200,data:{receipts:[],hasMore:false}});
  assert.equal((await h.send('history',undefined,{requestOrigin:'https://outside.example'})).status,403);
  assert.equal((await h.send('history?owner=alice')).status,400);
  assert.equal(graphWrites,1);

  const changed = structuredClone(saved);
  changed.posts[0].body = 'Später überarbeitet';
  await repo.save('alice',changed);
  assert.deepEqual((await h.send('history')).data,{receipts:[{...receipt,sourceMatches:false}],hasMore:false});
  delete h.env.TAKT_META_ENABLED;
  delete h.env.TAKT_META_PUBLISHING_ENABLED;
  h.env.DB.sql.prepare("UPDATE planner_meta_credentials SET revision=revision+1,user_id=NULL,page_id=NULL,page_name=NULL,instagram_account_id=NULL,instagram_username=NULL,expires_at_ms=NULL,user_envelope=NULL,page_envelope=NULL WHERE owner_id='alice'").run();
  assert.deepEqual((await h.send('history')).data,{receipts:[{...receipt,sourceMatches:false}],hasMore:false});
  assert.equal((await h.send('status?id='+review.id)).data.state,'published');
  assert.equal((await h.send('preview',input)).status,503);
  assert.equal(graphWrites,1);
});

async function savedReview(h,{provider='facebook',mediaId=null,inherit=false,stage='draft'}={}) {
  const repo=new PlannerRepository(h.env.DB);
  const text='  Text für '+provider+'\n';
  const saved=await repo.save('alice',{schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},
    channels:[{id:'studio',platform:provider,name:'Studio',postingSchedule:null}],
    posts:[{id:'winter',body:inherit?text:'Anderer Haupttext',stage,scheduleBinding:null,
      scheduledAt:stage==='planned'?new Date(now+600000).toISOString():null,
      variants:[{id:'winter-studio',channelId:'studio',format:'post',status:stage,body:text,
        inheritsBody:inherit,mediaIds:mediaId?[mediaId]:[]}]}]});
  const source={postId:'winter',channelId:'studio',revision:saved.revision};
  const input={provider,text,mediaId,source};
  const review=await h.send('preview',input);
  assert.equal(review.data.state,'review');
  return {repo,saved,input,id:review.data.id};
}

const changed={status:409,data:{error:{code:'META_SOURCE_CHANGED'}}};

test('a saved draft needs a new review after any planner edit, but a completed claim stays idempotent',async t=>{
  const requests=[];
  const h=harness({fetch:async request=>{
    requests.push(request);
    return graphResponse(request,{id:'123_987'});
  }});
  t.after(()=>h.env.DB.sql.close());
  const {repo,saved,input,id}=await savedReview(h);
  saved.channels[0].name='Anderer interner Kanalname';
  const newer=await repo.save('alice',saved);
  assert.deepEqual(await h.send('submit',confirm(id)),changed);
  assert.equal((await h.send('status?id='+id)).data.state,'review');
  assert.deepEqual((await h.send('history')).data.receipts,[]);
  assert.equal(requests.length,0);
  input.source.revision=newer.revision;
  const {data:review}=await h.send('preview',input);
  assert.equal((await h.send('submit',confirm(review.id))).data.state,'published');
  h.move(300001);
  const duplicate=await h.send('preview',input);
  assert.equal((await h.send('submit',confirm(duplicate.data.id))).data.error.code,'META_DUPLICATE');
  await repo.save('alice',{...newer,posts:[]});
  assert.equal((await h.send('submit',confirm(review.id))).data.state,'published');
  assert.equal(requests.length,1);
  assert.equal((await requests[0].formData()).get('message'),input.text);
});

test('a saved manual claim rechecks the exact owner, active workflow, inherited or overridden text and media',async t=>{
  for(const sql of [
    "DELETE FROM planner_posts WHERE owner_id='alice'",
    "UPDATE planner_posts SET stage='archived' WHERE owner_id='alice'",
    "UPDATE planner_posts SET cover='sunrise' WHERE owner_id='alice'",
    "UPDATE planner_posts SET body='Geändert' WHERE owner_id='alice'",
    "UPDATE planner_channels SET enabled=0 WHERE owner_id='alice'",
    "UPDATE planner_channels SET platform='threads' WHERE owner_id='alice'",
    "UPDATE planner_variants SET id='other' WHERE owner_id='alice'",
    "UPDATE planner_variants SET format='story' WHERE owner_id='alice'",
    "UPDATE planner_variants SET status='published' WHERE owner_id='alice'",
    "UPDATE planner_variants SET status='failed' WHERE owner_id='alice'",
    "UPDATE planner_variants SET body='Geändert' WHERE owner_id='alice'",
    "UPDATE planner_variants SET media_ids_json='[\"other\"]' WHERE owner_id='alice'",
    "UPDATE meta_publications SET source_variant_id=NULL WHERE owner_id='alice'"
  ]){
    let writes=0;
    const h=harness({fetch:async request=>{writes++;return graphResponse(request,{id:'123_987'});}});
    t.after(()=>h.env.DB.sql.close());
    const {id,repo,saved}=await savedReview(h,{inherit:sql.includes('planner_posts SET body')});
    // The second owner has the original same IDs, text and revision.
    await repo.save('bob',{...saved,revision:0});
    h.env.DB.sql.exec(sql);
    assert.deepEqual(await h.send('submit',confirm(id)),changed,sql);
    assert.equal(writes,0,sql);
  }
});

test('a concurrent save, target change or manual receipt during media loading wins the Facebook and Instagram claims',async t=>{
  for(const provider of ['facebook','instagram'])for(const race of ['edit','receipt','target']){
    const calls=[];
    const h=harness({fetch:async request=>{calls.push(request);return graphResponse(request,{id:'765'});}});
    t.after(()=>h.env.DB.sql.close());
    await h.image('photo',jpeg,'image/jpeg');
    const {id,repo,saved}=await savedReview(h,{provider,mediaId:'photo'});
    const get=h.env.BUCKET.get.bind(h.env.BUCKET);
    let raced=false;
    h.env.BUCKET.get=async key=>{
      const object=await get(key);
      if(race==='edit'){
        saved.posts[0].variants[0].body='Nach der Vorschau geändert';
        await repo.save('alice',saved);
      }else if(race==='target'){
        h.env.DB.sql.exec("UPDATE planner_meta_credentials SET page_id='987',instagram_account_id='654'");
        Object.assign(h.connection,{pageId:'987',instagramAccountId:'654'});
      }else{
        await confirmManualPublication(h.env.DB,'alice',{postId:'winter',channelId:'studio',
          expectedPlannerRevision:saved.revision,url:null},h.clock);
      }
      raced=true;
      return object;
    };
    const result=await h.send('submit',confirm(id));
    assert.equal(raced,true);
    const code={edit:'META_SOURCE_CHANGED',target:'META_CONNECTION_CHANGED',receipt:'META_ALREADY_MANUALLY_PUBLISHED'}[race];
    assert.deepEqual(result,{status:409,data:{error:{code}}});
    assert.equal(calls.length,0);
    assert.equal((await h.send('status?id='+id)).data.state,'review');
    assert.equal(h.env.DB.sql.prepare('SELECT media_ticket_hash FROM meta_publications WHERE id=?').get(id).media_ticket_hash,null);
  }
});

test('Instagram retires an unclaimed stale container before polling or atomically after the final poll',async t=>{
  for(const race of ['deleted','unrelated','editDuringPoll']){
    let mediaURL,polls=0,publishes=0;
    const h=harness({fetch:async request=>{
      if(new URL(request.url).pathname.endsWith('/media')){
        mediaURL=(await request.formData()).get('image_url');
        return graphResponse(request,{id:'765'});
      }
      if(request.method==='GET'){
        polls++;
        if(race==='editDuringPoll'){
          saved.posts[0].body='Neuer Text';
          await repo.save('alice',saved);
        }
        return graphResponse(request,{id:'765',status_code:'FINISHED'});
      }
      publishes++;
      return graphResponse(request,{id:'876'});
    }});
    t.after(()=>h.env.DB.sql.close());
    await h.image('photo',jpeg,'image/jpeg');
    const {id,repo,saved,input}=await savedReview(h,{provider:'instagram',mediaId:'photo',inherit:true});
    assert.equal((await h.send('submit',confirm(id))).data.state,'processing');
    assert.equal((await handleMetaMedia(new Request(mediaURL),h.env,{clock:h.clock})).status,200);
    if(race==='deleted')await repo.save('alice',{...saved,posts:[]});
    if(race==='unrelated'){
      saved.channels[0].name='Studio 2';
      input.source.revision=(await repo.save('alice',saved)).revision;
    }
    assert.deepEqual(await h.send('advance',confirm(id)),changed);
    assert.deepEqual((await h.send('advance',confirm(id))).data,{id,provider:'instagram',state:'rejected'});
    assert.equal((await h.send('history')).data.receipts[0].sourceMatches,false);
    assert.equal((await handleMetaMedia(new Request(mediaURL),h.env,{clock:h.clock})).status,404);
    assert.equal(polls,race==='editDuringPoll'?1:0);
    assert.equal(publishes,0);
    if(race==='unrelated'){
      const fresh=await h.send('preview',input);
      assert.equal((await h.send('submit',confirm(fresh.data.id))).data.state,'processing');
      assert.equal((await h.send('advance',confirm(fresh.data.id))).data.state,'published');
      assert.equal(publishes,1);
    }
  }
});

test('explicit immediate publication of a current planned variant remains available without arming a job',async t=>{
  const h=harness({fetch:async request=>graphResponse(request,{id:'123_987'})});
  t.after(()=>h.env.DB.sql.close());
  const {id}=await savedReview(h,{stage:'planned'});
  assert.equal((await h.send('submit',confirm(id))).data.state,'published');
  assert.deepEqual((await h.send('schedule')).data.jobs,[]);
});

test('history includes standalone attempts, keeps unknown legacy timestamps and excludes reviews', async () => {
  const h = harness({fetch: async () => { throw new Error('test connection interrupted'); }});
  const legacy = 'a'.repeat(64);
  h.env.DB.sql.prepare(`INSERT INTO meta_publications(id,owner_id,site_origin,provider,connection_id,connection_revision,
      target_id,target_label,post_text,fingerprint,expires_at_ms,status,remote_id)
    VALUES (?,?,?,'facebook','connection',1,'123','Old account','Old post','legacy-fingerprint',?,'published','123_001')`)
    .run(legacy,'alice',origin,h.clock());
  const unsent = await preview(h,'facebook','Do not send');
  const submitted = await preview(h,'facebook','May have sent');
  assert.equal((await h.send('submit',confirm(submitted.id))).data.state,'unconfirmed');
  assert.equal((await h.send('status?id='+unsent.id)).data.state,'review');
  assert.deepEqual((await h.send('history')).data,{receipts:[
    {id:submitted.id,provider:'facebook',state:'unconfirmed',postId:null,variantId:null,channelId:null,
      recordedAt:new Date(h.clock()).toISOString(),remoteId:null,targetLabel:'Takt Test',sourceMatches:null},
    {id:legacy,provider:'facebook',state:'published',postId:null,variantId:null,channelId:null,
      recordedAt:null,remoteId:'123_001',targetLabel:'Old account',sourceMatches:null}
  ],hasMore:false});
  h.env.TAKT_META_PUBLISHING_ENABLED = 'false';
  assert.equal((await h.send('status?id='+unsent.id)).status,404);
  assert.equal((await h.send('status?id='+submitted.id)).data.state,'unconfirmed');
  const otherSite = new Request('https://different.example/api/providers/meta/publishing/history',{
    headers:{'oai-authenticated-user-id':'alice'}
  });
  assert.deepEqual(await (await handleMetaPublication(otherSite,h.env)).json(),{receipts:[],hasMore:false});
});

test('history records a provider-confirmed rejection without assigning a remote ID', async () => {
  const h = harness({fetch: async request => graphResponse(request,{error:{code:100}},400)});
  const review = await preview(h,'facebook','Rejected by provider');
  assert.equal((await h.send('submit',confirm(review.id))).data.state,'rejected');
  assert.deepEqual((await h.send('history')).data,{receipts:[{
    id:review.id,provider:'facebook',state:'rejected',postId:null,variantId:null,channelId:null,
    recordedAt:new Date(h.clock()).toISOString(),remoteId:null,targetLabel:'Takt Test',sourceMatches:null
  }],hasMore:false});
});

test('history reports bounded coverage and sorts newest recorded outcomes first', async () => {
  const h = harness();
  const insert = h.env.DB.sql.prepare(`INSERT INTO meta_publications(id,owner_id,site_origin,provider,connection_id,connection_revision,
      target_id,target_label,post_text,fingerprint,expires_at_ms,status,remote_id,recorded_at_ms)
    VALUES (?,'alice',?,'facebook','connection',1,'123','Page','Post','test',?,'published','123_001',?)`);
  const id = number => number.toString(16).padStart(64,'0');
  for (let number = 1; number <= 201; number++) insert.run(id(number),origin,h.clock(),h.clock()+number);
  const {status,data:{receipts,hasMore}} = await h.send('history');
  assert.equal(status,200);
  assert.equal(hasMore,true);
  assert.equal(receipts.length,200);
  assert.equal(receipts[0].id,id(201));
  assert.equal(receipts.at(-1).id,id(2));
});

test('Facebook sends one server-owned Page request only after confirmation and preserves the receipt', async () => {
  const requests = [];
  const h = harness({fetch: async request => {
    requests.push(request);
    assert.equal(request.url,'https://graph.facebook.com/v26.0/123/feed');
    assert.equal(request.headers.get('Authorization'),'Bearer test-token');
    const fields = await request.formData();
    assert.equal(fields.get('message'),'Hallo Facebook');
    assert.equal(fields.get('published'),'true');
    return graphResponse(request,{id:'123_987'});
  }});
  const review = await preview(h,'facebook','Hallo Facebook');
  assert.deepEqual(review.target,{id:'123',label:'Takt Test'});
  assert.equal((await h.send('submit',{id:review.id,confirm:false})).status,400);
  assert.equal((await h.send('submit',confirm(review.id),{requestOrigin:'https://other.example'})).status,403);
  assert.equal((await h.send('status?id='+review.id,undefined,{owner:'bob'})).status,404);
  assert.equal((await h.send('status?id='+review.id)).data.state,'review');
  assert.equal(requests.length,0);
  const competingReview = await preview(h,'facebook','Hallo Facebook');
  const submissions = await Promise.all([h.send('submit',confirm(review.id)),h.send('submit',confirm(competingReview.id))]);
  assert.equal(requests.length,1);
  const submitted = submissions.find(x => x.data.state === 'published');
  assert.ok(submitted);
  assert.equal(submitted.data.remoteId,'123_987');
  assert.deepEqual(submissions.find(x => x !== submitted),{status:409,data:{error:{code:'META_DUPLICATE'}}});
  assert.deepEqual(await h.send('submit',confirm(submitted.data.id)),submitted);
  assert.deepEqual(await h.send('status?id='+submitted.data.id),submitted);
  assert.equal(requests.length,1);
  h.move(300001);
  const newReview = await preview(h,'facebook','Hallo Facebook');
  assert.equal((await h.send('submit',confirm(newReview.id))).data.state,'published');
  assert.equal(requests.length,2);
});

test('Facebook photo posts use the exact saved bytes, caption and alt text from the owner', async () => {
  let calls = 0;
  const h = harness({fetch: async request => {
    calls++;
    assert.equal(request.url,'https://graph.facebook.com/v26.0/123/photos');
    const fields = await request.formData();
    assert.equal(fields.get('caption'),'Unser Titelbild');
    assert.equal(fields.get('alt_text_custom'),'Titelbild');
    assert.equal(fields.get('source').name,'cover.png');
    assert.deepEqual(new Uint8Array(await fields.get('source').arrayBuffer()),png);
    return graphResponse(request,{id:'234',post_id:'123_235'});
  }});
  await h.image('other',png,'image/png','bob');
  await h.image('cover',png,'image/png');
  assert.equal((await h.send('preview',{provider:'facebook',text:'Hi',mediaId:'other'})).status,400);
  const review = await preview(h,'facebook','Unser Titelbild','cover');
  assert.deepEqual(review.media,{id:'cover',name:'cover.png'});
  const view='published?id='+review.id;
  assert.equal((await h.send(view)).status,404);
  await h.env.BUCKET.put('alice/cover', Uint8Array.from(png, (byte,index) => index === 11 ? 1 : byte));
  assert.equal((await h.send('submit',confirm(review.id))).status,400);
  assert.equal(calls,0);
  await h.env.BUCKET.put('alice/cover',png);
  assert.equal((await h.send('submit',confirm(review.id))).data.remoteId,'123_235');
  h.env.TAKT_META_ENABLED='false';
  h.move(86400000);
  assert.equal((await h.send(view,undefined,{owner:'bob'})).status,404);
  assert.equal((await h.send(view,undefined,{requestOrigin:'https://other.example'})).status,403);
  assert.deepEqual((await h.send(view)).data,{id:review.id,provider:'facebook',target:'Takt Test',
    remoteId:'123_235',recordedAt:now,text:'Unser Titelbild',mediaMissing:false,
    media:{id:'cover',type:'image/png',name:'cover.png',alt:'Titelbild'}});
  delete h.env.BUCKET;
  assert.equal((await h.send(view)).data.mediaMissing,true);
  assert.equal((await h.send(view)).data.text,'Unser Titelbild');
  assert.equal(calls,1);
});

test('Instagram checks its container and publishes at most once after explicit continuation', async () => {
  const requests = [];
  let imageURL;
  let code = 'IN_PROGRESS';
  const h = harness({fetch: async request => {
    requests.push(`${request.method} ${new URL(request.url).pathname}`);
    assert.equal(request.headers.get('Authorization'),'Bearer test-token');
    if (new URL(request.url).pathname.endsWith('/media')) {
      const fields = await request.formData();
      assert.equal(fields.get('caption'),'Hallo Instagram');
      imageURL = fields.get('image_url');
      assert.match(imageURL,/^https:\/\/planner\.example\/api\/providers\/meta\/media\/[a-f0-9]{64}$/);
      const asset = await handleMetaMedia(new Request(imageURL),h.env,{clock:h.clock});
      assert.equal(asset.status,200);
      assert.equal(asset.headers.get('Content-Type'),'image/jpeg');
      assert.deepEqual(new Uint8Array(await asset.arrayBuffer()),jpeg);
      return graphResponse(request,{id:'765'});
    }
    if (request.method === 'GET') return graphResponse(request,{id:'765',status_code:code});
    assert.equal((await request.formData()).get('creation_id'),'765');
    return graphResponse(request,{id:'876'});
  }});
  await h.image('photo',jpeg,'image/jpeg');
  await h.image('png',png,'image/png');
  assert.equal((await h.send('preview',{provider:'instagram',text:'Hallo Instagram',mediaId:'png'})).status,400);
  const review = await preview(h,'instagram','Hallo Instagram','photo');
  assert.deepEqual(review.target,{id:'456',label:'@takt_test'});
  assert.equal((await h.send('submit',confirm(review.id))).data.state,'processing');
  assert.deepEqual(requests,['POST /v26.0/456/media']);
  assert.equal((await h.send('submit',confirm(review.id))).data.state,'processing');
  assert.equal((await h.send('status?id='+review.id)).data.state,'processing');
  assert.equal((await h.send('history')).data.receipts[0].state,'processing');
  assert.equal(requests.length,1);
  assert.equal((await h.send('advance',confirm(review.id))).data.state,'processing');
  code = 'FINISHED';
  await Promise.all([h.send('advance',confirm(review.id)),h.send('advance',confirm(review.id))]);
  assert.equal(requests.filter(line => line.endsWith('/media_publish')).length,1);
  assert.deepEqual((await h.send('status?id='+review.id)).data,{id:review.id,provider:'instagram',state:'published',remoteId:'876'});
  assert.equal((await handleMetaMedia(new Request(imageURL+'?download=1'),h.env,{clock:h.clock})).status,404);
  assert.equal((await handleMetaMedia(new Request(imageURL.replace(origin,'https://other.example')),h.env,{clock:h.clock})).status,404);
  h.move(30*60000);
  assert.equal((await handleMetaMedia(new Request(imageURL),h.env,{clock:h.clock})).status,404);
});

test('disabling publishing, replacing the connection, and expiring reviews prevent writes', async () => {
  const h = harness();
  h.env.TAKT_META_PUBLISHING_ENABLED = 'false';
  assert.equal((await h.send('preview',{provider:'facebook',text:'Hi',mediaId:null})).status,503);
  h.env.TAKT_META_PUBLISHING_ENABLED = 'true';
  const review = await preview(h,'facebook','Hi');
  h.connection.revision++;
  assert.equal((await h.send('submit',confirm(review.id))).data.error.code,'META_CONNECTION_CHANGED');
  const next = await preview(h,'facebook','Hi');
  h.move(300000);
  assert.equal((await h.send('submit',confirm(next.id))).data.error.code,'META_REVIEW_EXPIRED');
});

test('Instagram stays disabled until unauthenticated media reachability is enabled', async () => {
  const h = harness();
  h.env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED = 'false';
  assert.equal((await h.send('preview',{provider:'instagram',text:'Hi',mediaId:'photo'})).data.error.code,'META_INSTAGRAM_MEDIA_DISABLED');
  assert.equal((await handleMetaMedia(new Request(origin+'/api/providers/meta/media/'+'a'.repeat(64)),h.env)).status,404);
  await preview(h,'facebook','Facebook ist getrennt freigeschaltet');
});

test('disconnecting while an image is read prevents a later Facebook claim', async () => {
  const h = harness();
  await h.image('cover',png,'image/png');
  const review = await preview(h,'facebook','Hi','cover');
  const read = h.env.BUCKET.get.bind(h.env.BUCKET);
  const {promise: started,resolve: start} = Promise.withResolvers();
  const {promise: resumed,resolve: resume} = Promise.withResolvers();
  h.env.BUCKET.get = async key => {start(); await resumed; return read(key);};
  const submission = h.send('submit',confirm(review.id));
  await started;
  h.env.DB.sql.exec('DELETE FROM planner_meta_credentials');
  resume();
  assert.equal((await submission).data.error.code,'META_CONNECTION_CHANGED');
  assert.equal((await h.send('status?id='+review.id)).data.state,'review');
});

test('an ambiguous write stays unconfirmed across requests and prevents replay', async () => {
  let requests = 0;
  const h = harness({fetch: () => {requests++; throw new Error('Connection interrupted');}});
  const review = await preview(h,'facebook','Unklar');
  assert.equal((await h.send('submit',confirm(review.id))).data.state,'unconfirmed');
  h.move(300001);
  const replacement = await preview(h,'facebook','Unklar');
  assert.equal((await h.send('submit',confirm(replacement.id))).data.error.code,'META_DUPLICATE');
  assert.equal((await h.send('status?id='+review.id)).data.state,'unconfirmed');
  assert.equal(requests,1);
});

test('edit an existing Page post with a verified readback, without republishing or changing its receipt',async()=>{
  let message='Original',posts=0,updates=0;
  const h=harness({fetch:async request=>{
    const url=new URL(request.url);
    if(url.pathname.endsWith('/feed')){posts++;return graphResponse(request,{id:'123_987'});}
    assert.equal(url.pathname,'/v26.0/123_987');
    assert.equal(request.headers.get('Authorization'),'Bearer test-token');
    if(request.method==='POST'){
      const form=await request.formData();
      assert.match(form.get('appsecret_proof'),/^[a-f0-9]{64}$/);
      updates++;
      message=form.get('message');
      throw Error('lost write response');
    }
    return graphResponse(request,{id:'123_987',message,updated_time:'2026-12-01T11:00:00Z'});
  }});
  const {id}=await preview(h,'facebook',message);
  const current='current?id='+id;
  h.env.TAKT_META_APP_SECRET='simulated_app_secret_only';
  assert.equal((await h.send(current)).status,404);
  await h.send('submit',confirm(id));
  assert.equal((await h.send(current,undefined,{owner:'bob'})).status,404);
  const {version}= (await h.send(current)).data;
  assert.match(version,/^[a-f0-9]{64}$/);
  const input={id,version,confirm:true,text:'Korrektur 🌿'};
  for(const patch of [{confirm:false},{text:' '},{text:'a'.repeat(5001)},{remoteId:'123_456'}])
    assert.equal((await h.send('update',{...input,...patch})).status,400);
  assert.equal((await h.send('update',input,{requestOrigin:'https://other.example'})).status,403);
  h.connection.pageId='999';
  assert.equal((await h.send('update',input)).status,409);
  h.connection.pageId='123';
  message='Extern geändert';
  assert.equal((await h.send('update',input)).data.error.code,'FACEBOOK_EDIT_CONFLICT');
  assert.equal(updates,0);
  input.version=(await h.send(current)).data.version;
  for(let i=0;i<2;i++){
    const result=await h.send('update',input);
    assert.equal(result.data.text,input.text);
    assert.equal(result.data.remoteId,'123_987');
  }
  assert.equal((await h.send('published?id='+id)).data.text,'Original');
  assert.equal(updates,1);
  assert.equal(posts,1);
});

test('Facebook readback tolerates delayed replication, changed timestamps and normalized multiline text without a second write',async()=>{
  let reads=0,updates=0;
  const h=harness({fetch:async request=>{
    const url=new URL(request.url);
    if(url.pathname.endsWith('/feed'))return graphResponse(request,{id:'123_987'});
    if(request.method==='POST'){
      updates++;
      return graphResponse(request,{success:true});
    }
    reads++;
    return graphResponse(request,{id:'123_987',message:reads<4?'Original':'Café\r\n\r\n#Neu',updated_time:String(reads)});
  }});
  h.env.TAKT_META_APP_SECRET='simulated_app_secret_only';
  const {id}=await preview(h,'facebook','Original');
  await h.send('submit',confirm(id));
  const {version}=(await h.send('current?id='+id)).data;
  const result=await h.send('update',{id,version,confirm:true,text:'Cafe\u0301\n\n#Neu \n'});
  assert.equal(result.status,200);
  assert.equal(result.data.text,'Café\r\n\r\n#Neu');
  assert.equal(reads,4);
  assert.equal(updates,1);
});

test('Page reel uploads once, waits for processing and verifies the published video without posting again',async()=>{
  const clip=Uint8Array.of(0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0);
  const calls=[];
  const h=harness({fetch:async r=>{
    calls.push(r.method);
    if(r.method==='GET'){
      assert.equal(new URL(r.url).pathname,'/v26.0/7345');
      return graphResponse(r,{id:'7345',status:{video_status:'ready',publishing_phase:{status:'complete'}}});
    }
    const upload='https://rupload.facebook.com/video-upload/v26.0/7345';
    if(r.url===upload){
      assert.equal(r.headers.get('file_size'),String(clip.length));
      assert.deepEqual(new Uint8Array(await r.arrayBuffer()),clip);
      return graphResponse(r,{success:true});
    }
    assert.equal(new URL(r.url).pathname,'/v26.0/123/video_reels');
    const data=new URLSearchParams(await r.text());
    if(data.get('upload_phase')==='start')return graphResponse(r,{video_id:'7345',upload_url:upload});
    assert.equal(data.get('description'),'Bücher');
    assert.equal(data.get('video_id'),'7345');
    assert.equal(data.get('video_state'),'PUBLISHED');
    return graphResponse(r,{success:true});
  }});
  h.env.TAKT_META_APP_SECRET='testappsecret123456';
  await h.image('reelclip',clip,'video/mp4');
  const {id,media}=await preview(h,'facebook','Bücher','reelclip');
  assert.equal(media.kind,'reel');
  assert.equal((await h.send('submit',confirm(id))).data.state,'processing');
  assert.equal((await h.send('submit',confirm(id))).data.state,'processing');
  const status=await h.send('status?id='+id);
  assert.equal(status.data.state,'published');
  assert.equal(status.data.remoteId,'7345');
  assert.deepEqual(calls,['POST','POST','POST','GET']);
});
