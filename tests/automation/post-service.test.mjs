import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createAutomationPost,getAutomationPost,listAutomationChannels,normalizeAutomationPostInput} from '../../modules/automation/post-service.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {createTaktStore} from '../../modules/data/takt-adapter.mjs';
import {CHANNELS,displayTitle,validatePost} from '../../public/model.js';
import {channelTextReview} from '../../public/channel-text-review.js';
import {LocalDatabase} from '../../server/storage.mjs';

const owner = 'studio';
const clock = () => Date.parse('2027-01-02T10:13:46.041Z');
const plan = {
  mode:'plan',
  text:'Willkommen im Studio.',
  timezone:'Europe/Berlin',
  scheduledAt:'2027-01-03T11:30:00+01:00',
  channels:[{id:'instagram'},{id:'facebook',text:'Hinter den Kulissen.'}],
  title:'Studio',
  tags:['Redaktion',' Redaktion ']
};

async function setup(t) {
  const directory = await mkdtemp(join(tmpdir(),'takt-automation-storage-'));
  const env = {DB:new LocalDatabase(directory)};
  t.after(async () => { env.DB.close(); await rm(directory,{force:true,recursive:true}); });
  return {env,directory};
}

function create(env,input=plan,options={}) {
  return createAutomationPost(env,{owner,idempotencyKey:'studio-jan-03',clock,input,...options});
}

function ui(env) {
  const repository = new PlannerRepository(env.DB);
  return createTaktStore({channels:CHANNELS,timezone:'UTC',client:{
    load:()=>repository.load(owner),
    save:state=>repository.save(owner,state)
  }});
}

test('fresh planner gets the editor channels and the API post opens in the canonical editor projection',async t=>{
  const {env} = await setup(t);
  const definitions = await listAutomationChannels(env,{owner});
  assert.deepEqual(definitions,CHANNELS.map(({id,name})=>({id,name,provider:id,enabled:true})));
  const created = await create(env);
  assert.equal(created.mode,'plan');
  assert.equal(created.revision,1);
  assert.equal(created.replayed,false);
  assert.equal(created.sourceMatches,true);
  assert.equal(created.scheduledAt,'2027-01-03T10:30:00.000Z');
  assert.equal(created.post.stage,'planned');
  assert.deepEqual(created.targets,[{channelId:'instagram',provider:'instagram'},{channelId:'facebook',provider:'facebook'}]);

  const editor = ui(env);
  const view = await editor.load();
  const post = view.posts[0];
  assert.equal(post.id,created.postId);
  assert.equal(post.status,'scheduled');
  assert.equal(post.scheduledAt,'2027-01-03T11:30');
  assert.deepEqual(post.tags,['Redaktion']);
  assert.deepEqual(post.variantTexts,{facebook:'Hinter den Kulissen.'});
  assert.deepEqual(post.channels,['instagram','facebook']);
  post.title = 'Titel aus Redaktion';
  const after = await editor.save(view);
  assert.equal(after.posts[0].title,'Titel aus Redaktion');
  const current = await getAutomationPost(env,{owner,id:created.postId});
  assert.equal(current.sourceMatches,false);
  assert.equal(current.post.title,'Titel aus Redaktion');
});

test('new channels extend an existing workspace and accept draft and plan API requests',async t=>{
  const {env} = await setup(t);
  const repository = new PlannerRepository(env.DB);
  const newIds = ['threads','tiktok','pinterest','reddit','x','youtube'];
  const client = {load:()=>repository.load(owner),save:state=>repository.save(owner,state)};
  const legacy = createTaktStore({client,timezone:'UTC',channels:CHANNELS.filter(({id})=>!newIds.includes(id))});
  const old = await legacy.load();
  old.channels.find(channel=>channel.id==='instagram').enabled = false;
  await legacy.save(old);
  const before = await repository.load(owner);
  const choices = await listAutomationChannels(env,{owner});
  assert.deepEqual(choices.filter(channel=>newIds.includes(channel.id)).map(channel=>channel.id),newIds);
  assert.deepEqual(await repository.load(owner),before);

  const channels = newIds.map(id=>({id,text:`Eigene Fassung für ${id}`}));
  const draft = await create(env,{mode:'draft',text:'Redaktion',channels},{idempotencyKey:'new-manual-draft'});
  const planned = await create(env,{...plan,channels},{idempotencyKey:'new-manual-plan'});
  const after = await ui(env).load();
  assert.equal(after.channels.find(channel=>channel.id==='instagram').enabled,false);
  for (const [created,status] of [[draft,'draft'],[planned,'scheduled']]) {
    const saved = after.posts.find(post=>post.id===created.postId);
    assert.equal(saved.status,status);
    assert.deepEqual(new Set(saved.channels),new Set(newIds));
    assert.deepEqual(saved.variantTexts,Object.fromEntries(channels.map(channel=>[channel.id,channel.text])));
  }
  for (const [id,limit] of [['threads',500],['x',280],['youtube',5000]]) {
    const overLimit = {...plan,channels:[{id,text:'x'.repeat(limit+1)}]};
    await assert.rejects(create(env,overLimit,{idempotencyKey:'over-limit-'+id}),{code:'CHANNEL_TEXT_LIMIT'});
  }
});

