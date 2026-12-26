import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {timingSamples,recommendTimes} from '../../public/workflows/posting-insights.mjs';
import {collectHistory,historicalTimes} from '../../modules/ai/posting-history.mjs';
import {createPostingTimesController} from '../../public/posting-times-controller.js';
import {findNextPostingSlots} from '../../public/workflows/posting-schedules.mjs';
import {learningFixture,day} from './learning-fixture.mjs';
import {channelFixture} from './channel-fixture.mjs';
import {channels} from '../../modules/performance/accounts.mjs';

const zone='Europe/Berlin';
const now=Date.parse('2026-11-13T23:00:00Z');
const rows=['10-20T06:30','10-27T07:30','11-03T07:25','10-22T16:30','10-29T17:30','11-05T17:30']
  .map((date,i)=>({at:Date.parse('2026-'+date+':00Z'),value:[15,13,16,2,3,4][i]}));
const posts=rows.map(({at,value},i)=>({id:String(i+1),date:new Date(at).toISOString(),metrics:{comments:value}}));

test('browser and server use identical time windows and resolve summer time locally',()=>{
  const read=path=>readFileSync(new URL('../../'+path+'/workflows/posting-insights.mjs',import.meta.url),'utf8');
  assert.equal(read('modules'),read('public'));
  const {suggestions}=recommendTimes(rows,zone);
  assert.deepEqual(suggestions,[{byDay:true,weekday:2,time:'08:30',typical:15,baseline:3,count:3,others:3}]);
  assert.equal(recommendTimes(rows,'Pacific/Honolulu').suggestions[0].weekday,1);
  assert.deepEqual(recommendTimes(rows.slice(1),zone).suggestions,[]);
  const varied=rows.map((r,i)=>({...r,at:r.at+i*day}));
  assert.equal(recommendTimes(varied,zone).suggestions[0].byDay,false);
});

test('one viral post, same-day bursts, missing counts and small differences give no false winner',()=>{
  for(const values of [[1,1,9999,1,1,1],[10,10,10,9,9,9],[0,0,0,0,0,0]]){
    assert.deepEqual(recommendTimes(rows.map((r,i)=>({...r,value:values[i]})),zone).suggestions,[]);
  }
  assert.deepEqual(recommendTimes(rows.map((r,i)=>i<3?rows[0]:r),zone).suggestions,[]);
  const post=posts[0];
  const sample=timingSamples([post,post,{...post,id:'b',date:'bad'},{...post,id:'c',date:new Date(now-day+1).toISOString()},
    {...post,id:'d',metrics:{comments:null}},{...post,id:'e',metrics:{comments:0}}],'comments',now,90);
  assert.equal(sample.size,2);
  assert.equal(sample.get('e').value,0);
  assert.equal(timingSamples(posts,'interactions',now,90).size,0);
  assert.equal(timingSamples(posts,'comments',now,7).size,0);
});

test('history follows one target and goal, advances counters once and expires outside the window',async()=>{
  const report={days:90,targetId:'42',posts};
  const first=await collectHistory(null,report,'comments',now);
  const rule={history:first,days:90,targetId:'42',goal:'comments',updated:now};
  const next={...report,posts:[{...posts[0],metrics:{comments:22}}]};
  const history=await collectHistory(rule,next,'comments',now+day);
  assert.equal(history.length,6);
  assert.equal(history.find(r=>r.at===rows[0].at).value,22);
  assert.equal(historicalTimes({...rule,history},zone,now).suggestions.length,1);
  assert.equal(historicalTimes(rule,zone,now+90*day).count,0);
  assert.equal((await collectHistory(rule,{...next,targetId:'43'},'comments',now)).length,1);
  assert.equal((await collectHistory(rule,next,'shares',now)).length,0);
  assert.equal((await collectHistory(rule,{...next,days:30},'comments',now)).length,1);
  const many=Array.from({length:140},(_,i)=>({...posts[0],id:String(i+1)}));
  assert.equal((await collectHistory(null,{...report,posts:many},'comments',now)).length,120);
});

for(const provider of ['facebook','instagram',...channels])test(provider+' returns aggregates for the chosen brand and active account only',async t=>{
  const meta=!channels.includes(provider);
  const f=await (meta?learningFixture():channelFixture());
  t.after(f.close);
  const send=meta?f.request:f.api;
  const {version}=await (await send()).json();
  const targetId=meta?(provider==='facebook'?'123':'456'):(await (await f.read(provider,{'X-Takt-X-Read':'1'})).json()).targetId;
  const goal=provider==='pinterest'?'saves':'comments';
  const timing={action:'timing',zone,provider};
  assert.equal((await send(timing)).status,409);
  const saved=await send({action:'enable',version,targetId,goal,days:30,provider});
  assert.equal(saved.status,200);
  assert.equal((await send({...timing,zone:'bad'})).status,400);
  assert.equal((await send({...timing,posts:[]})).status,400);
  const before=meta?f.reads.length:f.calls.length;
  const data=await (await send(timing)).json();
  assert.equal(data.count,meta?5:4);
  assert.equal(data.goal,goal);
  assert.equal(meta?f.reads.length:f.calls.length,before);
  assert.doesNotMatch(JSON.stringify(data),/history|targetId|post_text|https:/);
  if(meta){
    assert.equal((await send(timing,'knowledge/learning',{'X-Takt-Brand':f.other})).status,409);
    f.connection.pageId=f.connection.instagramAccountId='888';
  }else f.setAccount(null);
  assert.equal((await send(timing)).status,409);
});

test('a recommended time becomes a free slot only after explicit save and is never added twice',async()=>{
  const state={schemaVersion:3,revision:7,settings:{timezone:zone},channels:[{id:'facebook',enabled:true,postingSchedule:null}],posts:[]};
  let saved=null;
  const c=createPostingTimesController({getState:()=>state,saveState:async next=>saved={...next,revision:8}});
  c.open('facebook');
  const slot=recommendTimes(rows,zone).suggestions[0];
  assert.ok(c.addSlot(slot));
  assert.equal(c.addSlot(slot),false);
  assert.equal(saved,null);
  assert.equal(state.channels[0].postingSchedule,null);
  assert.ok(await c.save());
  assert.equal(saved.channels[0].postingSchedule.slots.length,1);
  const result=findNextPostingSlots(saved,{postId:'draft',channelIds:['facebook'],after:new Date(now).toISOString(),displayTimezone:zone});
  assert.equal(result.suggestions[0].local,'2026-11-17T08:30');
});

test('availability honours occupied days, minimum gap, pauses and the DST gap',async()=>{
  const {nextOccurrence}=await import('../../public/posting-insights.js');
  const schedule={schemaVersion:1,timezone:zone,minimumGapMinutes:60,overlapChoice:'reject',paused:false};
  const state={revision:1,channels:[{id:'facebook',enabled:true}],posts:[
    {id:'preview',channels:['facebook'],status:'scheduled',timeZone:zone,scheduledAt:'2026-11-17T08:45',scheduledInstant:'2026-11-17T07:45:00.000Z'}
  ]};
  const after=new Date(now).toISOString();
  const slot={weekday:2,time:'08:30'};
  assert.equal(nextOccurrence(state,'facebook',schedule,slot,after),'2026-11-24T07:30:00.000Z');
  assert.equal(nextOccurrence(state,'facebook',{...schedule,paused:true},slot,after),undefined);
  assert.equal(nextOccurrence(state,'facebook',schedule,{weekday:0,time:'02:30'},'2026-03-28T12:00:00Z'),'2026-04-05T00:30:00.000Z');
});
