import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {weeklyFixture,settings,zone} from './weekly-fixture.mjs';
import {progressFor} from '../../modules/ai/strategy.mjs';
import {direction,weeklyFocus,previewWeeks} from '../../modules/workflows/strategy.mjs';
import {editorialAngles} from '../../modules/workflows/editorial-angles.mjs';
import {planDrafts} from '../../public/ai-plan.js';

const now=Date.parse('2026-12-10T12:30Z');
const topics=['Kurse','Coaching'];
const objective={metric:'leads',target:15,adapt:true};
const config={objective,brandId:null,auto:false,goal:'Lehrende unterstützen',audience:'Schulen',topics:topics.join(', '),sources:[]};
const score=(links,days,start=now)=>progressFor({links,days},objective,topics,start);
const sample=(n=6)=>Array.from({length:n},(_,i)=>({post:'post-'+i,channel:'facebook',campaign:topics[i%2],code:'c'+i}));
function daily(links,n=10){
  return links.flatMap((link,i)=>Array.from({length:n},(_,k)=>({code:link.code,
    day:'2026-12-'+String(k+1).padStart(2,'0'),visits:2,signups:0,leads:i%2?0:1,sales:0})));
}

test('calendar-month totals distinguish absent, measured zero, partial, on-track, complete and stale results',()=>{
  const links=sample(1);
  const none=score(links,[]);
  assert.equal(none.total,null);
  assert.equal(none.status,'empty');
  const zero=daily(links).map(row=>({...row,leads:0}));
  assert.equal(score(links,zero).total,0);
  assert.equal(score(links,zero).status,'behind');
  for(const rows of [zero.slice(1),zero.slice(0,6),zero.slice(0,7)])assert.equal(score(links,rows).status,'partial');
  assert.equal(score(links,daily(links)).status,'onTrack');
  assert.equal(score(links,[...daily(links),{code:'unknown',day:'2026-12-09',leads:29},
    {code:'c0',day:'2026-12-11',leads:10},{code:'c0',day:'2026-11-29',leads:7}]).total,10);
  const attained=score(links,[{code:'c0',day:'2026-12-01',leads:18}]);
  assert.equal(attained.remaining,0);
  assert.equal(attained.status,'reached');
  assert.equal(score(links,daily(links),Date.parse('2028-02-25T02:00:00Z')).length,29);
});

test('same-channel topic ideas need repeated complete equal windows and reject missing days, duplicate posts and cross-network comparisons',()=>{
  const links=sample();
  const values=daily(links);
  const win=score(links,values);
  assert.deepEqual(win.test,{topic:'Kurse',channel:'facebook',count:3,others:3,typical:7,baseline:0});
  assert.equal(score(links,values.filter((_,i)=>i!==2)).test,null);
  assert.equal(score([...links,{...links[2],code:'extra'}],values).test,null);
  assert.equal(score(links.map((link,i)=>i===1?{...link,channel:'x'}:link),values).test,null);
  assert.equal(score(links.map((link,i)=>i===2?{...link,post:'post-0'}:link),values).test,null);
  assert.equal(score(links,values.map(v=>({...v,leads:4}))).test,null);
  assert.equal(progressFor({links,days:values},{...objective,adapt:false},topics,now).test,null);
});

test('a roadmap crosses years, rotates editorial angles and only carries the permitted instructions into the AI request',()=>{
  for(const file of ['strategy','editorial-angles'])
    assert.deepEqual(readFileSync('modules/workflows/'+file+'.mjs'),readFileSync('public/workflows/'+file+'.mjs'));
  const plan=direction(objective,{status:'behind',test:{topic:'Coaching',channel:'facebook'}},'2026-12-07','2026-12-14');
  const weeks=previewWeeks(plan,topics,'2026-12-14',12);
  assert.equal(weeks.length,12);
  assert.equal(weeks[3].start,'2027-01-04');
  assert.equal(weeks[3].end,'2027-01-10');
  assert.equal(new Set(weeks.map(w=>w.name)).size,4);
  assert.equal(weeks.filter(w=>w.experiment).length,1);
  const first=weeklyFocus(plan,topics,'2026-12-16');
  assert.match(first.focus,/Erstgespräch/);
  const {context,evidence}=editorialAngles({...config,topics,plan,stories:[]},['2026-12-16T11:00'],0,{targets:['facebook']});
  assert.equal(context.strategy.assignments[0].focus,first.focus);
  const localPlan=direction(objective,{status:'behind',test:{topic:'Kurse',channel:'facebook'}},'2026-12-07','2026-12-21');
  const local={...config,topics,plan:localPlan,stories:[]};
  const angle=targets=>editorialAngles(local,['2026-12-16T11:00'],0,{targets,next:'2026-12-14'}).evidence[0];
  const preview=previewWeeks(localPlan,topics,'2026-12-14')[0];
  assert.equal(preview.experiment,true);
  assert.equal(angle(['facebook']).topic,preview.topic);
  assert.equal(angle(['facebook']).focus,preview.focus);
  for(const selection of [['x'],['facebook','x'],[]])assert.equal(angle(selection).topic,'Coaching');
  assert.doesNotMatch(JSON.stringify(context),/target|behind|leads|progress|median|code/);
  const [draft]=planDrafts([{selected:true,local:'2026-12-16T11:00',title:'Kurs',text:'Ein Praxisbeispiel',evidence:evidence[0]}],['facebook'],zone,[],new Date(now));
  assert.ok(draft.tags.includes('Thema · Coaching'));
});

