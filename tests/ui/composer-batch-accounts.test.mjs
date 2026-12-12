import assert from 'node:assert/strict';
import test from 'node:test';
import {createComposerAccounts} from '../../public/composer-accounts.js';
import {NOW,ORIGIN} from './youtube-fixtures.mjs';

const ids=['threads','facebook','linkedin','pinterest','instagram'];
const path=id=>'/api/providers/'+id+'/oauth/readiness';
const meta=path('meta'),instagram=path('instagram'),linkedin=path('linkedin');
const targets='/api/providers/meta/oauth/targets',social='/api/providers/social/readiness';
const grant={id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,expiresAtMs:NOW+60000};
const page={pageId:'1234',pageName:'Studio',instagramAccountId:null,instagramUsername:null};
const login=provider=>({provider,stage:'ready',publishingEnabled:true,connection:null});
const linked=provider=>({...login(provider),stage:'linked',connection:{...grant,label:'@studio',token:'secret-value'}});
const discovery=()=>({...login('meta'),schemaVersion:1,canStart:true,canDisconnect:false,accountSelection:true,
  instagramPublishingEnabled:false,instagramDiscoveryEnabled:true});
const upgrade=()=>({schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,accountSelection:true,
  publishingEnabled:true,instagramPublishingEnabled:false,instagramUpgradeEnabled:true,connection:{...grant,...page}});

function harness(t,{timeoutMs=500,siteOrigin=ORIGIN}={}){
  const responses={
    [meta]:discovery(),
    [targets]:{targets:[],expiresAtMs:null},
    [instagram]:login('instagram'),
    [linkedin]:{provider:'linkedin',stage:'ready',connection:null,schemaVersion:1,canDisconnect:false,
      authorizationUrl:null,targetConfirmed:true,requiredScopes:['openid','profile','w_member_social'],blockerCodes:[],
      capabilities:{initiation:true,callback:true,tokenExchange:true,accountVerification:true,publishing:false}},
    [social]:{providers:[linked('threads'),login('pinterest'),login('reddit'),login('tiktok')]}
  };
  const inputs=[...ids,'youtube','reddit','bluesky','mastodon','x','tiktok'].map(value=>({value,checked:false,disabled:false}));
  const root={querySelectorAll:selector=>selector.startsWith('input')?inputs:[]};
  const select=selection=>inputs.forEach(input=>input.checked=selection.includes(input.value));
  const requests=[],blocked=new Set();
  let time=NOW;
  const fetcher=async(path,options)=>{
    requests.push({path,...options});
    const data=responses[path];
    if(typeof data==='function')return data();
    return data?Response.json(data):new Response('unavailable',{status:503});
  };
  const accounts=createComposerAccounts({root,bulk:{querySelector:()=>({}),addEventListener(){}},preview:{},
    allowed:id=>!blocked.has(id),siteOrigin,fetcher,now:()=>time,timeoutMs});
  t.after(()=>accounts.close());
  function capture(selection){
    select(selection);
    const count=requests.length;
    const result=accounts.captureBatchConnections(selection);
    assert.equal(requests.length,count);
    return result;
  }
  function paths(){
    for(const request of requests){
      assert.equal(request.method,'GET');
      assert.equal(request.body,undefined);
      assert.equal(request.credentials,'same-origin');
      assert.equal(request.cache,'no-store');
      assert.equal(request.redirect,'error');
    }
    return requests.splice(0).map(request=>request.path).sort();
  }
  return {accounts,responses,select,capture,inputs,paths,blocked,setTime:value=>time=value};
}

test('all five targets share one immutable snapshot and verify each relevant group only once after close',async t=>{
  const h=harness(t),selection=[...ids];
  assert.equal(h.capture(selection),null);
  const loading=h.accounts.open();
  assert.equal(h.capture(selection),null);
  await loading;
  const ticket=h.capture(selection);
  selection.reverse();
  h.accounts.close();
  h.paths();
  for(const item of [ticket,ticket.providers,ticket.routes])assert.ok(Object.isFrozen(item));
  assert.deepEqual(Reflect.ownKeys(ticket).sort(),['current','providers','routes','verify']);
  const routes={threads:'linked',facebook:'start',linkedin:'start',pinterest:'start',instagram:'start'};
  assert.deepEqual(ticket.providers,ids);
  assert.deepEqual(ticket.routes,routes);
  assert.deepEqual(JSON.parse(JSON.stringify(ticket)),{providers:ids,routes});
  assert.equal(ticket.current(),true);
  h.responses[social].providers.reverse();
  assert.equal(await ticket.verify({signal:new AbortController().signal}),true);
  assert.deepEqual(h.paths(),[meta,targets,linkedin,social].sort());
});