test('all eleven targets retain input order and unchanged status when reloaded or replayed',async t=>{
  const {env} = await setup(t);
  const ids = CHANNELS.map(channel=>channel.id);
  assert.equal(ids.length,11);
  const input = {...plan,channels:ids.map(id=>({id,text:'Beitrag für '+id}))};
  const created = await create(env,input);
  const read = await getAutomationPost(env,{owner,id:created.postId});
  const replay = await create(env,input);
  assert.equal(replay.replayed,true);
  for (const result of [created,read,replay]) {
    assert.deepEqual(result.post.variants.map(v=>v.channelId),ids);
    assert.equal(result.sourceMatches,true);
  }
  const editor = ui(env);
  const view = await editor.load();
  assert.deepEqual(view.posts[0].channels,ids);
  assert.deepEqual(validatePost(view.posts[0],new Date(clock())),[]);
  await editor.save(view);
  assert.equal((await getAutomationPost(env,{owner,id:created.postId})).sourceMatches,true);
});

test('a configured X account keeps its settings when YouTube is added to the planner',async t=>{
  const {env} = await setup(t);
  const repository = new PlannerRepository(env.DB);
  const store = ui(env);
  const initial = await store.load();
  initial.channels = initial.channels.filter(c=>c.id!=='youtube');
  const x = initial.channels.find(c=>c.id==='x');
  Object.assign(x,{enabled:false,name:'Studio auf X',handle:'@studio',color:'#112233'});
  await store.save(initial);
  const saved = await repository.load(owner);
  const loaded = await store.load();
  assert.equal(loaded.channels.filter(c=>c.id==='x').length,1);
  assert.deepEqual(loaded.channels.find(c=>c.id==='x'),x);
  assert.equal(loaded.channels.filter(c=>c.id==='youtube').length,1);
  assert.deepEqual(await repository.load(owner),saved);
  await assert.rejects(create(env,{...plan,channels:[{id:'x'}]}),{code:'CHANNEL_DISABLED'});
  await create(env,{...plan,channels:[{id:'youtube'}]});
  const after = await repository.load(owner);
  assert.deepEqual(after.channels.find(c=>c.id==='x'),x);
  assert.equal(after.channels.filter(c=>c.id==='youtube').length,1);
});

test('adding built-in targets leaves a workspace at its channel limit writable',async t=>{
  const {env} = await setup(t);
  const repository = new PlannerRepository(env.DB);
  const channels = Array.from({length:20},(_,i)=>({id:`project-${String(i).padStart(2,'0')}`,platform:'other',name:`Projekt ${i}`,postingSchedule:null}));
  const state = {schemaVersion:3,revision:0,settings:{timezone:'UTC'},channels,posts:[]};
  await repository.save(owner,state);
  const editor = createTaktStore({channels:[...channels,...CHANNELS],timezone:'UTC',client:{
    load:()=>repository.load(owner),save:data=>repository.save(owner,data),
  }});
  const loaded = await editor.load();
  assert.deepEqual(new Set(loaded.channels.map(channel=>channel.id)),new Set(channels.map(channel=>channel.id)));
  loaded.settings.timezone = 'Europe/Berlin';
  const saved = await editor.save(loaded);
  assert.equal(saved.settings.timezone,'Europe/Berlin');
  assert.equal(saved.channels.length,20);
});

