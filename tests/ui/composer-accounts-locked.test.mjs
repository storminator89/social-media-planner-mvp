import assert from 'node:assert/strict';
import test from 'node:test';
import {createComposerAccounts} from '../../public/composer-accounts.js';
import {mastodonComposerAccount} from '../../public/mastodon-planning.js';
import {NOW,ORIGIN} from './youtube-fixtures.mjs';

const meta='/api/providers/meta/oauth/readiness',social='/api/providers/social/readiness';
const grant={id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,expiresAtMs:NOW+60000,label:'@studio'};
const cases=[
  [['threads','pinterest'],(ui,ids)=>ui.captureReview(ids)],
  [['threads','facebook'],(ui,ids)=>ui.captureLogin(ids,'facebook')],
  [['facebook','pinterest'],(ui,ids)=>ui.captureBatchConnections(ids)],
  [['mastodon','threads'],(ui,ids)=>ui.captureMastodonSetup(ids,'mastodon')]
];

async function harness(t,{withLock=true}={}){
  const responses={
    [meta]:{schemaVersion:1,provider:'meta',stage:'ready',connection:null,canStart:true,canDisconnect:false,
      publishingEnabled:true,instagramPublishingEnabled:false},
    [social]:{providers:['threads','pinterest','tiktok','reddit'].map(provider=>({
      provider,stage:'linked',publishingEnabled:true,connection:{...grant}
    }))}
  };
  const inputs=['facebook','threads','pinterest','mastodon'].map(value=>({value,checked:false,disabled:true}));
  const calls=[],blocked=new Set();
  let locked=null;
  const lock=ids=>{locked=ids;};
  function select(ids,disabled=true){
    for(const input of inputs){
      input.checked=ids.includes(input.value);
      input.disabled=disabled;
    }
  }
  const ui=createComposerAccounts({
    root:{querySelectorAll:selector=>selector.startsWith('input')?inputs:[]},
    bulk:{querySelector:()=>({}),addEventListener(){}},preview:{},siteOrigin:ORIGIN,now:()=>NOW,
    allowed:id=>!blocked.has(id),
    ...(withLock?{lockedSelection:()=>{if(locked instanceof Error)throw locked;return locked;}}:{}),
    fetcher:async(url,request)=>{
      calls.push({url,...request});
      return responses[url]?Response.json(responses[url]):new Response(null,{status:503});
    }
  });
  t.after(()=>ui.close());
  await ui.open(mastodonComposerAccount(
    {provider:'mastodon',instance:'https://kanoa.de',scope:'profile',phase:'not_connected',canPublish:false,canStart:true,recoveryVersion:null},
    {phase:'not_connected',canPublish:false,canStart:false,profileRequired:true}));
  calls.length=0;
  return {ui,inputs,calls,select,lock,blocked,responses};
}

test('a complete saved lock allows the same review, explicit tab login and joint account tickets as enabled controls',async t=>{
  const h=await harness(t);
  for(const [ids,capture] of cases){
    h.select(ids);
    h.lock(Object.freeze([...ids].reverse()));
    const ticket=capture(h.ui,ids);
    assert.ok(Object.isFrozen(ticket));
    assert.deepEqual(ticket.selection??ticket.providers,ids);
    assert.equal(ticket.current(),true);
    assert.ok(h.inputs.every(input=>input.disabled));
  }
  h.lock(['threads']);
  h.select(['threads']);
  assert.deepEqual(h.ui.captureReview(['threads']).providers,['threads']);
  h.lock(['facebook']);
  h.select(['facebook']);
  assert.equal(h.ui.captureLogin(['facebook']).route,'start');
  assert.deepEqual(h.calls,[]);
});

test('without a confirmed saved lock no disabled selection can be captured',async t=>{
  for(const withLock of [false,true]){
    const h=await harness(t,{withLock});
    for(const [ids,capture] of cases){
      h.select(ids);
      assert.equal(capture(h.ui,ids),null);
      h.select(ids,false);
      h.inputs.find(input=>!input.checked).disabled=true;
      assert.ok(capture(h.ui,ids),'disabled unrelated inputs do not block selection');
      h.inputs.find(input=>input.checked).disabled=true;
      assert.equal(capture(h.ui,ids),null);
    }
  }
});

test('partial locks, disabled channels, stale saved selections and duplicate or extra checked inputs fail closed',async t=>{
  const h=await harness(t);
  for(const [ids,capture] of cases){
    h.select(ids);
    h.lock(ids);
    const field=h.inputs.find(input=>input.checked),other=h.inputs.find(input=>!input.checked);
    field.disabled=false;
    assert.equal(capture(h.ui,ids),null);
    field.disabled=true;
    h.blocked.add(field.value);
    assert.equal(capture(h.ui,ids),null);
    h.blocked.clear();
    other.checked=true;
    assert.equal(capture(h.ui,ids),null);
    field.checked=false;
    assert.equal(capture(h.ui,ids),null);
    h.select(ids);
    h.inputs.push({...field});
    assert.equal(capture(h.ui,ids),null);
    h.inputs.pop();
    assert.ok(capture(h.ui,ids));
    for(const stale of [null,undefined,[],[ids[0]],ids.join(','),new Set(ids),[ids[0],ids[0]],
        [ids[0],other.value],[...ids,other.value],new Error('stale')]){
      h.lock(stale);
      assert.equal(capture(h.ui,ids),null);
    }
    h.lock(ids);
    h.select(ids,false);
    assert.equal(capture(h.ui,ids),null,'the saved lock and the actual controls must agree');
  }
  assert.deepEqual(h.calls,[]);
});

test('a lock does not bypass login, scheduling or single-tab eligibility and never grants a second target',async t=>{
  const {ui,lock,select}=await harness(t);
  const ids=['threads','facebook'];
  lock(ids);
  select(ids);
  assert.equal(ui.captureReview(ids),null);
  assert.equal(ui.captureReview(['threads']),null);
  assert.equal(ui.captureLogin(ids),null);
  assert.equal(ui.captureLogin(ids,'threads'),null);
  assert.equal(ui.captureLogin(ids,'pinterest'),null);
  assert.equal(ui.captureLogin(ids,'facebook').provider,'facebook');
  assert.deepEqual(ui.captureBatchConnections(ids).routes,{threads:'linked',facebook:'start'});
  const unsupported=[...ids,'mastodon'];
  select(unsupported);
  lock(unsupported);
  assert.equal(ui.captureBatchConnections(unsupported),null);
});

test('the verified snapshot survives closing the editor but still detects a changed grant',async t=>{
  const h=await harness(t);
  const ids=['facebook','threads','pinterest'];
  h.select(ids);
  h.lock(ids);
  const ticket=h.ui.captureBatchConnections(ids);
  h.ui.close();
  ids.pop();
  h.lock(null);
  h.select([],false);
  assert.deepEqual(ticket.providers,['facebook','threads','pinterest']);
  assert.equal(await ticket.verify(),true);
  assert.deepEqual(h.calls.map(item=>item.url).sort(),[meta,social].sort());
  h.responses[social].providers[0].connection.revision++;
  assert.equal(await ticket.verify(),false);
  assert.ok(h.calls.every(item=>item.method==='GET'&&item.body===undefined));
});
