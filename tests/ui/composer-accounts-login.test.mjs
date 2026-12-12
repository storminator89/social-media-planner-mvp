import test from 'node:test';
import assert from 'node:assert/strict';
import {createComposerAccounts} from '../../public/composer-accounts.js';
import {mastodonComposerAccount} from '../../public/mastodon-planning.js';
import {readQueueLogins} from '../../public/queue-login.js';
import {NOW,ORIGIN,readiness as youtube} from './youtube-fixtures.mjs';

const social=['threads','pinterest','reddit','tiktok'];
const providers=['facebook','instagram','linkedin','youtube','bluesky',...social];
const path=id=>'/api/providers/'+id+'/oauth/readiness';
const targets='/api/providers/meta/oauth/targets',shared='/api/providers/social/readiness';
const grant={id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,expiresAtMs:NOW+60000};
const page={pageId:'1234',pageName:'Studio',instagramAccountId:null,instagramUsername:null};
const upgrade={schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,
  accountSelection:true,publishingEnabled:true,instagramPublishingEnabled:false,instagramUpgradeEnabled:true,
  connection:{...grant,...page,accessToken:'secret-value'}};

function harness(t,siteOrigin=ORIGIN){
  const ready=provider=>({provider,stage:'ready',publishingEnabled:true,connection:null});
  const responses={
    [path('meta')]:{...ready('meta'),schemaVersion:1,canStart:true,canDisconnect:false,accountSelection:true,
      instagramPublishingEnabled:false,instagramDiscoveryEnabled:true},
    [targets]:{targets:[],expiresAtMs:null},
    [path('instagram')]:ready('instagram'),
    [path('linkedin')]:{provider:'linkedin',stage:'ready',connection:null,schemaVersion:1,canDisconnect:false,authorizationUrl:null,targetConfirmed:true,
      requiredScopes:['openid','profile','w_member_social'],blockerCodes:[],
      capabilities:{initiation:true,callback:true,tokenExchange:true,accountVerification:true,publishing:false}},
    [path('youtube')]:{...youtube('ready'),blockerCodes:['TOKEN_REFRESH_UNAVAILABLE','PUBLISHING_DISABLED'],
      channelSelection:'google',expectedChannelId:null,targetConfirmed:false},
    [path('bluesky')]:ready('bluesky'),
    [shared]:{providers:social.map(ready)}
  };
  const ids=[...providers,'mastodon','x'];
  const inputs=ids.map(value=>({value,checked:false,disabled:false}));
  const nodes=ids.map(id=>({dataset:{composerAccount:id},setAttribute(){},removeAttribute(){},closest:()=>({removeAttribute(){}})}));
  const root={querySelectorAll:selector=>selector.startsWith('input')?inputs:nodes};
  const calls=[],blocked=new Set();
  let time=NOW;
  const options={siteOrigin,now:()=>time,fetcher:async(url,request)=>{
    calls.push({url,...request});
    const data=responses[url];
    if(typeof data==='function')return data();
    return data?Response.json(data):new Response('unavailable',{status:503});
  }};
  const ui=createComposerAccounts({...options,root,bulk:{querySelector:()=>({}),addEventListener(){}},
    preview:{},allowed:id=>!blocked.has(id)});
  t.after(()=>ui.close());
  const select=(...ids)=>inputs.forEach(input=>input.checked=ids.includes(input.value));
  const capture=id=>{
    select(id);
    const count=calls.length;
    const result=ui.captureLogin([id]);
    assert.equal(calls.length,count,'capture must use the existing read');
    return result;
  };
  return {ui,options,calls,nodes,inputs,select,capture,responses,blocked,setTime:value=>time=value};
}

test('one selected channel captures the exact Queue login route without extra requests or connection details',async t=>{
  const h=harness(t);
  assert.equal(h.capture('threads'),null);
  const loading=h.ui.open({state:'login'});
  assert.equal(h.capture('threads'),null);
  await loading;
  assert.deepEqual(h.calls.map(call=>call.url).sort(),
    [path('meta'),targets,path('youtube'),path('linkedin'),path('x'),path('bluesky'),shared].sort());
  const routes=await readQueueLogins(providers,h.options);
  for(const provider of providers){
    const ticket=h.capture(provider);
    assert.ok(Object.isFrozen(ticket));
    assert.deepEqual(Reflect.ownKeys(ticket).sort(),['current','provider','route']);
    assert.equal(ticket.provider,provider);
    assert.equal(ticket.route,'start');
    assert.equal(ticket.route,routes[provider]);
    assert.equal(ticket.current(),true);
    assert.equal(h.ui.captureReview([provider]),null);
  }
  assert.equal(h.capture('x'),null);
  assert.equal(h.capture('mastodon'),null);
  assert.ok(h.calls.every(call=>call.method==='GET'&&call.body===undefined&&call.credentials==='same-origin'));
});

