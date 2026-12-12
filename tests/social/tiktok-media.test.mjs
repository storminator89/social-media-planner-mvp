import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {TIKTOK_MEDIA_PREFIX,tiktokUploadEnabled} from '../../modules/social/tiktok-config.mjs';
import {handleTikTokMedia,readTikTokVideo,verifiedTikTokVideo} from '../../modules/social/tiktok-media.mjs';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';

const origin='https://video.example.org';
const video=Buffer.from('000000206674797069736f6d0000020069736f6d69736f32617663316d703431','hex');
function setup(t) {
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  return {DB,BUCKET:new R2TestAdapter(),TAKT_TIKTOK_MEDIA_ORIGIN:origin,TAKT_TIKTOK_UPLOAD_ENABLED:'true'};
}

test('the media origin must be explicit, unambiguous HTTPS and backed by a private bucket',t=>{
  const env=setup(t);
  assert.equal(tiktokUploadEnabled(env),true);
  for (const invalid of [undefined,null,true,false,'',origin+'/',origin+'/path',origin+'?token=x',origin+'#fragment',
    origin+':8443',origin+':443',origin+' ','https://secret@video.example.org','https://EXAMPLE.org','https://video',
    'https://127.0.0.1','https://[::1]','https://video.localhost','https://-invalid.domain','https://demo.lan',
    'https://app.example.org.','http://media.example.org','https://host.local','https://app.internal','https://test..org']) {
    assert.equal(tiktokUploadEnabled({...env,TAKT_TIKTOK_MEDIA_ORIGIN:invalid}),false,String(invalid));
  }
  assert.equal(tiktokUploadEnabled({...env,TAKT_TIKTOK_UPLOAD_ENABLED:true}),false);
  assert.equal(tiktokUploadEnabled({...env,BUCKET:{}}),false);
});

test('wrong host, route, ticket, method or parameters never resolve a ticket or read storage',async t=>{
  const env=setup(t);
  const queried=t.mock.method(env.DB,'prepare');
  const read=t.mock.method(env.BUCKET,'get');
  const path=TIKTOK_MEDIA_PREFIX+'a'.repeat(43);
  for (const [url,method='GET'] of [[origin+path,'POST'],[origin+path,'PUT'],[origin+path+'?'],
    [origin+path+'#'],[origin+path+'?download=1'],['https://planner.example'+path],[origin+'/wrong/'+path],
    [origin+path+'/more'],[origin+path.slice(0,-1)],[origin+path+'1'],[origin+path+'%20']]) {
    const response=await handleTikTokMedia(new Request(url,{method}),env);
    assert.equal(response.status,404);
    assert.equal(await response.text(),'');
    assert.match(response.headers.get('Cache-Control'),/no-store/);
  }
  assert.equal(queried.mock.callCount(),0);
  assert.equal(read.mock.callCount(),0);
});

test('stored video reads handle fragmented streams and reject changed, truncated and oversized objects',async t=>{
  const env=setup(t),owner='studio';
  const media={id:'video',key:'studio/video',mimeType:'video/mp4',filename:'Video.mp4',size:video.length,altText:'Blumen'};
  await new PlannerRepository(env.DB,{hasBucket:true}).addMedia(owner,media);
  const row={owner_id:owner,media_id:media.id,media_type:media.mimeType,media_size:video.length,
    media_origin:origin,media_name:media.filename,media_digest:createHash('sha256').update(video).digest('hex')};
  function stream(chunks) {
    env.BUCKET.get=async()=>({size:video.length,body:new ReadableStream({start(controller){
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    }})});
  }
  stream([video.subarray(0,5),video.subarray(5)]);
  const result=await verifiedTikTokVideo(env,row);
  assert.deepEqual(Buffer.from(result.bytes),video);
  assert.equal(result.video.digest,row.media_digest);
  for (const patch of [{media_name:'foo.mp4'},{media_size:1},{media_type:'video/webm'},{media_digest:'b'.repeat(64)},
    {media_origin:'https://other.example.org'}]) {
    await assert.rejects(verifiedTikTokVideo(env,{...row,...patch}),{code:'SOCIAL_SOURCE_CHANGED'});
  }
  for (const chunks of [[video.subarray(1)],[video,video],[],[Buffer.alloc(video.length)],['not bytes']]) {
    stream(chunks);
    await assert.rejects(readTikTokVideo(env,owner,media.id),{code:'TIKTOK_MEDIA_INVALID'});
  }
});
