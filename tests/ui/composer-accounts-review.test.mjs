import test from 'node:test';
import assert from 'node:assert/strict';
import {createComposerAccounts} from '../../public/composer-accounts.js';
import {mastodonComposerAccount} from '../../public/mastodon-planning.js';
import {NOW,ORIGIN,readiness as youtube,flush} from './youtube-fixtures.mjs';

const path=id=>'/api/providers/'+id+'/oauth/readiness';
const fb=path('meta'),ig=path('instagram'),li=path('linkedin'),yt=path('youtube'),sky=path('bluesky');
const shared='/api/providers/social/readiness',profile=path('mastodon'),write='/api/providers/mastodon/publishing/readiness';
const pinned='/api/providers/bluesky/publishing/readiness';
const groups={facebook:[fb],instagram:[fb],linkedin:[li],youtube:[yt],bluesky:[sky],mastodon:[profile,write],
  reddit:[shared],threads:[shared],tiktok:[shared],pinterest:[shared]};
const providers=[...Object.keys(groups),'x'];
const grant={id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,expiresAtMs:NOW+60000};
const another='ab64d661-f732-41e6-bb58-87e0505c6319';
function data(){
  function social(provider){
    return {provider,stage:'linked',publishingEnabled:true,
      connection:{...grant,label:provider==='bluesky'?'@studio.example':'@studio',token:'secret-value'}};
  }
  return {
    [fb]:{schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,
      publishingEnabled:true,instagramPublishingEnabled:true,
      connection:{...grant,pageId:'1234',pageName:'Studio',instagramAccountId:'567',instagramUsername:'studio',accessToken:'secret-value'}},
    [ig]:{provider:'instagram',stage:'linked',publishingEnabled:true,connection:{...grant,subject:'567',label:'@studio'}},
    [li]:{provider:'linkedin',schemaVersion:1,stage:'linked',connection:{...grant,status:'linked'},
      canDisconnect:true,authorizationUrl:null,targetConfirmed:true,requiredScopes:['openid','profile','w_member_social'],
      blockerCodes:[],capabilities:{initiation:false,callback:true,tokenExchange:true,accountVerification:true,publishing:true}},
    [yt]:youtube(),
    [sky]:social('bluesky'),
    [shared]:{providers:['reddit','threads','tiktok','pinterest'].map(social)},
    [profile]:{provider:'mastodon',phase:'linked',scope:'profile',instance:'https://kanoa.de',
      account:'studio',recoveryVersion:3,verifiedAtMs:10,canStart:false,canPublish:false},
    [write]:{phase:'linked',account:'studio',canStart:false,canPublish:true,canRevoke:true,canRecover:true,
      recoveryPending:false,recoveryReady:false,expired:false,accountMismatch:false,grantRevision:8,profileRevision:3}
  };
}

function harness(t,{timeoutMs=500,now,selected=[],direct=false}={}){
  const responses=data(),requests=[],blocked=new Set(),changes=[];
  if(direct)responses[fb].directInstagram=true;
  const inputs=providers.map(value=>({value,checked:selected.includes(value),disabled:false}));
  const nodes=providers.map(id=>({dataset:{composerAccount:id},setAttribute(){},removeAttribute(){},closest:()=>({removeAttribute(){}})}));
  const root={querySelectorAll:selector=>selector.startsWith('input')?inputs:nodes};
  const bulk={querySelector:()=>({}),addEventListener(){}},preview={};
  let time=NOW;
  const fetcher=async(path,options)=>{
    requests.push({path,...options});
    const result=responses[path];
    if(typeof result==='function')return result(options);
    if(!result)return new Response('unavailable',{status:503});
    return Response.json(result);
  };
  const ui=createComposerAccounts({root,bulk,preview,siteOrigin:ORIGIN,allowed:id=>!blocked.has(id),
    fetcher,timeoutMs,now:now??(()=>time),onStatusChange:()=>changes.push(!!ui.captureReview(selected))});
  t.after(()=>ui.close());
  function select(ids){for(const input of inputs)input.checked=ids.includes(input.value);}
  const open=(mastodon=mastodonComposerAccount(responses[profile],responses[write]))=>ui.open(mastodon);
  function capture(ids=selected){
    select(ids);
    const count=requests.length;
    const result=ui.captureReview(ids);
    assert.equal(requests.length,count,'capture must never fetch');
    return result;
  }
  function paths(){
    for(const request of requests){
      assert.equal(request.method,'GET');
      assert.equal(request.body,undefined);
      assert.equal(request.credentials,'same-origin');
      assert.equal(request.cache,'no-store');
      assert.equal(request.redirect,'error');
      assert.equal(request.headers['X-Planner-Request'],'1');
    }
    return requests.map(entry=>entry.path).sort();
  }
  return {ui,open,select,capture,responses,requests,paths,inputs,nodes,blocked,changes,setTime:next=>time=next};
}

