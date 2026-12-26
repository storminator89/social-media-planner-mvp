import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {weeklyFixture,zone} from './weekly-fixture.mjs';
import {compareTrial,webCounts} from '../../public/workflows/trial-results.mjs';

const day=Date.parse('2026-12-10T12:00Z'),channel='facebook';
const pair=[{post:'first',start:'2026-11-10'},{post:'second',start:'2026-11-20'}];
const rows=[{observations:2000,events:22},{observations:1800,events:215}];
const data={name:'Interner Arbeitstitel',brandId:null,metric:'leads',channel,axis:'opening',pair,days:7,source:'manual'};
const base={revision:0,schemaVersion:3,settings:{timezone:zone},channels:[{id:channel,platform:channel,name:'Facebook',postingSchedule:null}],
  posts:pair.map(({post},i)=>({id:post,title:post,stage:'draft',body:'Private Fassung '+post,tags:[],timezone:zone,scheduleBinding:null,
    variants:[{id:'var'+i,channelId:channel,body:'Private Fassung '+post,inheritsBody:true}]}))};

async function fixture(t){
  const app=await weeklyFixture({clock:()=>day,resultFor:()=>({text:'Vorschlag'})});
  t.after(app.close);
  await app.repo.save('alice',base);
  async function send(body,status=200,path='experiments',headers={},who='alice'){
    const response=await app.send(body,who,headers,path);
    const value=await response.json();
    assert.equal(response.status,status,JSON.stringify(value).slice(0,200));
    return value;
  }
  const brand=async name=>{
    const {version}=await send(undefined,200,'knowledge/brands');
    return send({action:'create',version,name},200,'knowledge/brands');
  };
  return {...app,send,brand};
}

test('observational rates need measured samples, adequate volume and distinct Wilson intervals',()=>{
  assert.deepEqual(readFileSync('public/workflows/trial-results.mjs'),readFileSync('modules/workflows/trial-results.mjs'));
  assert.equal(compareTrial(rows).winner,1);
  assert.equal(compareTrial(rows.toReversed()).winner,0);
  assert.equal(compareTrial([rows[0],rows[0]]).state,'overlap');
  for(const [observations,events,state] of [[0,0,'missing'],[5,6,'missing'],[99,50,'thin'],[5,-1,'missing']]){
    const result=compareTrial([{observations,events},rows[0]]);
    assert.equal(result.state,state);
    assert.equal(result.winner,null);
  }
  const counts=webCounts(data,{links:[{code:'abc',post:'first',channel},{code:'wrong',post:'first',channel:'x'}],
    days:['2026-11-10','2026-11-16','2026-11-17','2026-11-09'].flatMap(day=>['abc','wrong'].map(code=>({day,leads:1,visits:250,code})))});
  assert.deepEqual(counts[0],{observations:500,events:2,loaded:2,expected:7,complete:false});
  assert.equal(counts[1].expected,0);
  assert.equal(counts[1].complete,false);
});
test('trial checks owner, channel, date and variant freshness, guards incomplete windows and leaves planner untouched',async t=>{
  const {send,load,calls,env}=await fixture(t);
  const id='trial',request={action:'create',id,version:(await send()).version,data};
  for(const bad of [{days:0},{metric:'wrong'},{metric:'clicks',source:'links'},{channel:'x'},{pair:[pair[0],pair[0]]},
    {pair:[pair[0],{...pair[1],start:'2026-02-31'}]},{axis:'__proto__'},{channel:'other'}])
    await send({...request,data:{...data,...bad}},400);
  const other=await send(undefined,200,'experiments',{},'bob');
  await send({...request,version:other.version},400,'experiments',{},'bob');
  const saved=await send(request);
  await send(request,409);
  const measure={action:'measure',id,version:saved.version,rows};
  await send({...measure,rows:[{events:11,observations:10},rows[0]]},400);
  const marked=await send(measure);
  const results=marked.items[0].results;
  assert.equal(results.winner,1);
  await send({action:'adopt',id,version:marked.version,proof:results.proof},409);
  const later=await send({action:'restart',id,version:marked.version,pair:pair.map(v=>({...v,start:'2026-12-09'}))});
  assert.equal((await send({...measure,version:later.version})).items[0].results.state,'running');
  env.DB.sql.prepare("UPDATE planner_posts SET body=? WHERE owner_id='alice' AND id='first'").run('Edited');
  const conflict=await send();
  assert.equal(conflict.items[0].results.state,'changed');
  await send({...measure,version:conflict.version},400);
  await send({action:'remove',id,version:conflict.version});
  assert.equal((await load()).revision,1);
  assert.equal(calls.length,0);
});
test('only explicit, current, brand and network specific findings can guide the next AI response',async t=>{
  const {send,brand,calls,env}=await fixture(t);
  const other=await brand('B');
  const own=await brand('A'),brandId=own.brandId;
  const id='one',req={action:'create',id,version:(await send()).version,data:{...data,brandId}};
  await send(req,409);
  await send({action:'assign',brandId,postIds:pair.map(p=>p.post),version:own.version},200,'knowledge/brands');
  const saved=await send(req);
  const measured=await send({action:'measure',rows,version:saved.version,id});
  const generate=async(brandId,network)=>{
    await send({kind:'caption',prompt:'Neuer Beitrag',channels:[network]},200,'generate',{'X-Takt-Brand':brandId});
    return JSON.parse(calls.at(-1).input).reference?.experiments;
  };
  assert.equal(await generate(brandId,channel),undefined);
  const approval={action:'adopt',version:measured.version,id,proof:measured.items[0].results.proof};
  await send({...approval,proof:'stale'},409);
  const adopted=await send(approval);
  assert.equal(adopted.items[0].results.adopted,true);
  assert.deepEqual(await generate(brandId,channel),[{channel,axis:'opening',suggestion:'Mit einer konkreten Aussage starten'}]);
  assert.doesNotMatch(calls.at(-1).input,/Arbeitstitel|Fassung|215|2000/);
  assert.equal(await generate(brandId,'linkedin'),undefined);
  assert.equal(await generate(other.brandId,channel),undefined);
  env.DB.sql.prepare("UPDATE planner_posts SET body=? WHERE owner_id='alice' AND id='second'").run('Anderer Text');
  assert.equal(await generate(brandId,channel),undefined);
  await send({action:'forget',version:adopted.version,id});
  assert.doesNotMatch(JSON.stringify(env.DB.sql.prepare('SELECT * FROM ai_editorial_records').all()),/Arbeitstitel|Private Fassung/);
});
test('AI pair uses the chosen model and a fixed axis, and has no calendar or publishing side effects',async t=>{
  const app=await weeklyFixture({clock:()=>day});t.after(app.close);
  const data={kind:'experiment',source:'Idee',axis:'tone',channel};
  const send=input=>app.send(input,'alice',{'X-Takt-Knowledge':'off','X-Takt-AI-Model':'gpt-5.4-mini'},'generate');
  assert.equal((await send({...data,axis:'invalid'})).status,400);
  const reply=await send(data);
  assert.equal(reply.status,200);
  assert.equal((await reply.json()).result.posts.length,2);
  assert.equal(app.calls[0].model,'gpt-5.4-mini');
  assert.match(app.calls[0].instructions,/Persönlich und nahbar/);
  assert.equal((await app.load()).posts.length,0);
});
