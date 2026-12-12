import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS} from '../../public/model.js';
import {createComposerReview,createComposerAccountReview,createComposerImmediateReview} from '../../public/composer-review.js';

function setup(providers=['threads'],options={}) {
  const browser=Object.assign(new EventTarget(),{document:new EventTarget()});
  const actions=[],reads=[];
  const ticket={providers,current:()=>true,verify:async()=>true};
  const fetcher=async(path,init)=>{
    reads.push({path,init});
    return options.response?.()??Response.json({revision:9});
  };
  if(options.routes)ticket.routes=options.routes;
  const create=options.routes?createComposerAccountReview:options.immediate?createComposerImmediateReview:createComposerReview;
  const instance=create(ticket,{browser,fetcher,timeoutMs:options.timeoutMs});
  const post={id:'post',title:'Morgen',text:'Neues aus der Werkstatt',mediaItems:[],channels:[...providers],status:'draft'};
  if(providers.length>1){
    const instant=new Date(Date.now()+3600000);
    instant.setUTCSeconds(0,0);
    Object.assign(post,{scheduledAt:instant.toISOString().slice(0,16),scheduledInstant:instant.toISOString(),
      timeZone:'UTC',status:'scheduled'});
  }
  const state={revision:9,posts:[post],channels:CHANNELS.map(channel=>({...channel,platform:channel.id,enabled:true}))};
  const journal={phase:'ready',plannerState:state,batchLoaded:true,manual:[],meta:[],social:[],
    historyCoverage:{manual:true,meta:true,schedule:true,social:true},
    loginRoutes:{facebook:'linked'},schedule:{jobs:[],hasMore:false,enabled:true,runnerReady:true},
    readyProviders:['linkedin','threads']};
  const args={state,postId:'post',history:Promise.resolve(journal),current:sample=>!sample||sample===journal,
    openSingle:(...args)=>actions.push(args),openBatch:count=>actions.push(count)};
  return {state,journal,post,args,browser,ticket,actions,reads,instance,open:()=>instance.open(args)};
}

test('one click after a confirmed save opens one local review, without passing the text to a remote URL',async()=>{
  const {open,actions,reads}=setup();
  assert.equal(await open(),true);
  assert.equal(await open(),false);
  assert.deepEqual(actions,[['/social-publish.html?provider=threads#planner=post&channel=threads&revision=9','threads']]);
  assert.equal(reads.length,1);
  const [{path,init}]=reads;
  assert.equal(path,'/api/planner/revision');
  assert.equal(init.redirect,'error');
  assert.equal(init.credentials,'same-origin');
  assert.equal(init.cache,'no-store');
  assert.equal(init.method??'GET','GET');
  assert.equal(init.body,undefined);
});

test('all selected targets must still be ready, no automatic partial selection or different audience',async()=>{
  const ids=['threads','linkedin','facebook'];
  const good=setup(ids);
  good.post.channels.reverse();
  assert.equal(await good.open(),true);
  assert.deepEqual(good.actions,[3]);
  for(const change of [
    h=>h.post.channels.pop(),h=>h.post.channels.push('x'),h=>h.post.channels[0]='facebook',
    h=>h.post.status='draft',h=>h.journal.schedule.runnerReady=false,h=>h.journal.readyProviders.pop(),
    h=>h.journal.historyCoverage.meta=false,h=>h.journal.batchLoaded=false,
    h=>h.journal.accountIssues={facebook:'profile'},h=>h.journal.schedule.hasMore=true,
    h=>h.state.revision=0,h=>h.args.current=()=>false,h=>h.ticket.current=()=>false,
    h=>h.ticket.verify=async()=>false,h=>h.ticket.verify=async()=>{throw Error('offline');},
    h=>h.ticket.verify=async()=>{h.journal.historyCoverage.manual=false;return true;}
  ]){
    const h=setup(ids);
    change(h);
    assert.equal(await h.open(),false,String(change));
    assert.deepEqual(h.actions,[]);
  }
});

