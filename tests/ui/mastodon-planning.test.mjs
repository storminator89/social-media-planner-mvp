import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import {describeMastodonPlanningStatus as describe,refreshMastodonPlanningStatus as refresh,clearMastodonPlanningStatus as clear,
 mastodonComposerAccount as account,mastodonReviewBinding as binding,mastodonSetupBinding as setup} from '../../public/mastodon-planning.js';
import {CHANNELS,normalizeState} from '../../public/model.js';
import {createTaktStore} from '../../modules/data/takt-adapter.mjs';
import {createPlannerClient} from '../../modules/data/client.mjs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {D1TestAdapter,R2TestAdapter,png} from '../data/support.mjs';
const profile={provider:'mastodon',instance:'https://kanoa.de',scope:'profile',canPublish:false,phase:'linked',account:'fixture'};
const publishing={phase:'linked',account:'fixture',canPublish:true,canStart:false};
const verified={...profile,canStart:false,verifiedAtMs:100,recoveryVersion:3};
const active={...publishing,canRevoke:true,canRecover:true,recoveryPending:false,recoveryReady:false,
 accountMismatch:false,expired:false,profileRevision:3,grantRevision:8};
const disconnected={provider:'mastodon',instance:'https://kanoa.de',scope:'profile',phase:'not_connected',
 canStart:true,canPublish:false,recoveryVersion:null};
