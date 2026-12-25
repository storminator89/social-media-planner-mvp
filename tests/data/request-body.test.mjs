import test from 'node:test';
import assert from 'node:assert/strict';
import {readRequestBytes} from '../../modules/security/request-body.mjs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {boundedJSON} from '../../modules/oauth/http-primitives.mjs';
import {D1TestAdapter, png, request} from './support.mjs';

const streamed=(body,signal)=>new Request('https://planner.example/',{method:'POST',body,signal,duplex:'half'});
test('chunked requests are bounded independently of declared size and preserve exact bytes',async()=>{
  const data=Uint8Array.from({length:20001},(_,n)=>n%251);
  function input(){
    return streamed(new ReadableStream({start(c){
      for(let i=0;i<data.length;i+=311)c.enqueue(data.subarray(i,i+311));
      c.close();
    }}));
  }
  assert.deepEqual(await readRequestBytes(input(),data.length,1000),data);
  await assert.rejects(readRequestBytes(input(),data.length-1,1000),{status:413});
  const mismatch=streamed('{}');
  mismatch.headers.set('Content-Length','4');
  await assert.rejects(boundedJSON(mismatch),{status:400});
});

test('abort and deadline cancel a stalled body without waiting for delayed cleanup',async()=>{
  for(const abort of [true,false]){
    let cancelled=false;
    const ac=new AbortController();
    const req=streamed(new ReadableStream({cancel(){cancelled=true;return new Promise(()=>{})}}),ac.signal);
    const result=readRequestBytes(req,512,abort?1000:10);
    if(abort)ac.abort();
    await assert.rejects(result,{status:abort?400:408});
    assert.equal(cancelled,true);
    assert.equal(req.body.locked,false);
  }
});

test('inconsistent sizes and malformed UTF-8 are rejected before writes',async t=>{
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  let writes=0;
  const env={DB,BUCKET:{put(){writes++}}};
  for(const [length,status] of [['1, 2',400],['1',400],['14',400],['99999999',413]]){
    const res=await handlePlannerRequest(request('/media',{method:'POST',body:png,headers:{'Content-Type':'image/png','Content-Length':length}}),env);
    assert.equal(res.status,status);
  }
  assert.equal(writes,0);
  const invalid=new Uint8Array([123,34,120,34,58,34,255,34,125]);
  const res=await handlePlannerRequest(request('/state',{method:'PUT',body:invalid,headers:{'Content-Type':'application/json'}}),env);
  assert.equal(res.status,400);
  assert.equal((await res.json()).error.code,'INVALID_JSON');
});