test('only an exact, enabled single selection qualifies, and saved tickets expire on editor or account changes',async t=>{
  const h=harness(t);
  await h.ui.open();
  h.select('threads');
  for(const ids of [null,'threads',[],['threads','threads'],['threads','reddit'],['pinterest'],['__proto__']]){
    assert.equal(h.ui.captureLogin(ids),null);
  }
  h.select('threads','reddit');
  assert.equal(h.ui.captureLogin(['threads']),null);
  const input=h.inputs.find(item=>item.value==='threads');
  input.disabled=true;
  assert.equal(h.capture('threads'),null);
  input.disabled=false;
  h.blocked.add('threads');
  assert.equal(h.capture('threads'),null);
  h.blocked.clear();
  const ids=['threads'],ticket=h.ui.captureLogin(ids);
  ids[0]='reddit';
  h.ui.close();
  assert.equal(ticket.provider,'threads');
  assert.equal(ticket.current(),true);
  assert.equal(h.capture('threads'),null);
  h.blocked.add('threads');
  assert.equal(ticket.current(),false);
  h.blocked.clear();
  h.setTime(NOW-1);
  assert.equal(ticket.current(),false);
  h.setTime(NOW);
  await h.ui.open();
  assert.equal(ticket.current(),false);
  assert.equal(h.capture('threads').current(),true);
});

test('a late read cannot offer a login in a newer editor, even if cancellation was ignored',async t=>{
  const h=harness(t),gate=Promise.withResolvers(),old=h.responses[shared];
  h.responses[shared]=()=>gate.promise;
  const pending=h.ui.open();
  assert.equal(h.capture('threads'),null);
  h.responses[shared]=null;
  await h.ui.open();
  gate.resolve(Response.json(old));
  await pending;
  await new Promise(setImmediate);
  assert.equal(h.capture('threads'),null);
  assert.equal(h.capture('bluesky').route,'start');
});

test('ambiguous site origins cannot offer a publishing login',async t=>{
  for(const origin of ['https://planner.local','https://planner.example.']){
    const h=harness(t,origin);
    await h.ui.open();
    for(const id of providers)assert.equal(h.capture(id),null,id);
  }
});

test('direct Instagram is independent of pending Page selection and requires publishing permission and a known route',async t=>{
  const h=harness(t),r=h.responses;
  Object.assign(r[path('meta')],{directInstagram:true,instagramDiscoveryEnabled:false});
  r[targets]={targets:[page,{...page,pageId:'568'}],expiresAtMs:grant.expiresAtMs};
  await h.ui.open();
  assert.equal(h.capture('facebook'),null);
  assert.equal(h.capture('instagram').route,'instagram');
  r[path('instagram')].publishingEnabled=false;
  await h.ui.open();
  assert.equal(h.capture('instagram'),null);
  r[path('instagram')].publishingEnabled=true;
  r[path('meta')]=null;
  await h.ui.open();
  assert.equal(h.capture('instagram'),null);
});

test('Page discovery requires a positive empty selection and an enabled Instagram publishing route',async t=>{
  const h=harness(t),r=h.responses;
  const pages=[page,{...page,pageId:'890',instagramAccountId:'567',instagramUsername:'studio'}];
  for(const choice of [null,{targets:pages,expiresAtMs:grant.expiresAtMs},{targets:pages,expiresAtMs:NOW}]){
    r[targets]=choice;
    await h.ui.open();
    assert.equal(h.capture('facebook'),null);
    assert.equal(h.capture('instagram'),null);
  }
  r[targets]={targets:[],expiresAtMs:null};
  r[path('meta')].instagramDiscoveryEnabled=false;
  await h.ui.open();
  assert.equal(h.capture('facebook').route,'start');
  assert.equal(h.capture('instagram'),null);
  r[path('meta')].instagramPublishingEnabled=true;
  await h.ui.open();
  assert.equal(h.capture('instagram').route,'start');
});

