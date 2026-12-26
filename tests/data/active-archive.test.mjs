import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {D1TestAdapter,R2TestAdapter,request,fixture,png} from './support.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {LIMITS} from '../../modules/data/domain.mjs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {createPlannerClient} from '../../public/data-client/client.mjs';
import {createTaktStore} from '../../public/data-client/takt-adapter.mjs';
import {includeArchivedPosts} from '../../public/planning-export.js';
import {CHANNELS} from '../../public/model.js';
import {createAutomationPost} from '../../modules/automation/post-service.mjs';

function setup(t){
  const env={DB:new D1TestAdapter(),BUCKET:new R2TestAdapter()};
  t.after(()=>env.DB.sql.close());
  function make(owner='alice'){
    const client=createPlannerClient({activeOnly:true,fetcher:(path,options)=>handlePlannerRequest(
      new Request('https://planner.example'+path,{...options,headers:{...options.headers,'oai-authenticated-user-id':owner}}),env)});
    return {client,store:createTaktStore({client,channels:CHANNELS,timezone:'Europe/Berlin'})};
  }
  return {env,make,...make(),repo:new PlannerRepository(env.DB)};
}
function drafts(n){
  const data=fixture();
  data.posts=Array.from({length:n},(_,i)=>({id:'p'+i,stage:'draft',body:'Text '+i,title:'Motiv '+i,
    scheduleBinding:null,tags:[i%2?'Serie':'A'],variants:[{id:'var'+i,channelId:'instagram',body:i===10?'Grüße aus Köln':'Version '+i,inheritsBody:false}]}));
  return data;
}

test('a full planner releases slots without deleting the archive, including after reload and unrelated edits',async t=>{
  const {client,store,repo,env}=setup(t);
  const input=drafts(LIMITS.posts);
  const upload=await client.uploadMedia(new File([png],'alt.png',{type:'image/png'}),'Alt');
  input.posts[10].variants[0].mediaIds=[upload.id];
  let maxBatch=0;
  const batch=env.DB.batch.bind(env.DB);
  env.DB.batch=statements=>{maxBatch=Math.max(maxBatch,statements.length);return batch(statements)};
  await repo.save('alice',input);
  let ui=await store.load();
  assert.equal(ui.posts.length,1000);
  assert.equal(store.archiveCount,0);
  ui=await store.archiveDrafts(ui,store.previewArchiveDrafts(ui,{postIds:input.posts.slice(0,100).map(p=>p.id)}));
  assert.equal(ui.posts.length,900);
  assert.equal(store.archiveCount,100);
  const first=await store.readArchive({offset:0});
  const next=await store.readArchive({offset:12});
  assert.equal(first.total,100);
  assert.equal(new Set([...first.posts,...next.posts].map(p=>p.id)).size,24);
  assert.deepEqual(first.tags,['A','Serie']);
  const found=await store.readArchive({offset:0,tag:'A',channel:'instagram',query:'KÖLN'});
  assert.deepEqual(found.posts.map(p=>p.id),['p10']);
  assert.equal(found.posts[0].mediaItems[0].id,upload.id);
  const exported=await includeArchivedPosts(ui,store);
  assert.equal(exported.posts.length,1000);
  assert.equal(exported.posts.filter(p=>p.status==='archived').length,100);
  assert.equal(ui.posts.length,900);
  const copied=await store.archiveAction(ui,{action:'copy',postId:'p10'});
  assert.equal(copied.state.posts.length,901);
  assert.equal(copied.state.posts.find(p=>p.id===copied.copyId).variantTexts.instagram,'Grüße aus Köln');
  assert.equal(store.usage.mediaCount,1);
  assert.equal(store.usage.posts,901);
  const active=await client.load();
  active.posts[0].title='Einzeln bearbeitet';
  await client.save(active);
  assert.equal((await store.load()).posts.length,901);
  assert.equal(store.archiveCount,100);
  assert.equal((await repo.load('alice')).posts.length,1001);
  assert.ok(maxBatch<40,'database batch stays bounded for a thousand posts');
});

test('delta writes leave unrelated groups untouched and archive reads are tied to the owner and revision',async t=>{
  const {store,client,env,repo,make}=setup(t);
  const input=drafts(3);
  input.posts[1].stage='archived';
  await repo.save('alice',input);
  await repo.save('bob',drafts(1));
  assert.equal((await make('bob').client.archive({revision:1})).total,0);
  const ui=await store.load(),other=await client.load();
  const old=await repo.loadPost('alice','p1');
  env.DB.sql.exec("CREATE TRIGGER keep_untouched BEFORE DELETE ON planner_posts WHEN OLD.id<>'p0' BEGIN SELECT RAISE(ABORT,'rewritten'); END;");
  assert.equal((await store.readArchive({offset:0,query:"%' OR 1 = 1"})).total,0);
  const page=await store.readArchive({offset:0});
  other.posts.find(p=>p.id==='p0').body='Änderung im zweiten Tab';
  await client.save(other);
  await assert.rejects(store.archiveAction(ui,{action:'copy',postId:page.posts[0].id}),{code:'REVISION_CONFLICT'});
  await assert.rejects(includeArchivedPosts(ui,store));
  await assert.rejects(client.archive({revision:1}),{code:'REVISION_CONFLICT'});
  assert.deepEqual((await repo.loadPost('alice','p1')).post,old.post);
  assert.equal((await repo.loadPost('alice','p0')).post.body,'Änderung im zweiten Tab');
  assert.equal((await repo.loadPost('bob','p0')).post.body,'Text 0');
});

test('active save cannot erase or replace an unseen archive row using a colliding ID',async t=>{
  const {client,env,repo}=setup(t),data=drafts(2);
  data.posts[1].stage='archived';
  await repo.save('alice',data);
  const active=await client.load();
  await assert.rejects(repo.save('alice',active),{code:'ARCHIVE_CHANGED'});
  active.posts[0].id='p1';
  await assert.rejects(client.save(active),{code:'ARCHIVE_CHANGED'});
  assert.equal((await repo.load('alice')).posts.length,2);
  assert.equal((await repo.loadPost('alice','p1')).post.stage,'archived');
  const mismatch=await handlePlannerRequest(request('/state',{method:'PUT',body:{...active,plannerView:'active'}}),env);
  assert.equal(mismatch.status,409);
  for(const [options,code] of [[{owner:null},401],[{headers:{Origin:'https://other.example'}},403],[{},400]]){
    const res=await handlePlannerRequest(request('/archive',{method:'POST',body:{revision:1,offset:-1},...options}),env);
    assert.equal(res.status,code);
  }
});

test('automation appends beyond the former limit and never modifies a stored copy',async t=>{
  const {repo,env,store}=setup(t);
  const data=drafts(101);
  env.DB.sql.exec(readFileSync(new URL('../../drizzle/0018_automation_requests.sql',import.meta.url),'utf8'));
  data.posts[0].stage='archived';
  await repo.save('alice',data);
  const old=(await repo.loadPost('alice','p0')).post;
  await createAutomationPost(env,{owner:'alice',idempotencyKey:'new-post',input:{text:'Frisch',mode:'draft',channels:[]}});
  assert.equal((await store.load()).posts.length,101);
  assert.equal(store.archiveCount,1);
  assert.deepEqual((await repo.loadPost('alice','p0')).post,old);
});
