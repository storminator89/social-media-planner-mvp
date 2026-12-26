import assert from 'node:assert/strict';
import test from 'node:test';
import {weeklyFixture,zone} from './weekly-fixture.mjs';
import {fillBriefing,now,original} from './daily-fixture.mjs';
import {readInboxBrief,keepInboxBrief} from '../../public/inbox-brief.js';
import {dailyFocus,cleanTracking} from '../../public/daily-focus.js';

test('daily priorities project real measured results, active review rights and channel copy without provider calls',async t=>{
  const app=await weeklyFixture();t.after(app.close);
  const {read,draft}=await fillBriefing(app);
  const alice=await read('briefing');
  assert.equal(alice.candidates.length,1);
  assert.equal(alice.candidates[0].leads,2);
  assert.equal(alice.items[0].count,7);
  assert.equal(alice.clients[0].pending,1);
  assert.doesNotMatch(JSON.stringify(alice),/Vertraulicher|Atelier 1|atelier.de|tk_|Interne|Berni|Druckwerkstatt/);
  const header=(await app.send(undefined,'alice',{'X-Takt-Inbox':'1'},'status')).headers.get('X-Takt-Briefing');
  assert.equal(header,alice.scope);
  const other=await read('briefing',undefined,'carol');
  assert.notEqual(alice.scope,other.scope);
  assert.deepEqual(other.items,[]);assert.deepEqual(other.candidates,[]);assert.deepEqual(other.clients,[]);
  assert.equal((await app.send({action:'change'},'alice',{},'briefing')).status,405);
  const focus=dailyFocus(alice,[{...draft,status:'draft',channels:['facebook'],timeZone:zone,text:'Privat',variantTexts:{facebook:original}}],now);
  assert.equal(focus.reuse[0].body,original);
  assert.equal(focus.review[0].label,'7 / 15 Anfragen');
  assert.equal(focus.team.length,1);
  const missing=dailyFocus(alice,[],now);
  assert.deepEqual(missing.reuse,[]);assert.deepEqual(missing.review,[]);
  const tracked='https://atelier.de/lernen?lang=de&utm_source=facebook&utm_medium=social&utm_campaign=Test&utm_content=tk_12345678901234567890#start';
  assert.equal(cleanTracking(tracked+'. Und weiter.'),'https://atelier.de/lernen?lang=de#start. Und weiter.');
  assert.equal(cleanTracking('https://atelier.de/?utm_source=eigen'),'https://atelier.de/?utm_source=eigen');
  assert.equal((await app.load()).revision,1);
  assert.equal(app.calls.length,1);
});
test('inbox counts expire inside the tab, ignore resolved entries and stay private on account switch',t=>{
  let value;
  const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{setItem:(k,v)=>{value=v},getItem:()=>value,removeItem:()=>{value=undefined}}});
  t.after(()=>previous?Object.defineProperty(globalThis,'sessionStorage',previous):delete globalThis.sessionStorage);
  const scope='1'.repeat(32);
  const entry={signals:{interest:true},key:'secret',comment:{text:'Privater Text'}};
  keepInboxBrief(scope,[entry,entry,{...entry,key:'done'}],new Set(['done']),now,'facebook');
  assert.doesNotMatch(value,/Privater|secret|done/);
  assert.equal(readInboxBrief(scope,now).count,1);
  assert.equal(readInboxBrief('0'.repeat(32),now),null);
  assert.equal(readInboxBrief(scope,now+86400000),null);
  keepInboxBrief(scope,[entry],new Set(['secret']),now);
  assert.equal(readInboxBrief(scope,now),null);
});
test('partial weekly review checks the exact version, preserves unselected suggestions and never repeats generation',async t=>{
  const app=await weeklyFixture();t.after(app.close);
  const {read}=await fillBriefing(app);
  const first=await read('weekly');
  const select={action:'resolve',version:first.version};
  for(const indices of [[-1],[true],[3],[0,0],[],null]){
    assert.equal((await app.send({...select,indices})).status,400);
  }
  const next=await read('weekly',{...select,indices:[1]});
  assert.deepEqual(next.rows.map(r=>r.title),['Motiv 1','Motiv 3']);
  assert.equal((await app.send({...select,indices:[0]})).status,409);
  assert.equal((await app.send({...select,indices:[0]},'bob')).status,409);
  const done=await read('weekly',{...select,version:next.version,indices:[0,1]});
  assert.equal(done.status,'reviewed');
  assert.equal(done.due,false);
  assert.equal(app.calls.length,1);
});