test('a TikTok video can be planned without a caption but must go through interactive upload consent',async t=>{
  const {env}=await setup(t);
  const repo=new PlannerRepository(env.DB);
  for (const [id,mimeType,altText] of [['clip','video/mp4','Blumen'],['other','video/webm','Blick ins Studio'],
    ['missing','video/mp4',''],['image','image/png','Foto']]) {
    await repo.addMedia(owner,{id,key:'test/'+id,filename:id+'.'+mimeType.split('/')[1],mimeType,size:1200,altText});
    const channels=[{id:'tiktok',mediaIds:[id]}];
    if (id==='missing'||id==='image') {
      await assert.rejects(create(env,{...plan,text:'',channels}),{code:id==='missing'?'INVALID_MEDIA':'POST_TEXT_REQUIRED'});
      continue;
    }
    for (const input of [{mode:'draft',text:'',channels},{...plan,title:'',text:'',channels}]) {
      const {postId}=await create(env,input,{idempotencyKey:'tiktok-'+id+'-'+input.mode});
      const post=(await ui(env).load()).posts.find(p=>p.id===postId);
      assert.equal(post.text,'');
      assert.deepEqual(post.mediaItems.map(m=>m.id),[id]);
      assert.deepEqual(validatePost(post,new Date(clock())),[]);
    }
    for (const input of [{mode:'publish',text:'Text',channels},{...plan,mode:'schedule',channels}]) {
      await assert.rejects(create(env,input),{code:'PUBLISH_CHANNEL_UNSUPPORTED'});
    }
  }
});

test('Reddit accepts title-only drafts and calendar entries but never an automated submission',async t=>{
  const {env}=await setup(t);
  const channels=[{id:'reddit'}],title='Was baut ihr gerade?';
  for (const input of [{mode:'draft',text:'',title,channels},{...plan,text:'',title,channels}]) {
    for (const invalid of [' ','Mehrere\nZeilen','\u202eTitel']) {
      await assert.rejects(create(env,{...input,title:invalid}),{code:'POST_TEXT_REQUIRED'});
    }
    const {postId}=await create(env,input,{idempotencyKey:'reddit-'+input.mode});
    const post=(await ui(env).load()).posts.find(p=>p.id===postId);
    assert.equal(post.title,title);
    assert.equal(post.text,'');
    assert.deepEqual(validatePost(post,new Date(clock())),[]);
  }
  await assert.rejects(create(env,{...plan,text:'',title,channels:[...channels,{id:'x'}]}),{code:'POST_TEXT_REQUIRED'});
  for (const input of [{mode:'publish',text:'Text',title,channels},{...plan,mode:'schedule',channels}]) {
    await assert.rejects(create(env,input),{code:'PUBLISH_CHANNEL_UNSUPPORTED'});
  }
});

test('YouTube video drafts and plans retain the title, media and optional description',async t=>{
  const {env} = await setup(t);
  const repository = new PlannerRepository(env.DB);
  await repository.addMedia(owner,{id:'clip',key:'test/clip',filename:'Studio.mp4',mimeType:'video/mp4',size:1200,altText:'Blick ins Studio'});
  const channels = [{id:'youtube',mediaIds:['clip']}];
  for (const input of [{mode:'draft',title:'Kamera',text:'',channels},{...plan,text:'',channels},{...plan,text:'Das Studio',channels}]) {
    await assert.rejects(create(env,{...input,title:' ',text:''}),{code:'POST_TEXT_REQUIRED'});
    const {postId} = await create(env,input,{idempotencyKey:'clip-'+input.mode+'-'+input.text.length});
    const view = await ui(env).load();
    const post = view.posts.find(p=>p.id===postId);
    assert.equal(post.title,input.title);
    assert.equal(post.text,input.text);
    assert.deepEqual(post.mediaItems.map(m=>m.id),['clip']);
    assert.deepEqual(validatePost(post,new Date(clock())),[]);
  }
});

for(const id of ['bluesky','pinterest']) test('a captionless '+id+' image can be planned by API and opens as a valid calendar entry',async t=>{
  const {env} = await setup(t);
  const repo = new PlannerRepository(env.DB);
  await repo.addMedia(owner,{id:'photo',key:'test/photo',filename:'studio.png',mimeType:'image/png',size:73,altText:'Studio bei Tageslicht'});
  const created = await create(env,{...plan,text:'',channels:[{id,mediaIds:['photo']}]});
  const view = await ui(env).load();
  const post = view.posts.find(item=>item.id===created.postId);
  assert.equal(post.text,'');
  assert.deepEqual(post.mediaItems.map(item=>item.id),['photo']);
  assert.deepEqual(validatePost(post,new Date(clock())),[]);
});

