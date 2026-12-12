import assert from 'node:assert/strict';
import test from 'node:test';
import {
  forgetBatchLogin,consumeBatchLogin,takeMetaBatchLogin,continueMetaBatchLogin
} from '../../public/queue-batch-return.js';
import {rememberBatchLogin} from '../../public/queue-batch-login.js';

const origin='https://planner.example',key='takt.queue.batch-login';
const now=1780000000000,expiresAtMs=now+300000;
const upgrade={target:'instagram',connectionId:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,expiresAtMs:now+100000};
const postId='winter-1_A',queue='/#queue?post='+postId;
const base=provider=>({postId,channelId:provider,provider,revision:7});
const row=(provider,route='start')=>({...base(provider),route,
  scheduledAt:new Date(now+3600000).toISOString(),timezone:'Europe/Berlin'});
const hint=(provider,outcome)=>({...base(provider),expiresAtMs,outcome});

function tab(site=origin) {
  const entries=new Map();
  const browser={location:new URL('/#queue',site),opener:null,sessionStorage:{
    getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)
  }};
  return {browser,entries,go:path=>{browser.location.href=site+path;}};
}

test('batch login stores only the navigation reference, clears single-post hints and consumes once',()=>{
  for (const provider of ['threads','pinterest','linkedin']) for (const outcome of ['linked','cancelled','failed']) {
    const {browser,entries,go}=tab();
    for (const name of ['queue','meta','instagram']) entries.set('takt.'+name+'.login-post','older');
    assert.ok(rememberBatchLogin(browser,{...row(provider),text:'private',token:'secret',href:origin},now));
    assert.deepEqual([...entries],[[key,JSON.stringify({...base(provider),expiresAtMs,route:'start'})]]);
    go('/?'+provider+'='+outcome+'#connections');
    assert.deepEqual(consumeBatchLogin(browser,origin,expiresAtMs-1),hint(provider,outcome));
    assert.equal(entries.size,0);
    assert.equal(consumeBatchLogin(browser,origin,expiresAtMs-1),null);
  }
});

test('wrong provider or noncanonical callback consumes the hint without a return',()=>{
  for (const path of ['/?linkedin=linked#connections','/?threads=linked','/?threads=linked#connections?x',
    '/?threads=linked&threads=linked#connections','/?threads=%6cinked#connections','/?threads=unknown#connections',
    '/?threads=linked&token=secret#connections','/meta.html?meta=linked',queue]) {
    const {browser,go}=tab();
    assert.ok(rememberBatchLogin(browser,row('threads'),now));
    go(path);
    assert.equal(consumeBatchLogin(browser,origin,now),null,path);
    go('/?threads=linked#connections');
    assert.equal(consumeBatchLogin(browser,origin,now),null);
  }
});

test('Meta callback binds provider and route, discards grant data, stages only the original outcome',()=>{
  for (const [provider,route,path,outcome] of [
    ['facebook','start','meta=permissions#_','permissions'],['facebook','start','meta=no_targets','no_targets'],
    ['instagram','start','meta=linked#_=_','linked'],['instagram',upgrade,'meta=no_instagram','no_instagram'],
    ['instagram','instagram','instagram=cancelled#_','cancelled'],['instagram','instagram','instagram=failed','failed']
  ]) {
    const {browser,entries,go}=tab();
    assert.ok(rememberBatchLogin(browser,row(provider,route),now));
    assert.deepEqual(JSON.parse(entries.get(key)),{...base(provider),expiresAtMs,route:route===upgrade?'upgrade':route});
    go('/meta.html?'+path);
    const ref=takeMetaBatchLogin(browser,origin,now+1000);
    assert.deepEqual(ref,hint(provider,outcome));
    assert.ok(Object.isFrozen(ref));
    assert.equal(entries.size,0);
    assert.equal(continueMetaBatchLogin(browser,ref,outcome,now+2000),queue);
    go(queue);
    assert.deepEqual(consumeBatchLogin(browser,origin,expiresAtMs-1),hint(provider,outcome));
    assert.equal(continueMetaBatchLogin(browser,ref,outcome,now+3000),null);
    assert.equal(consumeBatchLogin(browser,origin,expiresAtMs-1),null);
  }
});

test('only the same tab and object may finish Page selection within the original time limit',()=>{
  for (const outcome of ['linked','cancelled','failed']) {
    const {browser,go}=tab();
    assert.ok(rememberBatchLogin(browser,row('instagram'),now));
    go('/meta.html?meta=choose');
    const ref=takeMetaBatchLogin(browser,origin,now+60000);
    assert.deepEqual(ref,hint('instagram','choose'));
    go('/meta.html');
    const other=tab();
    other.go('/meta.html');
    assert.equal(continueMetaBatchLogin(other.browser,ref,outcome,now+90000),null);
    assert.equal(continueMetaBatchLogin(browser,{...ref},outcome,now+90000),null);
    assert.equal(continueMetaBatchLogin(browser,ref,outcome,expiresAtMs-1),queue);
    go(queue);
    assert.equal(consumeBatchLogin(browser,origin,expiresAtMs),null);
  }
});

