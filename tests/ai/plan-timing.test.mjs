import test from 'node:test';
import assert from 'node:assert/strict';
import {channelAppointments} from '../../public/plan-timing.js';
import {reviewDrafts} from '../../public/ai-plan.js';
import {calendarBatch} from '../../public/campaign-core.js';

const zone='Europe/Berlin',now=Date.parse('2027-01-03T11:30Z');
const targets=['facebook','linkedin','x'];
function schedule(id,timezone,times,weekday=1){
  return {id,enabled:true,postingSchedule:{schemaVersion:1,timezone,paused:false,overlapChoice:'reject',minimumGapMinutes:60,
    slots:times.map((time,i)=>({id:'s'+i,weekday,time}))}};
}
function setup(){
  const channels=[schedule('facebook',zone,['08:30','09:00','12:00']),
    schedule('linkedin','America/New_York',['12:30']),{id:'x',enabled:true}];
  const rows=['04','06'].map(day=>({selected:true,title:'Titel '+day,local:'2027-01-'+day+'T10:00',text:'F '+day,variantTexts:{linkedin:'L '+day,x:'X '+day}}));
  const posts=[{id:'p',status:'draft',tags:['Vorschlag 2027-01-04 08:15'],timeZone:zone,channels:['facebook']}];
  const input={rows,channels,targets,posts,zone,now};
  const appointments=channelAppointments(input);
  return {...input,rows:rows.map((row,i)=>({...row,appointments:appointments[i]})),now:new Date(now)};
}

test('review suggestions use channel slots in planner time and avoid collisions with drafts, minimum gaps and other days',()=>{
  const {rows}=setup();
  const first=rows[0].appointments;
  assert.deepEqual(first.facebook,{source:'slot',value:'2027-01-04T12:00'});
  assert.deepEqual(first.linkedin,{source:'slot',value:'2027-01-04T18:30'});
  assert.deepEqual(first.x,{source:'original',value:'2027-01-04T10:00'});
  assert.deepEqual(rows[1].appointments.linkedin,{source:'unavailable',value:'2027-01-06T10:00'});
});

test('one shared draft by default or individual drafts retaining only selected text, original row and attachments',()=>{
  const base=setup();base.rows[1].selected=false;
  const shared=reviewDrafts(base);
  assert.equal(shared.length,1);
  assert.equal(shared[0].draft.variantTexts.linkedin,'L 04');
  const media={id:'img',type:'image/png',url:'/api/planner/media/img',name:'Test'};
  const row=base.rows[0];row.media=media;row.alt='Papier';row.evidence={phase:'Praxis',topic:'Kurs'};
  const items=reviewDrafts({...base,separate:true});
  assert.equal(items.length,3);
  assert.deepEqual(items.map(i=>i.draft.text),['F 04','L 04','X 04']);
  assert.ok(items.every(({draft,source})=>source===row&&draft.channels.length===1&&draft.status==='draft'&&
    draft.tags.includes('Thema · Kurs')&&draft.mediaItems[0].alt==='Papier'&&Object.keys(draft.variantTexts).length===0));
  const result=calendarBatch([...base.posts,...items.map(i=>i.draft)],base.channels,items.map(i=>i.draft.id),base.now);
  assert.equal(result[0].status,'draft');
  assert.deepEqual(result.slice(1).map(p=>p.scheduledAt),['2027-01-04T12:00','2027-01-04T18:30','2027-01-04T10:00']);
  assert.ok(result.slice(1).every(p=>p.status==='scheduled'&&p.tags.length===1&&p.tags[0]==='Thema · Kurs'));
});

test('one invalid edit, paused channel, occupied slot or DST gap blocks the selection before persistence',()=>{
  for(const [edit,problem] of [
    [base=>base.rows[0].appointments.x.value='',/X/],
    [base=>base.rows[1].appointments.linkedin.value='2027-03-28T02:30',/LinkedIn/],
    [base=>base.channels[1].postingSchedule.paused=true,/pausiert/],
    [base=>base.rows[0].appointments.facebook.value='2027-01-04T08:30',/Mindestabstand/],
    [base=>base.rows[1].appointments.x.value='2027-01-04T10:00',/Belegt/],
    [base=>base.rows[1].variantTexts.x='a'.repeat(281),/maximal 280/]
  ]){
    const base=setup();
    edit(base);
    const original=structuredClone(base);
    assert.throws(()=>reviewDrafts({...base,separate:true}),problem);
    assert.deepEqual(base,original);
  }
});

test('even a full four-week split fits one brand assignment and a ten-format campaign across every built-in channel',async t=>{
  const {weeklyFixture}=await import('./weekly-fixture.mjs');
  const {CHANNELS}=await import('../../modules/data/planner-targets.mjs');
  const app=await weeklyFixture();t.after(app.close);
  const postIds=Array.from({length:20*CHANNELS.length},()=>crypto.randomUUID());
  await app.repo.save('alice',{revision:0,schemaVersion:3,settings:{timezone:zone},
    channels:CHANNELS.map(c=>({id:c.id,platform:c.id,name:c.name,postingSchedule:null})),
    posts:postIds.map((id,i)=>({id,stage:'draft',title:'Kurs '+i,body:'Probe '+i,tags:[],timezone:zone,
      scheduleBinding:null,variants:[{id:'v'+i,channelId:CHANNELS[i%CHANNELS.length].id,body:'Probe '+i,inheritsBody:true}]}))});
  const send=async(path,payload,status=200)=>{
    const version=(await (await app.send(undefined,'alice',{},path)).json()).version;
    const res=await app.send({...payload,version},'alice',{},path);
    const data=await res.json();
    assert.equal(res.status,status,JSON.stringify(data.error));return data;
  };
  const path='knowledge/brands';
  const {brandId}=await send(path,{action:'create',name:'Werkstatt'});
  await send(path,{action:'assign',brandId,postIds});
  await send(path,{action:'assign',brandId,postIds:[...postIds,crypto.randomUUID()]},409);
  const entries=postIds.slice(0,10*CHANNELS.length).map(id=>({id,format:'Blick hinter die Kulissen'}));
  const data={brandId,name:'Kursangebot',goal:'Mehr Anfragen',target:10,count:0,metric:'planned',entries};
  const action={action:'save',id:crypto.randomUUID(),data};
  assert.equal((await send('campaigns',action)).items[0].entries.length,110);
  await send('campaigns',{...action,data:{...data,entries:[...entries,{format:'Extra',id:postIds.at(-1)}]}},400);
  assert.equal(app.calls.length,0);
});
