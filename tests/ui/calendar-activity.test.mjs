import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarActivity,renderActivity,activitySummary} from '../../public/calendar-activity.js';

const post={id:'post',status:'draft',channels:['facebook','x'],tags:[],text:'Projekt',variantTexts:{facebook:'Wissen wächst',x:'Nur X'}};
const plan={posts:[post],channels:[]};
const receipt={id:'a'.repeat(64),state:'published',postId:post.id,channelId:'facebook',provider:'facebook',sourceMatches:true,
  recordedAt:'2026-12-12T11:06:54.209Z',targetLabel:'Forge Ideas',remoteId:'123_456'};
const snapshot={plannerState:plan,meta:[receipt],schedule:{jobs:[{...receipt,scheduledAt:'2026-12-12T11:00:00.000Z'}]}};
const entries=(options={},history=snapshot,planned=[])=>calendarActivity(plan,history,planned,{zone:'Europe/Berlin',...options});

test('calendar summaries distinguish one appointment from multiple dates without hiding partial history',()=>{
  const one=activitySummary([{}],{errors:['Manuelle Veröffentlichungen']});
  assert.match(one,/<b>1<\/b> Termin<\/span>/);
  assert.match(one,/role="status">Verlauf unvollständig/);
  assert.match(activitySummary([{},{}],snapshot),/<b>2<\/b> Termine<\/span>/);
});

test('adding X and saving as draft keeps one confirmed Facebook entry at actual local time',()=>{
  const before=structuredClone(plan);
  const items=entries();
  assert.equal(items.length,1);
  assert.equal(items[0].calendarTime.local,'2026-12-12T12:06');
  for(const mode of ['card','month','list']){
    const html=renderActivity(items[0],mode);
    assert.match(html,/Wissen wächst/);
    assert.match(html,/Veröffentlicht/);
    assert.match(html,/meta.html#receipt=a{64}/);
    assert.doesNotMatch(html,/Nur X|data-post-id|draggable|data-reschedule/);
  }
  assert.equal(entries({channel:'x'}).length,0);
  assert.equal(entries({query:'wächst'}).length,1);
  assert.equal(entries({status:'planned'}).length,0);
  assert.deepEqual(plan,before);
});

test('changed or missing source never shows current copy as history and statuses stay distinct',()=>{
  const meta=['published','rejected','unconfirmed','processing','cancelled','scheduled'].map((state,i)=>({
    ...receipt,state,id:String(i).repeat(64),sourceMatches:false,targetLabel:'<Forge>',postId:i?null:'post'}));
  const history={plannerState:plan,meta};
  const items=entries({},history);
  assert.equal(items.length,5);
  assert.equal(entries({status:'pending'},history).length,2);
  assert.equal(entries({status:'failed'},history).length,1);
  assert.equal(entries({status:'published'},history).length,1);
  assert.match(renderActivity(items[0]),/&lt;Forge&gt;/);
  assert.doesNotMatch(renderActivity(items[0]),/Wissen wächst|<Forge>/);
  assert.match(activitySummary(items,history),/Fehlgeschlagen/);
  assert.equal(entries({},{...history,plannerState:{}}).length,0);
});

test('a later appointment is separate and a partial channel result cannot consume another plan',()=>{
  const appointment={id:'post',channels:['facebook'],calendarTime:{instant:'2026-12-12T11:00:00.000Z'}};
  assert.equal(entries({},snapshot,[appointment]).length,1);
  assert.equal(entries({},snapshot,[{...appointment,channels:['facebook','x']}]).length,2);
  assert.equal(entries({},snapshot,[{...appointment,calendarTime:{instant:'2026-12-15T11:00:00.000Z'}}]).length,2);
});

test('a fulfilled part of one appointment only removes that target from its planning cards',()=>{
  const appointment={...post,status:'scheduled',calendarTime:{instant:'2026-12-12T11:00:00.000Z'}};
  const before=structuredClone(appointment);
  for(const status of ['all','past']){
    const result=entries({status},snapshot,[appointment]);
    const card=result.find(item=>!item.activity);
    assert.deepEqual(card.calendarChannels,['x']);
    assert.equal(card.calendarText,'Nur X');
    assert.equal(card.calendarTitle,'Nur X');
    assert.deepEqual(card.channels,['facebook','x']);
  }
  assert.deepEqual(appointment,before);
  assert.equal(entries({channel:'facebook'},snapshot,[appointment]).length,1);
  assert.equal(entries({status:'past',channel:'facebook'},snapshot,[appointment]).length,0);
  assert.equal(entries({status:'past'},snapshot,[{...appointment,calendarTime:{instant:'2026-12-13T11:00:00.000Z'}}])[0].calendarChannels,undefined);
});

test('a direct publication only covers a matching, already due variant',()=>{
  const past={...post,calendarTime:{instant:'2026-12-12T11:00:00.000Z'}};
  const history={plannerState:plan,meta:[receipt]};
  assert.deepEqual(entries({},history,[past])[0].calendarChannels,['x']);
  const future={...past,calendarTime:{instant:'2026-12-14T11:00:00.000Z'}};
  assert.equal(entries({},history,[future])[1],future);
  for(const patch of [{sourceMatches:false},{state:'uploaded'},{state:'processing'}]){
    assert.equal(entries({},{...history,meta:[{...receipt,...patch}]},[past])[0],past);
  }
});
