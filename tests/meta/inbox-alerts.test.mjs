import test from 'node:test';
import assert from 'node:assert/strict';
import {readState,recordActivity,collectActivity,trackInbox,markViewed} from '../../public/comment-alerts.js';

const since=1700000000000;
const post=(id,offset=1000)=>({id:'own-post',comments:[{id,time:new Date(since+offset).toISOString(),
  author:'Private author',text:'Sensitive comment'}]});

test('legacy Facebook timestamps stay active, malformed or missing preferences stay off',()=>{
  assert.deepEqual(readState(String(since)),{since,items:[]});
  for(const raw of [null,'','0','-1','{"since":"42"}','invalid','1e41'])assert.equal(readState(raw),null);
  assert.deepEqual(readState(JSON.stringify({since,items:[{},null,post('id')]})),{since,items:[]});
});

test('late arrivals, partial failures and matching timestamps are handled per comment',async()=>{
  let state=readState(String(since));
  const first=await collectActivity([post('old',0),post('first'),{comments:null},post('first')],since);
  const a=recordActivity(state,first);
  assert.deepEqual(a.posts,['own-post']);
  assert.equal(a.state.items.length,1);
  const b=recordActivity(a.state,await collectActivity([post('first'),post('tied'),post('delayed',50)],since));
  assert.equal(b.state.items.length,3);
  assert.deepEqual(b.posts,['own-post']);
  assert.deepEqual(recordActivity(b.state,first).posts,[]);
  assert.doesNotMatch(JSON.stringify(b.state),/Private|Sensitive|own-post|first|tied|delayed/);
});

test('the local index is bounded and ignores replays from outside its window',async()=>{
  const batch=await collectActivity(Array.from({length:530},(_,n)=>post('id'+n,n+1)),since);
  const {state}=recordActivity({since,items:[]},batch);
  assert.equal(state.items.length,512);
  assert.deepEqual(recordActivity(state,batch).posts,[]);
});

test('read state only changes for selected items and opted-in channels, including after reload',async t=>{
  const storage=new Map([['takt.instagram.alerts.v1',String(since)],['takt.linkedin.alerts.v1',String(since)]]);
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)
  }});
  const posts=[post('a'),post('b')];
  assert.equal(await trackInbox('facebook',posts),undefined);
  const ig=await trackInbox('instagram',posts);
  assert.equal(ig.badges.size,2);
  assert.ok(markViewed('instagram',new Set([ig.badges.get(posts[0].comments[0])])));
  assert.equal((await trackInbox('linkedin',posts)).badges.size,2);
  assert.equal((await trackInbox('instagram',structuredClone(posts))).badges.size,1);
  assert.equal(markViewed('facebook',new Set()),false);
  const pending=trackInbox('linkedin',[post('added')]);
  storage.delete('takt.linkedin.alerts.v1');
  assert.equal(await pending,undefined);
  assert.equal(storage.has('takt.linkedin.alerts.v1'),false);
});
