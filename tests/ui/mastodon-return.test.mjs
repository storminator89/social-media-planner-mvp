import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {mastodonAuthorizationURL} from '../../public/mastodon-account.js';
import {parseHandoff} from '../../public/mastodon-handoff.js';
import {rememberMastodonDraft,takeMastodonDraft,mastodonDraftHash} from '../../public/mastodon-return.js';

const origin='https://planner.example',reference={id:'post-44',revision:3},hash='#planner=post-44&revision=3';
const pages={profile:'/mastodon.html',publishing:'/mastodon-publish.html'};
const landing=stage=>new URL(pages[stage]+'?outcome=linked',origin);

function tab(){
 const items=new Map();
 return {items,location:{origin},sessionStorage:{
  getItem:key=>items.get(key),setItem:(key,value)=>items.set(key,value),removeItem:key=>items.delete(key)
 }};
}

for(const stage of Object.keys(pages)){
 test(stage+' return stores only a reference for five minutes and consumes it once',()=>{
  const browser=tab();
  rememberMastodonDraft(browser,stage,{...reference,text:'ignored',destination:'ignored',account:'ignored'},10);
  const expected={...reference,expiresAtMs:300010};
  assert.deepEqual([...browser.items.values()].map(item=>JSON.parse(item)),[expected]);
  const saved=takeMastodonDraft(browser,stage,landing(stage),11);
  assert.deepEqual(saved,expected);
  assert.equal(mastodonDraftHash(saved,12),hash);
  assert.equal(mastodonDraftHash(saved,300010),null);
  assert.equal(takeMastodonDraft(browser,stage,landing(stage),13),null);
  assert.equal(browser.items.size,0);
 });

 test(stage+' ignores cancellation, wrong page, forged origin, opener and stale references',()=>{
  for(const [suffix,now=20,opener=null] of [
   ['',20],['?outcome=cancelled'],['?outcome=unconfirmed'],['?outcome=linked&outcome=linked'],
   ['?outcome=linked#extra'],['?outcome=linked',300010],['?outcome=linked',9],['?outcome=linked',20,{}]
  ]){
   const browser=tab();
   browser.opener=opener;
   rememberMastodonDraft(browser,stage,reference,10);
   assert.equal(takeMastodonDraft(browser,stage,new URL(pages[stage]+suffix,origin),now),null);
   assert.equal(browser.items.size,0);
  }
  const browser=tab(),foreign=landing(stage);
  foreign.hostname='other.example';
  rememberMastodonDraft(browser,stage,reference,10);
  assert.equal(takeMastodonDraft(browser,stage,foreign,20),null);
  const other=stage==='profile'?'publishing':'profile';
  rememberMastodonDraft(browser,stage,reference,10);
  assert.equal(takeMastodonDraft(browser,other,landing(other),20),null);
  assert.equal(browser.items.size,0);
 });
}

test('malformed, augmented or inaccessible session data cannot navigate',()=>{
 const browser=tab(),valid={...reference,expiresAtMs:100};
 for(const value of ['not json',null,{...valid,id:'https://other.example'},{...valid,revision:-1},
      {...valid,revision:'3'},{...valid,expiresAtMs:1.5},{...valid,text:'unexpected'},{...valid,url:'/'}]){
  rememberMastodonDraft(browser,'profile',reference,1);
  browser.items.set([...browser.items.keys()][0],typeof value==='string'?value:JSON.stringify(value));
  assert.equal(takeMastodonDraft(browser,'profile',landing('profile'),2),null);
  assert.equal(browser.items.size,0);
 }
 const blocked={get sessionStorage(){throw Error('Unavailable');}};
 rememberMastodonDraft(blocked,'publishing',reference,1);
 assert.equal(takeMastodonDraft(blocked,'publishing',landing('publishing'),2),null);
});

