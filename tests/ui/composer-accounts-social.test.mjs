import assert from 'node:assert/strict';
import test from 'node:test';
import {readComposerSocial} from '../../public/composer-accounts-social.js';

const social='/api/providers/social/readiness';
const oauth='/api/providers/bluesky/oauth/readiness';
const pinned='/api/providers/bluesky/publishing/readiness';
const time=1796000000000, expiresAtMs=time+30000;
const labels={threads:'@studio',pinterest:'@atelier',reddit:'u/atelier',tiktok:'Studio Süd',bluesky:'@studio.example'};
const ids=['threads','pinterest','reddit','tiktok'];
const linked=provider=>({provider,stage:'linked',publishingEnabled:true,
  connection:{label:labels[provider],expiresAtMs,id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,
    subject:'private-subject',accessToken:'private-token'}});
const stage=(provider,stage)=>({provider,stage,connection:null,publishingEnabled:false});
const summary=(id,state='ready')=>({state,label:labels[id],expiresAtMs});
const unavailable=Object.fromEntries(ids.map(id=>[id,{state:'unknown'}]));
function harness({accounts={},bluesky=linked('bluesky'),legacy={ready:false},overrides={}}={}) {
  const calls=[];
  const data={
    [social]:{providers:ids.map(id=>accounts[id]??linked(id))},
    [oauth]:bluesky,
    [pinned]:legacy
  };
  const fetcher=async(path,options)=>{
    calls.push({path,...options});
    if (Object.hasOwn(overrides,path)) return overrides[path]();
    return Response.json(data[path]);
  };
  return {calls,read:options=>readComposerSocial({fetcher,now:()=>time,...options})};
}

test('missing media storage never promotes Pinterest or TikTok to a sendable account',async()=>{
  const accounts=Object.fromEntries(['pinterest','tiktok'].map(id=>[id,{...linked(id),publishingEnabled:false,mediaUnavailable:true}]));
  const {read}=harness({accounts});
  assert.deepEqual(await read(),{
    bluesky:summary('bluesky'),pinterest:{state:'storage'},threads:summary('threads'),reddit:summary('reddit'),tiktok:{state:'storage'}
  });
});

test('reads only the two same-origin status endpoints and exposes only display fields',async()=>{
  const {calls,read}=harness({accounts:{pinterest:{...linked('pinterest'),publishingEnabled:false}}});
  assert.deepEqual(await read(),{
    bluesky:summary('bluesky'),pinterest:summary('pinterest','profile'),
    threads:summary('threads'),reddit:summary('reddit'),tiktok:summary('tiktok')
  });
  assert.deepEqual(calls.map(c=>c.path),[social,oauth]);
  assert.ok(calls.every(c=>c.method==='GET' && c.credentials==='same-origin' && c.cache==='no-store' &&
    c.redirect==='error' && !c.body && c.headers['X-Planner-Request']==='1'));
});

test('missing configuration, unlinked, expired, unavailable and profile-only states stay distinct',async()=>{
  const {calls,read}=harness({accounts:{
    tiktok:stage('tiktok','ready'),threads:stage('threads','unavailable'),reddit:stage('reddit','not_configured'),
    pinterest:{...linked('pinterest'),stage:'expired'}
  },bluesky:{...linked('bluesky'),publishingEnabled:false}});
  assert.deepEqual(await read(),{bluesky:summary('bluesky','profile'),tiktok:{state:'login'},threads:{state:'unknown'},
    reddit:{state:'setup'},pinterest:{state:'renew'}});
  assert.equal(calls.length,2);
});

test('the clock is checked after reading, and stale accounts never keep names or trigger a refresh',async()=>{
  for (const [current,state] of [[expiresAtMs,'renew'],[expiresAtMs+1,'renew'],[NaN,'unknown']]) {
    const {calls,read}=harness();
    for(const entry of Object.values(await read({now:()=>current}))) assert.deepEqual(entry,{state});
    assert.deepEqual(calls.map(c=>c.path),[social,oauth]);
  }
});

test('a pinned handle is accepted only with no OAuth configuration and a valid non-OAuth publisher',async()=>{
  const bluesky=stage('bluesky','not_configured');
  for(const [legacy,expected] of [
    [{ready:true,handle:'atelier.bsky.social',token:'hidden'},{state:'ready',label:'@atelier.bsky.social'}],
    [{ready:false},{state:'setup'}],
    [{ready:true,oauth:true,handle:'atelier.bsky.social'},{state:'unknown'}],
    [{ready:'true',handle:'atelier.bsky.social'},{state:'unknown'}],
    [{ready:true,handle:'https://other.invalid'},{state:'unknown'}],
    [{ready:true,handle:'x'.repeat(64)+'.test'},{state:'unknown'}]
  ]){
    const {calls,read}=harness({bluesky,legacy});
    assert.deepEqual((await read()).bluesky,expected);
    assert.deepEqual(calls.map(c=>c.path),[social,oauth,pinned]);
    assert.ok(calls.every(c=>c.method==='GET'));
  }
  for(const [row,state] of [[stage('bluesky','ready'),'login'],[stage('bluesky','unavailable'),'unknown'],
      [{...linked('bluesky'),stage:'expired'},'renew'],[{...linked('bluesky'),publishingEnabled:'true'},'unknown']]){
    const {calls,read}=harness({bluesky:row,legacy:{ready:true,handle:'other.example'}});
    assert.deepEqual((await read()).bluesky,{state});
    assert.deepEqual(calls.map(c=>c.path),[social,oauth]);
  }
});

test('malformed or offline endpoints do not hide unrelated account status',async()=>{
  for (const fail of [()=>{throw Error('offline');},()=>Response.json({},{status:503}),()=>Response.json({})]){
    const shared=harness({overrides:{[social]:fail}});
    assert.deepEqual(await shared.read(),{...unavailable,bluesky:summary('bluesky')});
    for(const endpoint of [oauth,pinned]){
      const {read}=harness({bluesky:stage('bluesky','not_configured'),overrides:{[endpoint]:fail}});
      const result=await read();
      assert.deepEqual(result.bluesky,{state:'unknown'});
      for(const id of ids) assert.deepEqual(result[id],summary(id));
    }
  }
});

test('only plain account labels can reach the composer',async()=>{
  const tiktok=linked('tiktok');
  for (const label of ['<b>Atelier</b>',tiktok.connection.id,'\ud800',' Studio ','a\u2028b']) {
    const {read}=harness({accounts:{tiktok:{...tiktok,connection:{...tiktok.connection,label}}}});
    const result=await read();
    assert.deepEqual(result.tiktok,{state:'unknown'});
    assert.deepEqual(result.reddit,summary('reddit'));
  }
});

test('cancelled reads do not emit stale status or start legacy lookups',async()=>{
  const controller=new AbortController();
  const {calls,read}=harness({overrides:{[oauth]:()=>{
    controller.abort();
    return Response.json(stage('bluesky','not_configured'));
  }}});
  const cancelled={...unavailable,bluesky:{state:'unknown'}};
  assert.deepEqual(await read({signal:controller.signal}),cancelled);
  assert.deepEqual(await read({signal:controller.signal}),cancelled);
  assert.deepEqual(calls.map(c=>c.path),[social,oauth]);
});