test('a metric is bound to the exact post and brand and factual business values never reach a weekly text request',async t=>{
  const app=await weeklyFixture({clock:()=>now});t.after(app.close);
  const channel='facebook';
  await app.repo.save('alice',{schemaVersion:3,revision:0,settings:{timezone:zone},channels:[{id:channel,platform:channel,name:'Facebook',postingSchedule:null}],
    posts:[{id:'p',stage:'draft',title:'Geheim',body:'Interner Text',tags:['Thema · Kurse'],timezone:zone,scheduleBinding:null,
      variants:[{id:'v',channelId:channel,body:'Interner Text',inheritsBody:true}]}]});
  async function send(path,body,code=200){
    const res=await app.send(body,'alice',{},path);
    const data=await res.json();assert.equal(res.status,code,JSON.stringify(data.error));return data;
  }
  async function write(path,body,code){
    const {version}=await send(path);return send(path,{...body,version},code);
  }
  for(const patch of [{metric:'other'},{target:0},{target:'9'},{adapt:1},{send:true}])
    await write('radar',{action:'save',config:{...config,objective:{...objective,...patch}}},400);
  const brand=await write('knowledge/brands',{action:'create',name:'A'});
  await write('knowledge/brands',{action:'assign',brandId:brand.brandId,postIds:['p']});
  const result=await write('results',{action:'create',post:'p',channel,campaign:'Sensibel',url:'https://shop.example/angebot'});
  assert.equal(result.links[0].scope,undefined);
  await write('results',{action:'import',rows:daily(result.links).map(d=>({...d,leads:0,visits:12345}))});
  const unbranded=await write('radar',{action:'save',config});
  assert.equal(unbranded.strategy.progress.status,'empty');
  const state=await write('radar',{action:'save',config:{...config,brandId:brand.brandId}});
  assert.equal(state.strategy.progress.status,'behind');
  assert.equal(state.strategy.progress.total,0);
  assert.deepEqual(app.calls,[]);
  await write('weekly',{action:'enable',settings:{...settings,brandId:brand.brandId,radar:state.edition}});
  const receipt=await write('weekly',{action:'prepare'});
  assert.equal(receipt.status,'ready');
  assert.equal(app.calls.length,1);
  assert.match(app.calls[0].input,/Erstgespräch/);
  assert.doesNotMatch(app.calls[0].input,/Interner Text|Geheim|Sensibel|shop\.example|12345|tk_|"target"|behind/);
  await write('knowledge/brands',{action:'assign',brandId:null,postIds:['p']});
  assert.equal((await send('radar')).strategy.progress.status,'empty');
  const {objective:omitted,...noGoal}=state.config;
  const cleared=await write('radar',{action:'save',config:noGoal});
  assert.notEqual(cleared.edition,state.edition);
  assert.equal(cleared.strategy,undefined);
  assert.equal((await write('radar',{action:'save',config})).strategy.progress.status,'empty');
});

test('strategy preview and monthly results follow the saved planner time zone across a UTC month and week boundary',async t=>{
  // Berlin is already on Monday, February 1.
  const app=await weeklyFixture({clock:()=>Date.parse('2027-01-31T23:10Z')});t.after(app.close);
  await app.repo.save('alice',{schemaVersion:3,revision:0,settings:{timezone:zone},
    channels:[{id:'facebook',platform:'facebook',name:'Facebook',postingSchedule:null}],posts:[]});
  const read=async body=>(await app.send(body,'alice',{},'radar')).json();
  const state=await read({action:'save',version:(await read()).version,config});
  assert.equal(state.strategy.progress.month,'2027-02');
  assert.equal(state.strategy.progress.zone,'Europe/Berlin');
  assert.equal(state.strategy.plan.start,'2027-02-08');
  assert.equal(state.strategy.plan.next,'2027-02-08');
});