test('same request survives restart and clock changes; edits/deletes never create another post',async t=>{
  const {env,directory} = await setup(t);
  let checks = 0;
  const beforeCreate = () => { checks++; };
  const created = await create(env,plan,{beforeCreate});
  env.DB.close();
  env.DB = new LocalDatabase(directory);
  const afterDue = () => Date.parse('2028-01-01T00:00:00Z');
  const replay = await create(env,{...plan,scheduledAt:'2027-01-03T10:30Z'},{clock:afterDue,beforeCreate});
  assert.equal(checks,1);
  assert.deepEqual(replay,{...created,replayed:true});
  await assert.rejects(create(env,{...plan,text:'Ein anderer Text'}), {code:'IDEMPOTENCY_CONFLICT',status:409});

  const repo = new PlannerRepository(env.DB);
  const snapshot = await repo.load(owner);
  await repo.save(owner,{...snapshot,posts:[]});
  const tombstone = await create(env,plan,{clock:afterDue,beforeCreate});
  assert.equal(tombstone.replayed,true);
  assert.equal(tombstone.sourceMatches,false);
  assert.equal(tombstone.post,null);
  assert.equal(tombstone.postId,created.postId);
  assert.equal(tombstone.createdAt,created.createdAt);
  assert.equal(tombstone.scheduledAt,created.scheduledAt);
  assert.deepEqual(tombstone.targets,created.targets);
  assert.equal((await getAutomationPost(env,{owner,id:created.postId})).post,null);
  assert.equal(await getAutomationPost(env,{owner:'other',id:created.postId}),null);
  assert.deepEqual((await repo.load(owner)).posts,[]);
});

test('concurrent retries coalesce by owner and key even when both preflights finish together',async t=>{
  const {env} = await setup(t);
  let arrived = 0, release;
  const bothArrived = new Promise(resolve=>{ release=resolve; });
  const beforeCreate = async () => {
    arrived++;
    if(arrived===2) release();
    await bothArrived;
  };
  const results = await Promise.all([create(env,plan,{beforeCreate}),create(env,plan,{beforeCreate})]);
  assert.equal(results[0].postId,results[1].postId);
  assert.deepEqual(results.map(result=>result.replayed).sort(),[false,true]);
  assert.equal((await new PlannerRepository(env.DB).load(owner)).revision,1);
  const another = await create(env,plan,{owner:'other'});
  assert.notEqual(another.postId,results[0].postId);
  assert.equal(await getAutomationPost(env,{owner,id:another.postId}),null);
});

test('a lost append response is resolved by replay without another write',async t=>{
  const {env} = await setup(t);
  const batch = env.DB.batch.bind(env.DB);
  env.DB.batch = async statements => {
    const result = await batch(statements);
    if(result.at(-1)?.results?.[0]?.request_digest) throw Error('Confirmed reply lost');
    return result;
  };
  await assert.rejects(create(env),/Confirmed reply lost/);
  env.DB.batch = batch;
  const replay = await create(env);
  assert.equal(replay.replayed,true);
  assert.equal(replay.sourceMatches,true);
  const snapshot = await new PlannerRepository(env.DB).load(owner);
  assert.equal(snapshot.revision,1);
  assert.deepEqual(snapshot.posts.map(post=>post.id),[replay.postId]);
});

test('concurrent editor save advances revision; append neither erases nor rewrites the older body',async t=>{
  const {env} = await setup(t);
  const repo = new PlannerRepository(env.DB);
  const first = await create(env,{mode:'draft',text:'Alte Notiz',channels:[]},{idempotencyKey:'draft'});
  let writes = 0;
  const second = await create(env,plan,{beforeCreate:async ()=>{
    if(writes++) return;
    const state = await repo.load(owner);
    state.posts[0].body = 'Korrigierte Notiz';
    await repo.save(owner,state);
  }});
  assert.equal(second.revision,3);
  const latest = await repo.load(owner);
  assert.equal(latest.posts.find(post=>post.id===first.postId).body,'Korrigierte Notiz');
  assert.ok(latest.posts.every(post=>post.updatedAt===latest.updatedAt));
  assert.equal((await getAutomationPost(env,{owner,id:first.postId})).sourceMatches,false);
  const later = await create(env,{mode:'draft',text:'Neue Notiz',channels:[]},{idempotencyKey:'next-draft'});
  assert.equal(later.revision,4);
  assert.equal((await getAutomationPost(env,{owner,id:second.postId})).sourceMatches,true);
});

