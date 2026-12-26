import test from 'node:test';
import assert from 'node:assert/strict';
import {origin,settings as weekly,weeklyFixture,zone} from './weekly-fixture.mjs';
import {config,sample,sourceFor} from './release-example.mjs';
import {morningWindow} from '../../modules/workflows/morning-time.mjs';
import {encryptedRecord} from '../../modules/ai/openai-account.mjs';

const settings={time:'07:00',zone,days:[1,2,3,4,5,6,0],daily:{
  prompt:'Ideen für die Werkstatt',targets:['facebook'],time:'11:00',model:weekly.model
},weekly:false,sources:false,releases:false};
const wake=Date.parse('2026-12-27T04:55Z'),day=86400000;
async function setup(t,options={}){
  let now=wake-12*3600000;
  const app=await weeklyFixture({...options,clock:()=>now});
  t.after(app.close);
  Object.assign(app.env,{TAKT_LINKEDIN_SETUP_OWNER:'alice',TAKT_CLOUD_QUEUE_MINUTES:'60'});
  const request=async(body,status=200,who='alice',headers={},route='morning')=>{
    const res=await app.send(body,who,headers,route),data=await res.json();
    assert.equal(res.status,status,JSON.stringify(data?.error));
    return data;
  };
  const ai=(path,body)=>request(body,200,'alice',{},path);
  const edit=async(path,action,patch={})=>ai(path,{action,version:(await ai(path)).version,...patch});
  const enable=async(s=settings)=>{
    const {version,stamp}=await request();
    return request({action:'enable',version,stamp,settings:s,consent:true});
  };
  const tick=(headers={},body)=>app.fetch(new Request(origin+'/api/cloud/tick',{
    method:'POST',headers:{'X-Takt-Queue':'tick-v1',...headers},body
  }));
  const mcp=(who='alice',args={})=>app.fetch(new Request(origin+'/mcp',{method:'POST',
    headers:{'oai-authenticated-user-id':who,'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'run_due_queue',arguments:args}})
  }));
  return {...app,request,ai,edit,enable,tick,mcp,at:stamp=>{now=stamp}};
}

test('civil day deadlines cover midnight, weekdays, skipped hours and repeated hours without replay',()=>{
  const calc=(now,patch={},state={},minutes=60)=>morningWindow({settings:{...settings,...patch},enabledAt:0,...state},Date.parse(now),minutes);
  assert.equal(calc('2026-12-27T03:59Z').due,false);
  assert.equal(calc('2026-12-27T04:00Z').due,true);
  assert.equal(calc('2026-12-27T04:16Z',{},{},5).due,false);
  assert.equal(calc('2026-12-27T08:59Z').due,true);
  assert.equal(calc('2026-12-27T09:00Z').day,'2026-12-28');
  assert.equal(calc('2026-12-27T04:30Z',{days:[1,2,3,4,5]}).day,'2026-12-28');
  assert.equal(calc('2026-12-27T04:30Z',{days:[0]},{lastDay:'2026-12-27'}).day,'2027-01-03');
  assert.equal(calc('2026-12-27T07:00Z',{},{enabledAt:Date.parse('2026-12-27T06:30Z')}).day,'2026-12-28');
  const crossing=calc('2026-12-27T21:40Z',{time:'00:30'});
  assert.equal(crossing.day,'2026-12-28');assert.equal(crossing.due,true);
  assert.equal(calc('2026-12-27T00:10Z',{time:'23:55'}).day,'2026-12-26');
  const gap=calc('2027-03-28T00:20Z',{time:'02:30'});
  assert.equal(gap.readyAt,Date.parse('2027-03-28T01:30Z'));
  const fold=calc('2027-10-31T00:05Z',{time:'02:30'});
  assert.equal(fold.readyAt,Date.parse('2027-10-31T00:30Z'));
  assert.equal(calc('2027-10-31T01:20Z',{time:'02:30'},{lastDay:fold.day}).day,'2027-11-01');
  assert.equal(calc('2026-12-27T15:00Z',{zone:'America/Los_Angeles'}).day,'2026-12-27');
  assert.equal(calc('2026-12-27T19:00Z',{zone:'Pacific/Auckland'}).day,'2026-12-28');
});

test('owner-only explicit opt-in, exact settings, no inputs from a URL or foreign timer',async t=>{
  const {request,at,calls,enable,tick,mcp,env}=await setup(t);
  const {version,stamp,active,lastTick}=await request();
  assert.equal(active,false);assert.equal(lastTick,null);
  const body={action:'enable',version,stamp,settings,consent:true};
  assert.deepEqual(await request(undefined,200,'bob'),{available:false});
  await request(body,403,'bob');
  await request(body,403,'alice',{Origin:'https://foreign.example'});
  await request(body,403,'alice',{'X-Planner-Request':'0'});
  for(const patch of [{consent:false},{now:wake},{action:'run'},{owner:'bob'},{action:'__proto__'}])
    await request({...body,...patch},400);
  for(const patch of [{days:[]},{days:[1,1]},{days:[8]},{time:'24:00'},{zone:'+02:00'},{zone:'Bad/Zone'},
    {weekly:true},{sources:true},{releases:true},{daily:null},{publish:true},
    ...[{time:'noon'},{model:'unlisted'},{prompt:'  '},{targets:[]},{targets:['invalid']},{targets:['x','x']},{apiKey:'other'}]
      .map(row=>({daily:{...settings.daily,...row}}))])await request({...body,settings:{...settings,...patch}},400);
  await request({...body,stamp:'obsolete'},409);
  await enable();await request(body,409);
  at(wake);
  for(const header of ['Origin','Cookie','Sec-Fetch-Site','oai-authenticated-user-id'])
    assert.equal((await tick({[header]:'alice'})).status,403);
  assert.equal((await tick({},'{}')).status,403);
  await mcp('bob');await mcp('alice',{now:wake});
  assert.equal((await request()).lastTick,null);
  delete env.TAKT_CLOUD_QUEUE_MINUTES;
  assert.deepEqual(await request(),{available:false});
  await tick();assert.equal(calls.length,0);
});

test('service and hosted MCP can race without duplicate cost, public output or planner mutations',async t=>{
  const {env,at,calls,load,request,enable,tick,mcp,profile,edit}=await setup(t);
  const before=await load();
  const enabled=await enable();
  assert.equal(enabled.next.readyAt,Date.parse('2026-12-27T06:00Z'));
  assert.equal(calls.length,0);
  await tick();assert.equal((await request()).health,'ok');
  at(wake-3600000);assert.equal((await request()).health,'late');
  await tick();assert.equal(calls.length,0);
  at(wake);
  const results=await Promise.all([tick(),tick(),mcp(),mcp()]);
  for(const res of results)assert.doesNotMatch(await res.text(),/Atelier|Motiv|Werkstatt|morning/);
  const ready=await request();
  assert.equal(ready.history[0].results.daily,'ready');
  assert.equal(ready.pending.length,1);assert.equal(ready.pending[0].row.local,'2026-12-27T11:00');
  assert.equal(ready.pending[0].row.text,'Neues aus dem Atelier 1');
  assert.equal(calls.length,1);assert.equal(calls[0].model,weekly.model);
  assert.equal(JSON.stringify(ready).includes(profile.key),false);
  assert.doesNotMatch(JSON.stringify(env.DB.sql.prepare('SELECT * FROM ai_editorial_records').all()),/Werkstatt|Motiv|Atelier/);
  assert.deepEqual(await load(),before);
  await request({action:'resolve',version:ready.version,id:'not-found'},409);
  const stopped=await edit('morning','pause');
  assert.equal(stopped.active,false);assert.equal(stopped.pending.length,1);
  await edit('morning','resolve',{id:ready.pending[0].id});
  await enable();await tick();assert.equal(calls.length,1);
  at(wake+day);await mcp();
  assert.equal(calls.length,2);assert.equal((await request()).pending.length,1);
  assert.deepEqual(await load(),before);
});

test('pause during an in-flight call discards the result and preserves the reservation',async t=>{
  const entered=Promise.withResolvers(),release=Promise.withResolvers();
  const {enable,at,tick,calls,edit,request}=await setup(t,{before:async()=>{entered.resolve();await release.promise}});
  await enable();at(wake);
  const flight=tick();
  await entered.promise;
  assert.equal((await request()).running,'running');
  await tick();
  await edit('morning','pause');
  release.resolve();await flight;
  await enable();await tick();
  assert.equal((await request()).pending.length,0);assert.equal(calls.length,1);
});

test('no retries for ambiguous provider errors, no silent use of a replaced account',async t=>{
  const {at,request,env,profile,enable,tick,calls}=await setup(t,{before:()=>{throw Error('private upstream details')}});
  await enable();at(wake);await tick();await tick();
  const failed=await request();
  assert.equal(failed.history[0].results.daily,'failed');assert.equal(calls.length,1);
  assert.doesNotMatch(JSON.stringify(failed),/private upstream/);
  await (await encryptedRecord(env,'alice')).save(profile);
  assert.deepEqual((await request()).changed,['daily']);
  at(wake+day);await tick();assert.equal(calls.length,1);
  assert.equal((await request()).history[0].results.daily,'changed');
});

test('limit unanswered proposals, avoid occupied slots and preserve older reviews across days',async t=>{
  const {at,request,enable,tick,calls,edit}=await setup(t);
  await enable();
  for(let n=0;n<9;n++){at(wake+n*day);await tick()}
  const ready=await request();
  assert.equal(ready.history.length,7);
  assert.equal(ready.pending.length,ready.limit);
  assert.equal(calls.length,ready.limit);
  assert.equal(ready.history[0].results.daily,'waiting');
  assert.equal(ready.pending.at(-1).day,'2026-12-27');
  assert.match(calls[1].input,/Motiv 1/);
  await edit('morning','resolve',{id:ready.pending[0].id});
  at(wake+9*day);await tick();assert.equal(calls.length,ready.limit+1);
});

test('refresh-only works without OpenAI, refuses changed sources and never opts a new target in implicitly',async t=>{
  let reads=0;
  const app=await setup(t,{publicTransport:async()=>{reads++;return Response.json({tag_name:'v3',body:'Export',draft:false,prerelease:false})}});
  const {request,at,edit,env,calls,tick,ai,enable}=app;
  await (await encryptedRecord(env,'alice')).save(null);
  await edit('radar','save',{config:{...config,auto:true}});
  await enable({...settings,daily:null,sources:true});
  assert.equal((await ai('radar')).due,false);
  assert.equal(reads,0);
  at(wake);await tick();await tick();
  assert.equal(reads,1);
  assert.equal((await request()).history[0].results.sources,'checked');
  await edit('radar','save',{config:{...config,goal:'Anderes Ziel',auto:true}});
  assert.deepEqual((await request()).changed,['sources']);
  at(wake+day);await tick();
  assert.equal(calls.length,0);assert.equal(reads,1);
});

test('one morning prepares a fresh release, daily variants and the week, with opt-in and separate reviews',async t=>{
  let tag='v1',reads=0;
  const app=await setup(t,{publicTransport:async()=>{
    reads++;return Response.json({tag_name:tag,body:'Export aller Lektionen als Archiv',draft:false,prerelease:false})
  },resultFor:body=>{
    const data=JSON.parse(body.input);
    if(!data.count)return sample;
    if(data.count===1)return {posts:[{title:'Gestaltung',channelTexts:{facebook:'Welchen Ausdruck braucht ihr?',x:'Eine frische Idee aus dem Atelier.'}}]};
    return {posts:Array.from({length:data.count},(_,i)=>({title:'Kurse '+i,text:'Tipp für die Academy '+i}))};
  }});
  const {at,ai,edit,request,enable,tick,calls,load}=app;
  await sourceFor(app);
  const target=await edit('radar','save',{config:{...config,auto:true}});
  const arm={model:weekly.model,projects:[{url:target.config.sources[0].url,own:true}],consent:true};
  await edit('radar','arm',arm);
  await edit('weekly','enable',{settings:{...weekly,radar:target.edition}});
  tag='v2';
  await enable({...settings,sources:true,releases:true,weekly:true,daily:{...settings.daily,targets:['facebook','x']}});
  assert.equal((await ai('weekly')).due,false);
  assert.equal(calls.length,0);assert.equal(reads,1);
  at(wake);await tick();await tick();
  const ready=await request();
  assert.deepEqual(ready.history[0].results,{sources:'checked',daily:'ready',weekly:'ready',releases:'ready'});
  assert.equal(reads,2);assert.equal(calls.length,3);
  assert.equal(ready.pending[0].row.variantTexts.x,'Eine frische Idee aus dem Atelier.');
  assert.equal(ready.waiting.releases,1);
  assert.equal(ready.waiting.weekly,3);
  assert.equal((await ai('radar')).release.reviews[0].copy.linkedin,sample.linkedin);
  assert.equal((await ai('weekly')).rows.length,3);
  assert.deepEqual((await load()).posts,[]);
  await edit('radar','arm',arm);
  await edit('weekly','dismiss');await edit('weekly','enable',{settings:{...weekly,radar:target.edition}});
  assert.deepEqual((await request()).changed,['weekly','releases']);
  at(wake+day);tag='v3';await tick();
  assert.equal(calls.length,4);
  const {results}= (await request()).history[0];
  assert.equal(results.weekly,'changed');assert.equal(results.releases,'changed');
});

test('a late source request cannot start a paid task after pause',async t=>{
  const entered=Promise.withResolvers(),release=Promise.withResolvers();
  const {at,edit,enable,tick,calls,request}=await setup(t,{publicTransport:async()=>{
    entered.resolve();await release.promise;
    return Response.json({tag_name:'v1',body:'Kurs',draft:false,prerelease:false});
  }});
  await edit('radar','save',{config});
  await edit('weekly','enable',{settings:weekly});
  await enable({...settings,sources:true,weekly:true});
  at(wake);
  const flight=tick();
  await entered.promise;await edit('morning','pause');
  release.resolve();await flight;
  assert.equal(calls.length,0);assert.equal((await request()).active,false);
});

test('unattended storage check verifies a persisted write without waking publishing, AI, feeds or faking timer health',async t=>{
  const {request,at,calls,enable,fetch,env}=await setup(t);
  const check=(headers={},body)=>fetch(new Request(origin+'/api/cloud/morning-check',{
    method:'POST',headers:{'X-Takt-Morning':'check-v1',...headers},body
  }));
  await enable();at(wake);
  const before=await request();
  for(const key of ['Cookie','Sec-Fetch-Site','Origin','oai-authenticated-user-id','X-Takt-Queue','X-Takt-Morning'])
    assert.equal((await check({[key]:'invalid'})).status,403);
  assert.equal((await check({},'{}')).status,403);
  const result=await check();
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{checkedAt:new Date(wake).toISOString(),interval:60,storage:'ok'});
  assert.deepEqual(await request(),before);assert.equal(calls.length,0);
  assert.equal(env.DB.sql.prepare('SELECT COUNT(*) n FROM ai_editorial_records').get().n,2);
  assert.equal(env.DB.sql.prepare('SELECT COUNT(*) n FROM meta_schedule_heartbeats').get().n,0);
});