for(const [id,expected] of Object.entries(groups))test(id+' verifies only its own grant after the editor closes',async t=>{
  const h=harness(t,{selected:[id]});
  assert.equal(h.ui.captureReview([id]),null);
  const loaded=h.open();
  assert.equal(h.ui.captureReview([id]),null);
  await loaded;
  const ids=[id];
  const ticket=h.capture(ids);
  assert.deepEqual(Reflect.ownKeys(ticket).sort(),['current','providers','verify']);
  assert.equal(JSON.stringify(ticket),JSON.stringify({providers:[id]}));
  assert.ok(Object.isFrozen(ticket.providers));
  ids[0]='x';
  assert.deepEqual(ticket.providers,[id]);
  assert.doesNotMatch(JSON.stringify(h.nodes),/secret-value|eb64d661-|token|subject|https?:/i);
  h.ui.close();
  assert.equal(h.ui.captureReview([id]),null);
  h.requests.length=0;
  assert.equal(await ticket.verify({signal:new AbortController().signal}),true);
  assert.deepEqual(h.paths(),[...expected].sort());
  assert.ok(h.nodes.every(node=>node.hidden&&node.textContent===''));
});

test('direct Instagram verifies the active route and subject, Facebook alone does not read Instagram',async t=>{
  const h=harness(t,{direct:true});
  await h.open();
  const ticket=h.capture(['instagram']),page=h.capture(['facebook']);
  h.ui.close();
  h.requests.length=0;
  assert.ok(await ticket.verify());
  assert.deepEqual(h.paths(),[fb,ig].sort());
  h.requests.length=0;
  assert.ok(await page.verify());
  assert.deepEqual(h.paths(),[fb]);
  h.responses[ig].connection.subject='890';
  assert.equal(await ticket.verify(),false);
  h.responses[ig].connection.subject='567';
  h.responses[fb].directInstagram=false;
  assert.equal(await ticket.verify(),false,'the same label and subject via a Page cannot replace direct consent');
  h.responses[fb]=null;
  assert.equal(await ticket.verify(),false,'a failed routing check cannot establish a direct connection');
});

test('matching display names cannot conceal a different grant, revision, authorization, expiry or target',async t=>{
  for(const [id,change] of [
    ['facebook',v=>v[fb].connection.pageId='999'],
    ['instagram',v=>v[fb].connection.instagramAccountId='123'],
    ['instagram',v=>v[fb].directInstagram=true],
    ['linkedin',v=>v[li].connection.id=another],
    ['youtube',v=>v[yt].connection.channelId=v[yt].expectedChannelId='UC'+'B'.repeat(22)],
    ['youtube',v=>v[yt].connection.revision++],
    ['bluesky',v=>v[sky].connection.id=another],
    ['reddit',v=>v[shared].providers[0].connection.revision++],
    ['threads',v=>v[shared].providers[1].connection.expiresAtMs++],
    ['tiktok',v=>v[shared].providers[2].publishingEnabled=false],
    ['pinterest',v=>v[shared].providers[3].connection.id=another],
    ['mastodon',v=>v[write].grantRevision++],
    ['mastodon',v=>v[profile].recoveryVersion++],
    ['mastodon',v=>v[write].expired=true]
  ]){
    const h=harness(t);
    await h.open();
    const ticket=h.capture([id]);
    h.ui.close();
    change(h.responses);
    assert.equal(await ticket.verify(),false,id);
  }
});

test('two to five approved channels share status reads and must all still match regardless of order',async t=>{
  const h=harness(t);
  await h.open();
  const ids=['threads','pinterest','instagram','facebook','linkedin'];
  const two=h.capture(ids.slice(0,2)),all=h.capture(ids);
  h.ui.close();
  h.responses[shared].providers.reverse();
  h.requests.length=0;
  assert.equal(await two.verify(),true);
  assert.deepEqual(h.paths(),[shared]);
  h.requests.length=0;
  assert.deepEqual(all.providers,ids);
  assert.equal(await all.verify(),true);
  assert.deepEqual(h.paths(),[fb,li,shared].sort());
  h.responses[shared].providers[0].connection.id=another;
  assert.equal(await all.verify(),false);
});

