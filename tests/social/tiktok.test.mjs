import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
import {fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {handleSocialOAuth} from '../../modules/oauth/social-http.mjs';
import {tiktokTarget} from '../../modules/social/tiktok.mjs';

const origin='https://planner.example',mediaOrigin='https://assets.example',oauth='/api/providers/tiktok/oauth/';
const api='https://open.tiktokapis.com/v2/',init=api+'post/publish/inbox/video/init/';
const check=api+'post/publish/status/fetch/',cancel=api+'post/publish/cancel/';
const token='fixture-tiktok-access',secret='fixture-tiktok-secret',ticket='AA_9-'+'b'.repeat(38);
const videoUrl=mediaOrigin+'/tiktok-media/'+ticket;
const publishId='v_inbox_url~v2.123456789';
const approved={videoUrl,beforeSend:async()=>true};
const ok={error:{code:'ok',message:'',log_id:'TRACE'}};
const success={...ok,data:{publish_id:publishId}};
const progress={...ok,data:{status:'PROCESSING_DOWNLOAD',downloaded_bytes:1234}};
const blocked={message:'TIKTOK_UPLOAD_BLOCKED'},checkError={message:'TIKTOK_CHECK_FAILED'},cancelError={message:'TIKTOK_CANCEL_FAILED'};
const refusal=(status,code,data)=>url=>fixtureResponse(url,{error:{code,message:secret},data},{status});

async function setup(t) {
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../drizzle/0025_social_oauth.sql',import.meta.url),'utf8'));
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin,
    TAKT_TIKTOK_MEDIA_ORIGIN:mediaOrigin,TAKT_TIKTOK_UPLOAD_ENABLED:'true',
    TAKT_TIKTOK_CLIENT_ID:'studio',TAKT_TIKTOK_CLIENT_SECRET:secret,
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,34).toString('base64')}})};
  let time=1796000000000;
  const clock=()=>time;
  const calls=[];
  const replies={[init]:success,[check]:progress,[cancel]:ok};
  const transport=async request=>{
    const url=request.url;
    if (url===api+'oauth/token/') {
      return fixtureResponse(url,{access_token:token,token_type:'Bearer',open_id:'open-1',expires_in:3600,
        scope:'video.upload,user.info.basic',refresh_token:'fixture-tiktok-refresh',refresh_expires_in:7200});
    }
    if (url===api+'user/info/?fields=open_id,display_name') {
      return fixtureResponse(url,{...ok,data:{user:{open_id:'open-1',display_name:'Studio 🌿'}}});
    }
    calls.push(request);
    if (!Object.hasOwn(replies,url)) throw Error('Unexpected request');
    const reply=replies[url];
    return typeof reply==='function'?reply(url):fixtureResponse(url,reply);
  };
  const route=(path,body,headers={})=>handleSocialOAuth(new Request(origin+oauth+path,{
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{'oai-authenticated-user-id':'alice',
      ...(body&&{Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'}),...headers}
  }),env,{transport,clock});
  const auth=await route('start',{});
  assert.equal(auth.status,200);
  const authorization=new URL((await auth.json()).authorizationUrl);
  const {searchParams}=authorization;
  assert.equal(searchParams.get('scope'),'user.info.basic,video.upload');
  const Cookie=auth.headers.get('Set-Cookie').split(';')[0];
  const callback=await route('callback?state='+searchParams.get('state')+'&code=example&scopes=user.info.basic%2Cvideo.upload',null,{Cookie});
  assert.equal(new URL(callback.headers.get('Location')).searchParams.get('tiktok'),'linked');
  const target=(options={})=>tiktokTarget(env,{owner:'alice',siteOrigin:origin,transport,clock,...options});
  const service=await target();
  assert.ok(service);
  return {env,service,target,replies,calls,route,advance:ms=>time+=ms};
}

test('TikTok initiates one PULL_FROM_URL to the creator inbox and never posts a caption or video bytes',async t=>{
  const {service,calls}=await setup(t);
  assert.equal(service.subject,'open-1');
  assert.equal(service.label,'Studio 🌿');
  assert.doesNotMatch(JSON.stringify(service),/fixture-tiktok|TRACE|assets\.example|Bearer/);
  const beforeSend=t.mock.fn(async()=>calls.length===0);
  assert.deepEqual(await service.upload({videoUrl,beforeSend}),{state:'processing',publishId});
  assert.equal(beforeSend.mock.callCount(),1);
  assert.equal(beforeSend.mock.calls[0].arguments.length,0);
  assert.deepEqual(await service.check(publishId),{state:'processing'});
  assert.equal(await service.cancel(publishId),true);
  assert.deepEqual(calls.map(request=>request.url),[init,check,cancel]);
  for (const request of calls) {
    assert.equal(request.method,'POST');
    assert.equal(request.credentials,'omit');
    assert.equal(request.redirect,'error');
    assert.equal(request.headers.get('Cookie'),null);
    assert.equal(request.headers.get('Accept'),'application/json');
    assert.equal(request.headers.get('Authorization'),'Bearer '+token);
    assert.equal(request.headers.get('Cache-Control'),'no-store');
    assert.equal(request.headers.get('Content-Type'),'application/json; charset=UTF-8');
    assert.deepEqual(await request.json(),request.url===init?
      {source_info:{source:'PULL_FROM_URL',video_url:videoUrl}}:{publish_id:publishId});
  }
});

test('TikTok requires an exact configured media origin, opaque ticket, eligible grant and explicit claim',async t=>{
  const {service,env,calls,target}=await setup(t);
  for (const options of [{owner:'bob'},{owner:' alice'},{siteOrigin:'https://other.example'},{transport:null}]) {
    assert.equal(await target(options),null);
  }
  const beforeSend=t.mock.fn(async()=>true);
  for (const invalid of [null,undefined,123,'',{},videoUrl+'?',videoUrl+'#hash',videoUrl+'.mp4',videoUrl+'/',
    videoUrl+'\n',videoUrl.slice(0,-1),videoUrl.replace('https','http'),videoUrl.replace('/tiktok-media/','/api/planner/media/'),
    videoUrl.replace('assets.example','assets.example.evil.example'),videoUrl.replace('assets.example','user@assets.example'),
    videoUrl.replace('/tiktok-media/','/x/../tiktok-media/'),videoUrl.replace(ticket,'a'.repeat(42)+'%')]) {
    await assert.rejects(service.upload({videoUrl:invalid,beforeSend}),blocked);
  }
  for (const invalid of [undefined,null,true,()=>false,async()=>1,async()=>{throw Error(secret);}]) {
    await assert.rejects(service.upload({videoUrl,beforeSend:invalid}),blocked);
  }
  for (const patch of [{TAKT_TIKTOK_UPLOAD_ENABLED:'false'},{BUCKET:null},{TAKT_TIKTOK_MEDIA_ORIGIN:'https://other.example'},
    {TAKT_TIKTOK_CLIENT_ID:'changed'},{TAKT_SITE_ID:'elsewhere'}]) {
    const backup={...env};
    Object.assign(env,patch);
    assert.equal(await target(),null);
    await assert.rejects(service.upload({videoUrl,beforeSend}),blocked);
    await assert.rejects(service.check(publishId),checkError);
    await assert.rejects(service.cancel(publishId),cancelError);
    Object.assign(env,backup);
  }
  assert.equal(beforeSend.mock.callCount(),0);
  assert.equal(calls.length,0);
});

test('TikTok reopens the credential and stops if access expires during approval',async t=>{
  const {service,route,calls,advance}=await setup(t);
  await assert.rejects(service.upload({videoUrl,beforeSend:async()=>{advance(3600000);return true;}}),blocked);
  advance(-3600000);
  const result=await route('disconnect',{connectionId:service.connectionId,revision:service.revision});
  assert.equal(result.status,204);
  const beforeSend=t.mock.fn(async()=>true);
  await assert.rejects(service.upload({videoUrl,beforeSend}),blocked);
  await assert.rejects(service.check(publishId),checkError);
  await assert.rejects(service.cancel(publishId),cancelError);
  assert.equal(beforeSend.mock.callCount(),0);
  assert.equal(calls.length,0);
});

test('TikTok distinguishes confirmed API refusals from lost or contradictory init receipts without replay',async t=>{
  const {service,replies,calls}=await setup(t);
  for (const [status,code] of [[400,'invalid_param'],[401,'access_token_invalid'],[401,'scope_not_authorized'],
    [403,'url_ownership_unverified'],[403,'spam_risk_user_banned_from_posting'],[403,'spam_risk_too_many_pending_share'],
    [429,'rate_limit_exceeded']]) {
    replies[init]=refusal(status,code,{});
    const count=calls.length;
    assert.deepEqual(await service.upload(approved),{state:'rejected'});
    assert.equal(calls.length,count+1);
  }
  for (const reply of [refusal(503,'internal_error'),refusal(400,'unknown'),refusal(403,'url_ownership_unverified',success.data),
    ok,{...success,success:false},{...success,error:{code:'denied'}},{...success,errors:[]},
    {...ok,data:{...success.data,upload_url:videoUrl}},{...ok,data:{...success.data,status:'FAILED'}},
    {...success,status:'FAILED'},{...ok,data:{...success.data,fail_reason:'publish_cancelled'}},
    ...[token,secret,ticket,null,123,'','a'.repeat(65),'https://evil.example','x?abc','a\nb'].map(id=>({...ok,data:{publish_id:id}})),
    url=>fixtureResponse(url,success,{redirected:true}),()=>fixtureResponse('https://other.example',success),
    url=>fixtureResponse(url,'{"error":{"code":"ok"},"data":{"publish_id":"x","publish_id":"y"}}',{raw:true}),
    url=>fixtureResponse(url,{...success,pad:'x'.repeat(65536)}),()=>{throw Error(token);}]) {
    replies[init]=reply;
    const count=calls.length;
    assert.deepEqual(await service.upload(approved),{state:'unconfirmed'});
    assert.equal(calls.length,count+1);
  }
  assert.ok(calls.every(request=>request.url===init));
});

test('TikTok distinguishes inbox delivery from posting, failed pulls and a confirmed cancellation',async t=>{
  const {service,replies,calls}=await setup(t);
  for (const [data,state] of [[{status:'PROCESSING_DOWNLOAD'},'processing'],[{status:'SEND_TO_USER_INBOX'},'inbox'],
    [{status:'PUBLISH_COMPLETE'},'published'],[{status:'FAILED',fail_reason:'publish_cancelled'},'cancelled'],
    [{status:'FAILED',fail_reason:'video_pull_failed'},'rejected'],[{status:'FAILED',fail_reason:'auth_removed'},'rejected'],
    [{status:'FAILED',fail_reason:'spam_risk'},'rejected']]) {
    replies[check]={...ok,data};
    assert.deepEqual(await service.check(publishId),{state});
  }
  replies[check]=url=>fixtureResponse(url,'{"error":{"code":"ok"},"data":{"status":"PUBLISH_COMPLETE","publicaly_available_post_id":[7198888111222333444,7198888111222333445]}}',{raw:true});
  assert.deepEqual(await service.check(publishId),{state:'published'});
  assert.ok(calls.every(request=>request.url===check));
});

test('TikTok check and cancellation redact failures, refuse ambiguous responses and surface rate limits',async t=>{
  const {service,replies,calls}=await setup(t);
  for (const id of [null,{},'','a'.repeat(65),'x?y','https://other.example','a\nb']) {
    await assert.rejects(service.check(id),checkError);
    await assert.rejects(service.cancel(id),cancelError);
  }
  assert.equal(calls.length,0);
  for (const reply of [refusal(400,'publish_not_cancellable'),refusal(401,'access_token_invalid'),refusal(503,'internal_error'),
      {error:{code:'invalid_publish_id',message:secret}},success,{...ok,success:false},
      {...ok,data:{status:'PUBLISH_COMPLETE',fail_reason:'auth_removed'}},{...ok,data:{status:'PROCESSING_UPLOAD'}},
      {...ok,data:{status:'FAILED',fail_reason:42}},{...ok,data:{status:'FAILED',publicaly_available_post_id:[42]}},
      {...ok,data:{status:'PUBLISH_COMPLETE',publish_id:'other'}},url=>fixtureResponse(url,ok,{redirected:true}),()=>{throw Error(token);}]) {
    replies[check]=replies[cancel]=reply;
    await assert.rejects(service.check(publishId),checkError);
    await assert.rejects(service.cancel(publishId),cancelError);
  }
  for (const reply of [refusal(429,'rate_limit_exceeded'),
    url=>fixtureResponse(url,'busy',{status:429,headers:{'content-type':'text/plain'}})]) {
    replies[check]=replies[cancel]=reply;
    const count=calls.length;
    await assert.rejects(service.check(publishId),{message:'TIKTOK_RATE_LIMIT'});
    await assert.rejects(service.cancel(publishId),{message:'TIKTOK_RATE_LIMIT'});
    assert.equal(calls.length,count+2);
  }
  assert.ok(calls.every(request=>request.url===check || request.url===cancel));
});

test('TikTok blocks a late claim and preserves uncertainty after the request leaves the Worker',async t=>{
  const {service,calls,replies}=await setup(t);
  t.mock.timers.enable({apis:['setTimeout']});
  const waiting=Promise.withResolvers(),claim=Promise.withResolvers();
  const first=service.upload({videoUrl,beforeSend:async()=>{
    waiting.resolve();
    return claim.promise;
  }});
  await waiting.promise;
  t.mock.timers.tick(15001);
  await assert.rejects(first,blocked);
  claim.resolve(true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,0);

  const writing=Promise.withResolvers(),receipt=Promise.withResolvers();
  replies[init]=()=>{writing.resolve();return receipt.promise;};
  const second=service.upload(approved);
  await writing.promise;
  t.mock.timers.tick(15001);
  assert.deepEqual(await second,{state:'unconfirmed'});
  receipt.resolve(fixtureResponse(init,success));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls.map(request=>request.url),[init]);
});