test('unknown media, disabled channels, and failed preflights leave canonical state unmodified',async t=>{
  const {env} = await setup(t);
  const repo = new PlannerRepository(env.DB);
  await repo.addMedia('other',{id:'picture',key:'other/photo',filename:'photo.jpg',mimeType:'image/jpeg',size:50,altText:'Studio'});
  await assert.rejects(create(env,{...plan,channels:[{id:'instagram',mediaIds:['picture']}]}), {code:'UNKNOWN_MEDIA'});
  await assert.rejects(create(env,plan,{beforeCreate(){throw Error('not ready');}}),/not ready/);
  assert.deepEqual((await repo.load(owner)).posts,[]);
  await create(env,{mode:'draft',text:'Entwurf',channels:[]},{idempotencyKey:'draft'});
  const state = await repo.load(owner);
  state.channels.find(channel=>channel.id==='facebook').enabled=false;
  await repo.save(owner,state);
  assert.equal((await listAutomationChannels(env,{owner})).find(target=>target.id==='facebook').enabled,false);
  await assert.rejects(create(env,plan),{code:'CHANNEL_DISABLED'});
  assert.equal((await repo.load(owner)).posts.length,1);
});

test('native Meta image-only post can be reopened and saved in Takt; non-automatic plan stays strict',async t=>{
  const {env} = await setup(t);
  const repo = new PlannerRepository(env.DB);
  await repo.addMedia(owner,{id:'jpeg',key:'studio/photo.jpg',filename:'photo.jpg',mimeType:'image/jpeg',size:50,altText:'Blaue Kamera'});
  await repo.addMedia(owner,{id:'png',key:'studio/photo.png',filename:'photo.png',mimeType:'image/png',size:60,altText:'Blaues Studio'});
  const input = {...plan,mode:'schedule',text:'',channels:[{id:'instagram',mediaIds:['jpeg']},{id:'facebook',mediaIds:['png']}]};
  await assert.rejects(create(env,{...input,mode:'plan'}),{code:'POST_TEXT_REQUIRED'});
  await assert.rejects(create(env,{...input,channels:[{id:'instagram',mediaIds:['png']}]}),{code:'POST_TEXT_REQUIRED'});
  const stored = await create(env,input,{beforeCreate({media}) {
    assert.deepEqual([...media].sort((a,b)=>a.id.localeCompare(b.id)),[
      {id:'jpeg',mimeType:'image/jpeg',size:50},{id:'png',mimeType:'image/png',size:60}
    ]);
  }});
  const editor = ui(env);
  const view = await editor.load();
  const post = view.posts[0];
  assert.equal(post.id,stored.postId);
  assert.equal(displayTitle(post),'Bildbeitrag');
  assert.deepEqual(validatePost(post,new Date(clock())),[]);
  assert.equal(channelTextReview(post,CHANNELS).summary,'Bildbeitrag ohne Text');
  post.title = 'Titel aus Redaktion';
  const after = await editor.save(view);
  assert.equal(after.posts[0].title,post.title);
  assert.equal(after.posts[0].text,'');
  assert.equal(after.posts[0].channelMediaItems.facebook[0].id,'png');
  assert.equal((await getAutomationPost(env,{owner,id:stored.postId})).sourceMatches,false);
});

test('publish mode freezes the current UTC minute across replay without guessing a future date',async t=>{
  const {env} = await setup(t);
  const input = {mode:'publish',text:'Sofort',channels:[{id:'facebook'}]};
  const initial = await create(env,input);
  assert.equal(initial.scheduledAt,'2027-01-02T10:13:00.000Z');
  const replay = await create(env,input,{clock:()=>clock()+120000});
  assert.equal(replay.scheduledAt,initial.scheduledAt);
  assert.equal(replay.postId,initial.postId);
});

test('input rejects ambiguous schedules, unknown fields, and invalid channel selections before accessing storage',()=>{
  for(const input of [
    {...plan,owner:'other'},
    {...plan,scheduledAt:'2027-01-03T11:30:17Z'},
    {...plan,scheduledAt:'2027-01-03T11:30'},
    {...plan,channels:[]},
    {...plan,channels:[{id:'unsupported'}]},
    {...plan,channels:[{id:'facebook'},{id:'facebook'}]},
    {...plan,mode:'publish'},
    {...plan,channels:[{id:'facebook',url:'https://example.invalid/photo.png'}]}
  ]) assert.throws(()=>normalizeAutomationPostInput(input));
  const canonical = normalizeAutomationPostInput(plan);
  assert.deepEqual(normalizeAutomationPostInput(canonical),canonical);
});

test('local and hosted ledger migrations and the shared planner target definitions agree byte-for-byte',async ()=>{
  for(const paths of [
    ['server/0015_automation_requests.sql','drizzle/0018_automation_requests.sql'],
    ['modules/data/planner-targets.mjs','public/data-client/planner-targets.mjs']
  ]) {
    const [left,right] = await Promise.all(paths.map(file=>readFile(new URL('../../'+file,import.meta.url))));
    assert.deepEqual(left,right);
  }
});
