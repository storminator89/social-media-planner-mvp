import test from 'node:test';
import assert from 'node:assert/strict';
import {createSitesHandler} from '../../worker/handler.mjs';
import {D1TestAdapter,fixture,request} from '../data/support.mjs';

const worker=createSitesHandler();
const read=(DB,options)=>worker.fetch(request('/revision',options),{DB});

test('planner revision follows confirmed saves and is private to the signed-in owner',async t=>{
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  assert.deepEqual(await (await read(DB)).json(),{revision:0});
  assert.equal(DB.sql.prepare('SELECT COUNT(*) AS n FROM planner_profiles').get().n,0);
  for(const revision of [0,1]){
    const saved=await worker.fetch(request('/state',{method:'PUT',body:{...fixture(),revision}}),{DB});
    assert.equal(saved.status,200);
    const current=await read(DB);
    assert.equal(current.status,200);
    assert.match(current.headers.get('Content-Type'),/^application\/json/);
    assert.equal(current.headers.get('Cache-Control'),'private, no-store');
    assert.equal(current.headers.get('Vary'),'oai-authenticated-user-id');
    assert.deepEqual(await current.json(),{revision:(await saved.json()).revision});
    assert.deepEqual(await (await read(DB,{owner:'bob'})).json(),{revision:0});
  }
});

test('GET performs one parameterized revision read without a planner snapshot or a write',async()=>{
  const calls=[];
  const DB={
    batch(){throw Error('Unexpected snapshot');},
    prepare(sql){return {bind(...values){
      calls.push({sql,values});
      return {first:async()=>({revision:17})};
    }};}
  };
  const response=await read(DB,{owner:'alice'});
  assert.deepEqual(await response.json(),{revision:17});
  assert.equal(calls.length,1);
  assert.match(calls[0].sql,/^SELECT revision FROM planner_profiles WHERE owner_id\s*=\s*\?$/i);
  assert.deepEqual(calls[0].values,['alice']);
});

test('unauthenticated, foreign, parameterized and non-GET requests cannot access a revision',async()=>{
  let queries=0;
  const DB={prepare(){queries++;},batch(){queries++;}};
  for(const [path,options,status] of [
    ['/revision',{owner:null,headers:{Authorization:'Bearer fake'}},401],
    ['/revision',{headers:{Origin:'https://other.example'}},403],
    ['/revision',{headers:{'Sec-Fetch-Site':'cross-site'}},403],
    ['/revision?owner=bob',{},400],
    ['/revision?postId=post-1',{},400],
    ...['HEAD','POST','PUT','PATCH','DELETE'].map(method=>['/revision',{method},405])
  ]){
    const response=await worker.fetch(request(path,options),{DB});
    assert.equal(response.status,status);
    assert.equal(Object.hasOwn(await response.json(),'revision'),false);
  }
  assert.equal(queries,0);
});

test('invalid rows and storage failures never become a valid revision',async()=>{
  for(const row of [undefined,{},...[-1,0.5,'1',null,Number.MAX_SAFE_INTEGER+1].map(revision=>({revision})),Error('PRIVATE DB DETAILS')]){
    const DB={
      batch(){throw Error('Unexpected snapshot');},
      prepare(){return {bind(){return {async first(){if(row instanceof Error)throw row;return row;}};}};}
    };
    const response=await read(DB);
    assert.ok(response.status>=500);
    assert.equal(response.headers.get('Cache-Control'),'private, no-store');
    const data=await response.json();
    assert.equal(Object.hasOwn(data,'revision'),false);
    assert.doesNotMatch(JSON.stringify(data),/PRIVATE DB DETAILS/);
  }
  assert.equal((await read(undefined)).status,503);
});
