import {test} from 'node:test';
import assert from 'node:assert/strict';
import {uploadPageVideo} from '../../modules/social/linkedin-video.mjs';
import {createDeadline} from '../../modules/oauth/x/http.mjs';

const owner='urn:li:organization:14',video='urn:li:video:TEST';
const data=Uint8Array.of(0,0,0,0,102,116,121,112,1,2,3,4);
const url='https://www.linkedin.com/dms-uploads/TEST/uploadedVideo?part=';
async function simulate(parts,calls,subject=owner){
  const deadline=createDeadline(2000);
  const transport=async request=>{
    const i=calls.length;
    calls.push(request.method);
    let response;
    if(request.method==='PUT'){
      assert.equal(request.headers.get('Authorization'),null);
      assert.deepEqual(new Uint8Array(await request.arrayBuffer()),data.subarray((i-1)*6,i*6));
      response=new Response(null,{status:201,headers:{etag:'"part'+i+'"'}});
    }else if(request.url.includes('initializeUpload')){
      response=Response.json({value:{video,uploadToken:'',uploadInstructions:parts}});
    }else if(request.url.includes('finalizeUpload')){
      assert.deepEqual((await request.json()).finalizeUploadRequest.uploadedPartIds,['part1','part2']);
      response=new Response(null,{status:204});
    }else response=Response.json({id:video,owner,status:'AVAILABLE'});
    Object.defineProperty(response,'url',{value:request.url});
    return response;
  };
  try{return await uploadPageVideo({transport,owner:subject,bytes:data,deadline,stage:{},currentHeaders:async()=>({Authorization:'Bearer placeholder'})});}
  finally{deadline.close();}
}
const parts=[{firstByte:0,lastByte:5,uploadUrl:url+1},{firstByte:6,lastByte:11,uploadUrl:url+2}];
test('Page videos follow all byte ranges, ETags and processing status',async()=>{
  const calls=[];
  assert.equal(await simulate(parts,calls),video);
  assert.deepEqual(calls,['POST','PUT','PUT','POST','GET']);
});
test('Reject a personal author and reject foreign URLs or missing ranges before sending bytes',async()=>{
  const none=[];
  await assert.rejects(simulate(parts,none,'urn:li:person:123'));
  assert.deepEqual(none,[]);
  for(const patch of [{firstByte:7},{lastByte:10},{uploadUrl:'https://example.org/'},{uploadUrl:url.replace('TEST','OTHER')}]){
    const calls=[];
    await assert.rejects(simulate([parts[0],{...parts[1],...patch}],calls));
    assert.deepEqual(calls,['POST']);
  }
});
test('versioned signed DMS handles and rounded final slot send only actual video bytes',async()=>{
 const calls=[];
 const instructions=parts.map((p,i)=>({...p,uploadUrl:'https://www.linkedin.com/dms-mpf-uploads/sp/v2/file/uploaded-video/0?signature=abcdefghijklmnop&part='+i}));
 instructions[1].lastByte=4194309;
 assert.equal(await simulate(instructions,calls),video);
 assert.equal(calls.length,5);
});
