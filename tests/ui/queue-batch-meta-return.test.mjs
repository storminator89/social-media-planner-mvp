import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {initMetaPage} from '../../public/meta.js';
import {rememberPost} from '../../public/meta-handoff.js';
import {consumeBatchLogin} from '../../public/queue-batch-return.js';
import {rememberBatchLogin} from '../../public/queue-batch-login.js';

const origin='https://planner.example',queue='/#queue?post=atelier',oauth='/api/providers/meta/oauth/';
const now=1780000000000;
const html=readFileSync(new URL('../../public/meta.html',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const pages=[
  {pageId:'201',pageName:'Nur Facebook',instagramAccountId:null,instagramUsername:null},
  {pageId:'202',pageName:'Atelier',instagramAccountId:'303',instagramUsername:'atelier'}
];

function fixture(t,{provider='facebook',direct=false,outcome='choose',path,age=0,blocked=false,failed=false}={}){
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const calls=[],visits=[],cleaned=[],events={},values=new Map();
  const location=new URL(queue,origin);
  location.replace=href=>{
    if(blocked)throw Error('Navigation unavailable');
    visits.push(href);
    location.href=new URL(href,origin).href;
  };
  const browser={location,addEventListener(name,fn){events[name]=fn;},
    history:{replaceState(_data,_title,href){cleaned.push(href);location.href=new URL(href,origin).href;}},
    sessionStorage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)}
  };
  browser.top=browser;
  const ref={postId:'atelier',provider,channelId:provider,revision:4};
  assert.ok(rememberBatchLogin(browser,{...ref,route:direct?'instagram':'start',
    scheduledAt:new Date(now+3600000).toISOString(),timezone:'Europe/Berlin'},now-age));
  location.href=new URL(path??'/meta.html?'+(direct?'instagram':'meta')+'='+outcome,origin).href;
  const controls=Object.fromEntries([...html.matchAll(/id="meta-([\w-]+)"/g)].map(([,name])=>[name,{
    id:'meta-'+name,dataset:{},options:[{},{}],children:[],addEventListener(){},focus(){},
    append(node){this.children.push(node);},replaceChildren(...nodes){this.children=nodes;},
    querySelector(){return {setAttribute(){},focus(){}};},removeAttribute(){},hasAttribute(){return false;}
  }]));
  controls.target.content={firstElementChild:{cloneNode(){
    const labels=[{},{parentElement:{remove(){}}}];
    return {labels,querySelectorAll:()=>labels};
  }}};
  const page={querySelectorAll:()=>Object.values(controls),createElement:()=>({})};
  let chosen=false;
  t.mock.method(globalThis,'fetch',async(url,{method,body})=>{
    calls.push([method,url,body?JSON.parse(body):null]);
    if(method==='GET'&&url===oauth+'readiness')return Response.json({schemaVersion:1,provider:'meta',
      stage:'ready',canStart:true,canDisconnect:false,publishingEnabled:true,instagramPublishingEnabled:false,
      accountSelection:true,instagramDiscoveryEnabled:true,connection:null});
    if(method==='GET'&&url===oauth+'targets')return Response.json(chosen?{targets:[],expiresAtMs:null}:
      {targets:pages,expiresAtMs:now+60000});
    if(method==='POST'&&url===oauth+'targets'){
      chosen=true;
      return failed?Response.json({error:'META_TARGET_MISMATCH'},{status:409}):new Response(null,{status:204});
    }
    throw Error('Unexpected request');
  });
  function returned(result){
    assert.deepEqual(visits,[queue]);
    assert.deepEqual(consumeBatchLogin(browser,origin),{...ref,outcome:result,expiresAtMs:now-age+300000});
    assert.equal(consumeBatchLogin(browser,origin),null);
  }
  return {browser,controls,events,calls,visits,cleaned,values,returned,open:async()=>{initMetaPage(page,browser);await flush();}};
}

for(const [provider,direct,outcomes] of [
  ['facebook',false,['linked','cancelled','failed','permissions','no_targets']],
  ['instagram',false,['linked','no_instagram']],
  ['instagram',true,['linked','cancelled','failed']]
]){
  for(const outcome of outcomes)test('joint return before URL cleanup · '+provider+(direct?' direct ':' via Meta ')+outcome,async t=>{
    const f=fixture(t,{provider,direct,outcome});
    await f.open();
    f.returned(outcome);
    assert.deepEqual(f.cleaned,[]);
    assert.deepEqual(f.calls,[]);
  });
}