test('each grant requires its own callback, exact scope and S256 request',()=>{
 for(const stage of Object.keys(pages)){
  const request=new URL('https://kanoa.de/oauth/authorize');
  request.search=new URLSearchParams({
   response_type:'code',client_id:'app',...(stage==='profile'?{force_login:'true'}:{}),state:'a'.repeat(43),
   code_challenge:'b'.repeat(43),code_challenge_method:'S256',
   scope:stage==='profile'?'profile':'profile write:statuses',
   redirect_uri:origin+'/api/providers/mastodon/'+(stage==='profile'?'':'publishing/')+'oauth/callback'
  });
  const verify=(url,grant=stage)=>mastodonAuthorizationURL({authorizationUrl:url.href,expiresAtMs:20},origin,grant,10);
  assert.equal(verify(request),request.href);
  assert.throws(()=>verify(request,stage==='profile'?'publishing':'profile'));
  for(const change of [
   u=>stage==='profile'?u.searchParams.delete('force_login'):u.searchParams.set('force_login','true'),
   u=>u.searchParams.set('force_login','false'),u=>u.searchParams.append('prompt','none'),
   u=>u.searchParams.append('scope','profile'),u=>u.searchParams.set('scope','write'),
   u=>u.searchParams.set('code_challenge_method','plain'),u=>u.searchParams.delete('state'),
   u=>u.searchParams.set('redirect_uri',origin+'/'),u=>u.hash='invalid',u=>u.hostname='other.example'
  ]){
   const invalid=new URL(request);
   change(invalid);
   assert.throws(()=>verify(invalid));
  }
 }
});

async function callback(stage,readiness){
 const asset=stage==='profile'?'mastodon.js':'mastodon-publish.js';
 const source=readFileSync(new URL('../../public/'+asset,import.meta.url),'utf8').replace(/^import .*;$/gm,'');
 const browser=tab(),nodes=new Map(),history=[],actions=[],calls=[];
 const get=id=>{
  if(!nodes.has(id))nodes.set(id,{hidden:true,value:'',addEventListener(){}});
  return nodes.get(id);
 };
 const response=async path=>{calls.push(path);return Response.json(readiness);};
 const location={origin,href:landing(stage).href,replace:url=>actions.push(url),assign:url=>actions.push(url)};
 rememberMastodonDraft(browser,stage,reference);
 runInNewContext(source,{
  location,window:{...browser,location,addEventListener(){}},history:{replaceState:(_,__,url)=>history.push(url)},
  document:{getElementById:get,addEventListener(){}},AbortController,URL,parseHandoff,takeMastodonDraft,mastodonDraftHash,
  fetch:response,setProfileLinked(){},
  boundedMastodonRequest:async path=>({response:await response(path),value:readiness})
 });
 await new Promise(setImmediate);
 assert.equal(browser.items.size,0);
 assert.deepEqual(calls,['/api/providers/mastodon/'+(stage==='profile'?'oauth':'publishing')+'/readiness']);
 assert.equal(get('text').value,'');
 return {actions,history,transfer:!get('planner-transfer').hidden};
}

test('profile callback returns to the saved post only after verified linked status',async()=>{
 const state={provider:'mastodon',instance:'https://kanoa.de',phase:'linked',scope:'profile',
              canStart:false,canPublish:false,account:'demo',verifiedAtMs:10};
 const result=await callback('profile',state);
 assert.deepEqual(result.actions,[pages.publishing+hash]);
 assert.deepEqual(result.history,[pages.profile]);
 for(const override of [{phase:'pending'},{verifiedAtMs:null},{account:''},{canPublish:true},{scope:'write'}]){
  assert.deepEqual((await callback('profile',{...state,...override})).actions,[]);
 }
});

test('publishing callback offers only a deliberate transfer and requires an active matching grant',async()=>{
 const state={phase:'linked',canStart:false,canPublish:true,account:'demo'};
 const result=await callback('publishing',state);
 assert.deepEqual(result.actions,[]);
 assert.deepEqual(result.history,[pages.publishing,pages.publishing+hash]);
 assert.equal(result.transfer,true);
 for(const override of [{phase:'pending'},{canPublish:false},{expired:true},{accountMismatch:true},{account:''}]){
  const blocked=await callback('publishing',{...state,...override});
  assert.equal(blocked.transfer,false);
  assert.deepEqual(blocked.history,[pages.publishing]);
 }
});