test('opening a first planner in the same zone retains consent, skips an existing draft and never exports its text',async t=>{
  const {request,at,calls,enable,tick,repo,load}=await setup(t);
  await enable();
  const channels=[{id:'facebook',platform:'facebook',name:'Facebook',postingSchedule:null}];
  await repo.save('alice',{revision:0,schemaVersion:3,settings:{timezone:zone},channels,
    posts:[{id:'prior',stage:'draft',title:'Kundennotiz',body:'Geheimes Projekt',tags:['Vorschlag 2026-12-27 11:00'],
      timezone:zone,scheduleBinding:null,variants:[{id:'fb',channelId:'facebook',body:'Geheimes Projekt',inheritsBody:true}]}]});
  assert.deepEqual((await request()).changed,[]);
  at(wake);await tick();
  const result=await request();
  assert.equal(result.pending[0].row.local,'2026-12-28T11:00');
  assert.doesNotMatch(calls[0].input,/Kundennotiz|Geheimes Projekt/);
  const plan=await load();
  await repo.save('alice',{...plan,settings:{timezone:'America/New_York'}});
  assert.deepEqual((await request()).changed,['daily']);
  at(wake+day);await tick();
  assert.equal(calls.length,1);
});

test('simultaneous jobs avoid overlapping tentative slots and channel pauses stop charges',async t=>{
  const {request,at,calls,ai,edit,enable,tick,repo}=await setup(t);
  await edit('weekly','enable',{settings:{...weekly,days:[1],time:'06:00'}});
  await enable({...settings,weekly:true,daily:{...settings.daily,time:'06:00'}});
  at(wake);await tick();
  assert.equal((await ai('weekly')).rows[0].local,'2026-12-28T06:00');
  assert.equal((await request()).pending[0].row.local,'2026-12-29T06:00');
  assert.equal(calls.length,2);
  await repo.save('alice',{revision:0,schemaVersion:3,settings:{timezone:zone},posts:[],
    channels:[{id:'facebook',platform:'facebook',name:'Facebook',enabled:false,postingSchedule:null}]});
  at(wake+day);await tick();
  const state=await request();
  assert.equal(state.history[0].results.daily,'full');assert.equal(calls.length,2);
});

