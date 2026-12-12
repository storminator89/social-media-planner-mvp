import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS} from '../../public/model.js';
import {createComposerConnection} from '../../public/composer-review.js';

const origin='https://planner.example';
const revision='/api/planner/revision',read='/api/providers/social/readiness',start='/api/providers/threads/oauth/start';
const authorizationUrl='https://threads.com/oauth/authorize?'+new URLSearchParams({
  client_id:'example123',scope:'threads_basic,threads_content_publish',response_type:'code',
  redirect_uri:origin+'/api/providers/threads/oauth/callback',state:'B'.repeat(43)});
const planned={status:'scheduled',scheduledAt:'2040-01-02T10:00',scheduledInstant:'2040-01-02T09:00:00.000Z',
  timeZone:'Europe/Berlin',planningStatus:{kind:'planned'}};

function setup({ids=['reddit','threads'],provider='threads',route='start',scheduled=false,
    selection=Object.freeze([...ids]),single=false,verified=true,onRead}={}) {
  const calls=[],visits=[],entries=new Map(),local=[],checks=[];
  const browser=Object.assign(new EventTarget(),{document:new EventTarget(),location:new URL(origin),
    navigator:{userActivation:{isActive:true}},top:{location:{set href(value){visits.push(value);}}},
    sessionStorage:{setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)}});
  browser.document.createElement=()=>({click(){visits.push(this.href);}});
  const post={id:'post-1',title:'Atelier',text:'Allgemeiner Entwurf',mediaItems:[],
    channels:[...ids].reverse(),variantTexts:{[provider]:'Nur für diesen Kanal'},status:'draft',...(scheduled?planned:{})};
  const state={revision:12,posts:[post],channels:CHANNELS.map(channel=>({...channel,platform:channel.id,enabled:true}))};
  const journal={phase:'ready',plannerState:state,batchLoaded:true,manual:[],social:[],mastodon:[],
    historyCoverage:{manual:true,social:true,mastodon:true},readyProviders:[],loginRoutes:{threads:'start',reddit:'start'}};
  const h={calls,visits,entries,local,checks,browser,state,post,journal,active:true,canPublish:true};
  const ticket=Object.freeze({provider,route,current:()=>h.active,...(single?{}:{selection}),
    ...(provider==='mastodon'?{verify:async({signal})=>{checks.push(signal.aborted);return verified;}}:{}),
    ...(provider==='x'?{matchesText:()=>true}:{})});
  const fetcher=async(path,init)=>{
    calls.push({path,init});
    onRead?.(h,calls.length);
    if (path===revision) return Response.json({revision:12});
    if (path===read) return Response.json({providers:['threads','pinterest','reddit','tiktok'].map(id=>({
      provider:id,stage:'ready',connection:null,publishingEnabled:id!=='threads'||h.canPublish
    }))});
    if (path===start) return Response.json({authorizationUrl:h.authorizationUrl??authorizationUrl,expiresAtMs:Date.now()+240000});
    throw Error('unexpected request');
  };
  const flow=createComposerConnection(ticket,{browser,fetcher});
  const open=()=>flow?flow.open({state:h.state,postId:post.id,history:h.history??journal,
    current:sample=>!sample||sample===journal,openSingle:(...args)=>local.push(args),openBatch:count=>local.push(count)}):false;
  return Object.assign(h,{open,cancel:()=>flow?.cancel(),paths:()=>calls.map(item=>item.path)});
}

async function blocked(h,paths=[],context) {
  assert.equal(await h.open(),false,context);
  assert.equal(await h.open(),false);
  assert.deepEqual(h.paths(),paths);
  assert.deepEqual(h.visits,[]);
  assert.deepEqual(h.local,[]);
  assert.equal(h.entries.size,0);
}

test('only the active Threads tab starts login, independent of channel order, count and scheduling',async()=>{
  for (const ids of [['reddit','threads'],['x','threads','linkedin'],CHANNELS.map(channel=>channel.id)]) {
    for (const scheduled of [false,true]) {
      const h=setup({ids,scheduled});
      const before=structuredClone(h.state);
      assert.deepEqual(h.calls,[]);
      assert.equal(await h.open(),true);
      assert.equal(await h.open(),false);
      assert.deepEqual(h.paths(),[revision,read,start,revision]);
      assert.equal(h.calls[2].init.body,'{}');
      assert.deepEqual(h.visits,[authorizationUrl]);
      assert.deepEqual(h.local,[]);
      assert.deepEqual(h.state,before);
      assert.equal(h.entries.size,1);
      const {expiresAtMs,...ref}=JSON.parse(h.entries.get('takt.queue.login-post'));
      assert.ok(expiresAtMs>Date.now());
      assert.deepEqual(ref,{postId:'post-1',channelId:'threads',provider:'threads',revision:12});
    }
  }
});

