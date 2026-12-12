import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {requireMastodonSource,matchMastodonSources} from '../../modules/mastodon/planner-source.mjs';
import {confirmManualPublication} from '../../modules/data/manual-publication.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {createTaktStore} from '../../modules/data/takt-adapter.mjs';
import {createDemoState,normalizeState} from '../../public/model.js';
import {savedMastodonText} from '../../public/mastodon-handoff.js';
import {D1TestAdapter} from '../data/support.mjs';

const owner='alice',channelId='mastodon',timezone='UTC';
const createdAt='2026-07-07T10:00:00.000Z',scheduledAt='2027-07-08T11:00:00.000Z';
const text='  Neu in Köln 🪴\nAm Samstag!  ';
const ref=(postId='post',revision=1)=>({postId,channelId,revision});
const post=(id='post',body=text)=>({id,createdAt,body:'Gemeinsamer Text',stage:'draft',scheduleBinding:null,timezone,
  variants:[{id:'v-'+id,channelId,inheritsBody:false,body,status:'draft',mediaIds:[]}]});
const state=posts=>({schemaVersion:3,revision:0,settings:{timezone},
  channels:[{id:channelId,name:'Mastodon',platform:channelId,postingSchedule:null},{id:'facebook',name:'Facebook',platform:'facebook',postingSchedule:null}],
  posts});

function fixture(t) {
  const db=new D1TestAdapter();
  t.after(()=>db.sql.close());
  db.sql.exec(readFileSync(new URL('../../drizzle/0015_manual_publications.sql',import.meta.url),'utf8'));
  const repo=new PlannerRepository(db,{hasBucket:true});
  const bind=(source=ref(),value=text)=>requireMastodonSource(db,owner,source,value);
  const match=sources=>matchMastodonSources(db,owner,sources);
  return {db,repo,bind,match};
}

test('the saved Mastodon variant must match exactly, with no text or other account data in its reference',async t=>{
  const {db,repo,bind,match}=fixture(t);
  const inherited=post('base');
  inherited.variants[0].inheritsBody=true;
  const empty=post('empty','');
  await repo.save(owner,state([post(),inherited,empty,post('max','🪴'.repeat(500)),post('long','🪴'.repeat(501))]));
  const source=await bind();
  assert.match(source.sourceHash,/^[a-f0-9]{64}$/);
  assert.deepEqual(source,{...ref(),sourceHash:source.sourceHash});
  const base=await bind(ref('base'),inherited.body);
  const max=await bind(ref('max'),'🪴'.repeat(500));
  assert.deepEqual(await match([max,source,base]),[true,true,true]);
  for (const [reference,body] of [[ref(),text.trim()],[ref(),post().body],[ref('base'),text],
    [ref('empty'),empty.body],[ref('empty'),''],[ref('long'),'🪴'.repeat(501)],[ref('missing'),text],
    [ref('post',0),text],[ref('post',2),text]]) await assert.rejects(bind(reference,body));
  await assert.rejects(requireMastodonSource(db,'bob',ref(),text));
  await repo.save('bob',state([post()]));
  const other=await requireMastodonSource(db,'bob',ref(),text);
  assert.notEqual(source.sourceHash,other.sourceHash);
  assert.deepEqual(await match([other,source]),[false,true]);
});

test('rejects noncanonical client references before reading storage and snapshots them before awaiting',async t=>{
  const {repo,bind,match}=fixture(t);
  await repo.save(owner,state([post()]));
  let touched=false;
  const getter={...ref(),get postId(){touched=true;return 'post';}};
  for (const source of [null,[],{},getter,Object.create(ref()),{...ref(),extra:true},{...ref(),[Symbol()]:true},
    {...ref(),channelId:'facebook'},ref('bad/id'),ref('a'.repeat(101)),ref('post','1'),ref('post',1.5),
    ref('post',-1),ref('post',Number.MAX_SAFE_INTEGER+1),{...ref(),sourceHash:'a'.repeat(64)}]){
    await assert.rejects(bind(source),/MASTODON_SOURCE_INVALID/);
  }
  assert.equal(touched,false);
  const client=ref(),pending=bind(client);
  client.postId='changed';
  const stored=await pending;
  assert.equal(stored.postId,'post');
  const results=match([stored,{...stored,revision:2},{...stored,sourceHash:'a'.repeat(64)},null,ref(),{...stored,text}]);
  stored.sourceHash='invalid';
  assert.deepEqual(await results,[true,false,false,false,false,false]);
  assert.deepEqual(await match([]),[]);
  await assert.rejects(match(Array(101).fill(stored)));
});

