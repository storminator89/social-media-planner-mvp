import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {normalizeMastodonStatus,retryableMastodonProfile,requiresMastodonProfile} from '../../public/mastodon-status.js';
import {allowsMastodonWriteLogin,canStartMastodonPublishing,canStartMastodonProfile,readMastodonPublishing,
  renderHostedMastodon,mastodonAuthorizationURL} from '../../public/mastodon-account.js';
import {mastodonComposerAccount} from '../../public/mastodon-planning.js';
import {mastodonDraftHash,rememberMastodonDraft,takeMastodonDraft} from '../../public/mastodon-return.js';
import {takeMastodonReview} from '../../public/mastodon-review-intent.js';
import {parseHandoff} from '../../public/mastodon-handoff.js';

const origin='https://planner.example',instance='https://kanoa.de',account='studio_nord';
const profile={provider:'mastodon',instance,scope:'profile',phase:'declined',canStart:true,canPublish:false,recoveryVersion:3};
const writing={phase:'declined',account,canStart:true,canPublish:false,canRevoke:false,canRecover:true,
  recoveryPending:false,recoveryReady:false,accountMismatch:false,expired:false};
const needProfile={phase:'not_connected',canStart:false,canPublish:false,profileRequired:true};
const mastodon={phase:'ready',state:{phase:'linked',account}};
const ref={id:'post-44',revision:3},hash='#planner=post-44&revision=3';
const time=Date.now(),saved={...ref,expiresAtMs:time+300000};
const paths={profile:'/mastodon.html',publishing:'/mastodon-publish.html'};
const callback=(stage,outcome)=>new URL(paths[stage]+'?outcome='+outcome,origin);
const api=stage=>'/api/providers/mastodon/'+(stage==='profile'?'oauth/':'publishing/');
const startPath=stage=>api(stage)+(stage==='profile'?'start':'oauth/start');
const flush=()=>new Promise(setImmediate);

test('only an explicitly retryable profile can be offered again in Connections and the planner',()=>{
  const ready={phase:'ready',state:normalizeMastodonStatus(profile)};
  assert.equal(canStartMastodonProfile(ready),true);
  assert.match(renderHostedMastodon({mastodon:ready}),/data-mastodon-start/);
  assert.deepEqual(mastodonComposerAccount(profile,needProfile),{state:'login'});
  const stopped={...profile,canStart:false};
  assert.equal(canStartMastodonProfile({...ready,state:normalizeMastodonStatus(stopped)}),false);
  assert.deepEqual(mastodonComposerAccount(stopped,needProfile),{state:'manual'});
  for(const patch of [{phase:'authorization_outcome_unknown'},{phase:'registration_outcome_unknown'},
      {phase:'pending'},{phase:'recovery_pending'},{expired:true},{recoveryReady:true},{canRevoke:true}]){
    assert.throws(()=>normalizeMastodonStatus({...profile,...patch}));
    assert.equal(mastodonComposerAccount({...profile,...patch},needProfile).state,'unknown');
  }
  for(const patch of [{profileRequired:false},{canStart:true},{phase:'declined'},{expired:true},{recoveryPending:true}]){
    const status={...needProfile,...patch};
    assert.equal(requiresMastodonProfile(status),false);
    assert.notEqual(mastodonComposerAccount(profile,status).state,'login');
  }
});

test('the separate write grant requires the same confirmed account, no blockers and recovery still available',async()=>{
  const read=value=>readMastodonPublishing(mastodon,{siteOrigin:origin,fetcher:async()=>Response.json(value)});
  const status=await read(writing);
  assert.deepEqual(status,{phase:'available',account});
  assert.equal(canStartMastodonPublishing(mastodon,status),true);
  assert.match(renderHostedMastodon({mastodon,publishing:status}),/data-mastodon-publishing-start/);
  for(const patch of [{canRecover:false},{canRecover:undefined},{canStart:false},{account:'other'},{canPublish:true},
    {phase:'pending'},{phase:'not_connected'},{phase:'authorization_outcome_unknown'},{canRevoke:true},
    {profileRequired:true},{recoveryPending:true},{recoveryReady:true},{accountMismatch:true},{expired:true}]){
    const status=await read({...writing,...patch});
    assert.equal(canStartMastodonPublishing(mastodon,status),false);
    assert.doesNotMatch(renderHostedMastodon({mastodon,publishing:status}),/data-mastodon-publishing-start/);
  }
});