const needProfile={phase:'not_connected',canPublish:false,canStart:false,profileRequired:true};
const needWriting={phase:'not_connected',canPublish:false,canStart:true,account:verified.account};
test('setup privately binds the exact consent step across read-only checks',async()=>{
 for(const [p,v,label,mode] of [
  [disconnected,needProfile,{state:'login'},'profile:'],
  [verified,needWriting,{state:'profile',label:'@fixture'},'writing:']
 ]){
  const result=account({...p,accessToken:'private'},{...v,clientSecret:'hidden'});
  const key=setup(result);
  assert.ok(key.startsWith(mode));
  assert.doesNotMatch(key,/private|hidden/);
  assert.deepEqual(result,label);
  assert.deepEqual(Reflect.ownKeys(result),Object.keys(label));
  assert.equal(binding(result),null);
  const output={},calls=[];
  const next=await refresh({querySelector:()=>output},{fetchImpl:async(url,options)=>{
   calls.push([options.method,url]);
   return Response.json(url.includes('/oauth/')?p:v);
  }});
  assert.deepEqual(calls,[['GET','/api/providers/mastodon/oauth/readiness'],['GET','/api/providers/mastodon/publishing/readiness']]);
  assert.equal(setup(next),key);
  assert.ok(!output.textContent.includes(key));
  for(const copy of [undefined,null,label,{...result},JSON.parse(JSON.stringify(result))])assert.equal(setup(copy),null);
  result.label='@another';
  assert.equal(setup(result),null);
  next.state='ready';
  assert.equal(setup(next),null);
 }
});
test('retry, recovery, account and revision changes invalidate the former setup choice',()=>{
 const first=setup(account(disconnected,needProfile));
 const writing=setup(account(verified,needWriting));
 const keys=new Set([first,writing]);
 for(const phase of ['declined','revoked','recovered']){
  const p={...disconnected,phase,recoveryVersion:3};
  const v={...needWriting,phase,canRecover:phase==='declined'};
  for(const key of [setup(account(p,needProfile)),setup(account({...p,recoveryVersion:4},needProfile)),setup(account(verified,v))]){
   assert.ok(key);
   assert.ok(!keys.has(key));
   keys.add(key);
  }
 }
 for(const result of [
  account({...verified,recoveryVersion:4},needWriting),
  account({...verified,account:'another'},{...needWriting,account:'another'}),
  account(disconnected,{...needProfile,phase:'revoked'})
 ]){
  assert.ok(setup(result));
  assert.ok(!keys.has(setup(result)));
 }
});
test('a display hint alone cannot authorize either setup shortcut',()=>{
 for(const [p,v] of [[disconnected,needProfile],[verified,needWriting]]){
  for(const patch of [{canStart:!p.canStart},{scope:'write:statuses'},{instance:'https://example.org'},
      {phase:'pending'},{recoveryPending:true},{recoveryVersion:undefined},{recoveryVersion:0},
      {recoveryVersion:'3'},{recoveryVersion:Number.MAX_SAFE_INTEGER+1}]){
   assert.equal(setup(account({...p,...patch},v)),null);
  }
  for(const patch of [{canStart:!v.canStart},{canPublish:true},{phase:'pending'},{phase:'not_configured'},
      {account:'other'},{expired:true},{accountMismatch:true},{canRevoke:true},{canRecover:true},
      {recoveryReady:true},{recoveryPending:true},{profileRevision:3},{grantRevision:8}]){
   assert.equal(setup(account(p,{...v,...patch})),null);
  }
 }
 for(const [p,v] of [[verified,active],[verified,needProfile],[disconnected,needWriting],[null,null],
   [disconnected,{...needProfile,profileRequired:undefined}],[{...disconnected,account:'fixture'},needProfile],
   [{...disconnected,recoveryVersion:1},needProfile],[{...disconnected,phase:'declined'},needProfile],
   [{...verified,verifiedAtMs:null},needWriting],[{...verified,recoveryVersion:null},needWriting],
   [verified,{...needWriting,phase:'declined',canRecover:false}],[verified,{...needWriting,profileRequired:true}]]){
  assert.equal(setup(account(p,v)),null);
 }
});
test('review compares the exact account and both versions without adding fields to composer hints',async()=>{
 const label={state:'ready',label:'@fixture'};
 const result=account({...verified,accessToken:'private'},{...active,clientSecret:'hidden'});
 assert.deepEqual(result,label);
 assert.deepEqual(Reflect.ownKeys(result),['state','label']);
 const key=binding(result);
 assert.equal(typeof key,'string');
 assert.doesNotMatch(key,/private|hidden/);
 const root={querySelector:()=>({})},calls=[];
 const fresh=await refresh(root,{fetchImpl:async(url,options)=>{
  calls.push(options.method);
  return Response.json(url.includes('/oauth/')?verified:active);
 }});
 assert.deepEqual(calls,['GET','GET']);
 assert.deepEqual(fresh,label);
 assert.equal(binding(fresh),key);
 for(const changed of [
  account(verified,{...active,grantRevision:9}),
  account({...verified,recoveryVersion:4},{...active,profileRevision:4}),
  account({...verified,account:'another'},{...active,account:'another'})
 ]){
  assert.ok(binding(changed));
  assert.notEqual(binding(changed),key);
 }
 for(const detached of [undefined,null,label,{...fresh},JSON.parse(JSON.stringify(fresh))])assert.equal(binding(detached),null);
 result.label='@another';
 assert.equal(binding(result),null);
});
test('old, inconsistent or uncertain readiness can never confirm a direct review',()=>{
 assert.deepEqual(account(verified,publishing),{state:'ready',label:'@fixture'});
 assert.equal(binding(account(verified,publishing)),null);
 for(const value of [undefined,null,'8',0,-1,1.5,Number.MAX_SAFE_INTEGER+1]){
  assert.equal(binding(account(verified,{...active,grantRevision:value})),null);
  assert.equal(binding(account({...verified,recoveryVersion:value},{...active,profileRevision:value})),null);
 }
 for(const patch of [{canPublish:false},{canStart:true},{account:'other'},{expired:true},{accountMismatch:true},
  {profileRequired:true},{profileRevision:4},{recoveryPending:true},{recoveryReady:'false'},{canRevoke:false},{canRecover:0}]){
  assert.equal(binding(account(verified,{...active,...patch})),null);
 }
 for(const patch of [{recoveryVersion:undefined},{verifiedAtMs:null},{canStart:true},{phase:'pending'},{scope:'other'}]){
  assert.equal(binding(account({...verified,...patch},active)),null);
 }
});
test('planning availability does not imply publishing and permissions stay distinct',()=>{
 assert.ok(CHANNELS.find(c=>c.id==='mastodon'));assert.match(describe(profile,publishing),/Versandzugriff bestätigt/);
 for(const [p,v] of [[null,publishing],[{...profile,scope:'write:statuses'},publishing],[profile,{...publishing,account:'other'}],[profile,{...publishing,phase:'pending'}]])assert.doesNotMatch(describe(p,v),/Versandzugriff bestätigt/);
 assert.match(describe(profile,{...publishing,expired:true}),/abgelaufen/);assert.match(describe(profile,{...publishing,accountMismatch:true}),/nicht zum selben Konto/);assert.match(describe(null,null),/nicht verfügbar/);
});
test('status reads GET only and ignores late responses after close or newer open',async()=>{
 const output={textContent:''},root={querySelector:()=>output},pending=[],calls=[];
 const first=refresh(root,{fetchImpl:(url,options)=>{calls.push({url,options});return new Promise(resolve=>pending.push(resolve));}});
 clear();output.textContent='closed';pending.forEach(resolve=>resolve({ok:true,json:async()=>profile}));await first;assert.equal(output.textContent,'closed');
 await refresh(root,{fetchImpl:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>url.includes('/oauth/')?profile:publishing};}});
 assert.match(output.textContent,/Versandzugriff bestätigt/);assert.ok(calls.every(c=>c.options.method==='GET'&&c.url.endsWith('/readiness')&&!c.options.body));
 await refresh(root,{fetchImpl:async()=>{throw Error('offline');}});assert.match(output.textContent,/nicht verfügbar/);
});
test('existing three-channel planner preserves data and persists Mastodon on ordinary save',async()=>{
 const env={DB:new D1TestAdapter(),BUCKET:new R2TestAdapter()},requests=[];
 const client=createPlannerClient({fetcher:(path,opts={})=>{requests.push({path,method:opts.method||'GET'});return handlePlannerRequest(new Request('https://planner.example'+path,{...opts,headers:{...opts.headers,'oai-authenticated-user-id':'fixture'}}),env);}});
 const oldStore=createTaktStore({client,timezone:'Europe/Berlin',channels:CHANNELS.filter(c=>!['mastodon','facebook'].includes(c.id))});let old=await oldStore.load();old.channels[0].handle='@preserved';old.posts.push({id:'existing',text:'Keep me',channels:['instagram'],status:'draft',scheduledAt:null,scheduledInstant:null,scheduleBinding:null,timeZone:'Europe/Berlin',mediaItems:[{dataUrl:'data:image/png;base64,'+Buffer.from(png).toString('base64'),name:'fixture.png',alt:'Retained image',type:'image/png'}],title:'Keep title',tags:['Keep tag'],variantTexts:{instagram:'Keep variant'}});old=await oldStore.save(old);
 const store=createTaktStore({client,timezone:'Europe/Berlin',channels:CHANNELS});const before=await client.load(),loaded=normalizeState(await store.load());assert.equal((await client.load()).revision,before.revision);assert.equal(loaded.channels.length,CHANNELS.length);assert.equal(loaded.channels.find(c=>c.id==='instagram').handle,'@preserved');assert.deepEqual(loaded.posts,normalizeState(old).posts);
 loaded.posts.push({...loaded.posts[0],id:'mastodon-draft',text:'Fixture',channels:['mastodon'],variantTexts:{mastodon:'Own text'}});const saved=await store.save(loaded);assert.equal(saved.posts.length,2);const reloaded=await store.load();assert.equal(reloaded.channels.filter(c=>c.id==='mastodon').length,1);assert.deepEqual(reloaded.posts.find(p=>p.id==='mastodon-draft').channels,['mastodon']);assert.equal(reloaded.posts.find(p=>p.id==='mastodon-draft').variantTexts.mastodon,'Own text');assert.ok(requests.every(r=>!r.path.includes('/providers/')));
 await assert.rejects(oldStore.save(old),error=>error.status===409);
 const target=reloaded.posts.find(p=>p.id==='mastodon-draft');target.status='scheduled';target.scheduledAt='2027-02-01T10:00';target.scheduledInstant=null;target.scheduleBinding=null;
 const scheduled=await store.save(reloaded);assert.equal(scheduled.posts.find(p=>p.id==='mastodon-draft').status,'scheduled');assert.equal(scheduled.posts.find(p=>p.id==='mastodon-draft').scheduledAt,'2027-02-01T10:00');
 assert.deepEqual({...scheduled.posts.find(p=>p.id==='existing'),updatedAt:null},{...saved.posts.find(p=>p.id==='existing'),updatedAt:null});
 const oldClient=createTaktStore({client,timezone:'Europe/Berlin',channels:CHANNELS.filter(c=>c.id!=='mastodon')});await assert.rejects(oldClient.load(),error=>error.code==='UI_SCHEMA_UNSUPPORTED');
 assert.ok(requests.every(r=>!r.path.includes('/providers/')));
});
test('newer composer status wins over an earlier delayed read',async()=>{
 const output={textContent:''},root={querySelector:()=>output},pending=[];
 const old=refresh(root,{fetchImpl:()=>new Promise(resolve=>pending.push(resolve))});
 await refresh(root,{fetchImpl:async()=>({ok:false})});const latest=output.textContent;
 pending.forEach((resolve,i)=>resolve({ok:true,json:async()=>i===0?profile:publishing}));await old;assert.equal(output.textContent,latest);
});

