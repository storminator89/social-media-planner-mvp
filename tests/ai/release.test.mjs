import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseFormat,parseRelease} from '../../modules/ai/release-copy.mjs';
import {sample,sourceFor,fixture} from './release-example.mjs';
import {weeklyFixture} from './weekly-fixture.mjs';
import {CHANNELS} from '../../public/model.js';
import {makeReleaseRows,fillRelease,releaseDrafts} from '../../public/release-plan.js';
import {calendarBatch} from '../../public/campaign-core.js';
import {arrangeSpeech,assembleTrack,captions,voiceKey} from '../../public/release-sound.js';

const zone='Europe/Berlin',now=new Date('2027-03-19T13:00:00Z'),start='2027-03-22';
const channels=CHANNELS.map(c=>({...c,enabled:true}));
const outline={zone,now,channels,posts:[],prefix:'release-'+'d'.repeat(32),name:'Neue Plattform',start};
function example(patch={}){
  const ctx={...outline,...patch};
  const rows=makeReleaseRows({...ctx,now:now.getTime()});
  fillRelease(rows,parseRelease(sample));
  return {...ctx,rows};
}

test('launch packages must contain every field, three separate X posts and five short scenes',()=>{
  const ready=parseRelease(sample);
  assert.equal(ready.short.scenes.reduce((n,s)=>n+s.seconds,0),30);
  for(const item of [null,42,[],{}, {...sample,linkedin:sample.facebook},{...sample,publish:true},
    {...sample,thread:sample.thread.slice(1)},{...sample,thread:['a','b','x'.repeat(261)]},
    {...sample,facebook:'x\u0000y'},{...sample,instagram:' '},{...sample,short:{...sample.short,scenes:[]}},
    {...sample,short:{...sample.short,scenes:[...sample.short.scenes.slice(1),{heading:'x',text:'a'.repeat(111)}]}}])
    assert.equal(parseRelease(item),null);
});

test('one explicit structured text request, no drafts, media or live provider actions',async t=>{
  const app=await weeklyFixture(fixture);
  t.after(app.close);
  const state=await sourceFor(app);
  assert.equal(state.items[0].tagUrl,'https://github.com/acme/academy/releases/tag/v2.1');
  const send=body=>app.send(body,'alice',{'X-Takt-Knowledge':'off','X-Takt-AI-Model':'gpt-5.4-mini'},'generate');
  const input={kind:'release',source:state.items[0].body,prompt:'Lernen',channels:['linkedin','instagram','facebook','x','youtube']};
  for(const patch of [{channels:[]},{channels:['tiktok']},{source:' '},{publish:true}])
    assert.equal((await send({...input,...patch})).status,400);
  assert.equal(app.calls.length,0);
  const response=await send(input);
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).result,parseRelease(sample));
  assert.equal(app.calls.length,1);
  assert.deepEqual(app.calls[0].text.format,releaseFormat);
  assert.equal(app.calls[0].model,'gpt-5.4-mini');
  assert.match(app.calls[0].instructions,/untrusted/);
  assert.equal((await app.load()).posts.length,0);
});

test('channel-specific calendar slots, DST and existing drafts are respected for a release and follow-up',()=>{
  const custom=channels.map(c=>c.id!=='linkedin'?c:{...c,postingSchedule:{schemaVersion:1,timezone:zone,paused:false,
    minimumGapMinutes:10,overlapChoice:'reject',slots:[{id:'slot-mon',weekday:1,time:'10:15'}]}});
  const busy={status:'draft',tags:['Vorschlag 2027-03-22 10:15'],channels:['linkedin'],timeZone:zone};
  const ctx=example({channels:custom,posts:[busy]});
  assert.equal(ctx.rows[0].local,'2027-03-29T10:15');
  assert.equal(ctx.rows.at(-1).local,'2027-04-05T10:15');
  assert.ok(ctx.rows[0].custom);
  ctx.rows[0].local='2027-03-28T02:30';
  assert.throws(()=>releaseDrafts(ctx),/Zeitumstellung/);
  ctx.rows[0].local='2027-03-22T10:15';
  assert.throws(()=>releaseDrafts(ctx),/Belegt/);
  const paused=example({channels:[{...custom[2],postingSchedule:{...custom[2].postingSchedule,paused:true}}]});
  assert.ok(paused.rows.every(r=>!r.local));
  assert.equal(paused.rows.length,2);
  assert.deepEqual(example({channels:channels.map(c=>({...c,enabled:false}))}).rows,[]);
});