function tab(){
  const data=new Map();
  return {data,location:{origin},sessionStorage:{
    getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)
  }};
}

test('one deadline across two declines, both retries, profile success and the separate write callback',()=>{
  const browser=tab();
  rememberMastodonDraft(browser,'profile',ref,time);
  for(const [stage,start] of [['profile',time+60000],['publishing',time+200000]]){
    let declined;
    assert.equal(takeMastodonDraft(browser,stage,callback(stage,'cancelled'),start,(id,draft)=>{
      assert.equal(id,ref.id);
      declined=draft;
    }),null);
    assert.deepEqual(declined,saved);
    assert.ok(Object.isFrozen(declined));
    assert.equal(browser.data.size,0);
    rememberMastodonDraft(browser,stage,declined,start+100);
    const linked=takeMastodonDraft(browser,stage,callback(stage,'linked'),start+200);
    assert.deepEqual(linked,saved);
    if(stage==='profile'){
      rememberMastodonDraft(browser,'handoff',linked,start+300);
      const next=new URL(paths.publishing+hash,origin);
      const carried=takeMastodonDraft(browser,'handoff',next,start+400);
      assert.deepEqual(carried,saved);
      assert.equal(takeMastodonDraft(browser,'handoff',next,start+400),null);
      rememberMastodonDraft(browser,'publishing',carried,start+500);
    }
  }
  assert.equal(browser.data.size,0);
  for(const stage of ['profile','publishing','handoff']){
    rememberMastodonDraft(browser,stage,saved,saved.expiresAtMs);
    assert.equal(browser.data.size,0);
    rememberMastodonDraft(browser,stage,saved,time-1);
    assert.equal(browser.data.size,0);
  }
});

test('cross-grant deadline is bound to the exact handoff, never an OAuth callback or another post',()=>{
  const page=paths.publishing;
  for(const suffix of [page,page+'?outcome=linked',page+'?outcome=cancelled',page+hash+'&extra',
    page+'#planner=other&revision=3',page+'#planner=post-44&revision=4','https://foreign.example'+page+hash]){
    const browser=tab();
    rememberMastodonDraft(browser,'handoff',saved,time);
    assert.equal(takeMastodonDraft(browser,'handoff',new URL(suffix,origin),time),null);
    assert.equal(browser.data.size,0);
  }
  const browser=tab();
  rememberMastodonDraft(browser,'handoff',saved,time);
  assert.equal(takeMastodonDraft(browser,'publishing',callback('publishing','linked'),time),null);
});