test('filter and overview derive every planning target from CHANNELS and preserve selection',()=>{
 const app=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8'),html=readFileSync(new URL('../../public/index.html',import.meta.url),'utf8');
 const start=app.indexOf('function renderPlanningChannelControls(){'),end=app.indexOf('\nfunction render(){',start);assert.ok(start>=0&&end>start);
 const fields={'#channel-filter':{},'#planning-channel-count':{}},context=vm.createContext({CHANNELS,channel:'mastodon',esc:v=>String(v),$:id=>fields[id]});vm.runInContext(app.slice(start,end),context);context.renderPlanningChannelControls();
 for(const c of CHANNELS)assert.match(fields['#channel-filter'].innerHTML,new RegExp('value="'+c.id+'"'));
 assert.equal(fields['#channel-filter'].value,'mastodon');assert.equal(fields['#planning-channel-count'].textContent,String(CHANNELS.length));context.channel='all';context.renderPlanningChannelControls();assert.equal(fields['#channel-filter'].value,'all');
 assert.match(html,/id="planning-channel-count"/);assert.match(html,/Planungsziele/);assert.doesNotMatch(html,/Demo-Kanäle|<strong>3<\/strong>/);assert.match(app,/renderPostLabelFilter\(\);renderPlanningChannelControls\(\)/);
 const summary=app.slice(app.indexOf('function showChannels(){'),app.indexOf('\n',app.indexOf('function showChannels(){')));assert.doesNotMatch(summary,/Nicht verbunden|enthält beides nicht/);assert.match(summary,/Beispielprofil/);assert.match(summary,/Planungsziel/);
});

test('hung readiness request or JSON body times out without blocking planning or stale overwrite',async()=>{
 const output={textContent:''},root={querySelector:()=>output},signals=[];let complete;
 await refresh(root,{timeoutMs:5,fetchImpl:async(url,options)=>{signals.push(options.signal);if(url.includes('/oauth/'))return {ok:true,json:()=>new Promise(resolve=>{complete=resolve;})};return new Promise(()=>{});}});
 assert.match(output.textContent,/Profilstatus nicht verfügbar/);assert.match(output.textContent,/Veröffentlichungsstatus nicht verfügbar/);assert.ok(signals.every(signal=>signal.aborted));const final=output.textContent;complete(profile);await Promise.resolve();assert.equal(output.textContent,final);
});
