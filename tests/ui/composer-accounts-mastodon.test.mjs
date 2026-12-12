import test from 'node:test';
import assert from 'node:assert/strict';
import {
 clearMastodonPlanningStatus as clear,
 mastodonComposerAccount as account,
 refreshMastodonPlanningStatus as refresh
} from '../../public/mastodon-planning.js';

const profile={provider:'mastodon',scope:'profile',instance:'https://kanoa.de',
 phase:'linked',canStart:false,canPublish:false,account:'editor_1',verifiedAtMs:10};
const publishing={phase:'linked',canStart:false,canPublish:true,account:profile.account,accountMismatch:false,expired:false};
const notConnected={phase:'not_connected',canStart:false,canPublish:false};
const ready={state:'ready',label:'@editor_1'},profileOnly={state:'profile',label:'@editor_1'};

test('the composer needs a matching active grant and only exposes the verified profile handle',()=>{
 assert.deepEqual(account({...profile,accessToken:'ignore'},{...publishing,clientSecret:'ignore'}),ready);
 for(const grant of [
  {...notConnected,canStart:true}, {...notConnected,phase:'not_configured'},
  {...publishing,canPublish:false}, {...publishing,accountMismatch:true,canPublish:false},
  {...publishing,account:'another_account'}, {...publishing,phase:'pending',canPublish:false}
 ])assert.deepEqual(account(profile,grant),profileOnly);
 assert.deepEqual(account(profile,{...publishing,canPublish:false,expired:true}),{state:'renew'});
 assert.deepEqual(account(profile,{...publishing,expired:true,accountMismatch:true,canPublish:false}),profileOnly);
});

test('registration, setup and manual fallback do not imply an active connection',()=>{
 for(const phase of ['not_connected','revoked','recovered']){
  const start={...profile,phase,canStart:true};
  assert.deepEqual(account(start,{...notConnected,profileRequired:true}),{state:'login'});
  assert.deepEqual(account(start,{...notConnected,phase:'not_configured'}),{state:'setup'});
 }
 assert.deepEqual(account({...profile,phase:'not_configured'},null),{state:'setup'});
 assert.deepEqual(account({...profile,phase:'pending'},notConnected),{state:'manual'});
});

test('missing, malformed or unsafe readiness data cannot infer access or become a label',()=>{
 for(const broken of [null,{},{...profile,instance:'https://other.example'},{...profile,scope:'write'},
  {...profile,canPublish:true},{...profile,phase:'other'},{...profile,canStart:'false'}]){
  assert.deepEqual(account(broken,publishing),{state:'unknown'});
 }
 for(const broken of [null,{}, {...publishing,phase:'other'},{...publishing,canPublish:'true'},
  {...publishing,expired:0},{...publishing,accountMismatch:null},{...publishing,canStart:undefined},
  {...publishing,canStart:true},{...publishing,account:'@name'},{...publishing,account:{}}]){
  assert.deepEqual(account(profile,broken),{state:'unknown'});
 }
 for(const value of [null,'','@name','name\nother','name\u202e','<b>name</b>','https://other.example','a'.repeat(101)]){
  assert.deepEqual(account({...profile,account:value},{...publishing,account:value}),{state:'unknown'});
 }
});

function composer(){
 const nodes={'[data-mastodon-details]':{open:true},'[data-mastodon-status]':{},'[data-mastodon-summary]':{}};
 return {querySelector:id=>nodes[id]};
}

test('one pair of read-only requests updates the detail, summary and account together',async()=>{
 const root=composer(),calls=[];
 const result=await refresh(root,{fetchImpl:async(url,options)=>{
  calls.push({url,options});
  return Response.json(url.includes('/oauth/')?{...profile,token:'private'}:publishing);
 }});
 assert.deepEqual(result,ready);
 assert.deepEqual(calls.map(c=>c.url),['/api/providers/mastodon/oauth/readiness','/api/providers/mastodon/publishing/readiness']);
 for(const {options} of calls){
  assert.equal(options.method,'GET');
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.cache,'no-store');
  assert.equal(options.redirect,'error');
  assert.equal(options.body,undefined);
 }
 assert.equal(root.querySelector('[data-mastodon-details]').open,false);
 assert.match(root.querySelector('[data-mastodon-summary]').textContent,/Versandzugriff bestätigt/);
 const detail=root.querySelector('[data-mastodon-status]').textContent;
 assert.match(detail,/@editor_1/);
 assert.doesNotMatch(detail,/private/);
});

test('closing or replacing a composer discards both late labels and late details',async()=>{
 for(const close of [true,false]){
  const root=composer(),complete=[];
  const old=refresh(root,{fetchImpl:url=>new Promise(resolve=>complete.push(()=>resolve(Response.json(url.includes('/oauth/')?profile:publishing))))});
  if(close)clear();
  else assert.deepEqual(await refresh(root,{fetchImpl:async()=>{throw Error('offline');}}),{state:'unknown'});
  const status=root.querySelector('[data-mastodon-status]'),latest=status.textContent;
  complete.forEach(finish=>finish());
  assert.equal(await old,undefined);
  assert.equal(status.textContent,latest);
  assert.doesNotMatch(status.textContent,/@editor_1/);
 }
});

test('a timeout while reading the publishing grant yields an unknown account',async()=>{
 const stalled={ok:true,json:()=>new Promise(()=>{})};
 const result=await refresh(composer(),{timeoutMs:5,fetchImpl:async url=>url.includes('/oauth/')?Response.json(profile):stalled});
 assert.deepEqual(result,{state:'unknown'});
});
