import test from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS} from '../../modules/data/planner-targets.mjs';
import {normalizeAIInput,parseAIResult} from '../../modules/ai/contracts.mjs';
import {settings,weeklyFixture} from './weekly-fixture.mjs';

const channels=['facebook','linkedin','x'];
const input={kind:'plan',channels,count:1,prompt:'Projekt mit Lernenden',channelVersions:true};
const sample={title:'Projekt',channelTexts:{facebook:'Heute startet unser Kurs!',linkedin:'3 Tipps für das Projekt',x:'Womit beginnst du?'}};

test('independent versions are opt-in only on multi-channel plans with known non-duplicate targets',()=>{
  const read=extras=>normalizeAIInput({...input,...extras});
  assert.equal(read({}).channelVersions,true);
  for(const extras of [{channels:[]},{channels:['x']},{kind:'adapt',channels:['x']},{kind:'caption'},
    {channels:['linkedin','linkedin']},{channels:['instagram','other']},{channelVersions:'yes'},{channelVersions:false},{send:true}])
    assert.equal(read(extras),null);
  const old=normalizeAIInput({kind:'plan',channels,prompt:'Redaktion',count:1});
  assert.equal(parseAIResult(JSON.stringify({posts:[sample]}),old),null);
});

test('one title, one complete caption per exact channel and no changes to publication state',()=>{
  const read=(caption={},extras={})=>parseAIResult(JSON.stringify({posts:[{...sample,channelTexts:{...sample.channelTexts,...caption},...extras}]}),input);
  assert.deepEqual(read(),{posts:[{title:sample.title,text:sample.channelTexts.facebook,variantTexts:{linkedin:sample.channelTexts.linkedin,x:sample.channelTexts.x}}]});
  for(const caption of [{x:' '},{x:undefined},{x:'💙'.repeat(281)},{linkedin:'womit  beginnst du?'},{facebook:42},{tiktok:'Noch etwas'}])
    assert.equal(read(caption),null);
  for(const extra of [{scheduledAt:'2026-03-03'}, {post:true},{text:'Alternative'},{channelTexts:null},{title:''}])
    assert.equal(read({},extra),null);
  assert.ok(read({x:'💙'.repeat(280)}));
  const duplicate={...sample,title:'Anderer Titel',channelTexts:{...sample.channelTexts,facebook:'Ein anderer Text'}};
  assert.equal(parseAIResult(JSON.stringify({posts:[sample,duplicate]}),{...input,count:2}),null);
});

test('website weekly consent covers one billed call and an encrypted, independently editable review for all eleven networks',async t=>{
  const targets=CHANNELS.map(c=>c.id);
  const resultFor=body=>({posts:Array.from({length:JSON.parse(body.input).count},(_,i)=>({title:'Kurs '+i,
    channelTexts:Object.fromEntries(targets.map(id=>[id,'Vertraulicher Beitrag für '+id+' / '+i]))}))});
  const app=await weeklyFixture({resultFor});t.after(app.close);
  const read=async(body,status=200)=>{
    const res=await app.send(body);assert.equal(res.status,status);return res.json();
  };
  const initial=await read();
  const enable={action:'enable',version:initial.version,settings:{...settings,targets,days:[1,2,3,4,5],channelVersions:true}};
  await read({...enable,settings:{...settings,channelVersions:true}},400);
  const on=await read(enable);
  assert.equal(app.calls.length,0);
  const approved={action:'prepare',version:on.version};
  const ready=await read(approved);
  assert.equal(ready.rows.length,5);
  assert.equal(ready.settings.channelVersions,true);
  assert.equal(ready.rows[1].variantTexts.facebook,'Vertraulicher Beitrag für facebook / 1');
  assert.equal(Object.keys(ready.rows[2].variantTexts).length,10);
  assert.equal((await read()).rows[4].text,'Vertraulicher Beitrag für instagram / 4');
  assert.equal((await app.load()).posts.length,0);
  assert.doesNotMatch(JSON.stringify(app.env.DB.sql.prepare('SELECT * FROM ai_weekly_plans').all()),/Vertraulicher Beitrag/);
  await read(approved,409);
  assert.equal(app.calls.length,1);
  const [request]=app.calls;
  assert.equal(request.store,false);
  assert.equal(request.max_output_tokens,6000);
  assert.equal(request.text.format.strict,true);
  const post=request.text.format.schema.properties.posts.items;
  assert.deepEqual(post.required,['title','channelTexts']);
  assert.deepEqual(post.properties.channelTexts.required,targets);
  assert.equal(post.properties.channelTexts.additionalProperties,false);
  for(const id of targets)assert.ok(request.instructions.includes(id+' ('));
  const partial=await read({action:'resolve',version:ready.version,indices:[0,1]});
  assert.deepEqual(partial.rows,ready.rows.slice(2));
});

test('a provider returning one shared text cannot silently replace distinct approved versions or trigger an automatic retry',async t=>{
  const app=await weeklyFixture();t.after(app.close);
  const read=async body=>(await app.send(body)).json();
  const {version}=await read({action:'enable',version:(await read()).version,settings:{...settings,targets:channels,channelVersions:true}});
  const state=await read({action:'prepare',version});
  assert.equal(state.status,'failed');
  assert.equal(state.due,false);
  assert.deepEqual((await read()).rows,[]);
  assert.equal(app.calls.length,1);
});