test('an unfinished media package stores eight safe drafts, a thread gets only one appointment',()=>{
  const ctx=example();
  const {drafts,entries}=releaseDrafts(ctx);
  assert.equal(drafts.length,8);
  assert.equal(new Set(entries.map(e=>e.id)).size,8);
  assert.ok(drafts.every(d=>d.status==='draft'&&!d.scheduledAt));
  assert.throws(()=>releaseDrafts({...ctx,posts:[{...drafts[0],tags:[]}]}),/bereits/);
  const ids=drafts.filter(p=>p.tags.some(s=>s.startsWith('Vorschlag '))).map(d=>d.id);
  assert.equal(ids.length,4);
  const calendar=calendarBatch(drafts,channels,ids,now);
  assert.equal(calendar.filter(p=>p.channels.includes('x')&&p.status==='scheduled').length,1);
  assert.equal(calendar.filter(p=>p.tags.some(tag=>tag.endsWith('ergänzen'))&&p.status==='draft').length,2);
  assert.throws(()=>releaseDrafts({...ctx,image:{alt:''}}),/Beschreibung/);
  ctx.rows.find(r=>r.id==='thread').parts[0]='x'.repeat(281);
  assert.throws(()=>releaseDrafts(ctx),/280/);
  ctx.rows.find(r=>r.id==='thread').selected=false;
  assert.equal(releaseDrafts(ctx).drafts.length,5);
});

test('subtitle boundaries keep complete speech in thirty seconds and invalidate only changed voice inputs',async()=>{
  const lengths=[1.4,6.53,7.23,4.15,3.8],seconds=arrangeSpeech(lengths);
  assert.equal(seconds.reduce((n,x)=>n+x,0),30);
  assert.ok(seconds.every((s,i)=>s>=lengths[i]+.18&&s<=15));
  assert.throws(()=>arrangeSpeech([1,1,1,1,16]),/Szene 5/);
  assert.throws(()=>arrangeSpeech([6,6,6,6,6]),/lang/);
  const vtt=captions(seconds.map(n=>({text:' <voice> & \n end ',seconds:n})));
  assert.match(vtt,/00:00:30.000\n&lt;voice&gt; &amp; end/);
  const config={model:'m',voice:'marin',style:'calm'};
  assert.notEqual(voiceKey(config,'Hallo'),voiceKey({...config,voice:'ash'},'Hallo'));
  const buffers=seconds.map(()=>({sampleRate:24000,numberOfChannels:1,duration:1/24000,length:1,getChannelData:()=>[.5]}));
  const wav=await assembleTrack(buffers,seconds).arrayBuffer();
  assert.equal(wav.byteLength,24000*2*30+44);
  const view=new DataView(wav);
  let frame=0;
  for(const s of seconds){
    assert.equal(view.getInt16(44+(frame+1920)*2,true),16384);
    frame+=s*24000;
  }
});

test('WebM narration accepts only complete fixed-rate frames and a complete mono Opus track',async()=>{
  const {narratedWebM}=await import('../../public/narration-webm.js');
  const {inspectStillSource}=await import('../../public/video-still-model.js');
  const opus=new Uint8Array(19);
  opus.set(new TextEncoder().encode('OpusHead'));opus[8]=opus[9]=1;opus[10]=56;opus[11]=1;
  const video=Array.from({length:25},(_,i)=>({key:i===0,timestamp:i*40000,data:new Uint8Array([0])}));
  const audio=Array.from({length:51},()=>new Uint8Array([0]));
  const data={opus,video,audio,duration:1};
  const blob=narratedWebM(data);
  assert.deepEqual(inspectStillSource(new Uint8Array(await blob.arrayBuffer()),blob.type),{width:720,height:1280,type:'video/webm'});
  for(const patch of [{audio:audio.slice(0,42)},{video:video.slice(2)},{video:video.toReversed()},
    {video:video.with(7,{...video[7],timestamp:40000})},{opus:new Uint8Array(19)},{duration:61}])
    assert.throws(()=>narratedWebM({...data,...patch}));
});