test('daily proposals use the selected brand, rotate focus, and keep evidence on the server side',async t=>{
  let article='Siebdruck mit wasserbasierten Farben';
  const {at,request,edit,enable,tick,calls}=await setup(t,{publicTransport:async()=>
    new Response(article,{headers:{'Content-Type':'text/plain'}})});
  const brand=await edit('knowledge/brands','create',{name:'Atelier'});
  const headers={'X-Takt-Brand':brand.brandId};
  const notes=await request(undefined,200,'alice',headers,'knowledge');
  await request({version:notes.version,notes:{...notes.notes,company:'Buntes Papier'}},200,'alice',headers,'knowledge');
  await edit('radar','save',{config:{...config,brandId:brand.brandId,topics:'Siebdruck, Farbe, Workshop',
    sources:[{kind:'own',url:'https://atelier.de/'}]}});
  await enable({...settings,sources:true});
  at(wake);await tick();
  const one=await request();
  assert.equal(one.pending[0].row.evidence.url,'https://atelier.de/');
  assert.match(calls[0].input,/Buntes Papier/);assert.match(calls[0].input,/wasserbasierten/);
  at(wake+day);await tick();
  const two=await request();
  assert.equal(two.pending[0].row.evidence.url,undefined);
  assert.notEqual(two.pending[0].row.evidence.focus,one.pending[0].row.evidence.focus);
  article='Neue Termine für den nächsten Workshop';
  at(wake+2*day);await tick();
  assert.match(calls[2].input,/Neue Termine/);
  assert.equal((await request()).pending.length,3);
});