test('rejects mismatched Meta login methods, unexpected fragments and unstaged returns',()=>{
  for (const [provider,route,path] of [
    ['facebook','start','instagram=linked'],['facebook','start','meta=no_instagram'],
    ['instagram','instagram','meta=linked'],['instagram','instagram','instagram=choose'],
    ['instagram',upgrade,'meta=choose'],['instagram','start','meta=linked#token'],
    ['instagram','start','meta=linked&meta=failed'],['instagram','start','meta=linked&code=secret']
  ]) {
    const {browser,go}=tab();
    assert.ok(rememberBatchLogin(browser,row(provider,route),now));
    go('/meta.html?'+path);
    assert.equal(takeMetaBatchLogin(browser,origin,now),null,path);
    assert.ok(rememberBatchLogin(browser,row(provider,route),now));
    go(queue);
    assert.equal(consumeBatchLogin(browser,origin,now),null);
  }
});

test('no staging after expiry, explicit reset, a changed page, a newer login or a forged success',()=>{
  for (const scenario of ['expired','reset','changed','single','new','forged','otherPost']) {
    const {browser,entries,go}=tab();
    assert.ok(rememberBatchLogin(browser,row('facebook'),now));
    go('/meta.html?meta=cancelled');
    const ref=takeMetaBatchLogin(browser,origin,now);
    if (scenario==='reset') forgetBatchLogin(browser);
    if (scenario==='changed') go('/meta.html?meta=linked');
    if (scenario==='single') entries.set('takt.meta.login-post','newer');
    if (scenario==='new') assert.ok(rememberBatchLogin(browser,row('pinterest'),now));
    const path=continueMetaBatchLogin(browser,ref,scenario==='forged'?'linked':'cancelled',scenario==='expired'?expiresAtMs:now);
    assert.equal(path,scenario==='otherPost'?queue:null,scenario);
    if (scenario==='otherPost') {
      go(queue+'2');
      assert.equal(consumeBatchLogin(browser,origin,now),null);
    }
    if (scenario==='new') {
      go('/?pinterest=linked#connections');
      assert.deepEqual(consumeBatchLogin(browser,origin,now),hint('pinterest','linked'));
    }
  }
});

test('requires a standard scheduled channel and a valid non-expired login method',()=>{
  const {browser,entries}=tab();
  for (const patch of [row('x'),row('reddit'),row('facebook','instagram'),row('facebook',upgrade),
    row('instagram','upgrade'),row('instagram',{...upgrade,expiresAtMs:now}),row('instagram',{...upgrade,connectionId:'wrong'}),
    {postId:'a&post=b'},{postId:'a'.repeat(101)},{channelId:'special'},{revision:-1},{revision:'7'},
    {scheduledAt:null},{scheduledAt:new Date(now+59999).toISOString()},{timezone:'wrong'}]) {
    assert.equal(rememberBatchLogin(browser,{...row('threads'),...patch},now),false);
    assert.equal(entries.size,0);
  }
});

test('blocked storage, stale data, competing hints, openers and unsafe origins cannot trigger a return',()=>{
  for (const site of ['http://planner.example','https://127.0.0.1','https://planner.local','https://planner.example:1234']) {
    assert.equal(rememberBatchLogin(tab(site).browser,row('threads'),now),false,site);
  }
  for (const scenario of ['opener','origin','blocked','single','invalid','altered','clock','expiry']) {
    const {browser,entries,go}=tab();
    assert.ok(rememberBatchLogin(browser,row('threads'),now));
    go('/?threads=linked#connections');
    if (scenario==='opener') browser.opener={};
    if (scenario==='origin') browser.location.href='https://other.example/?threads=linked#connections';
    if (scenario==='blocked') Object.defineProperty(browser,'sessionStorage',{get(){throw Error('disabled');}});
    if (scenario==='single') entries.set('takt.queue.login-post','newer');
    if (scenario==='invalid') entries.set(key,'{');
    if (scenario==='altered') entries.set(key,JSON.stringify({...JSON.parse(entries.get(key)),href:origin}));
    assert.equal(consumeBatchLogin(browser,origin,scenario==='expiry'?expiresAtMs:scenario==='clock'?now-1:now),null,scenario);
    if (scenario==='blocked'||scenario==='opener') assert.equal(rememberBatchLogin(browser,row('threads'),now),false);
  }
});

test('a failed storage read never leaves a usable return hint',()=>{
  for (const action of ['write','take','stage']) {
    const {browser,entries,go}=tab();
    const failRead=()=>{
      const read=browser.sessionStorage.getItem;
      browser.sessionStorage.getItem=k=>{
        if (k===key && entries.has(k)) throw Error('Read failed');
        return read(k);
      };
    };
    if (action==='write') failRead();
    assert.equal(rememberBatchLogin(browser,row('facebook'),now),action!=='write');
    go('/meta.html?meta=linked');
    if (action==='take') failRead();
    const ref=takeMetaBatchLogin(browser,origin,now);
    if (action==='stage') {
      assert.ok(ref);
      failRead();
      assert.equal(continueMetaBatchLogin(browser,ref,'linked',now),null);
    } else assert.equal(ref,null);
    assert.equal(entries.has(key),false);
  }
});
