import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {mastodonAuthorizationURL} from '../../public/mastodon-account.js';
import {parseHandoff,savedMastodonText,boundedPlannerRead} from '../../public/mastodon-handoff.js';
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

 test(stage+' cancellation provides a manual return only for this exact tab, stage and fresh post',()=>{
  const cancelled=pages[stage]+'?outcome=cancelled';
  for(const [suffix,now,opener,expected] of [
   [cancelled,11,null,[reference.id]],[cancelled,300010,null,[]],[cancelled,9,null,[]],[cancelled,11,{},[]],
   [cancelled+'&outcome=linked',11,null,[]],[cancelled+'#invalid',11,null,[]],
   ['https://other.example'+cancelled,11,null,[]],[pages[stage]+'?outcome=unconfirmed',11,null,[]]
  ]){
   const browser=tab(),received=[];
   browser.opener=opener;
   rememberMastodonDraft(browser,stage,reference,10);
   const resume=()=>takeMastodonDraft(browser,stage,new URL(suffix,origin),now,id=>received.push(id));
   assert.equal(resume(),null);
   assert.equal(resume(),null);
   assert.deepEqual(received,expected);
   assert.equal(browser.items.size,0);
  }
 });

 test(stage+' cannot auto-resume on cancellation, wrong page, forged origin, opener or stale references',()=>{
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

const grant={phase:'linked',canStart:false,canPublish:true,account:'demo',expired:false,accountMismatch:false};
const planner={revision:reference.revision,posts:[{id:reference.id,status:'draft',channels:['mastodon'],mediaItems:[],
 text:'Basis',variantTexts:{mastodon:'Eigener Kanaltext'}}]};
async function callback(stage,readiness,{state=planner,remember=true,initial,duringRead}={}){
 const asset=stage==='profile'?'mastodon.js':'mastodon-publish.js';
 const source=readFileSync(new URL('../../public/'+asset,import.meta.url),'utf8').replace(/^import .*;$/gm,'');
 const browser=tab(),nodes=new Map(),history=[],actions=[],calls=[];
 const windowEvents={},documentEvents={};
 const get=id=>{
  if(!nodes.has(id))nodes.set(id,{hidden:true,checked:false,value:id==='visibility'?'private':'',events:{},
   addEventListener(event,handler){this.events[event]=handler;}});
  return nodes.get(id);
 };
 const response=async path=>{calls.push(path);return Response.json(readiness);};
 const location=Object.assign(landing(stage),{replace:url=>actions.push(url),assign:url=>actions.push(url)});
 const document={hidden:false,getElementById:get,addEventListener:(event,handler)=>{documentEvents[event]=handler;}};
 let clock=Date.now(),reads=0;
 const context={get,location,document,windowEvents,documentEvents,expire:()=>{clock+=300000;}};
 if(remember)rememberMastodonDraft(browser,stage,reference,clock);
 initial?.(context);
 runInNewContext(source,{
  location,window:{...browser,location,addEventListener:(event,handler)=>{windowEvents[event]=handler;}},
  history:{replaceState:(_,__,url)=>{history.push(url);location.href=new URL(url,origin).href;}},
  document,AbortController,URL,parseHandoff,takeMastodonDraft,rememberMastodonDraft,mastodonDraftHash:ref=>mastodonDraftHash(ref,clock),
  savedMastodonText,boundedPlannerRead,CHANNELS:[],createPlannerClient:()=>({}),
  createTaktStore:()=>({load:async()=>{reads++;await duringRead?.(context);return state;}}),
  fetch:response,setProfileLinked(){},
  boundedMastodonRequest:async path=>({response:await response(path),value:readiness})
 });
 await new Promise(setImmediate);
 if(stage==='profile'&&actions.length){
  assert.deepEqual([...browser.items.keys()],['takt.mastodon.profile-linked']);
  assert.deepEqual(takeMastodonDraft(browser,'handoff',new URL(actions[0],origin),clock),{...reference,expiresAtMs:clock+300000});
 }
 assert.equal(browser.items.size,0);
 assert.deepEqual(calls,['/api/providers/mastodon/'+(stage==='profile'?'oauth':'publishing')+'/readiness']);
 return {actions,history,transfer:!get('planner-transfer').hidden,get,reads};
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

test('only a verified publishing callback resumes one saved channel text for followers, without preview or send',async()=>{
 const result=await callback('publishing',grant);
 assert.deepEqual(result.actions,[]);
 assert.deepEqual(result.history,[pages.publishing,pages.publishing+hash]);
 assert.equal(result.transfer,true);
 assert.equal(result.reads,1);
 assert.equal(result.get('text').value,'Eigener Kanaltext');
 assert.equal(result.get('visibility').value,'private');
 assert.equal(result.get('planner-transfer-load').hidden,true);
 assert.equal(result.get('preview').disabled,false);
 assert.equal(result.get('review').hidden,true);
 assert.equal(result.get('publish').disabled,true);
 const orphan=await callback('publishing',grant,{remember:false});
 assert.equal(orphan.reads,0);
 assert.equal(orphan.get('text').value,'');
 for(const override of [{phase:'pending'},{canPublish:false},{canStart:true},{expired:true},{accountMismatch:true},
    {profileRequired:true},{recoveryPending:true},{recoveryReady:true},{account:''},{account:'bad@host'},{accountMismatch:null}]){
  const blocked=await callback('publishing',{...grant,...override});
  assert.equal(blocked.transfer,false);
  assert.equal(blocked.reads,0);
  assert.equal(blocked.get('text').value,'');
  assert.deepEqual(blocked.history,[pages.publishing]);
 }
});

test('automatic return respects existing values, browser autofill and edits even after the user clears them',async()=>{
 for(const [id,key,value] of [['text','value','Entwurf'],['spoiler','value','Hinweis'],['visibility','value','public'],['sensitive','checked',true]]){
  for(const phase of ['initial','duringRead']){
   const result=await callback('publishing',grant,{[phase]:({get})=>{get(id)[key]=value;}});
   assert.equal(result.reads,phase==='initial'?0:1);
   assert.equal(result.get(id)[key],value);
   assert.equal(result.get('text').value,id==='text'?value:'');
   assert.equal(result.get('planner-transfer-load').hidden,false);
   assert.equal(result.get('publish').disabled,true);
  }
  const result=await callback('publishing',grant,{duringRead:({get})=>{
   const field=get(id),previous=field[key];
   field[key]=value;
   field.events.input();
   field[key]=previous;
   field.events.change();
  }});
  assert.equal(result.get('text').value,'');
  assert.match(result.get('planner-transfer-status').textContent,/Eingaben/);
  assert.equal(result.get('preview').disabled,false);
 }
});

test('navigation, hidden tabs, stale revisions and expired references invalidate a pending transfer',async()=>{
 for(const duringRead of [
  ({windowEvents})=>windowEvents.pagehide(),
  ({windowEvents})=>windowEvents.hashchange(),
  ({windowEvents})=>windowEvents.popstate(),
  ({location})=>{location.hash='#planner=other&revision=3';},
  ({document,documentEvents})=>{document.hidden=true;documentEvents.visibilitychange();document.hidden=false;},
  ({expire})=>expire()
 ]){
  const result=await callback('publishing',grant,{duringRead});
  assert.equal(result.reads,1);
  assert.equal(result.get('text').value,'');
  assert.equal(result.get('publish').disabled,true);
 }
 const hidden=await callback('publishing',grant,{initial:({document})=>{document.hidden=true;}});
 assert.equal(hidden.reads,0);
 const stale=await callback('publishing',grant,{state:{...planner,revision:4}});
 assert.equal(stale.get('text').value,'');
 assert.match(stale.get('planner-transfer-status').textContent,/Planerstand hat sich geändert/);
});
