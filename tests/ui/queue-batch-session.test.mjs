import test from 'node:test';
import assert from 'node:assert/strict';
import {createBatchSession} from '../../public/queue-batch-session.js';

const start=Date.parse('2026-10-25T00:00:00Z');
const items=['facebook','linkedin','threads'].map(provider=>({
  provider,channelId:provider,postId:'autumn',revision:4,text:'Neue Kollektion',media:null,
  scheduledAt:new Date(start+3600000).toISOString(),timezone:'Europe/Berlin'
}));
const review=({provider})=>({
  id:provider==='facebook'?'a'.repeat(64):provider[0].repeat(43),
  expiresAtMs:start+300000,targetLabel:'Studio'
});

function setup(t,overrides={}){
  const calls=[],updates=[];
  const h={time:start,current:true,calls,updates};
  const session=createBatchSession(items,{
    now:()=>h.time,current:()=>h.current,preview:review,
    approve:item=>{calls.push(item.provider);return {state:'scheduled'};},
    onChange:update=>{h.view=update;updates.push(update);},...overrides
  });
  t.after(()=>session.close());
  return Object.assign(h,session);
}

test('a session only accepts two to four distinct networks for exactly the same saved appointment',()=>{
  const [first,second]=items;
  for(const list of [[],[first],[first,first],...[
    {provider:'youtube'},{revision:5},{postId:'winter'},{timezone:'UTC'},
    {scheduledAt:new Date(start+7200000).toISOString()}
  ].map(delta=>[first,{...second,...delta}])]){
    assert.throws(()=>createBatchSession(list,{}),/Kanalwahl/);
  }
});

test('closing a pending preview aborts all reads and late replies cannot reopen the review',async t=>{
  const gate=Promise.withResolvers(),signals=[];
  const h=setup(t,{preview:async(item,{signal})=>{
    signals.push(signal);
    if(item.provider==='linkedin')await gate.promise;
    return review(item);
  }});
  const pending=h.start();
  await Promise.resolve();
  assert.equal(h.view.phase,'loading');
  assert.deepEqual(h.view.rows.map(r=>r.state),['ready','loading','ready']);
  await h.confirm();
  assert.equal(h.close(),true);
  assert.equal(signals.length,3);
  assert.ok(signals.every(signal=>signal.aborted));
  const count=h.updates.length;
  gate.resolve();
  await pending;
  await h.start();
  await h.confirm();
  assert.equal(h.updates.length,count);
  assert.deepEqual(h.calls,[]);
});

test('blocked previews cannot be checked and empty selection is never an approval',async t=>{
  const h=setup(t,{preview:item=>{
    if(item.provider==='linkedin')return {...review(item),issue:'Zeitdienst pausiert'};
    if(item.provider==='threads')throw Error('Konto fehlt');
    return review(item);
  }});
  await h.start();
  h.choose('facebook',false);
  h.choose('threads',true);
  h.choose('linkedin',true);
  assert.deepEqual(h.view.rows.map(r=>r.selected),[false,false,false]);
  assert.deepEqual(h.view.rows.map(r=>r.message),[undefined,'Zeitdienst pausiert','Konto fehlt']);
  await h.confirm();
  assert.deepEqual(h.calls,[]);
  h.choose('facebook',true);
  await h.confirm();
  assert.deepEqual(h.calls,['facebook']);
  assert.deepEqual(h.view.rows.map(r=>r.state),['scheduled','blocked','blocked']);
});

test('a last-moment expiration holds the entire selection until the revised list is confirmed',async t=>{
  const h=setup(t,{preview:item=>({...review(item),
    expiresAtMs:start+(item.provider==='facebook'?30000:300000)})});
  await h.start();
  h.time+=30000;
  await h.confirm();
  assert.deepEqual(h.calls,[]);
  assert.equal(h.view.phase,'ready');
  assert.match(h.view.rows[0].message,/abgelaufen/);
  await h.confirm();
  assert.deepEqual(h.calls,['linkedin','threads']);
});

test('changed planner state blocks every write even with valid review IDs',async t=>{
  const h=setup(t);
  await h.start();
  h.current=false;
  await h.confirm();
  assert.ok(h.view.rows.every(row=>!row.selected&&/geändert/.test(row.message)));
  h.current=true;
  await h.confirm();
  assert.deepEqual(h.calls,[]);
});

test('the one-minute cutoff is inclusive and enforced automatically while the dialog is open',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const h=setup(t,{preview:item=>({...review(item),expiresAtMs:start+4000000})});
  await h.start();
  h.time=start+3540000;
  t.mock.timers.tick(3540000);
  assert.ok(h.view.rows.every(row=>row.selected));
  h.time++;
  t.mock.timers.tick(1);
  assert.ok(h.view.rows.every(row=>!row.selected&&/Vorlauf/.test(row.message)));
  await h.confirm();
  assert.deepEqual(h.calls,[]);
});

test('a double click, close and changed selection during approval keep one write and receipt per choice',async t=>{
  const gate=Promise.withResolvers(),calls=[];
  const h=setup(t,{approve:async(item,proof)=>{
    calls.push([item.provider,proof.id]);
    if(item.provider==='facebook')throw Error('No response');
    await gate.promise;
    return {state:'scheduled'};
  }});
  await h.start();
  h.choose('threads',false);
  const pending=h.confirm();
  assert.equal(h.close(),false);
  h.choose('threads',true);
  await h.confirm();
  assert.equal(h.view.phase,'saving');
  assert.deepEqual(h.view.rows.map(r=>r.state),['unconfirmed','saving','skipped']);
  gate.resolve();
  await pending;
  await h.confirm();
  assert.equal(h.view.phase,'done');
  assert.deepEqual(h.view.rows.map(r=>r.state),['unconfirmed','scheduled','skipped']);
  assert.deepEqual(calls,items.slice(0,2).map(item=>[item.provider,review(item).id]));
  assert.deepEqual(h.view.rows.map(r=>r.href),[
    '/meta.html#receipt='+review(items[0]).id,
    '/social-publish.html?provider=linkedin#receipt='+review(items[1]).id,undefined
  ]);
  assert.equal(h.close(),true);
});