for(const [provider,cancel] of [['facebook',false],['instagram',false],['instagram',true]]){
  test('joint '+provider+' waits for explicit '+(cancel?'cancellation':'Page confirmation'),async t=>{
    const f=fixture(t,{provider});
    await f.open();
    assert.deepEqual(f.cleaned,['/meta.html']);
    assert.deepEqual(f.visits,[]);
    const buttons=f.controls['target-list'].children;
    const instagram=provider==='instagram';
    assert.deepEqual(buttons.map(b=>b.labels[0].textContent),instagram?['Atelier']:['Nur Facebook','Atelier']);
    assert.equal(f.controls['connection-status'].textContent,instagram?'Instagram-Konto wählen':'Facebook-Seite wählen');
    const reads=[['GET',oauth+'readiness',null],['GET',oauth+'targets',null]];
    assert.deepEqual(f.calls,reads);
    const action=cancel?f.controls['cancel-selection']:buttons[0];
    t.mock.timers.tick(5000);
    action.onclick();
    action.onclick();
    await flush();
    assert.deepEqual(f.calls,[...reads,['POST',oauth+'targets',cancel?{cancel:true}:{pageId:instagram?'202':'201'}]]);
    f.returned(cancel?'cancelled':'linked');
  });
}

for(const scenario of ['expired','navigation','failed','blocked']){
  test('joint Page selection falls back to Meta on '+scenario,async t=>{
    const f=fixture(t,{provider:'instagram',age:scenario==='expired'?299000:0,
      failed:scenario==='failed',blocked:scenario==='blocked'});
    await f.open();
    if(scenario==='expired')t.mock.timers.tick(1001);
    const [button]=f.controls['target-list'].children;
    button.onclick();
    if(scenario==='navigation')f.events.pagehide();
    await flush();
    assert.deepEqual(f.visits,[]);
    assert.deepEqual(f.calls.filter(([method])=>method!=='GET'),[['POST',oauth+'targets',{pageId:'202'}]]);
    assert.equal(f.controls['connection-status'].dataset.stage,'ready');
    assert.equal(f.values.size,0);
    if(scenario==='failed')assert.match(f.controls.return.textContent,/geändert/);
  });
}

test('a later individual login keeps the original single-post handoff',async t=>{
  const f=fixture(t,{outcome:'linked'});
  const hash='#planner=other&channel=facebook&revision=8';
  rememberPost(f.browser,hash);
  await f.open();
  assert.deepEqual(f.visits,[]);
  assert.deepEqual(f.cleaned,['/meta.html'+hash]);
  assert.equal(f.values.size,0);
  assert.ok(f.calls.every(([method])=>method==='GET'));
});

test('an expired Instagram picker keeps the advertised login type on a fresh manual click',async t=>{
  const f=fixture(t,{provider:'instagram'});
  await f.open();
  t.mock.timers.tick(60001);
  assert.ok(f.controls.targets.hidden);
  assert.equal(f.controls['connect-label'].textContent,'Instagram über Facebook verbinden');
  assert.ok(f.calls.every(([method])=>method==='GET'));
  await f.controls['ask-connect'].onclick();
  assert.deepEqual(f.calls.at(-1),['POST',oauth+'start',{target:'instagram'}]);
  assert.deepEqual(f.visits,[]);
  assert.equal(f.values.size,0);
});

test('an extra callback parameter cannot resume the joint event',async t=>{
  const f=fixture(t,{path:'/meta.html?meta=linked&post=atelier'});
  await f.open();
  assert.deepEqual(f.visits,[]);
  assert.deepEqual(f.cleaned,['/meta.html']);
  assert.equal(f.values.size,0);
  assert.ok(f.calls.every(([method])=>method==='GET'));
});

test('a blocked immediate return discards the staged Queue marker and keeps the Meta page usable',async t=>{
  const f=fixture(t,{outcome:'linked',blocked:true});
  await f.open();
  assert.deepEqual(f.visits,[]);
  assert.deepEqual(f.cleaned,['/meta.html']);
  assert.equal(f.values.size,0);
  assert.equal(f.controls['connection-status'].dataset.stage,'choose');
  assert.ok(f.calls.every(([method])=>method==='GET'));
});
