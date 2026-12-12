import test from 'node:test';
import assert from 'node:assert/strict';
import {blueskyPublishRoute,consumeBlueskyLogin,forgetBlueskyLogin,loadBlueskyPublisher,startBlueskyPublisherLogin} from '../../public/bluesky-login.js';
import {consumeQueueLogin,rememberQueueLogin} from '../../public/queue-login.js';

const siteOrigin='https://planner.example', time=1796000000000;
const page='/bluesky-publish.html', draft=page+'#planner=winter&channel=blue&revision=17';
const receipt=page+'#receipt='+'a'.repeat(43), callback='/?bluesky=linked#connections';
const source={postId:'winter',channelId:'blue',revision:17};
const provider='bluesky', handle='atelier.bsky.social';
const root='/api/providers/bluesky/', login=root+'oauth/readiness', start=root+'oauth/start', readiness=root+'publishing/readiness';
const oauth={provider,stage:'ready',publishingEnabled:true,connection:null};
const connection={id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,label:'@'+handle,expiresAtMs:time+60000};
const grant={authorizationUrl:'https://bsky.social/oauth/authorize?'+new URLSearchParams({
  client_id:'https://api.example/bluesky-client-metadata.json',request_uri:'urn:ietf:params:oauth:request_uri:request_1'
}),expiresAtMs:time+300000};

function setup(path=page,options={}) {
  const values=new Map(),calls=[];
  const browser={location:new URL(siteOrigin+path),document:{hidden:false},top:{location:{}},sessionStorage:{
    getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)
  }};
  const fetcher=async(path,init)=>{
    calls.push({path,...init});
    if (path===readiness) return Response.json(options.publisher??{ready:false});
    if (path===login) return Response.json({...oauth,...options.oauth});
    if (path===start) return options.start?options.start(browser):Response.json(grant);
    throw Error('Unexpected request');
  };
  return {browser,values,calls,read:()=>loadBlueskyPublisher({fetcher,siteOrigin,receipt:blueskyPublishRoute(browser.location)?.receipt}),
    begin:signal=>startBlueskyPublisherLogin(browser,{fetcher,now:()=>time,signal})};
}

test('a configured app password, active OAuth and existing receipts never trigger another login check',async()=>{
  for (const patch of [{},{oauth:true}]) {
    const h=setup(draft,{publisher:{ready:true,handle,...patch}});
    assert.deepEqual(await h.read(),{stage:'linked',handle});
    assert.deepEqual(h.calls.map(c=>c.path),[readiness]);
  }
  const h=setup(receipt);
  assert.deepEqual(await h.read(),{stage:'receipt'});
  await assert.rejects(h.begin());
  assert.deepEqual(h.calls.map(c=>c.path),[readiness]);
  assert.equal(h.browser.top.location.href,undefined);
});

test('the publisher distinguishes login, renewal, profile-only and missing setup with two local GETs',async()=>{
  for (const [status,stage] of [
    [{},'ready'],[{stage:'expired',connection:{...connection,expiresAtMs:time-1}},'expired'],
    [{publishingEnabled:false},'profile'],[{stage:'linked',connection,publishingEnabled:false},'profile'],
    [{stage:'not_configured',publishingEnabled:false},'setup']
  ]) {
    const h=setup(draft,{oauth:status});
    assert.deepEqual(await h.read(),{stage});
    assert.deepEqual(h.calls.map(c=>c.path),[readiness,login]);
    assert.ok(h.calls.every(c=>c.method==='GET' && c.credentials==='same-origin' && c.redirect==='error' && !c.body));
    assert.equal(h.values.size,0);
  }
  for(const options of [
    {publisher:{ready:true,handle:'<script>'}},{publisher:{ready:'yes'}},{publisher:{ready:false,handle}},
    {oauth:{stage:'unavailable'}},{oauth:{stage:'linked',connection}},{oauth:{stage:'expired',connection:null}}
  ]) await assert.rejects(setup(page,options).read());
});

