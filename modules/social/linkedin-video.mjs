import {createHTTP} from '../oauth/provider-http.mjs';
import {pageHeaders} from './linkedin-pages.mjs';

const videos='https://api.linkedin.com/rest/videos';
const invalid=()=>Error('LINKEDIN_VIDEO_INVALID');

// Called only after the durable claim. Never use a Page upload for a member post.
export async function uploadPageVideo({transport,deadline,currentHeaders,owner,bytes,stage}) {
  if (!/^urn:li:organization:[1-9]\d{0,18}$/.test(owner) || !(bytes instanceof Uint8Array) ||
      bytes.length>8*1024*1024 || bytes.length<12 || ![102,116,121,112].every((v,i)=>bytes[i+4]===v)) throw invalid();
  const http=createHTTP(transport);
  async function api(path,body) {
    const headers={...await currentHeaders(deadline),...pageHeaders};
    const init=body?{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)}:{method:'GET',headers};
    const result=await http(videos+path,init,deadline,{allowEmpty:path==='?action=finalizeUpload'});
    stage.status=result.status;
    if (![200,201,204].includes(result.status)||result.body.error) throw invalid();
    return result.body;
  }
  stage.name='registration';
  const registration=await api('?action=initializeUpload',{initializeUploadRequest:{
    owner,fileSizeBytes:bytes.length,uploadCaptions:false,uploadThumbnail:false
  }});
  const {video,uploadToken='',uploadInstructions:parts}=registration.value??{};
  if(typeof video!=='string'||!/^urn:li:video:[A-Za-z0-9_-]{1,200}$/.test(video)||
     typeof uploadToken!=='string'||uploadToken.length>8192||!Array.isArray(parts)||!parts.length||parts.length>8)throw invalid();
  stage.name='destination';
  const id=video.split(':').pop();
  let next=0;
  const uploads=parts.map(({firstByte,lastByte,uploadUrl},index)=>{
    stage.name='ranges';
    if(firstByte!==next||!Number.isSafeInteger(lastByte)||lastByte<firstByte||
       firstByte>=bytes.length||lastByte-firstByte>=8*1024*1024)throw invalid();
    // Some final instructions describe the entire 4 MiB upload slot.
    // Send only the remaining file, never pad it or skip any bytes.
    if(lastByte>=bytes.length && (index!==parts.length-1||lastByte-firstByte!==4194303))throw invalid();
    next=Math.min(lastByte+1,bytes.length);
    stage.name='destination';
    if(typeof uploadUrl!=='string'||uploadUrl.length>16384)throw invalid();
    const dest=new URL(uploadUrl);
    const segments=dest.pathname.split('/');
    const dms=dest.origin==='https://www.linkedin.com' &&
      ['dms-uploads','dms-mpf-uploads'].includes(segments[1]);
    const api=dest.origin==='https://api.linkedin.com' && segments[1]==='mediaUpload';
    if(dest.username||dest.password||dest.hash||(!dms&&!api))throw invalid();
    // LinkedIn can version the path and issue an opaque signed upload handle.
    // Never pass OAuth to the DMS origin. Check video and owner again after assembly.
    stage.name='path';
    const signed=dms && dest.search.length>20 && segments.length>=4;
    if(!signed&&!segments.slice(2,-1).includes(id))throw invalid();
    return {url:dest.href,body:bytes.subarray(firstByte,next)};
  });
  stage.name='ranges';
  if(next!==bytes.length)throw invalid();
  stage.name='upload';
  const uploadedPartIds=[];
  for(const {url,body} of uploads){
    // DMS addresses are signed. Only api.linkedin.com receives the access token.
    const headers={'Content-Type':'application/octet-stream'};
    if(new URL(url).origin==='https://api.linkedin.com')Object.assign(headers,await currentHeaders(deadline));
    const req=new Request(url,{method:'PUT',body,headers,redirect:'manual',signal:deadline.signal});
    const result=await deadline.run(transport(req));
    stage.status=result.status;
    const tag=result.headers.get('etag')?.replace(/^"([^"]+)"$/,'$1');
    await deadline.run(result.body?.cancel());
    if(result.redirected||result.url!==url||![200,201,204].includes(result.status))throw invalid();
    stage.name='part';
    if(!tag||tag.length>4096||!/^[!-~]+$/.test(tag))throw invalid();
    stage.name='upload';
    uploadedPartIds.push(tag);
  }
  stage.name='finalize';
  await api('?action=finalizeUpload',{finalizeUploadRequest:{video,uploadToken,uploadedPartIds}});
  // Poll the specific uploaded video. No second registration, upload or post.
  stage.name='processing';
  for(let i=0;i<13;i++){
    if(i)await deadline.run(new Promise(resolve=>setTimeout(resolve,1500)));
    const info=await api('/'+encodeURIComponent(video));
    if(info.id!==video||info.owner!==owner)throw invalid();
    if(info.status==='AVAILABLE')return video;
    if(!['PROCESSING','WAITING_UPLOAD'].includes(info.status))throw invalid();
  }
  throw invalid();
}
