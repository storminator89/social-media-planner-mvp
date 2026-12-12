import test from 'node:test';
import assert from 'node:assert/strict';
import {quickText} from '../../public/launchpad.js';
import {withSignature} from '../../public/channel-sets.js';
import {busySlots,slotCheck} from '../../public/slot-check.js';
import {createPadStore} from '../../public/desk-store.js';

const now=new Date('2026-12-12T13:00:00Z'),zone='Europe/Berlin';
const at=(options={})=>slotCheck({now,zone,minute:870,day:'2026-12-12',channels:['linkedin','instagram'],slots:new Map(),...options});
test('calendar checks only common channels at the same instant, skipping self and drafts',()=>{
  const post={id:'a',status:'scheduled',scheduledAt:'2026-12-12T13:30',timeZone:'UTC',channels:['linkedin','facebook']};
  const slots=busySlots([post,{...post,id:'b',status:'draft',channels:['instagram']},{...post,id:'c',scheduledAt:'2026-12-12T13:45'}],zone);
  assert.deepEqual(at({slots}),{issue:'busy',conflicts:['linkedin'],next:{day:'2026-12-12',minute:900}});
  assert.equal(at({channels:['instagram'],slots}),null);
  assert.equal(at({slots:busySlots([post],zone,'a')}),null);
});
test('past appointments, midnight and the end of the visible week are handled in planner time',()=>{
  assert.equal(at(),null);
  assert.deepEqual(at({minute:840}).next,{day:'2026-12-12',minute:855});
  assert.deepEqual(at({minute:300,now:new Date('2026-12-12T22:54:01Z')}).next,{day:'2026-12-13',minute:0});
  assert.equal(at({day:'2026-12-18',minute:1439,slots:new Map([['2026-12-18T23:59',new Set(['instagram'])]])}).next,null);
});
test('suggestions skip the Berlin spring gap and autumn ambiguity',()=>{
  for(const day of ['2026-03-29','2026-10-25']){
    const check=at({day,minute:120,now:new Date(day+'T00:01:00Z')});
    assert.equal(check.issue,'dst');
    assert.deepEqual(check.next,{day,minute:180});
  }
});
test('restoring channel overrides preserves inheritance and keeps copies independent',()=>{
  const data={text:'Basis',channels:['linkedin','facebook'],variantTexts:{linkedin:'Nur hier'}};
  const pad=quickText(data);
  pad.input('Neu');
  pad.select('linkedin');assert.equal(pad.value,'Nur hier');
  pad.select('facebook');assert.equal(pad.value,'Neu');
  pad.input('Eigener Text');pad.toggle('linkedin');
  assert.deepEqual(data.variantTexts,{linkedin:'Nur hier'});
  assert.deepEqual(pad.snapshot().variantTexts,{facebook:'Eigener Text'});
});
function setup(read){
  const restored=[];
  const pad=createPadStore({read,onStatus:()=>{},restore:value=>restored.push(value)});
  return {pad,restored};
}
const empty={scope:'alice',data:null,version:'alice'};
test('typing during initial load never gets replaced by a late response',async()=>{
  const {pad,restored}=setup(async()=>({...empty,data:'remote',version:'v2'}));
  const pending=pad.load();
  pad.change('local');
  await pending;
  assert.equal(restored.length,0);
  assert.equal(pad.unsafe,true);
  assert.deepEqual(pad.comparison,{local:'local',remote:'remote'});
  pad.resolve('remote');
  assert.deepEqual(restored,['remote']);
  assert.equal(pad.unsafe,false);
});
test('an in-flight autosave coalesces later edits including a final clear',async()=>{
  const writes=[];
  const {pad}=setup(async(_,body)=>{
    if(!body)return empty;
    writes.push(body);
    return {version:'v'+writes.length};
  });
  await pad.load();
  const running=pad.change('first',true);
  pad.change('later');
  pad.change(null,true);
  assert.equal(pad.unsafe,true);
  await running;
  assert.deepEqual(writes,[{data:'first',version:'alice'},{data:null,version:'v1'}]);
  assert.equal(pad.unsafe,false);
});
test('selecting a version checks the exact version the user saw, even on a second conflict',async()=>{
  let rev=0;
  const {pad}=setup(async(_,body)=>{
    if(!body)return rev?{scope:'alice',version:'v'+rev,data:'other'+rev}:empty;
    assert.equal(body.version,rev?'v'+rev:'alice');
    if(++rev<3)throw Object.assign(Error(),{conflict:true});
    return {version:'done'};
  });
  await pad.load();
  await pad.change('mine',true);
  assert.equal(pad.comparison.remote,'other1');
  await pad.resolve('local');
  assert.equal(pad.comparison.remote,'other2');
  await pad.resolve('local');
  assert.equal(pad.status,'saved');
});
test('lost acknowledgement is reconciled without replay and account changes stop autosave',async()=>{
  let writes=0,remote=empty;
  const {pad}=setup(async(_,body)=>{
    if(!body)return remote;
    if(++writes===1)remote={...empty,version:'v1',data:body.data};
    throw Error('disconnected');
  });
  await pad.load();
  await pad.change('first',true);
  assert.equal(pad.status,'error');
  await pad.load();
  assert.equal(pad.status,'saved');
  assert.equal(writes,1);
  await pad.change('new',true);
  remote={scope:'bob',version:'bob',data:null};
  await pad.load();
  assert.equal(pad.status,'account');
  assert.equal(pad.unsafe,true);
  assert.equal(writes,2);
});
test('a set signature is inserted only once, including multiline and empty posts',()=>{
  const footer='https://example.test\n#Takt';
  assert.equal(withSignature('',footer),footer);
  const once=withSignature('Ein Text  ',footer);
  assert.equal(once,'Ein Text\n\n'+footer);
  assert.equal(withSignature(once,footer),once);
  assert.equal(withSignature(once+'\n',footer),once+'\n');
});
test('the editor can suggest times outside the home week, without extending the home dial',()=>{
  const slot={day:'2027-01-20',minute:1430,slots:new Map([['2027-01-20T23:50',new Set(['linkedin'])]])};
  assert.equal(at(slot).next,null);
  assert.deepEqual(at({...slot,visibleWeek:false}).next,{day:'2027-01-21',minute:0});
});
