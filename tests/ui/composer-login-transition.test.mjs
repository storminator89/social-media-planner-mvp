import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS} from '../../public/model.js';
import {createComposerConnection,createComposerReview,loginSupportsMedia} from '../../public/composer-review.js';

const origin='https://planner.example';
const revision='/api/planner/revision',read='/api/providers/social/readiness',start='/api/providers/threads/oauth/start';

function setup({response,onRead,revisionResponse,refuseNavigation=false}={}) {
  const calls=[],visits=[],entries=new Map(),warnings=[];
  const browser=Object.assign(new EventTarget(),{document:new EventTarget(),location:{origin},
    top:{location:{set href(value){if(refuseNavigation)throw Error('blocked');visits.push(value);}}},
    sessionStorage:{setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)}});
  const ticket={provider:'threads',route:'start',current:()=>true};
  const post={id:'post-1',title:'Juni',text:'Nachricht zum Test',mediaItems:[],channels:['threads'],status:'draft'};
  const state={revision:12,posts:[post],channels:CHANNELS.map(channel=>({...channel,platform:channel.id,enabled:true}))};
  const journal={phase:'ready',plannerState:state,batchLoaded:true,manual:[],social:[],
    historyCoverage:{manual:true,social:true},readyProviders:[],loginRoutes:{threads:'start'}};
  const args={state,postId:post.id,history:Promise.resolve(journal),current:sample=>!sample||sample===journal,
    onPlanUnavailable:()=>warnings.push('unavailable'),
    onChanged:()=>warnings.push('changed'),onLoginBlocked:()=>warnings.push('blocked')};
  const authorizationUrl='https://threads.com/oauth/authorize?'+new URLSearchParams({
    client_id:'example123',scope:'threads_basic,threads_content_publish',response_type:'code',
    redirect_uri:origin+'/api/providers/threads/oauth/callback',state:'B'.repeat(43)});
  const fetcher=async(path,init)=>{
    calls.push({path,init});
    onRead?.(path,calls.length);
    if (path===revision) return revisionResponse?.(calls.length)??Response.json({revision:12});
    if (path===read) return Response.json({providers:['threads','pinterest','reddit','tiktok'].map(provider=>({
      provider,stage:'ready',connection:null,publishingEnabled:true
    }))});
    if (path===start) return response?.()??Response.json({authorizationUrl,expiresAtMs:Date.now()+240000});
    throw Error('unexpected request');
  };
  const flow=createComposerConnection(ticket,{browser,fetcher});
  return {visits,calls,entries,warnings,authorizationUrl,ticket,state,journal,post,browser,cancel:flow.cancel,open:()=>flow.open(args)};
}

test('the external path needs a connection click, double-checks the plan and keeps only a one-use reference',async()=>{
  const h=setup();
  assert.equal(createComposerReview(h.ticket,{browser:h.browser}),null);
  assert.deepEqual(h.calls,[]);
  assert.equal(await h.open(),true);
  assert.equal(await h.open(),false);
  assert.deepEqual(h.visits,[h.authorizationUrl]);
  assert.deepEqual(h.calls.map(item=>item.path),[revision,read,start,revision]);
  assert.equal(h.calls[2].init.body,'{}');
  assert.equal(h.entries.size,1);
  const {expiresAtMs,...ref}=JSON.parse([...h.entries.values()][0]);
  assert.deepEqual(ref,{postId:'post-1',channelId:'threads',provider:'threads',revision:12});
  assert.ok(expiresAtMs>Date.now()&&expiresAtMs<=Date.now()+300000);
  assert.deepEqual(h.warnings,[]);
});

test('missing rights, a different channel or an incomplete history cannot start authorization',async()=>{
  for (const change of [
    h=>h.journal.loginRoutes.threads='linked',h=>h.journal.loginRoutes={},
    h=>h.journal.readyProviders.push('threads'),h=>h.journal.historyCoverage.social=false,
    h=>h.post.channels=['facebook'],h=>h.post.channels.push('facebook'),h=>h.post.status='idea',
    h=>h.post.mediaItems=[{type:'video/mp4'}],h=>h.ticket.current=()=>false,
    h=>h.journal.renewableProviders=[{provider:'threads'}]
  ]){
    const h=setup();
    change(h);
    assert.equal(await h.open(),false,String(change));
    assert.deepEqual(h.calls,[]);
    assert.deepEqual(h.visits,[]);
  }
});

test('a failed revision read keeps the saved post and offers a reload before or after authorization starts',async()=>{
  for (const step of [1,4]) {
    const h=setup({revisionResponse:index=>{
      if(index===step) throw Error('offline');
    }});
    assert.equal(await h.open(),false);
    assert.deepEqual(h.warnings,['unavailable']);
    assert.equal(h.calls.length,step);
    assert.equal(h.entries.size,0);
    assert.deepEqual(h.visits,[]);
  }
});