test('two pending logins qualify, two ready grants keep the existing review path',async t=>{
  const h=harness(t),pair=['threads','pinterest'];
  h.responses[social].providers[0]=login('threads');
  await h.accounts.open();
  const ticket=h.capture(pair);
  assert.deepEqual(ticket.routes,{threads:'start',pinterest:'start'});
  assert.equal(h.accounts.captureReview(pair),null);
  h.accounts.close();
  h.paths();
  assert.equal(await ticket.verify(),true);
  assert.deepEqual(h.paths(),[social]);
  h.responses[social].providers.splice(0,2,linked('threads'),linked('pinterest'));
  assert.equal(await ticket.verify(),false);
  await h.accounts.open();
  assert.equal(h.capture(pair),null);
  assert.ok(h.accounts.captureReview(pair));
});

test('the editor requires an exact selection of two to five enabled scheduling targets',async t=>{
  const h=harness(t);
  await h.accounts.open();
  for(const selection of [[],['threads'],['threads','threads'],['pinterest','unknown'],[...ids,'youtube'],
    ...['tiktok','youtube','reddit','bluesky','mastodon','x'].map(id=>['pinterest',id])]){
    assert.equal(h.capture(selection),null);
  }
  h.select(ids);
  for(const selection of [null,'threads',ids.slice(1)])assert.equal(h.accounts.captureBatchConnections(selection),null);
  h.inputs[0].disabled=true;
  assert.equal(h.capture(ids),null);
  h.inputs[0].disabled=false;
  h.blocked.add('linkedin');
  assert.equal(h.capture(ids),null);
  h.blocked.clear();
  h.inputs.push({...h.inputs[0]});
  assert.equal(h.capture(ids),null);
  const local=harness(t,{siteOrigin:'https://planner.local'});
  await local.accounts.open();
  assert.equal(local.capture(ids),null);
});

test('a different account, grant, expiry, authorization or pending login invalidates the entire selection',async t=>{
  for(const change of [
    r=>r[social].providers[0].connection.id='ab64d661-f732-41e6-bb58-87e0505c6319',
    r=>r[social].providers[0].connection.revision++,
    r=>r[social].providers[0].connection.expiresAtMs++,
    r=>r[social].providers[0]=login('threads'),
    r=>r[social].providers[1]=linked('pinterest'),
    r=>r[social].providers[1]={...login('pinterest'),publishingEnabled:false,mediaUnavailable:true},
    r=>r[linkedin].blockerCodes=['PUBLISHING_DISABLED'],
    r=>r[linkedin]=null,
    r=>r[meta].instagramDiscoveryEnabled=false,
    r=>r[targets]=null,
    r=>r[targets]={targets:[page,{...page,pageId:'568'}],expiresAtMs:grant.expiresAtMs}
  ]){
    const h=harness(t);
    await h.accounts.open();
    const ticket=h.capture(ids);
    h.accounts.close();
    change(h.responses);
    assert.equal(await ticket.verify(),false,String(change));
  }
});

test('one pending login never permits substitution of linked Facebook, Instagram, LinkedIn or Pinterest grants',async t=>{
  const h=harness(t),r=h.responses;
  r[meta]={schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,publishingEnabled:true,
    directInstagram:true,instagramPublishingEnabled:false,connection:{...grant,...page}};
  r[instagram]=linked('instagram');
  r[instagram].connection.subject='567';
  Object.assign(r[linkedin],{stage:'linked',canDisconnect:true,connection:{...grant,status:'linked'}});
  Object.assign(r[linkedin].capabilities,{initiation:false,publishing:true});
  r[social].providers.splice(0,2,login('threads'),linked('pinterest'));
  await h.accounts.open();
  const ticket=h.capture(ids);
  h.accounts.close();
  assert.deepEqual(ticket.routes,{threads:'start',facebook:'linked',instagram:'linked',linkedin:'linked',pinterest:'linked'});
  assert.equal(await ticket.verify(),true);
  for(const [connection,field,value] of [
    [r[meta].connection,'pageId','987'],
    [r[instagram].connection,'subject','988'],
    [r[linkedin].connection,'id','ab64d661-f732-41e6-bb58-87e0505c6319'],
    [r[social].providers[1].connection,'revision',5]
  ]){
    const before=connection[field];
    connection[field]=value;
    assert.equal(await ticket.verify(),false);
    connection[field]=before;
  }
});