test('X, repeated, empty and oversized target selections never arm the shortcut',()=>{
  for(const ids of [['x'],['threads','x'],[],['threads','threads'],['a','b','c','d','e','f']]){
    assert.equal(setup(ids).instance,null);
  }
});

test('a different or ambiguous saved revision never opens a preview',async()=>{
  for(const response of [
    ()=>Response.json({revision:10}),()=>Response.json({revision:'9'}),
    ()=>Response.json({revision:9,other:'value'}),()=>Response.json({revision:9},{status:403}),
    ()=>new Response('{"revision":9}'),()=>new Response('{',{headers:{'content-type':'application/json'}}),
    ()=>({...Response.json({revision:9}),status:200,redirected:true}),
    ()=>{throw Error('offline');}
  ]){
    const h=setup(undefined,{response});
    assert.equal(await h.open(),false);
    assert.deepEqual(h.actions,[]);
  }
});

test('an acknowledged change asks for a fresh plan, but no stale message overrides user input',async()=>{
  for(const cancelled of [true,false]){
    let count=0;
    const h=setup(undefined,{response:()=>{
      if(cancelled) h.instance.cancel();
      return Response.json({revision:10});
    }});
    h.args.onChanged=()=>count++;
    assert.equal(await h.open(),false);
    assert.equal(count,cancelled?0:1);
  }
});

test('an interaction before or during a save takes precedence, including a change of tab',async()=>{
  for(const event of ['pointerdown','click','keydown','input','wheel','touchstart','hashchange','popstate','pagehide','visibilitychange']){
    const h=setup();
    (event==='visibilitychange'?h.browser.document:h.browser).dispatchEvent(new Event(event));
    assert.equal(await h.open(),false,event);
    assert.deepEqual(h.actions,[]);
    assert.deepEqual(h.reads,[]);
  }
});

test('no delayed jump when the account expires, editor reopens or journal changes during the revision read',async()=>{
  for(const change of [
    h=>h.ticket.current=()=>false,h=>h.browser.document.hidden=true,
    h=>h.journal.historyCoverage.manual=false,h=>h.instance.cancel(),
    h=>h.browser.dispatchEvent(new Event('keydown'))
  ]){
    const h=setup(undefined,{response:()=>{change(h);return Response.json({revision:9});}});
    assert.equal(await h.open(),false);
    assert.equal(h.reads.length,1);
    assert.deepEqual(h.actions,[]);
  }
});

test('timeout stops a hung transport even if it ignores the abort signal',async()=>{
  for (const stage of ['journal','accounts','revision']){
    const delayed=Promise.withResolvers();
    const h=setup(undefined,{timeoutMs:20,response:stage==='revision'?()=>delayed.promise:undefined});
    if(stage==='journal')h.args.history=delayed.promise;
    if(stage==='accounts')h.ticket.verify=()=>delayed.promise;
    assert.equal(await h.open(),false,stage);
    delayed.resolve(stage==='journal'?h.journal:stage==='accounts'?true:Response.json({revision:9}));
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(h.actions,[]);
    if(stage==='revision')assert.equal(h.reads[0].init.signal.aborted,true);
  }
});

function pending(routes={linkedin:'linked',threads:'start'},options={}){
  const h=setup(Object.keys(routes),{routes,...options});
  h.journal.readyProviders=Object.keys(routes).filter(id=>routes[id]==='linked');
  h.journal.loginRoutes={...routes};
  h.args.openAccounts=()=>{h.actions.push('accounts');return true;};
  return h;
}

test('saving an eligible appointment only opens a local chooser once, including when both logins are missing',async()=>{
  for(const linkedin of ['linked','start']){
    const h=pending({linkedin,threads:'start'});
    h.post.channels.reverse();
    assert.equal(await h.open(),true);
    assert.deepEqual(h.actions,['accounts']);
    assert.deepEqual(h.reads.map(read=>read.path),['/api/planner/revision']);
    assert.equal(await h.open(),false);
    assert.deepEqual(h.actions,['accounts']);
  }
});