test('the click is not reused after a failed provider check or refused navigation',async()=>{
  for(const options of [
    {response:()=>Response.json({authorizationUrl:'https://other.example',expiresAtMs:Date.now()+240000})},
    {response:()=>{throw Error('unavailable');}},{refuseNavigation:true}
  ]){
    const h=setup(options);
    assert.equal(await h.open(),false);
    assert.equal(await h.open(),false);
    assert.equal(h.calls.filter(item=>item.path===start).length,1);
    assert.deepEqual(h.warnings,['blocked']);
    assert.equal(h.entries.size,0);
    assert.deepEqual(h.visits,[]);
  }
});

test('no stale redirect or reference on a late response, edited plan or changed account',async()=>{
  for (const change of [
    h=>h.browser.dispatchEvent(new Event('click')),h=>h.journal.loginRoutes.threads='linked',
    h=>h.post.channels.push('facebook'),h=>h.state.revision++,h=>h.ticket.current=()=>false
  ]){
    const h=setup({onRead:(path,index)=>{if(index===4)change(h);}});
    assert.equal(await h.open(),false,String(change));
    assert.equal(h.calls.length,4);
    assert.equal(h.entries.size,0);
    assert.deepEqual(h.visits,[]);
  }
});

test('Mastodon goes to its local consent page after a fresh check and never starts authorization',async()=>{
  for (const route of ['profile','writing']) {
    for(const verified of [true,false]){
      const h=setup();
      h.cancel();
      h.post.channels=['mastodon'];
      h.journal.historyCoverage.mastodon=true;
      h.journal.mastodon=[];
      const ticket={route,provider:'mastodon',current:()=>true,verify:async()=>verified};
      const fetcher=async path=>{h.calls.push(path);return Response.json({revision:12});};
      const transition=createComposerConnection(ticket,{browser:h.browser,fetcher});
      const ok=await transition.open({state:h.state,history:h.journal,postId:'post-1',current:()=>true,
        openSingle:href=>h.visits.push(href)});
      assert.equal(ok,verified);
      assert.deepEqual(h.calls,verified?[revision]:[]);
      assert.deepEqual(h.visits,verified?['/mastodon-publish.html#planner=post-1&revision=12']:[]);
      assert.equal(h.entries.size,0);
    }
  }
  assert.equal(createComposerConnection({provider:'mastodon',route:'start'}),null);
});

test('an explicit X handoff needs a live activation, exactly the selected text and its committed revision',async()=>{
  for (const change of ['none','different','expired','receipt','cancelled','revision']) {
    const h=setup();
    h.cancel();
    h.post.channels=['x'];
    const userActivation={isActive:true};
    h.browser.navigator={userActivation};
    h.browser.document.createElement=()=>{
      const link={click:()=>h.visits.push(link)};
      return link;
    };
    const original=h.post.text;
    const ticket={provider:'x',route:'intent',current:()=>true,matchesText:value=>value===original};
    const fetcher=async path=>{
      h.calls.push(path);
      if (change==='different')h.post.text+='!';
      if (change==='expired')userActivation.isActive=false;
      if (change==='receipt')h.journal.manual.push({postId:h.post.id,channelId:'x'});
      if (change==='cancelled')h.browser.dispatchEvent(new Event('click'));
      return Response.json({revision:change==='revision'?13:12});
    };
    const transition=createComposerConnection(ticket,{browser:h.browser,fetcher});
    const ok=await transition.open({state:h.state,history:h.journal,postId:h.post.id,current:()=>true,
      onXExpired:()=>h.warnings.push('expired')});
    assert.equal(ok,change==='none',change);
    assert.deepEqual(h.calls,[revision]);
    assert.deepEqual(h.warnings,change==='expired'?['expired']:[]);
    assert.equal(h.entries.size,0);
    assert.equal(h.visits.length,Number(ok));
    if (ok) {
      const [link]=h.visits,url=new URL(link.href);
      assert.equal(url.origin+url.pathname,'https://x.com/intent/tweet');
      assert.deepEqual([...url.searchParams],[['text',original]]);
      assert.equal(link.target,'_blank');
      assert.equal(link.rel,'noopener noreferrer');
      assert.equal(link.referrerPolicy,'no-referrer');
    }
    userActivation.isActive=false;
    assert.equal(createComposerConnection(ticket,{browser:h.browser}),null);
  }
});

test('editor login offers match the supported media combinations before a file has a server ID',()=>{
  const types=['image/jpeg','image/png','image/webp','video/mp4','video/webm'];
  const expected={facebook:[0,1,3],linkedin:[0,1,3],instagram:[0,3],youtube:[3,4],tiktok:[3,4],pinterest:[0,1],bluesky:[0,1,2]};
  for(const {id} of CHANNELS){
    assert.equal(loginSupportsMedia(id,[]),['facebook','bluesky','linkedin','threads','reddit','mastodon'].includes(id),id);
    for(const [index,type] of types.entries()){
      assert.equal(loginSupportsMedia(id,[{type}]),expected[id]?.includes(index)??false,id+' '+type);
    }
    const item={type:'image/jpeg'};
    assert.equal(loginSupportsMedia(id,Array(4).fill(item)),id==='bluesky');
    assert.equal(loginSupportsMedia(id,Array(5).fill(item)),false);
  }
});