test('only the exact active Instagram upgrade is offered and its deadline survives close',async t=>{
  const h=harness(t),r=h.responses;
  r[path('meta')]=upgrade;
  await h.ui.open();
  const ticket=h.capture('instagram');
  assert.equal(h.capture('facebook'),null);
  assert.ok(Object.isFrozen(ticket.route));
  assert.deepEqual(ticket.route,{target:'instagram',connectionId:grant.id,revision:grant.revision,expiresAtMs:grant.expiresAtMs});
  assert.deepEqual(ticket.route,(await readQueueLogins(['instagram'],h.options)).instagram);
  assert.doesNotMatch(JSON.stringify(h.nodes),/secret-value|eb64d661-|revision|connectionId|accessToken/);
  h.setTime(grant.expiresAtMs);
  assert.equal(h.capture('instagram'),null);
  h.setTime(NOW);
  h.ui.close();
  assert.equal(ticket.current(),true);
  h.setTime(grant.expiresAtMs);
  assert.equal(ticket.current(),false);
  h.setTime(NOW);
  const {instagramUpgradeEnabled,...base}=upgrade;
  for(const status of [base,{...base,instagramUpgradePending:true},{...base,instagramMediaUnavailable:true},
    {...upgrade,connection:{...upgrade.connection,revision:0}},{...upgrade,connection:{...upgrade.connection,id:'bad'}}]){
    r[path('meta')]=status;
    await h.ui.open();
    assert.equal(h.capture('instagram'),null);
  }
});

test('profile-only login hints, missing media storage, malformed and unavailable reads never grant a shortcut',async t=>{
  const h=harness(t),r=h.responses;
  Object.assign(r[path('meta')],{publishingEnabled:false,instagramDiscoveryEnabled:false});
  r[path('linkedin')].blockerCodes=['PUBLISHING_DISABLED'];
  r[path('youtube')]=youtube('ready');
  r[path('bluesky')].publishingEnabled=false;
  for(const entry of r[shared].providers)entry.publishingEnabled=false;
  await h.ui.open();
  for(const id of providers)assert.equal(h.capture(id),null,id);
  r[path('linkedin')].targetConfirmed=false;
  r[path('youtube')].mediaUnavailable=true;
  r[path('bluesky')]=null;
  for(const entry of r[shared].providers){
    if(['tiktok','pinterest'].includes(entry.provider))entry.mediaUnavailable=true;
    else entry.stage='unavailable';
  }
  await h.ui.open();
  for(const id of providers)assert.equal(h.capture(id),null,id);
});

test('linked accounts and expired grants, even if a reconnect is available, retain their own paths',async t=>{
  const h=harness(t),r=h.responses;
  r[path('youtube')]=youtube('expired');
  r[path('youtube')].uploadPolicy.reconnect=true;
  r[path('youtube')].blockerCodes=['CONNECTION_EXPIRED'];
  Object.assign(r[path('linkedin')],{stage:'expired',connection:{...grant,status:'expired',expiresAtMs:NOW-1},canDisconnect:true});
  Object.assign(r[path('meta')],{stage:'expired',connection:{...grant,...page,expiresAtMs:NOW-1},canDisconnect:true});
  for(const row of [r[path('bluesky')],...r[shared].providers]){
    row.stage='expired';
    row.connection={...grant,label:'@studio.example',expiresAtMs:NOW-1,canRefresh:row.provider==='pinterest'};
  }
  await h.ui.open();
  for(const id of providers)assert.equal(h.capture(id),null,id);
  r[path('youtube')]=youtube();
  await h.ui.open();
  assert.equal(h.capture('youtube'),null);
  assert.ok(h.ui.captureReview(['youtube']));
});

const profilePath=path('mastodon'),writingPath='/api/providers/mastodon/publishing/readiness';
function mastodon(h,route){
  const profile={provider:'mastodon',instance:'https://kanoa.de',scope:'profile',phase:'not_connected',
    canPublish:false,canStart:true,recoveryVersion:null};
  const publishing={phase:'not_connected',canPublish:false,canStart:false};
  if(route==='profile')publishing.profileRequired=true;
  else{
    Object.assign(profile,{phase:'linked',canStart:false,recoveryVersion:3,verifiedAtMs:100,account:'fixture'});
    Object.assign(publishing,{canStart:true,account:profile.account});
  }
  h.responses[profilePath]=profile;
  h.responses[writingPath]=publishing;
  h.select('mastodon');
  return mastodonComposerAccount(profile,publishing);
}

