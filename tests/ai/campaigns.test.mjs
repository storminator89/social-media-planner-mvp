import test from 'node:test';
import assert from 'node:assert/strict';
import {weeklyFixture,zone} from './weekly-fixture.mjs';
import {calendarBatch,measures} from '../../public/campaign-core.js';
import {angles,recycleBrief} from '../../public/recycling.js';
import {planDrafts} from '../../public/ai-plan.js';

const now=new Date('2026-12-10T00:00:00Z'),channels=[{id:'facebook',enabled:true}];
const dates=['2026-12-11T13:00','2026-12-12T13:00'];
const drafts=planDrafts(dates.map((local,i)=>({local,title:'Idee '+i,text:'Beitrag '+i,selected:true})),['facebook'],zone,[],now);
const data={name:'Lernplattform',metric:'planned',goal:'Mehr Anfragen',target:2,count:0,brandId:null,entries:drafts.map(p=>({id:p.id,format:'Short'}))};

test('campaign only references owned posts, uses encrypted CAS and deletion keeps drafts intact',async t=>{
  const {send,load,repo,env,calls,close}=await weeklyFixture();t.after(close);
  const post=async (body,status=200,who='alice',headers={})=>{
    const response=await send(body,who,headers,'campaigns');
    assert.equal(response.status,status);
    return response.json();
  };
  const id=crypto.randomUUID();
  await repo.save('alice',{revision:0,schemaVersion:3,settings:{timezone:zone},
    channels:[{id:'facebook',platform:'facebook',name:'Facebook',postingSchedule:null}],
    posts:drafts.map((p,i)=>({id:p.id,stage:'draft',title:p.title,body:p.text,tags:p.tags,timezone:zone,
      scheduleBinding:null,variants:[{id:'own'+i,channelId:'facebook',body:p.text,inheritsBody:true}]}))});
  const first=await post();
  const request={id,action:'save',version:first.version,data};
  for(const other of [{target:-1},{count:1},{metric:'invalid'},{goal:''},{entries:[]},{publish:true},
    {entries:[data.entries[0],data.entries[0]]},{entries:[{id:'unknown',format:'Short'}]}])
    await post({...request,data:{...data,...other}},400);
  await post(request,403,'alice',{Origin:'https://another.example'});
  const next=await post(request);
  assert.equal(next.items[0].entries.length,2);
  assert.equal((await post(undefined,200,'bob')).items.length,0);
  await post({...request,version:(await post(undefined,200,'bob')).version},400,'bob');
  await post(request,409);
  assert.doesNotMatch(JSON.stringify(env.DB.sql.prepare('SELECT * FROM ai_editorial_records').all()),/Lernplattform|Anfragen/);
  const changed=await post({...request,version:next.version,data:{...data,metric:'leads',count:3}});
  assert.equal(changed.items[0].count,3);
  assert.deepEqual((await post({action:'remove',id,version:changed.version})).items,[]);
  assert.equal((await load()).revision,1);
  assert.equal(calls.length,0);
});

test('one source yields distinct, bounded, ordered assignments and visible source metadata',()=>{
  const series={formats:angles.map((_,i)=>i),goal:'Ziel',source:'Artikel '.repeat(2000),url:'https://atelier.de/',sourceTitle:'Werkstatt'};
  const a=recycleBrief(series,Array(5).fill('date'),0);
  const b=recycleBrief(series,Array(5).fill('date'),5);
  assert.equal(new Set([...a.evidence,...b.evidence].map(e=>e.focus)).size,10);
  assert.equal(a.context.recycling.source.length,11000);
  assert.ok(a.evidence.every(e=>e.excerpt.length<=420&&e.url===series.url));
  assert.equal(a.evidence.at(-1).focus,'Short');
});

test('bulk calendar approval validates all slots and preserves existing planner data without delivery',()=>{
  const ids=drafts.map(p=>p.id),before=structuredClone(drafts);
  const result=calendarBatch(drafts,channels,ids,now);
  assert.deepEqual(drafts,before);
  assert.ok(result.every(p=>p.status==='scheduled'&&!p.scheduledInstant&&!p.scheduleBinding));
  assert.deepEqual(result.map(p=>p.scheduledAt),dates);
  assert.equal(measures(data,result,now).status,'Ziel erreicht');
  assert.equal(measures({...data,metric:'leads'},result,now).count,0);
  assert.equal(measures(data,drafts,now).status,'Vorbereitung');
  assert.throws(()=>calendarBatch(drafts,channels,[...ids,ids[0]],now));
  assert.throws(()=>calendarBatch(drafts,[{...channels[0],enabled:false}],ids,now));
  assert.throws(()=>calendarBatch(drafts,channels,ids,new Date('2027-01-01')),/Vergangen/);
  assert.throws(()=>calendarBatch([...drafts,{...drafts[1],id:'copy'}],channels,ids,now),/Belegt/);
  assert.deepEqual(drafts,before);
});
