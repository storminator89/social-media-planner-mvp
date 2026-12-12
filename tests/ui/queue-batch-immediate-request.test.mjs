import {test} from 'node:test';
import assert from 'node:assert/strict';
import {batchRequest} from '../../public/queue-batch-request.js';

test('instant approvals require a separate request mode and only the exact opaque receipt and confirmation',async()=>{
  for(const provider of ['meta','threads','linkedin','pinterest']){
    const base='/api/providers/'+provider+'/publishing/';
    const path=base+(provider==='meta'?'submit':'publish');
    const id='a'.repeat(provider==='meta'?64:43);
    const calls=[];
    const fetcher=async(url,init)=>{calls.push({url,init});return Response.json({});};
    const payload={id,confirm:true};
    await assert.rejects(batchRequest(path,payload,{fetcher}));
    for(const bad of [{id},{id,confirm:false},{...payload,post:'other'},null,
      {id:id.slice(1),confirm:true},{id,confirm:1},{id:'/' + id.slice(1),confirm:true},
      {get id(){throw Error('must not read');},confirm:true}]){
      await assert.rejects(batchRequest(path,bad,{fetcher,immediate:true}),/Anfrage/);
    }
    for(const other of [base+'schedule',base+'preview',base+'advance',path+'?retry',path+'/',path+'#','https://example.org'+path]){
      await assert.rejects(batchRequest(other,payload,{fetcher,immediate:true}));
    }
    assert.equal(calls.length,0);
    await batchRequest(path,payload,{fetcher,immediate:true});
    assert.equal(calls.length,1);
    const [{url,init}]=calls;
    assert.equal(url,path);
    assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'same-origin');
    assert.equal(init.method,'POST');
    assert.deepEqual(JSON.parse(init.body),payload);
  }
});