test('missing targets, incomplete history and changes during the save leave the saved post in the queue',async()=>{
  for(const change of [
    h=>h.post.channels.pop(),h=>h.post.channels.push('x'),h=>h.post.status='draft',
    h=>h.journal.historyCoverage.social=false,h=>h.journal.manual.push({postId:'post',channelId:'threads'}),
    h=>h.journal.loginRoutes.threads='linked',h=>h.journal.readyProviders.pop(),
    h=>h.ticket.verify=async()=>false,h=>h.ticket.current=()=>false,
    h=>h.ticket.verify=async()=>{h.journal.loginRoutes.threads='linked';return true;},
    h=>h.ticket.verify=async()=>{h.browser.dispatchEvent(new Event('input'));return true;},
    h=>h.args.current=()=>false,h=>h.args.openAccounts=null,h=>h.browser.document.hidden=true
  ]){
    const h=pending();
    change(h);
    assert.equal(await h.open(),false,String(change));
    assert.deepEqual(h.actions,[]);
  }
  for(const revision of [9,10]){
    const h=pending(undefined,{response:()=>{
      if(revision===9)h.journal.loginRoutes.linkedin='start';
      return Response.json({revision});
    }});
    assert.equal(await h.open(),false);
    assert.deepEqual(h.actions,[]);
  }
});

test('only a matching Instagram grant upgrade may enter the account chooser from a saved plan',async()=>{
  const upgrade={target:'instagram',connectionId:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,expiresAtMs:Date.now()+60000};
  for(const route of [{...upgrade},{...upgrade,revision:5},'instagram','start']){
    const h=pending({facebook:'linked',instagram:upgrade});
    h.post.mediaItems=[{id:'photo',url:'/api/planner/media/photo',name:'Bild.jpg',type:'image/jpeg',alt:'Foto'}];
    h.args.getStoredMediaSize=()=>1245;
    h.journal.readyProviders=[];
    h.journal.loginRoutes.instagram=route;
    const valid=route.revision===4;
    assert.equal(await h.open(),valid);
    assert.deepEqual(h.actions,valid?['accounts']:[]);
  }
});

test('a chooser requires a pending login and routes for every selected account',()=>{
  const providers=['threads','linkedin'];
  for(const routes of [null,'start',{}, {threads:'start'},{threads:'start',youtube:'start'},
      {threads:'linked',linkedin:'linked'},{threads:'start',linkedin:'start',youtube:'start'}]){
    assert.equal(createComposerAccountReview({providers,routes}),null);
  }
  assert.equal(pending({threads:'start'}).instance,null);
});

test('draft review cannot be triggered by an old appointment, a subset or an ambiguous delivery',async()=>{
  for (const change of [
    null,h=>h.post.channels.pop(),h=>h.post.channels.push('x'),h=>h.post.status='scheduled',
    h=>h.post.scheduledAt='2030-07-26T14:30',h=>h.post.calendarTime={instant:'future'},
    h=>h.journal.historyCoverage.social=false,h=>h.journal.loginRoutes.threads='start',
    h=>h.journal.manual.push({postId:'post',channelId:'threads'}),
    h=>h.ticket.verify=async()=>false,h=>h.ticket.verify=async()=>{h.post.status='scheduled';return true;},
    h=>h.browser.dispatchEvent(new Event('input'))
  ]){
    const h=setup(['linkedin','threads'],{immediate:true});
    Object.assign(h.post,{scheduledAt:null,scheduledInstant:null,scheduleBinding:null,status:'draft'});
    h.args.openImmediate=count=>h.actions.push(['draft',count]);
    change?.(h);
    assert.equal(await h.open(),!change,String(change));
    assert.deepEqual(h.actions,change?[]:[['draft',2]]);
    assert.equal(await h.open(),false);
    assert.ok(h.reads.every(({path})=>path==='/api/planner/revision'));
  }
  assert.equal(setup(['linkedin'],{immediate:true}).instance,null);
});
