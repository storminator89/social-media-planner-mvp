import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captureBatchConnection,startBatchConnection,rememberBatchLogin} from '../../public/queue-batch-login.js';

const origin='https://studio.example';
const check='/api/planner/revision',read='/api/providers/social/readiness',start='/api/providers/threads/oauth/start';

function fixture(){
  const time=Date.now();
  const row=Object.freeze({provider:'threads',channelId:'threads',route:'start',postId:'abc',revision:4,
    scheduledAt:new Date(time+3600000).toISOString(),timezone:'Europe/Berlin'});
  const data=new Map(),calls=[],moves=[];
  const browser=Object.assign(new EventTarget(),{document:new EventTarget(),location:{origin,href:origin+'/#queue'},
    history:{replaceState(_state,_title,href){browser.location.href=origin+href;moves.push(href);}},
    sessionStorage:{getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)}});
  browser.top=browser;
  const controller=new AbortController();
  const url='https://threads.com/oauth/authorize?'+new URLSearchParams({
    client_id:'example123',scope:'threads_basic,threads_content_publish',response_type:'code',
    redirect_uri:origin+'/api/providers/threads/oauth/callback',state:'B'.repeat(43)});
  const fetcher=async(path,init)=>{
    calls.push(path);
    if(path===check)return Response.json({revision:4});
    if(path===read)return Response.json({providers:['threads','reddit','pinterest','tiktok'].map(provider=>({
      provider,stage:'ready',connection:null,publishingEnabled:true
    }))});
    if(path===start){
      assert.equal(init.body,'{}');
      return Response.json({authorizationUrl:url,expiresAtMs:Date.now()+240000});
    }
    throw Error('unexpected path');
  };
  const connect=(options={})=>startBatchConnection(row,{signal:controller.signal,browser,current:value=>value===row,fetcher,...options});
  const capture=(options={})=>{
    assert.ok(rememberBatchLogin(browser,row,time));
    browser.location.href=origin+'/?threads=linked#connections';
    return captureBatchConnection(browser,{fetcher,now:()=>time,...options});
  };
  const snapshot={batchLoaded:true,plannerState:{revision:4}};
  const opened=[];
  const actions={current:value=>value===snapshot,open:ref=>{opened.push(ref);return true;},unavailable:()=>opened.push('unavailable')};
  return {browser,row,controller,connect,capture,moves,data,calls,time,fetcher,url,opened,snapshot,actions};
}

test('the chosen provider is checked between two revision reads and can only leave a short-lived navigation hint',async()=>{
  const h=fixture();
  assert.ok(await h.connect());
  assert.equal(h.browser.location.href,h.url);
  assert.deepEqual(h.calls,[check,read,start,check]);
  assert.equal(h.data.size,1);
  const ref=JSON.parse(h.data.get('takt.queue.batch-login'));
  assert.equal(ref.postId,h.row.postId);
  assert.equal(ref.provider,'threads');
  assert.deepEqual(Object.keys(ref).sort(),['channelId','expiresAtMs','postId','provider','revision','route']);
});

test('plan changes before or after consent preparation, disabled storage, navigation failure and cancellation do not redirect',async()=>{
  for(const reason of ['before','after','cancel','hide','blocked','opener','invalid','timeout','navigation']){
    const h=fixture();
    if(reason==='opener')h.browser.opener={};
    if(reason==='blocked')h.browser.sessionStorage.setItem=()=>{throw Error();};
    if(reason==='navigation')Object.freeze(h.browser.location);
    let checks=0;
    const fetcher=async(path,init)=>{
      if(path===check && ++checks===(reason==='before'?1:reason==='after'?2:0))return Response.json({revision:5});
      if(reason==='timeout')return new Promise(()=>{});
      if(path===start){
        if(reason==='cancel')h.controller.abort();
        if(reason==='hide')h.browser.document.hidden=true;
        if(reason==='invalid')return Response.json({authorizationUrl:'https://invalid.example/',expiresAtMs:Date.now()+90000});
      }
      return h.fetcher(path,init);
    };
    assert.equal(await h.connect({fetcher,timeoutMs:reason==='timeout'?8:3000}),false,reason);
    assert.equal(h.browser.location.href,origin+'/#queue',reason);
    assert.equal(h.data.size,0,reason);
    if(['before','opener','timeout'].includes(reason))assert.ok(!h.calls.includes(start));
  }
});

test('a consumed return waits for a complete queue snapshot and exact revision, once',async()=>{
  const h=fixture(),capture=h.capture();
  assert.deepEqual(h.moves,['/#queue?post=abc']);
  assert.equal(h.data.size,0);
  assert.equal(captureBatchConnection(h.browser),null);
  assert.equal(await capture.resume(Promise.resolve(h.snapshot),h.actions),true);
  assert.equal(await capture.resume(h.snapshot,h.actions),false);
  assert.deepEqual(h.calls,[check]);
  assert.equal(h.opened.length,1);
  assert.equal(h.opened[0].channelId,'threads');
  assert.equal(capture.active,false);
});

test('returning users retain control over delayed reads, expired hints, changes and missing history',async()=>{
  for(const reason of ['input','wheel','pointerdown','keydown','hashchange','popstate','visibilitychange','timeout','stale','changed','partial','expired']){
    const h=fixture();
    let now=h.time;
    const capture=h.capture({now:()=>now,timeoutMs:reason==='timeout'?10:2000,fetcher:async(...args)=>{
      if(reason==='timeout')return new Promise(()=>{});
      if(reason==='changed')return Response.json({revision:9});
      if(reason==='expired')now+=300000;
      (reason==='visibilitychange'?h.browser.document:h.browser).dispatchEvent(new Event(reason));
      return h.fetcher(...args);
    }});
    if(reason==='stale')h.snapshot.plannerState.revision=7;
    if(reason==='partial')h.snapshot.batchLoaded=false;
    assert.equal(await capture.resume(h.snapshot,h.actions),false,reason);
    assert.deepEqual(h.opened,['changed','stale'].includes(reason)?['unavailable']:[],reason);
    assert.equal(capture.active,false);
  }
});
