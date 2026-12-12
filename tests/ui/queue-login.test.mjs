import test from 'node:test';
import assert from 'node:assert/strict';
import {consumeQueueLogin,forgetQueueLogin,queueLoginProviders,readQueueLogins,rememberQueueLogin,startQueueLogin} from '../../public/queue-login.js';
import {restorePost} from '../../public/meta-handoff.js';

const origin='https://planner.example', now=1780000000000;
const ref={provider:'threads',postId:'example-1',channelId:'threads',revision:4};
function tab(path='/?threads=linked#connections') {
  const values=new Map();
  return {values,location:{origin,href:origin+path},sessionStorage:{
    getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)
  }};
}

for(const provider of ['threads','bluesky','pinterest','reddit','linkedin','tiktok','youtube']){
  test(provider+' consumes a one-time navigation hint without credentials or content',()=>{
    const browser=tab('/?'+provider+'=linked#connections');
    const selected={...ref,provider,channelId:'selected'};
    rememberQueueLogin(browser,{...selected,route:'start',url:'https://example.invalid/',text:'private',token:'example'},now);
    assert.deepEqual(JSON.parse([...browser.values.values()][0]),{...selected,expiresAtMs:now+300000});
    assert.deepEqual(consumeQueueLogin(browser,origin,now+299999),selected);
    assert.equal(browser.values.size,0);
    assert.equal(consumeQueueLogin(browser,origin,now+299999),null);
  });
}

test('return rejects replay, wrong provider, cancellation, stale references and other origins or tabs',()=>{
  for(const path of ['/?reddit=linked#connections','/?threads=cancelled#connections','/?threads=unconfirmed#connections',
      '/?threads=linked&threads=linked#connections','/?threads=linked&next=other#connections','/?threads=linked#queue',
      '/?threads=linked','/other?threads=linked#connections','/#connections']){
    const browser=tab(path);
    rememberQueueLogin(browser,ref,now);
    assert.equal(consumeQueueLogin(browser,origin,now),null,path);
    assert.equal(browser.values.size,0);
  }
  for(const mutate of [b=>{b.opener={};},b=>{b.location.href='https://elsewhere.example/?threads=linked#connections';},
    b=>{b.values.set([...b.values.keys()][0],'{');},b=>{b.values.set([...b.values.keys()][0],'x'.repeat(513));},forgetQueueLogin]){
    const browser=tab();
    rememberQueueLogin(browser,ref,now);
    mutate(browser);
    assert.equal(consumeQueueLogin(browser,origin,now),null);
  }
  for(const time of [now-1,now+300000,now+300001,Infinity,NaN]){
    const browser=tab();
    rememberQueueLogin(browser,ref,now);
    assert.equal(consumeQueueLogin(browser,origin,time),null);
  }
});

test('invalid queue buttons and disabled storage cannot restore an older draft',()=>{
  for(const patch of [{provider:'x'},{provider:'__proto__'},{channelId:'a&b'},{postId:'a/b'},{revision:'2'},{revision:-1}]){
    const browser=tab();
    rememberQueueLogin(browser,ref,now);
    rememberQueueLogin(browser,{...ref,...patch},now);
    assert.equal(browser.values.size,0);
  }
  const browser={get sessionStorage(){throw Error('disabled');}};
  rememberQueueLogin(browser,ref,now);
  assert.equal(consumeQueueLogin(browser,origin,now),null);
});

test('Meta returns to its own review with the matching provider and optional Page selection',()=>{
  for(const [provider,route,outcome] of [['facebook','start','linked'],['instagram','start','choose'],['instagram','instagram','linked']]){
    const direct=route==='instagram';
    const browser=tab('/meta.html?'+(direct?'instagram':'meta')+'='+outcome);
    rememberQueueLogin(browser,{...ref,provider,channelId:provider,route,text:'private'});
    const url=new URL(browser.location.href);
    const raw=[...browser.values.values()][0];
    assert.deepEqual(Object.keys(JSON.parse(raw)).sort(),['channelId','expiresAtMs','id','revision']);
    restorePost(browser,url,outcome,direct);
    assert.equal(url.hash,'#planner=example-1&channel='+provider+'&revision=4');
    assert.equal(browser.values.size,0);
  }
});

test('only relevant channels of active drafts and plans need login checks',()=>{
  const channels=['threads','pinterest','tiktok','youtube','bluesky','x','facebook','instagram','reddit'].map(id=>({id,enabled:id!=='youtube'}));
  channels.push({id:'career',platform:'linkedin'});
  const state={channels,posts:[
    {status:'draft',channels:['threads','threads','pinterest','tiktok','youtube','career']},
    {status:'scheduled',channels:['bluesky','x','threads']},
    {status:'draft',channels:['facebook'],planningStatus:{kind:'review'}},
    {status:'archived',channels:['instagram']},{status:'idea',channels:['reddit']}
  ]};
  assert.deepEqual(queueLoginProviders(state,{readyProviders:['tiktok'],renewableProviders:[{provider:'pinterest'}]}),
    ['threads','linkedin','bluesky']);
});

test('isolated local checks cannot start login, and unrelated or invalid actions never read a provider',async()=>{
  const seen=[];
  const opts={siteOrigin:origin,fetcher:async(path,options)=>{
    seen.push([path,options.method]);
    if(path!=='/api/providers/social/readiness') throw Error('unavailable');
    const providers=['threads','pinterest','reddit','tiktok'].map(provider=>({provider,stage:'ready',connection:null,publishingEnabled:true}));
    return Response.json({providers});
  }};
  assert.deepEqual(await readQueueLogins(['x','mastodon'],opts),{});
  for(const [provider,route] of [['x','start'],['mastodon','start'],['facebook','instagram'],['youtube','linked'],['threads','fake']])
    await assert.rejects(startQueueLogin({provider,route},opts));
  assert.deepEqual(seen,[]);
  assert.deepEqual(await readQueueLogins(['facebook','youtube','threads','reddit'],opts),{threads:'start',reddit:'start'});
  assert.deepEqual(seen.sort(),[['/api/providers/meta/oauth/readiness','GET'],['/api/providers/social/readiness','GET'],
    ['/api/providers/youtube/oauth/readiness','GET']]);
});

test('Instagram upgrade resumes a single saved variant on cancellation without persisting Facebook identity',()=>{
  const route={target:'instagram',connectionId:'df51333b-bd96-4bb5-b166-553701ac580d',revision:2,expiresAtMs:1796000060000};
  for (const outcome of ['linked','cancelled','no_instagram','failed']){
    const browser=tab('/meta.html?meta='+outcome);
    rememberQueueLogin(browser,{...ref,provider:'instagram',channelId:'photo-feed',route,text:'private'});
    const saved=JSON.parse([...browser.values.values()][0]);
    assert.deepEqual(Object.keys(saved).sort(),['channelId','expiresAtMs','id','revision','upgrade']);
    assert.equal(saved.upgrade,true);
    const url=new URL(browser.location.href);
    restorePost(browser,url,outcome,false);
    assert.equal(url.hash,'#planner=example-1&channel=photo-feed&revision=4');
    const replay=new URL(browser.location.href);
    restorePost(browser,replay,outcome,false);
    assert.equal(replay.hash,'');
  }
  for(const provider of ['facebook','instagram']){
    const browser=tab('/meta.html?meta=cancelled');
    rememberQueueLogin(browser,{...ref,provider,channelId:provider,route:'start'});
    const url=new URL(browser.location.href);
    restorePost(browser,url,'cancelled',false);
    assert.equal(url.hash,'');
  }
});