test('selection must match checked, enabled, allowed controls exactly without duplicates or unsupported combinations',async t=>{
  const h=harness(t);
  await h.open();
  for(const ids of [[],['x'],['tiktok','pinterest'],['mastodon','youtube'],['bluesky','threads'],['reddit','linkedin'],
    ['threads','threads'],['instagram','facebook','linkedin','threads','pinterest','youtube'],['__proto__']]){
    assert.equal(h.capture(ids),null);
  }
  h.select(['threads','pinterest']);
  for(const ids of [null,'threads',['threads'],['threads','linkedin']])assert.equal(h.ui.captureReview(ids),null);
  const field=h.inputs.find(input=>input.value==='threads');
  field.disabled=true;
  assert.equal(h.capture(['threads']),null);
  field.disabled=false;
  h.blocked.add('threads');
  assert.equal(h.capture(['threads']),null);
});

test('labels alone, pinned credentials, expired grants or missing storage are insufficient',async t=>{
  const h=harness(t);
  h.responses[sky]={provider:'bluesky',stage:'not_configured',publishingEnabled:false,connection:null};
  h.responses[pinned]={ready:true,handle:'studio.example'};
  h.responses[shared].providers[1].connection.expiresAtMs=NOW;
  Object.assign(h.responses[shared].providers[3],{publishingEnabled:false,mediaUnavailable:true});
  h.responses[li]=null;
  h.responses[fb]=null;
  await h.open({state:'ready',label:'@studio'});
  assert.equal(h.nodes.find(n=>n.dataset.composerAccount==='bluesky').dataset.accountState,'ready');
  for(const id of ['mastodon','bluesky','threads','pinterest','linkedin','facebook','instagram'])assert.equal(h.capture([id]),null,id);
});

test('status changes update eligibility on arrival and expiry, with no callbacks from selection or close',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:NOW});
  const h=harness(t,{selected:['threads'],now:Date.now});
  const barrier=Promise.withResolvers();
  const opening=h.open(barrier.promise);
  await flush();
  assert.equal(h.changes.at(-1),true,'an unrelated provider may still be loading');
  barrier.resolve(null);
  await opening;
  const ticket=h.capture();
  h.requests.length=0;
  t.mock.timers.tick(60000);
  assert.equal(h.changes.at(-1),false);
  assert.equal(h.capture(),null);
  const count=h.changes.length;
  h.ui.updateSelection();
  h.ui.close();
  assert.equal(h.changes.length,count);
  assert.equal(await ticket.verify(),false);
  assert.equal(h.requests.length,0);
});

test('requests fail closed on cancellation, timeout, invalid data or a changed editor during a late read',async t=>{
  for(const cause of ['before','cancel','stall','expired','disabled','reopen','offline','malformed']){
    const h=harness(t,{selected:['threads'],timeoutMs:100});
    await h.open();
    const ticket=h.capture();
    h.ui.close();
    h.requests.length=0;
    const gate=Promise.withResolvers(),payload=h.responses[shared];
    h.responses[shared]=()=>gate.promise;
    const controller=new AbortController();
    if(cause==='before')controller.abort();
    const result=ticket.verify({signal:controller.signal});
    if(cause==='cancel')controller.abort();
    if(cause==='expired')h.setTime(grant.expiresAtMs);
    if(cause==='disabled')h.blocked.add('threads');
    if(cause==='reopen')void h.open();
    if(cause==='offline')gate.reject(Error('offline'));
    else if(cause==='malformed')gate.resolve(Response.json({providers:[]}));
    else if(!['cancel','stall'].includes(cause))gate.resolve(Response.json(payload));
    assert.equal(await result,false,cause);
    if(cause==='before')assert.equal(h.requests.length,0);
    if(['cancel','stall'].includes(cause)){
      assert.equal(h.requests[0].signal.aborted,true);
      gate.resolve(Response.json(payload));
    }
    assert.ok(h.requests.every(call=>call.method==='GET'));
  }
});

test('the last local check rejects expiry, rollback, disabled channels or a newer editor after verification',async t=>{
  for(const reason of ['expiry','rollback','disabled','reopen']){
    const h=harness(t,{selected:['youtube']});
    await h.open();
    const ticket=h.capture();
    assert.equal(ticket.current(),true);
    h.ui.close();
    assert.equal(await ticket.verify(),true);
    assert.equal(ticket.current(),true);
    if(reason==='expiry')h.setTime(h.responses[yt].connection.expiresAtMs);
    if(reason==='rollback')h.setTime(NOW-1);
    if(reason==='disabled')h.blocked.add('youtube');
    if(reason==='reopen')await h.open();
    const count=h.requests.length;
    assert.equal(ticket.current(),false);
    assert.equal(h.requests.length,count);
  }
});