test('a planner save keeps the Mastodon receipt across metadata, time and other-channel media edits',async t=>{
  const {repo,bind,match}=fixture(t);
  await repo.addMedia(owner,{id:'photo',key:'alice/photo',mimeType:'image/png',size:1024,filename:'Bild.png',altText:'Baum'});
  const draft=post();
  draft.variants.unshift({id:'photo-post',channelId:'facebook',body:'Foto',inheritsBody:false,status:'draft',mediaIds:['photo']});
  await repo.save(owner,state([draft]));
  const source=await bind();
  const client={load:()=>repo.load(owner),save:value=>repo.save(owner,value)};
  const store=createTaktStore({client,timezone,channels:createDemoState().channels});
  const ui=normalizeState(await store.load());
  assert.equal(savedMastodonText(ui,{id:draft.id,revision:1}),text);
  ui.posts[0].title='Geänderter Titel';
  ui.posts[0].text='Geänderter Basistext';
  ui.posts[0].variantTexts.facebook='Neuer Bildtext';
  await store.save(ui);
  await assert.rejects(bind(),/MASTODON_SOURCE_CHANGED/);
  const saved=await repo.load(owner);
  assert.equal(saved.posts[0].variants.find(v=>v.channelId===channelId).id,'v-post');
  assert.equal((await bind(ref('post',saved.revision))).sourceHash,source.sourceHash);
  const edited=saved.posts[0];
  Object.assign(edited,{stage:'planned',scheduledAt});
  for (const variant of edited.variants) Object.assign(variant,{status:'planned',scheduledAt,mediaIds:[]});
  const planned=await repo.save(owner,saved);
  assert.equal((await bind(ref('post',planned.revision))).sourceHash,source.sourceHash);
  assert.deepEqual(await match([source]),[true]);
  planned.posts[0].variants.find(v=>v.channelId===channelId).body='Andere Fassung';
  await repo.save(owner,planned);
  assert.deepEqual(await match([source]),[false]);
});

test('inactive, archived, missing, non-text and previously confirmed variants cannot be rebound',async t=>{
  const {db,repo,bind,match}=fixture(t);
  await repo.save(owner,state([post()]));
  const source=await bind();
  for (const sql of [
    "UPDATE planner_posts SET stage='archived'","UPDATE planner_posts SET stage='idea'",
    "UPDATE planner_posts SET cover='studio'","UPDATE planner_channels SET enabled=0",
    "UPDATE planner_channels SET platform='other'","UPDATE planner_variants SET format='story'",
    "UPDATE planner_variants SET status='failed'","UPDATE planner_variants SET media_ids_json='[\"asset\"]'",
    "UPDATE planner_variants SET media_ids_json='null'","DELETE FROM planner_variants","DELETE FROM planner_posts"
  ]){
    db.sql.exec('SAVEPOINT mutation');
    db.sql.exec(sql);
    await assert.rejects(bind(),/MASTODON_SOURCE_CHANGED/,sql);
    assert.deepEqual(await match([source]),[false],sql);
    db.sql.exec('ROLLBACK TO mutation; RELEASE mutation');
  }
  await confirmManualPublication(db,owner,{postId:'post',channelId,expectedPlannerRevision:1,url:null},Date.now);
  await assert.rejects(bind(),/MASTODON_SOURCE_CHANGED/);
  assert.deepEqual(await match([source]),[false]);
});

test('recreating the variant or post cannot transfer the receipt to another item with identical text',async t=>{
  const {db,repo,bind,match}=fixture(t);
  await repo.save(owner,state([post()]));
  const original=await bind();
  db.sql.exec("UPDATE planner_variants SET id='replacement'");
  const newVariant=await bind();
  assert.deepEqual(await match([original,newVariant,original]),[false,true,false]);
  db.sql.exec("UPDATE planner_posts SET created_at='2026-07-07T10:15:00.000Z'");
  const newPost=await bind();
  assert.deepEqual(await match([newPost,original,newVariant]),[true,false,false]);
});

test('a full page of receipts is matched in order with one scoped read, including repeated IDs',async t=>{
  const {db,repo,bind,match}=fixture(t);
  const posts=Array.from({length:100},(_,i)=>post('item-'+i));
  await repo.save(owner,state(posts));
  const sources=await Promise.all(posts.map(p=>bind(ref(p.id))));
  db.sql.exec("UPDATE planner_variants SET body='Neu' WHERE post_id='item-54'");
  const read=t.mock.method(db,'prepare');
  const expected=sources.map(s=>s.postId!=='item-54');
  assert.deepEqual(await match(sources.reverse()),expected.reverse());
  assert.equal(read.mock.callCount(),1);
  assert.deepEqual(await match([sources[45],sources[0],sources[45]]),[false,true,false]);
  assert.equal(read.mock.callCount(),2);
});