test('an explicit click rechecks the grant and uses only the existing Queue handoff for a saved variant',async()=>{
  const h=setup(draft);
  assert.deepEqual(blueskyPublishRoute(h.browser.location),{source});
  await h.read();
  await h.begin();
  assert.deepEqual(h.calls.map(c=>c.path),[readiness,login,login,start]);
  assert.equal(h.calls.at(-1).method,'POST');
  assert.equal(h.calls.at(-1).body,'{}');
  assert.equal(h.browser.top.location.href,grant.authorizationUrl);
  assert.equal(h.values.size,1);
  assert.deepEqual(JSON.parse([...h.values.values()][0]),{...source,provider,expiresAtMs:time+300000});
  h.browser.location=new URL(siteOrigin+callback);
  assert.deepEqual(consumeQueueLogin(h.browser,siteOrigin,time),{...source,provider});
  assert.equal(consumeBlueskyLogin(h.browser,siteOrigin,time),false);
  assert.equal(h.values.size,0);
});

test('the standalone return hint carries only an expiry and cannot resume a stale Queue item or run twice',async()=>{
  const h=setup();
  rememberQueueLogin(h.browser,{...source,provider},time);
  await h.begin();
  assert.deepEqual([...h.values.values()],[String(time+300000)]);
  h.browser.location=new URL(siteOrigin+callback);
  assert.equal(consumeQueueLogin(h.browser,siteOrigin,time),null);
  assert.equal(consumeBlueskyLogin(h.browser,siteOrigin,time+299999),true);
  assert.equal(consumeBlueskyLogin(h.browser,siteOrigin,time+299999),false);
  assert.equal(h.values.size,0);
});

test('only an exact successful standalone callback in the original tab can resume the empty publisher',async()=>{
  const h=setup();
  await h.begin();
  const [[key,value]]=h.values;
  for (const [path,now,opener,stored] of [
    ['/?bluesky=cancelled#connections'],['/?bluesky=failed#connections'],['/?bluesky=linked&extra=1#connections'],
    ['/?threads=linked#connections'],['/?bluesky=linked#queue'],['/other'+callback],['https://other.example'+callback],
    [callback,time,{}],[callback,time-1],[callback,time+300000],[callback,NaN],[callback,time,null,' '+value],
    [callback,time,null,'https://other.example']
  ]) {
    h.browser.location=new URL(path,siteOrigin);
    h.browser.opener=opener;
    h.values.set(key,stored??value);
    assert.equal(consumeBlueskyLogin(h.browser,siteOrigin,now??time),false);
    assert.equal(h.values.size,0);
  }
  h.values.set(key,value);
  forgetBlueskyLogin(h.browser);
  assert.equal(h.values.size,0);
  Object.defineProperty(h.browser,'sessionStorage',{get:()=>{throw Error('Storage disabled');}});
  h.browser.location=new URL(siteOrigin+page);
  await h.begin();
  assert.equal(h.browser.top.location.href,grant.authorizationUrl);
  assert.equal(consumeBlueskyLogin(h.browser,siteOrigin,time),false);
});

test('invalid routes and a stale or profile-only login cannot start a new authorization',async()=>{
  for (const path of [page+'?next=abc',receipt+'&text=a',draft+'&channel=other',draft+'&text=abc',
      draft.replace('winter','..%2Fpost'),draft.replace('17','017'),draft.replace('17','-1'),page+'#unknown']) {
    const h=setup(path);
    assert.equal(blueskyPublishRoute(h.browser.location),null);
    await assert.rejects(h.begin());
    assert.equal(h.calls.length,0);
  }
  for(const oauth of [{publishingEnabled:false},{stage:'linked',connection},{stage:'unavailable'}]){
    const h=setup(draft,{oauth});
    await assert.rejects(h.begin());
    assert.deepEqual(h.calls.map(c=>c.path),[login]);
    assert.equal(h.browser.top.location.href,undefined);
  }
});

test('a rejected redirect, hidden or changed document, interrupted start and failed navigation cannot leave hints',async()=>{
  for (const invalid of ['url','expired','hidden','route','aborted','navigation']){
    const controller=new AbortController();
    const h=setup(draft,{start:browser=>{
      if (invalid==='url') return Response.json({...grant,authorizationUrl:grant.authorizationUrl+'&state=invalid'});
      if (invalid==='expired') return Response.json({...grant,expiresAtMs:time});
      if (invalid==='hidden') browser.document.hidden=true;
      if (invalid==='route') browser.location.hash='#planner=other&channel=blue&revision=17';
      if (invalid==='aborted') controller.abort();
      if (invalid==='navigation') Object.freeze(browser.top.location);
      return Response.json(grant);
    }});
    await assert.rejects(h.begin(controller.signal));
    assert.equal(h.browser.top.location.href,undefined);
    assert.equal(h.values.size,0);
    assert.deepEqual(h.calls.map(c=>c.path),[login,start]);
  }
});