test('a multi-channel post requires the complete selection and the selected tab as a member',async()=>{
  for (const selection of [null,'threads',Object.freeze([]),Object.freeze(['threads']),
    Object.freeze(['reddit','x']),Object.freeze(['threads','threads']),Object.freeze(['threads','x']),
    Object.freeze(['reddit','threads','x'])]) await blocked(setup({selection}),[],JSON.stringify(selection));
  await blocked(setup({single:true}));
  await blocked(setup({ids:['reddit','x']}));
  await blocked(setup({ids:['threads']}));
  await blocked(setup({ids:['reddit','threads','threads']}));
  await blocked(setup({ids:[...CHANNELS.map(channel=>channel.id),'other']}));
  const unknown=setup({ids:['threads','other']});
  unknown.state.channels.push({id:'other',enabled:true,platform:'other'});
  await blocked(unknown);
  assert.equal(await setup({ids:['threads'],single:true}).open(),true);
});

test('the click owns its selection snapshot and accepts the same default channel fields as the Queue',async()=>{
  const selection=['reddit','threads'];
  const accepted=setup({selection});
  const sibling=accepted.state.channels.find(row=>row.id==='reddit');
  delete sibling.enabled;
  delete sibling.platform;
  selection[0]='x';
  assert.equal(await accepted.open(),true);
  assert.deepEqual(accepted.visits,[authorizationUrl]);
  // Later mutations cannot make a different original selection match either.
  const different=setup({selection});
  selection[0]='reddit';
  await blocked(different);
});

test('an ambiguous, disabled or remapped sibling cannot authorize the active tab',async()=>{
  for (const change of [
    (h,row)=>row.platform='threads',(h,row)=>row.platform=null,(h,row)=>row.enabled=false,
    (h,row)=>row.enabled='true',(h,row)=>h.state.channels.push({...row}),
    (h,row)=>h.state.channels.splice(h.state.channels.indexOf(row),1),
    h=>h.state=null,h=>h.post.channels=['threads','x'],h=>h.post.channels=['threads','threads'],
    h=>h.post.status='idea',h=>h.journal.historyCoverage.social=false,
    h=>h.journal.loginRoutes.threads='linked',h=>h.journal.readyProviders.push('threads'),
    h=>h.journal.manual.push({postId:h.post.id,channelId:'threads'})
  ]) {
    const h=setup();
    change(h,h.state.channels.find(row=>row.id==='reddit'));
    await blocked(h,[],String(change));
  }
});

test('cancellation, a changed active tab or loss of provider rights never opens another selected service',async()=>{
  const waiting=Promise.withResolvers(),h=setup();
  h.history=waiting.promise;
  const pending=h.open();
  h.cancel();
  waiting.resolve(h.journal);
  assert.equal(await pending,false);
  await blocked(h);
  const lost=setup();
  lost.canPublish=false;
  await blocked(lost,[revision,read]);
  const foreign=setup(),url=new URL(authorizationUrl);
  url.searchParams.set('redirect_uri',origin+'/api/providers/reddit/oauth/callback');
  foreign.authorizationUrl=url.href;
  await blocked(foreign,[revision,read,start]);
  for (const change of [
    h=>h.browser.dispatchEvent(new Event('click')),h=>h.browser.document.dispatchEvent(new Event('visibilitychange')),
    h=>h.active=false,h=>h.journal.loginRoutes.threads='linked',h=>h.post.channels=['threads','x'],
    h=>h.state.channels.find(row=>row.id==='reddit').enabled=false,
    h=>h.state.channels.find(row=>row.id==='reddit').platform='facebook',
    h=>h.post.status='idea',h=>h.state.revision++
  ]) {
    for (const step of [1,4]) {
      const sample=setup({onRead:(h,index)=>{if(index===step)change(h);}});
      await blocked(sample,[revision,read,start,revision].slice(0,step),String(change));
    }
  }
});

test('Mastodon profile and writing permission each require a fresh check and open only local consent',async()=>{
  for (const route of ['profile','writing']) {
    const options={provider:'mastodon',ids:['threads','mastodon','x'],route};
    const yes=setup(options);
    assert.equal(await yes.open(),true);
    assert.deepEqual(yes.checks,[false]);
    assert.deepEqual(yes.paths(),[revision]);
    assert.deepEqual(yes.local,[['/mastodon-publish.html#planner=post-1&revision=12','mastodon']]);
    assert.deepEqual(yes.visits,[]);
    assert.equal(yes.entries.size,0);
    const no=setup({...options,verified:false});
    await blocked(no);
    assert.deepEqual(no.checks,[false]);
    await blocked(setup({...options,onRead:h=>h.post.channels.pop()}),[revision]);
  }
});

test('a real X activation still cannot send text from any multi-channel selection',async()=>{
  const options={provider:'x',route:'intent',ids:['threads','x']};
  await blocked(setup(options));
  await blocked(setup({...options,single:true}));
  await blocked(setup({...options,ids:['x'],selection:Object.freeze(['threads','x'])}));
});