for(const route of ['profile','writing'])test('Mastodon '+route+' setup rechecks both local status reads without starting OAuth',async t=>{
  const h=harness(t);
  await h.ui.open(mastodon(h,route));
  h.calls.length=0;
  const ids=['mastodon'],ticket=h.ui.captureMastodonSetup(ids);
  assert.ok(Object.isFrozen(ticket));
  assert.deepEqual(Reflect.ownKeys(ticket).sort(),['current','provider','route','verify']);
  assert.deepEqual(JSON.parse(JSON.stringify(ticket)),{provider:'mastodon',route});
  assert.equal(h.ui.captureLogin(ids),null);
  assert.equal(h.ui.captureReview(ids),null);
  assert.equal(ticket.current(),true);
  h.ui.close();
  assert.equal(h.ui.captureMastodonSetup(ids),null);
  ids[0]='threads';
  assert.equal(ticket.current(),true);
  assert.deepEqual(h.calls,[]);
  let exposed=false;
  assert.equal(await ticket.verify({signal:new AbortController().signal,onMastodonVerified:()=>{exposed=true;}}),true);
  assert.equal(exposed,false);
  assert.deepEqual(h.calls.map(call=>call.url),[profilePath,writingPath]);
  assert.ok(h.calls.every(call=>call.method==='GET'&&call.body===undefined&&call.credentials==='same-origin'&&
    call.cache==='no-store'&&call.redirect==='error'&&call.headers['X-Planner-Request']==='1'));
  h.responses[writingPath].phase='revoked';
  assert.equal(await ticket.verify(),false);
  mastodon(h,route==='writing'?'profile':'writing');
  assert.equal(await ticket.verify(),false);
});

test('Mastodon setup requires one enabled selection and the original validated status, never a label alone',async t=>{
  const h=harness(t),ids=['mastodon'];
  const status=mastodon(h,'writing');
  await h.ui.open({...status});
  assert.equal(h.ui.captureMastodonSetup(ids),null);
  await h.ui.open(status);
  for(const selection of [null,'mastodon',[],['threads'],['mastodon','mastodon'],['mastodon','threads']]){
    assert.equal(h.ui.captureMastodonSetup(selection),null);
  }
  h.select('threads','mastodon');
  assert.equal(h.ui.captureMastodonSetup(ids),null);
  h.select('mastodon');
  const input=h.inputs.find(item=>item.value==='mastodon');
  input.disabled=true;
  assert.equal(h.ui.captureMastodonSetup(ids),null);
  input.disabled=false;
  h.blocked.add('mastodon');
  assert.equal(h.ui.captureMastodonSetup(ids),null);
  h.blocked.clear();
  const ticket=h.ui.captureMastodonSetup(ids);
  h.ui.close();
  h.responses[profilePath].recoveryVersion++;
  assert.equal(await ticket.verify(),false,'same name but a new grant revision');
  h.responses[profilePath].recoveryVersion--;
  h.responses[profilePath].account=h.responses[writingPath].account='another';
  assert.equal(await ticket.verify(),false,'new account with the same revision');
  h.responses[profilePath]=null;
  assert.equal(await ticket.verify(),false);
});

test('Mastodon setup fails closed on cancellation, stale reads and disabled channels',async t=>{
  const h=harness(t);
  await h.ui.open(mastodon(h,'profile'));
  const ticket=h.ui.captureMastodonSetup(['mastodon']);
  h.ui.close();
  h.calls.length=0;
  assert.equal(await ticket.verify({signal:AbortSignal.abort()}),false);
  h.blocked.add('mastodon');
  assert.equal(ticket.current(),false);
  assert.equal(await ticket.verify(),false);
  h.blocked.clear();
  h.setTime(NOW-1);
  assert.equal(ticket.current(),false);
  assert.equal(await ticket.verify(),false);
  h.setTime(NOW);
  assert.deepEqual(h.calls,[]);
  const gate=Promise.withResolvers(),profile=h.responses[profilePath];
  h.responses[profilePath]=()=>gate.promise;
  const controller=new AbortController();
  const pending=ticket.verify({signal:controller.signal});
  controller.abort();
  assert.equal(await pending,false);
  assert.equal(h.calls[0].signal.aborted,true);
  const late=ticket.verify();
  await h.ui.open(mastodon(h,'profile'));
  gate.resolve(Response.json(profile));
  assert.equal(await late,false);
  assert.equal(ticket.current(),false);
});