async function page(stage,{payload,standalone=false,blocked=false,gate,outcome='cancelled'}={}){
  const value=payload??(stage==='profile'?profile:writing);
  const browser=tab(),calls=[],moves=[],nodes=new Map(),events={};
  const get=id=>{
    if(!nodes.has(id))nodes.set(id,{hidden:true,disabled:false,focus(){},addEventListener(){},querySelector:()=>get(id+'-label')});
    return nodes.get(id);
  };
  const button=id=>get(id).onclick();
  const confirm=()=>button(stage==='profile'?'confirm':'confirm-connect');
  const consent=()=>get(stage==='profile'?'confirmation':'consent');
  const eventsFor=(name,fn)=>{events[name]=fn;};
  const document={hidden:false,getElementById:get,addEventListener:eventsFor};
  const location=Object.assign(callback(stage,outcome),{assign:href=>{
    if(blocked)throw Error('blocked');
    moves.push(href);
  }});
  Object.assign(browser,{location,addEventListener:eventsFor});
  if(!standalone)rememberMastodonDraft(browser,stage,ref,time);
  const request=async(path,{method='GET',body}={})=>{
    calls.push([path,method,body&&JSON.parse(body)]);
    if(path===api(stage)+'readiness')return Response.json(value);
    if(path!==startPath(stage))throw Error('unexpected path');
    if(gate)await gate;
    const url=new URL('/oauth/authorize',instance);
    url.search=new URLSearchParams({response_type:'code',client_id:'app',...(stage==='profile'?{force_login:'true'}:{}),
      state:'a'.repeat(43),code_challenge:'b'.repeat(43),code_challenge_method:'S256',scope:stage==='profile'?'profile':'profile write:statuses',
      redirect_uri:origin+startPath(stage).replace(/start$/,'callback')});
    return Response.json({authorizationUrl:url.href,expiresAtMs:time+300000});
  };
  const source=readFileSync(new URL('../../public'+paths[stage].replace('.html','.js'),import.meta.url),'utf8').replace(/^import .*;$/gm,'');
  runInNewContext(source,{
    URL,AbortController,document,window:browser,location,fetch:request,Date:{now:()=>time+60000},
    history:{replaceState:(_,__,path)=>location.href=new URL(path,origin).href},setProfileLinked(){},
    boundedMastodonRequest:async(...args)=>{const response=await request(...args);return {response,value:await response.json()};},
    parseHandoff,retryableMastodonProfile,requiresMastodonProfile,normalizeMastodonStatus,allowsMastodonWriteLogin,
    mastodonAuthorizationURL,rememberMastodonDraft,takeMastodonDraft,mastodonDraftHash,takeMastodonReview
  });
  await flush();
  assert.deepEqual(calls,[[api(stage)+'readiness','GET',undefined]]);
  assert.equal(browser.data.size,0);
  assert.deepEqual(moves,[]);
  assert.equal(location.href,origin+paths[stage]);
  return {get,button,confirm,consent,browser,calls,moves,events,document};
}

for(const stage of Object.keys(paths)){
  test(stage+' only an explicit second consent restores the same draft hint, with recovery and manual return intact',async()=>{
    for(const standalone of [false,true]){
      const h=await page(stage,{standalone});
      const {get,button,confirm,consent,browser,calls,moves}=h;
      assert.equal(get('mastodon-back').href,standalone?undefined:'/#queue?post='+ref.id);
      assert.equal(get(stage==='profile'?'recover':'recovery').hidden,false);
      assert.equal(get('start').disabled,false);
      assert.equal(get(stage==='profile'?'start':'connect').hidden,false);
      button('start');
      assert.equal(consent().hidden,false);
      button(stage==='profile'?'cancel':'cancel-connect');
      await confirm();
      assert.equal(calls.length,1);
      assert.equal(browser.data.size,0);
      button('start');
      await Promise.all([confirm(),confirm()]);
      assert.deepEqual(calls.slice(1),[[startPath(stage),'POST',{consent:'kanoa-'+stage+'-v1'}]]);
      assert.equal(moves.length,1);
      assert.equal(new URL(moves[0]).origin,instance);
      assert.deepEqual([...browser.data.values()].map(item=>JSON.parse(item)),standalone?[]:[saved]);
    }
  });

  test(stage+' unresolved attempts and expired declines cannot retry even when the cancellation URL matches',async()=>{
    const initial=stage==='profile'?profile:writing;
    for(const patch of [{canStart:false},{phase:'registration_outcome_unknown'},{phase:'pending'},{expired:true},{recoveryPending:true}]){
      const h=await page(stage,{payload:{...initial,...patch}});
      h.button('start');
      await h.confirm();
      assert.equal(h.consent().hidden,true);
      assert.equal(h.calls.length,1);
      assert.equal(h.browser.data.size,0);
      assert.deepEqual(h.moves,[]);
    }
  });

  test(stage+' blocked navigation, tab changes and late responses cannot leak a prior retry',async()=>{
    for(const interrupt of ['blocked','pagehide','hashchange','popstate','visibilitychange']){
      const gate=Promise.withResolvers();
      const h=await page(stage,{gate:gate.promise,blocked:interrupt==='blocked'});
      h.button('start');
      const pending=h.confirm();
      if(interrupt==='visibilitychange')h.document.hidden=true;
      if(interrupt!=='blocked')h.events[interrupt]();
      h.document.hidden=false;
      gate.resolve();
      await pending;
      assert.equal(h.browser.data.size,0);
      assert.deepEqual(h.moves,[],interrupt);
      assert.equal(h.calls.length,2);
    }
  });
}
