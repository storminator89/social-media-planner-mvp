import {createQueueAccounts} from '../../public/queue-accounts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {queueLoginProviders,readQueueLogins} from '../../public/queue-login.js';
import {queueDeliveryRenderer,queuedLoginReview} from '../../public/queue-delivery.js';
import {socialIds} from '../../public/social-accounts.js';
import {NOW,ORIGIN,readiness,deferred,flush} from './youtube-fixtures.mjs';

const video={id:'video1',name:'Film.mp4',type:'video/mp4',url:'/api/planner/media/video1',alt:''};
const grant={id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:2,expiresAtMs:NOW+60000,label:'@studio'};
const draft=id=>({id:'post-'+id,channels:[id],status:'draft',text:'Titel',mediaItems:id==='youtube'?[video]:[]});

function setup(provider='threads'){
  const channels=[...socialIds,'youtube','bluesky'];
  const state={revision:1,channels:channels.map(id=>({id,name:id})),posts:channels.map(draft)};
  const journal={phase:'ready',plannerState:state,readyProviders:['threads'],historyCoverage:{manual:true,social:true,youtube:true,bluesky:true}};
  const calls=[],moves=[],renders=[],notes=[],pauses={};
  let uploadOpen=false;
  const fetcher=async(path,{method,signal})=>{
    const group=path.split('/')[3];
    calls.push({group,method,signal});
    if(pauses[group])await pauses[group].promise;
    if(group==='social')return Response.json({providers:socialIds.map(id=>({
      provider:id,publishingEnabled:true,stage:id==='threads'?'linked':'ready',connection:id==='threads'?grant:null
    }))});
    if(group==='bluesky')return Response.json({provider:group,publishingEnabled:true,stage:'ready',connection:null});
    if(group==='youtube')return Response.json(readiness('linked'));
    throw Error('Unexpected request');
  };
  const ctx=vm.createContext({
    AbortController,queueLoginProviders,socialIds,queuedLoginReview,state,journal,view:'queue',queueMode:'plan',
    returningToQueue:{provider,channelId:provider,postId:'post-'+provider,revision:1},saving:false,renewingQueue:false,
    readQueueLogins:(ids,options)=>readQueueLogins(ids,{...options,fetcher,now:()=>NOW}),
    renderQueueDeliveryChange:()=>renders.push({...journal.loginRoutes}),notify:text=>notes.push(text),
    store:{getStoredMediaSize:()=>1024},location:{origin:ORIGIN,replace:href=>moves.push(href)},
    document:{hidden:false,querySelector:selector=>uploadOpen&&selector.includes('dialog')},
    openYoutubePlanner:async href=>{moves.push(href);uploadOpen=true;}
  });
  const {loadRoutes}=createQueueAccounts({
    session:()=>ctx,store:ctx.store,hosted:true,
    document:ctx.document,location:ctx.location,notify:ctx.notify,read:ctx.readQueueLogins,
    renderChange:ctx.renderQueueDeliveryChange,getReturn:()=>ctx.returningToQueue,
    clearReturn:()=>{ctx.returningToQueue=null},openYoutubePlanner:href=>ctx.openYoutubePlanner(href)
  });
  const render=id=>queueDeliveryRenderer(state,{hosted:true,journal,channel:id})(draft(id));
  return {ctx,journal,moves,renders,calls,notes,pauses,render,read:()=>loadRoutes(ctx.journal,new AbortController().signal)};
}

test('a successful return prioritizes a single readiness GET before opening the intended review',async()=>{
  for(const provider of ['threads','youtube']){
    const h=setup(provider);
    await h.read();
    assert.deepEqual(h.calls.map(c=>[c.group,c.method]),[[provider==='threads'?'social':'youtube','GET']]);
    assert.deepEqual(h.moves,[provider==='threads'
      ?'/social-publish.html?provider=threads#planner=post-threads&channel=threads&revision=1'
      :'#youtube-planner=post-youtube&channel=youtube&revision=1']);
    assert.equal(h.ctx.returningToQueue,null);
    assert.deepEqual(h.notes,[]);
  }
});

test('after cancellation or a stale revision the queue restores the other login buttons without repeating the shared read',async()=>{
  for(const reason of ['cancel','revision','hidden','busy']){
    const h=setup();
    h.pauses.social=deferred();
    const pending=h.read();
    assert.deepEqual(h.calls.map(c=>c.group),['social']);
    if(reason==='cancel')h.ctx.returningToQueue=null;
    if(reason==='revision')h.ctx.returningToQueue.revision=0;
    if(reason==='hidden')h.ctx.document.hidden=true;
    if(reason==='busy')h.ctx.saving=true;
    h.pauses.social.resolve();
    await pending;
    assert.deepEqual(h.moves,[]);
    assert.equal(h.notes.length,reason==='revision'?1:0);
    assert.deepEqual(h.calls.map(c=>c.group).sort(),['bluesky','social','youtube']);
    assert.ok(h.calls.every(c=>c.method==='GET'));
    assert.equal(h.journal.loginRoutes.threads,'linked');
    assert.equal(h.journal.loginRoutes.youtube,'linked');
    assert.equal(h.journal.loginRoutes.pinterest,'start');
    assert.match(h.render('reddit'),/data-queue-connect="post-reddit"/);
    assert.match(h.render('bluesky'),/data-queue-connect="post-bluesky"/);
  }
});

test('a failed YouTube dialog still restores the other actions after the priority read',async()=>{
  const h=setup('youtube');
  h.ctx.openYoutubePlanner=async()=>assert.deepEqual(h.calls.map(c=>c.group),['youtube']);
  await h.read();
  assert.deepEqual(h.calls.map(c=>c.group).sort(),['bluesky','social','youtube']);
  assert.match(h.render('reddit'),/data-queue-connect="post-reddit"/);
});

test('late replies cannot reopen the review or merge into a newer queue or planner state',async()=>{
  for(const stage of ['priority','remaining']){
    for(const replaced of ['state','journal']){
      const h=setup();
      const pause=deferred();
      h.pauses[stage==='priority'?'social':'bluesky']=pause;
      const pending=h.read();
      if(stage==='remaining')h.ctx.returningToQueue=null;
      await flush();
      const draws=h.renders.length;
      h.ctx[replaced]={...h.ctx[replaced]};
      pause.resolve();
      await pending;
      assert.deepEqual(h.moves,[]);
      assert.equal(h.renders.length,draws);
      assert.equal(h.journal.loginRoutes?.bluesky,undefined);
      assert.equal(h.ctx.journal.loginRoutes?.bluesky,undefined);
      if(stage==='priority')assert.equal(h.calls.length,1);
    }
  }
});
