import test from 'node:test';
import assert from 'node:assert/strict';
import {weeklyFixture} from './weekly-fixture.mjs';
import {sourceFor,sample,config} from './release-example.mjs';
import {accountVault} from '../../modules/ai/openai-account.mjs';

const day=86400000;
async function setup(t,extra={}){
  let now=Date.parse('2026-12-19T13:00Z'),tag='v2',body='Ein neuer Export';
  const app=await weeklyFixture({clock:()=>now,publicTransport:async()=>Response.json({tag_name:tag,body,draft:false,prerelease:false}),
    resultFor:()=>sample,...extra});
  t.after(app.close);
  const post=async(input,code=200,who='alice',headers={})=>{
    const response=await app.send(input,who,headers,'radar');
    const data=await response.json();
    assert.equal(response.status,code,JSON.stringify(data.error));return data;
  };
  const act=async(state,action,patch={},code)=>post({action,version:state.version,...patch},code);
  const get=()=>post();
  const original=await sourceFor(app);
  const state=await act(original,'save',{config:{...config,auto:true}});
  const preferences={model:'gpt-5.4-mini',projects:[{url:state.config.sources[0].url,own:true}],consent:true};
  const arm=async(s=state)=>act(s,'arm',preferences);
  const advance=async (current,id='v3',notes='Neue Freigabe für Trainer',elapsed=day)=>{
    now+=elapsed;tag=id;body=notes;return act(current,'refresh');
  };
  return {...app,post,get,act,state,preferences,arm,advance};
}

test('release consent is separate, authenticated and limited to explicitly checked GitHub projects',async t=>{
  const {post,act,state,preferences,arm,advance,calls,load,env}=await setup(t);
  const request={...preferences,version:state.version,action:'arm'};
  await post(request,403,'alice',{Origin:'https://other.example'});
  await post(request,403,'alice',{'X-Planner-Request':''});
  for(const patch of [{projects:[]},{consent:false},{model:'unlisted'},{publish:true},
    {projects:[{url:'https://github.com/acme/other/releases/latest',own:true}]},
    {projects:[...preferences.projects,...preferences.projects]}])await post({...request,...patch},400);
  const armed=await arm();
  assert.equal(armed.release.due,false);
  assert.equal(armed.release.reviews.length,0);
  await act(armed,'prepare',{},409);
  const same=await advance(armed,'v2','Korrigierte Notizen');
  assert.equal(same.release.due,false);
  const current=await advance(same);
  assert.equal(current.release.due,true);
  assert.equal(calls.length,0);
  assert.equal((await post(undefined,200,'bob')).release,undefined);
  await post({action:'prepare',version:current.version},409,'bob');
  const ready=await act(current,'prepare');
  assert.equal(ready.release.reviews[0].copy.thread.length,3);
  assert.equal(ready.release.reviews[0].copy.short.scenes.length,5);
  assert.equal(ready.release.reviews[0].story.tagUrl,'https://github.com/acme/academy/releases/tag/v3');
  assert.equal(calls.length,1);
  assert.match(calls[0].input,/Eigenes Release/);
  assert.match(calls[0].input,/Neue Freigabe/);
  assert.equal(calls[0].model,preferences.model);
  assert.doesNotMatch(JSON.stringify(ready),/sk-test|accountVersion/);
  assert.doesNotMatch(JSON.stringify(env.DB.sql.prepare('SELECT * FROM ai_editorial_records').all()),/Ein neuer|academy|Kursarchiv/);
  assert.equal((await load()).posts.length,0);
});

test('one charge per rolling day, separate dismissal and later manual release review',async t=>{
  const {act,arm,advance,calls}=await setup(t);
  const a=await act(await advance(await arm()),'prepare');
  const b=await advance(a,'v4','Neue Lektionen',60000);
  assert.equal(b.release.due,false);
  await act(b,'prepare',{},409);
  const c=await advance(b,'v4','Neue Lektionen',day-60000);
  const d=await act(c,'prepare');
  assert.deepEqual(d.release.reviews.map(r=>r.story.title),['acme/academy · v4','acme/academy · v3']);
  const e=await act(d,'stop');
  assert.equal(e.release.settings,null);
  assert.equal(e.release.reviews.length,2);
  const f=await act(e,'resolve',{id:e.release.reviews[0].story.id});
  assert.equal(f.release.reviews.length,1);
  const g=await act(f,'resolve',{id:f.release.reviews[0].story.id});
  assert.equal(g.release,undefined);
  assert.equal(calls.length,2);
});

test('a late response cannot restore a stopped or removed source, and a second tab cannot spend twice',async t=>{
  const arrived=Promise.withResolvers(),hold=Promise.withResolvers();
  const {act,get,arm,advance,calls}=await setup(t,{before:async()=>{arrived.resolve();await hold.promise}});
  const due=await advance(await arm());
  const pending=act(due,'prepare',{},409);
  await arrived.promise;
  try{
    await act(due,'prepare',{},409);
    const busy=await get();
    assert.equal(busy.release.waiting,true);
    await act(busy,'prepare',{},409);
    await act(busy,'stop');
  }finally{hold.resolve()}
  await pending;
  assert.equal((await get()).release,undefined);
  assert.equal(calls.length,1);
});

test('goals and account changes fence preparation before spending, on errors no automatic retries',async t=>{
  const {env,act,get,arm,advance,calls}=await setup(t,{resultFor:()=>({wrong:true})});
  const first=await act(await advance(await arm()),'prepare');
  assert.equal(first.release.failed,true);
  assert.equal(first.release.reviews.length,0);
  const changed=await advance(first,'v3');
  assert.equal(changed.release.due,false);
  const next=await advance(changed,'v4');
  const vault=await accountVault(env,'alice');
  await vault.write({action:'remove'});
  const locked=await act(next,'prepare');
  assert.equal(locked.release.paused,true);
  assert.equal((await get()).release.due,false);
  const revised=await act(locked,'save',{config:{...config,auto:true,goal:'Anderes Ziel'}});
  assert.equal(revised.release.settings,null);
  assert.equal(revised.release.due,false);
  assert.equal(calls.length,1);
});

test('release reviews survive ordinary goal edits and are removed with the corresponding source',async t=>{
  const {act,arm,advance,calls}=await setup(t);
  const a=await act(await advance(await arm()),'prepare');
  const same=await act(a,'save',{config:{...config,auto:true}});
  assert.equal(same.release.settings.model,'gpt-5.4-mini');
  const other=await act(same,'save',{config:{...config,goal:'Anderes Ziel',auto:true}});
  assert.equal(other.release.settings,null);
  assert.equal(other.release.reviews.length,1);
  const cleared=await act(other,'save',{config:{...config,sources:[]}});
  assert.equal(cleared.release?.reviews?.length??0,0);
  assert.doesNotMatch(JSON.stringify(cleared),/Kursarchiv|github\.com/);
  assert.equal(calls.length,1);
});

test('changing the OpenAI account mid-request fences the result and leaves no proposal',async t=>{
  const arrived=Promise.withResolvers(),hold=Promise.withResolvers();
  const {act,env,arm,advance}=await setup(t,{before:async()=>{arrived.resolve();await hold.promise}});
  const due=await advance(await arm());
  const pending=act(due,'prepare');
  await arrived.promise;
  try{await (await accountVault(env,'alice')).write({action:'remove'})}
  finally{hold.resolve()}
  const state=await pending;
  assert.equal(state.release.paused,true);
  assert.equal(state.release.reviews.length,0);
  assert.equal(state.release.due,false);
});
