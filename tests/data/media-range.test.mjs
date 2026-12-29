import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {LocalBucket} from '../../server/storage.mjs';
import {D1TestAdapter,R2TestAdapter,request} from './support.mjs';
const original=Uint8Array.from({length:257},(_,i)=>i%256);original.set([0,0,0,24,102,116,121,112]);
async function setup(t,local=false){const DB=new D1TestAdapter();t.after(()=>DB.sql.close());let BUCKET=new R2TestAdapter();if(local){const dir=await mkdtemp(join(tmpdir(),'takt-media-range-'));BUCKET=new LocalBucket(dir);t.after(()=>rm(dir,{recursive:true,force:true}));}const env={DB,BUCKET};const upload=await handlePlannerRequest(request('/media',{method:'POST',body:original,headers:{'Content-Type':'video/mp4','X-Planner-File-Name':'original.mp4'}}),env);assert.equal(upload.status,201);const {id}=await upload.json();return {env,id,get:(headers={},extra={})=>handlePlannerRequest(request('/media/'+id,{headers,...extra}),env)};}
function security(response){assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('Vary'),'oai-authenticated-user-id');assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');assert.equal(response.headers.get('Content-Security-Policy'),"default-src 'none'; sandbox");assert.equal(response.headers.get('Accept-Ranges'),'bytes');}
for(const local of [false,true]){
 test(`${local?'LocalBucket':'R2'} single ranges serve exact bounded original bytes`,async t=>{const s=await setup(t,local);for(const [range,start,end] of [['bytes=0-0',0,0],['bytes=20-39',20,39],['bytes=128-',128,256],['bytes=-17',240,256],['bytes=250-999',250,256],['bytes=-999',0,256]]){const r=await s.get({Range:range});assert.equal(r.status,206);security(r);assert.equal(r.headers.get('Content-Range'),`bytes ${start}-${end}/257`);assert.equal(r.headers.get('Content-Length'),String(end-start+1));assert.deepEqual(new Uint8Array(await r.arrayBuffer()),original.slice(start,end+1));}});
 test(`${local?'LocalBucket':'R2'} full download, HEAD, ignored multipart and If-Range retain semantics`,async t=>{const s=await setup(t,local);for(const headers of [{},{Range:'bytes=0-9,20-29'},{Range:'items=0-10'},{Range:'bytes=1-9','If-Range':'"not-a-current-validator"'}]){const r=await s.get(headers);assert.equal(r.status,200);security(r);assert.equal(r.headers.get('Content-Range'),null);assert.equal(r.headers.get('Content-Length'),'257');assert.deepEqual(new Uint8Array(await r.arrayBuffer()),original);}let reads=0;const get=s.env.BUCKET.get.bind(s.env.BUCKET);s.env.BUCKET.get=(...args)=>{reads++;return get(...args);};for(const Range of ['bytes=10-19','bytes=999-','bad']){const r=await s.get({Range},{method:'HEAD'});assert.equal(r.status,200);security(r);assert.equal(r.headers.get('Content-Length'),'257');assert.equal(r.headers.get('Content-Range'),null);assert.equal((await r.arrayBuffer()).byteLength,0);}assert.equal(reads,0);});
}
test('invalid single ranges return owner-only 416 without reading object or disclosing key',async t=>{const s=await setup(t);let reads=0;s.env.BUCKET.get=()=>{reads++;assert.fail('Must reject before object read');};for(const Range of ['bytes=257-','bytes=10-1','bytes=-0','bytes=-','bytes=x-y','bytes=1-2x','bytes=9007199254740992-','bytes=0-9007199254740992','bytes=1 -2']){const r=await s.get({Range});assert.equal(r.status,416);security(r);assert.equal(r.headers.get('Content-Range'),'bytes */257');assert.equal(r.headers.get('Content-Length'),'0');assert.equal(await r.text(),'');}assert.equal(reads,0);});
test('foreign and anonymous ranges reveal neither length nor object existence and never access bucket',async t=>{const s=await setup(t);s.env.BUCKET.get=s.env.BUCKET.head=()=>assert.fail('Ownership must precede bucket access');for(const owner of ['bob',null])for(const method of ['GET','HEAD'])for(const Range of ['bytes=0-1','bytes=999-','bytes=x-y']){const r=await s.get({Range},{owner,method});assert.equal(r.status,owner?404:401);assert.equal(r.headers.get('Content-Range'),null);assert.equal(r.headers.get('Content-Length'),null);assert.equal(r.headers.get('Accept-Ranges'),null);assert.doesNotMatch(await r.text(),/257|planner-media/);}});
test('range request uses exact R2 offset/length and rejects ignored storage range',async t=>{const s=await setup(t),get=s.env.BUCKET.get.bind(s.env.BUCKET);let received;s.env.BUCKET.get=(key,options)=>{received=options;return get(key,options);};const good=await s.get({Range:'bytes=33-77'});assert.equal(good.status,206);assert.deepEqual(received,{range:{offset:33,length:45}});await good.arrayBuffer();s.env.BUCKET.get=key=>get(key);const bad=await s.get({Range:'bytes=33-77'});assert.equal(bad.status,500);assert.equal(bad.headers.get('Content-Range'),null);assert.doesNotMatch(await bad.text(),/planner-media/);});

test('R2 may describe the entire image even when no storage range was requested',async t=>{
  const {env}=await setup(t);
  const image=Uint8Array.of(255,216,255,224,1,2,3,4,255,217);
  const saved=await handlePlannerRequest(request('/media',{
    method:'POST',body:image,headers:{'Content-Type':'image/jpeg','X-Planner-File-Name':'preview.jpg'}
  }),env);
  assert.equal(saved.status,201);
  const {id}=await saved.json();
  const read=env.BUCKET.get.bind(env.BUCKET);
  env.BUCKET.get=async (key,options)=>{
    assert.equal(options,undefined);
    const object=await read(key);
    return {...object,range:{offset:0,length:object.size}};
  };
  for(const headers of [{},{Range:'bytes=3-5','If-Range':'other'},{Range:'bytes=1-3,5-8'}]){
    const result=await handlePlannerRequest(request('/media/'+id,{headers}),env);
    assert.equal(result.status,200);
    security(result);
    assert.equal(result.headers.get('Content-Type'),'image/jpeg');
    assert.equal(result.headers.get('Content-Length'),String(image.length));
    assert.equal(result.headers.get('Content-Range'),null);
    assert.deepEqual(new Uint8Array(await result.arrayBuffer()),image);
  }
});

test('full reads still reject partial, missing or malformed R2 range bounds',async t=>{
  const s=await setup(t),read=s.env.BUCKET.get.bind(s.env.BUCKET);
  const length=original.length;
  for(const range of [{offset:1,length},{offset:0,length:length-1},{offset:0,length:length+1},{length},{offset:'0',length}]){
    s.env.BUCKET.get=async key=>({...await read(key),range});
    const result=await s.get();
    assert.equal(result.status,500);
    assert.equal(result.headers.get('Content-Range'),null);
    assert.equal((await result.json()).error.code,'INVALID_MEDIA');
  }
});

test('full GET and HEAD reject mismatched storage metadata',async t=>{
  const s=await setup(t);
  for(const name of ['get','head']){
    const read=s.env.BUCKET[name].bind(s.env.BUCKET);
    s.env.BUCKET[name]=async key=>({...await read(key),size:original.length-1});
    const result=await s.get({},{method:name.toUpperCase()});
    assert.equal(result.status,500);
    assert.equal((await result.json()).error.code,'INVALID_MEDIA');
  }
});