test('deployed worker bundle reads its encrypted unattended check and prepares through a native scheduled event',async t=>{
  const {at,env,enable,request,load}=await setup(t);
  await enable();at(wake);
  t.mock.method(Date,'now',()=>wake);
  const generate=t.mock.method(globalThis,'fetch',async req=>{
    assert.equal(new URL(req.url).origin,'https://api.openai.com');
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',
      text:JSON.stringify({posts:[{title:'Morgen im Atelier',text:'Heute beginnt der Kurs.'}]})}]}]});
  });
  const {default:worker}=await import('../../dist/server/index.js?test='+encodeURIComponent(t.name));
  const result=await worker.fetch(new Request(origin+'/api/cloud/morning-check',{
    method:'POST',headers:{'X-Takt-Morning':'check-v1'}
  }),env);
  assert.equal(result.status,200);
  assert.equal((await result.json()).checkedAt,new Date(wake).toISOString());
  assert.equal(generate.mock.callCount(),0);assert.equal((await request()).lastTick,null);
  await worker.scheduled({},env);await worker.scheduled({},env);
  assert.equal(generate.mock.callCount(),1);
  const ready=await request();
  assert.equal(ready.lastTick,wake);assert.equal(ready.pending[0].row.text,'Heute beginnt der Kurs.');
  assert.deepEqual((await load()).posts,[]);
});
