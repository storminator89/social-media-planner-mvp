import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,weeklyFixture,zone} from './weekly-fixture.mjs';
import {nextMonday,weekDates,freePlanSlots} from '../../modules/workflows/ai-week.mjs';
import {encryptedRecord} from '../../modules/ai/openai-account.mjs';

const now=Date.parse('2026-12-13T21:40:00Z');
async function setup(t,before){
  let time=now;
  const fixture=await weeklyFixture({before,clock:()=>time});
  t.after(fixture.close);
  const read=async(...args)=>{
    const response=await fixture.send(...args);
    const value=await response.json();
    assert.equal(response.status,200,JSON.stringify(value.error));
    return value;
  };
  const enable=async (s=settings)=>read({version:(await read()).version,action:'enable',settings:s});
  const run=version=>read({action:'prepare',version});
  return {...fixture,read,enable,run,advance:()=>{time+=7*86400000}};
}

test('date selection respects the user zone, DST, proposed drafts, channel overlap and minimum gaps',()=>{
  assert.equal(nextMonday(now,zone),'2026-12-14');
  assert.equal(nextMonday(now+7200000,zone),'2026-12-21');
  assert.equal(nextMonday(Date.parse('2026-12-31T10:00Z'),zone),'2027-01-04');
  const dates=weekDates('2026-12-14',[1,3,5,0],'10:00');
  const plan={posts:[
    {status:'scheduled',scheduledAt:'2026-12-14T09:45',channels:['facebook'],timeZone:zone},
    {status:'draft',tags:['Vorschlag 2026-12-16 10:00'],channels:['facebook'],timeZone:zone},
    {stage:'planned',scheduledAt:'2026-12-18T09:00:00Z',variants:[{channelId:'facebook'}]},
    {status:'scheduled',scheduledAt:'2026-12-20T10:00',channels:['x'],timeZone:zone}
  ],dates,zone,targets:['facebook'],channels:[{id:'facebook',postingSchedule:{minimumGapMinutes:30}}],now};
  assert.deepEqual(freePlanSlots(plan).map(s=>s.reason),['Mindestabstand','Belegt','Belegt',null]);
  assert.deepEqual(freePlanSlots({...plan,dates:['2027-03-28T02:30','2027-10-31T02:30']}).map(s=>s.reason),['Zeitumstellung','Zeitumstellung']);
  plan.channels[0].postingSchedule.paused=true;
  assert.ok(freePlanSlots(plan).every(s=>s.reason==='Kanal pausiert'));
});

test('one paid claim across concurrent tabs, owner-bound encrypted review and no calendar writes',async t=>{
  const {env,load,read,send,enable,run,calls,advance}=await setup(t);
  const off=await read();
  assert.equal(off.due,false);
  assert.equal((await send({action:'prepare',version:off.version})).status,409);
  for(const invalid of [{days:[1,1]},{days:[1,2,3,4,5,6]},{model:'invented'},{targets:['other']},{prompt:''},{time:'23:61'},{publish:true}])
    assert.equal((await send({action:'enable',version:off.version,settings:{...settings,...invalid}})).status,400);
  const permission={action:'enable',version:off.version,settings};
  assert.equal((await send(permission,'alice',{Origin:'https://other.example'})).status,403);
  assert.equal((await send(permission,'bob')).status,409);
  const state=await enable();
  assert.equal(state.due,true);
  assert.equal(calls.length,0);
  const prepare={action:'prepare',version:state.version};
  const responses=await Promise.all([send(prepare),send(prepare)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].model,settings.model);
  assert.equal(calls[0].store,false);
  const ready=await read();
  assert.equal(ready.status,'ready');
  assert.deepEqual(ready.rows.map(r=>r.local),['2026-12-14T10:00','2026-12-16T10:00','2026-12-18T10:00']);
  assert.equal((await read(undefined,'bob')).settings,null);
  assert.doesNotMatch(JSON.stringify(env.DB.sql.prepare('SELECT * FROM ai_weekly_plans').all()),/Druckwerkstatt|Atelier/);
  assert.doesNotMatch(JSON.stringify(ready),/sk-test/);
  assert.equal((await load()).posts.length,0);
  advance();
  assert.equal((await read()).due,false,'unreviewed suggestions stay put');
  const empty=await read({action:'dismiss',version:ready.version});
  assert.equal(empty.due,true);
  const fresh=await run(empty.version);
  assert.equal(fresh.week,'2026-12-21');
  assert.equal(calls.length,2);
  assert.deepEqual(JSON.parse(JSON.parse(calls[1].input).source).previousTopics,ready.rows.map(r=>r.title));
  await read({action:'stop',version:fresh.version});
  assert.equal((await enable()).due,false,'re-enable cannot charge twice');
  assert.equal(calls.length,2);
});

test('skip blocked slots before generating, only include opted-in brand context',async t=>{
  const {repo,read,run,enable,calls,advance}=await setup(t);
  const version=(await read(undefined,'alice',{},'knowledge/brands')).version;
  const brand=await read({action:'create',version,name:'Werkstatt'},'alice',{},'knowledge/brands');
  const headers={'X-Takt-Brand':brand.brandId};
  const notes=await read(undefined,'alice',headers,'knowledge');
  await read({version:notes.version,notes:{...notes.notes,company:'Buntes Papier'}},'alice',headers,'knowledge');
  await repo.save('alice',{revision:0,schemaVersion:3,settings:{timezone:zone},
    channels:[{id:'facebook',platform:'facebook',name:'Facebook',postingSchedule:null}],
    posts:[{id:'old',stage:'draft',title:'Privater Text',body:'Geheimes Projekt',tags:['Vorschlag 2026-12-14 10:00'],
      timezone:zone,scheduleBinding:null,variants:[{id:'own',channelId:'facebook',body:'Geheimes Projekt',inheritsBody:true}]}]});
  const state=await enable({...settings,days:[1]});
  assert.equal((await run(state.version)).status,'full');
  assert.equal(calls.length,0);
  advance();
  const configured=await enable({...settings,brandId:brand.brandId});
  assert.equal((await run(configured.version)).rows.length,3);
  assert.match(calls[0].input,/Buntes Papier/);
  assert.doesNotMatch(calls[0].input,/Geheimes Projekt|Privater Text/);
});

test('stop invalidates in-flight results and revoked accounts cannot incur a charge',async t=>{
  const started=Promise.withResolvers(),finish=Promise.withResolvers();
  const {env,read,enable,send,calls,advance}=await setup(t,async()=>{started.resolve();await finish.promise});
  const enabled=await enable();
  const request=send({action:'prepare',version:enabled.version});
  await started.promise;
  const busy=await read();
  assert.equal(busy.status,'preparing');
  await read({action:'stop',version:busy.version});
  finish.resolve();
  assert.equal((await request).status,409);
  assert.equal((await read()).status,'off');
  advance();
  const saved=await enable();
  await (await encryptedRecord(env,'alice')).save(null);
  assert.equal((await send({action:'prepare',version:saved.version})).status,409);
  assert.equal(calls.length,1);
});

test('uncertain provider result is never auto-retried within that week',async t=>{
  const {enable,run,send,read,calls}=await setup(t,async()=>{throw Error('unconfirmed')});
  const start=await enable();
  assert.equal((await run(start.version)).status,'failed');
  const result=await read();
  assert.equal(result.due,false);
  assert.equal((await send({action:'prepare',version:result.version})).status,409);
  assert.equal(calls.length,1);
});