test('direct Instagram and Page discovery recheck only the intended authorization path',async t=>{
  const h=harness(t);
  Object.assign(h.responses[meta],{directInstagram:true,instagramDiscoveryEnabled:false});
  await h.accounts.open();
  const direct=h.capture(['instagram','linkedin']),fb=h.capture(['facebook','threads']);
  h.accounts.close();
  h.paths();
  assert.deepEqual(direct.routes,{instagram:'instagram',linkedin:'start'});
  assert.equal(await fb.verify(),true);
  assert.deepEqual(h.paths(),[meta,targets,social].sort());
  h.responses[targets]=null;
  assert.equal(await direct.verify(),true);
  assert.deepEqual(h.paths(),[meta,instagram,linkedin].sort());
  h.responses[meta]=discovery();
  h.responses[targets]={targets:[],expiresAtMs:null};
  assert.equal(await direct.verify(),false);
  assert.deepEqual(h.paths(),[meta,targets,linkedin].sort());
  await h.accounts.open();
  const shared=h.capture(['instagram','linkedin']);
  h.accounts.close();
  assert.equal(await shared.verify(),true);
  h.responses[targets]=null;
  assert.equal(await shared.verify(),false);
});

test('an Instagram upgrade keeps the exact Page grant and expiry even without Facebook selected',async t=>{
  const h=harness(t);
  h.responses[meta]=upgrade();
  await h.accounts.open();
  const ticket=h.capture(['instagram','linkedin']);
  assert.deepEqual(ticket.routes.instagram,{target:'instagram',connectionId:grant.id,revision:grant.revision,expiresAtMs:grant.expiresAtMs});
  assert.ok(Object.isFrozen(ticket.routes.instagram));
  assert.doesNotMatch(JSON.stringify(ticket),/pageId|Studio|secret-value|@studio/);
  h.accounts.close();
  h.paths();
  assert.equal(await ticket.verify(),true);
  assert.deepEqual(h.paths(),[meta,linkedin].sort());
  for(const change of [{revision:5},{pageId:'3456'},{expiresAtMs:grant.expiresAtMs+1000}]){
    h.responses[meta]=upgrade();
    Object.assign(h.responses[meta].connection,change);
    assert.equal(await ticket.verify(),false);
  }
  h.paths();
  h.setTime(grant.expiresAtMs);
  assert.equal(ticket.current(),false);
  assert.equal(await ticket.verify(),false);
  assert.deepEqual(h.paths(),[]);
});

test('missing permissions, setup, expired grants, storage and pending Page selection are never actionable',async t=>{
  for(const change of [
    r=>r[social].providers[0].publishingEnabled=false,
    r=>r[social].providers[0].connection.expiresAtMs=NOW,
    r=>r[social].providers[1]={...login('pinterest'),publishingEnabled:false,mediaUnavailable:true},
    r=>r[linkedin].blockerCodes=['PUBLISHING_DISABLED'],
    r=>r[meta]=null,
    r=>r[targets]={targets:[page,{...page,pageId:'568'}],expiresAtMs:grant.expiresAtMs}
  ]){
    const h=harness(t);
    change(h.responses);
    await h.accounts.open();
    assert.equal(h.capture(ids),null,String(change));
  }
});

test('changed permissions, clock, editor generation and abort invalidate the snapshot before further reads',async t=>{
  const h=harness(t);
  await h.accounts.open();
  const ticket=h.capture(ids);
  h.accounts.close();
  h.paths();
  assert.equal(await ticket.verify({signal:AbortSignal.abort()}),false);
  h.blocked.add('threads');
  assert.equal(ticket.current(),false);
  h.blocked.clear();
  h.setTime(NOW-1);
  assert.equal(ticket.current(),false);
  h.setTime(grant.expiresAtMs);
  assert.equal(await ticket.verify(),false);
  assert.deepEqual(h.paths(),[]);
  h.setTime(NOW);
  await h.accounts.open();
  h.paths();
  assert.equal(ticket.current(),false);
  assert.equal(await ticket.verify(),false);
  assert.deepEqual(h.paths(),[]);
});

test('an ignored cancellation or timeout cannot trigger a late retry',async t=>{
  const h=harness(t,{timeoutMs:100});
  await h.accounts.open();
  const ticket=h.capture(['threads','pinterest']);
  h.accounts.close();
  h.paths();
  const gate=Promise.withResolvers(),original=h.responses[social];
  h.responses[social]=()=>gate.promise;
  const controller=new AbortController();
  const pending=ticket.verify({signal:controller.signal});
  controller.abort();
  assert.equal(await pending,false);
  assert.equal(await ticket.verify(),false);
  gate.resolve(Response.json(original));
  await new Promise(setImmediate);
  assert.deepEqual(h.paths(),[social,social]);
});
