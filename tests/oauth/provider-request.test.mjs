import test from 'node:test';
import assert from 'node:assert/strict';
import {createHTTP,createDeadline} from '../../modules/oauth/x/http.mjs';

for (const unsupported of ['redirect','cache','ignored']) {
  test('Workers '+unsupported+' compatibility rejects 3xx without a second network request',async t=>{
    const NativeRequest=globalThis.Request, constructions=[], sent=[];
    const deadline=createDeadline(2000);
    t.after(()=>{globalThis.Request=NativeRequest; deadline.close();});
    globalThis.Request=class extends NativeRequest {
      constructor(url,init) {
        constructions.push({url,init});
        if(unsupported==='redirect' && init.redirect==='error') throw new TypeError('Unsupported redirect');
        if(unsupported==='cache' && 'cache' in init) throw new TypeError('Unsupported cache');
        super(url,unsupported==='ignored'?{...init,cache:undefined}:init);
      }
    };
    const url='https://api.example/token';
    const http=createHTTP(async request=>{
      sent.push(request);
      const response=sent.length===1 ? Response.json({ok:true}) :
        new Response(null,{status:307,headers:{Location:'https://other.invalid/'}});
      Object.defineProperty(response,'url',{value:request.url});
      return response;
    });
    const init={method:'POST',headers:{Authorization:'Basic fixture'},body:'code=fixture'};
    const result=await http(url,init,deadline);
    assert.equal(result.status,200);
    assert.equal(result.body.ok,true);
    await assert.rejects(http(url,init,deadline),{code:'REDIRECT_REJECTED'});
    assert.deepEqual(constructions.map(entry=>entry.url),['https://compat.invalid/',url,url]);
    assert.deepEqual(constructions[0].init,{redirect:'error',cache:'no-store'});
    assert.equal(sent.length,2);
    for(const [index,request] of sent.entries()){
      const options=constructions[index+1].init;
      assert.equal('cache' in options,false);
      assert.equal(options.cf.cacheTtlByStatus['100-599'],-1);
      assert.equal(request.url,url);
      assert.equal(request.redirect,'manual');
      assert.equal(request.credentials,'omit');
      assert.equal(request.headers.get('Authorization'),'Basic fixture');
      assert.equal(request.headers.get('Cache-Control'),'no-store, no-cache');
      assert.equal(await request.text(),'code=fixture');
    }
  });
}
