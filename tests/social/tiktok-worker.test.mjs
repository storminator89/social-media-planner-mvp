import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter,png} from '../data/support.mjs';
import {fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from '../worker/oauth-landing-support.mjs';

const origin='https://planner.example',mediaOrigin='https://media.example.org';
const oauth='/api/providers/tiktok/oauth/',publishing='/api/providers/tiktok/publishing/';
const history='/api/providers/social/publishing/history';
const clientKey='test-client',secret='fixture-tiktok-client-secret',code='fixture-tiktok-code';
const token='fixture-tiktok-access-token',refresh='fixture-tiktok-refresh-token';
const key=Buffer.alloc(32,31).toString('base64');
const now=Date.UTC(2026,11,12,10),hour=3600000,due=now+600000,timezone='Europe/Berlin';
const text='Der Kanaltext zum Kopieren 🌱\n#Studio',label='Studio Garten 🌿';
const subject='fixture-open-id',publishId='v_inbox_url~v2.123456789';
const confirm=id=>({id,confirm:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
// Small synthetic media headers suffice for the Worker's signature and digest checks.
const mp4=Buffer.from('000000206674797069736f6d0000020069736f6d69736f32617663316d703431','hex');
const other=Buffer.from(mp4);
other[15]++;
const webm=Buffer.from('1a45dfa39f4286810142f7810142f2810442f381084282847765626d','hex');
const video={id:'video',name:'Frühling.mp4',type:'video/mp4',size:mp4.length,digest:hash(mp4)};
const direct={mediaId:video.id};
const journal=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url),'utf8'));

// The generated Workers use a simulated provider. A PULL_FROM_URL goes back through
// the same Worker without the planner session, just as a remote media client would.
async function harness(t,{outcome='accepted',lifetime=86400}={}){
  const DB=new D1TestAdapter(),BUCKET=new R2TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of journal.entries.slice(8)){
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  }
  const env={DB,BUCKET,TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin,
    TAKT_TIKTOK_CLIENT_ID:clientKey,TAKT_TIKTOK_CLIENT_SECRET:secret,
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:key}}),
    TAKT_TIKTOK_UPLOAD_ENABLED:'true',TAKT_TIKTOK_MEDIA_ORIGIN:mediaOrigin,TAKT_SOCIAL_SCHEDULING_ENABLED:'true'};
  const profile={open_id:subject,display_name:label};
  const errors=[],uploads=[],checks=[],cancels=[],lost=new DOMException('Reply lost '+token,'TimeoutError');
  t.after(()=>assert.deepEqual(errors,[]));
  const writing=()=>env.TAKT_TIKTOK_UPLOAD_ENABLED==='true';
  const provider={outcome,status:'PROCESSING_DOWNLOAD',failure:null,checkError:null,cancelError:null,onInit:null,onCheck:null};
  let time=now,access=token,refreshToken=refresh,renewals=0;
  async function transport(request){
    const url=new URL(request.url);
    const reply=(data,status)=>fixtureResponse(request.url,data,{status});
    const ok=data=>reply({data,error:{code:'ok',message:'',log_id:'trace-id'}});
    const failure=(code,status)=>reply({error:{code,message:'Private '+token,log_id:'trace-id'}},status);
    assert.equal(url.origin,'https://open.tiktokapis.com');
    assert.ok(['error','manual'].includes(request.redirect));
    assert.equal(request.headers.get('Cookie'),null);
    assert.equal(request.headers.get('oai-authenticated-user-id'),null);
    if(url.pathname==='/v2/oauth/token/'){
      assert.equal(request.method,'POST');
      assert.equal(url.search,'');
      assert.match(request.headers.get('Content-Type'),/^application\/x-www-form-urlencoded\b/);
      const form=Object.fromEntries(new URLSearchParams(await request.text()));
      const credentials={client_key:clientKey,client_secret:secret};
      if(form.grant_type==='refresh_token'){
        assert.deepEqual(form,{...credentials,grant_type:'refresh_token',refresh_token:refreshToken});
        access=token+'-'+(++renewals);
        refreshToken=refresh+'-'+renewals;
      }else{
        assert.deepEqual(form,{...credentials,grant_type:'authorization_code',code,redirect_uri:origin+oauth+'callback'});
        access=token;
        refreshToken=refresh;
      }
      return reply({access_token:access,token_type:'Bearer',open_id:profile.open_id,expires_in:lifetime,
        scope:writing()?'video.upload,user.info.basic':'user.info.basic',refresh_token:refreshToken,refresh_expires_in:31536000});
    }
    assert.equal(request.headers.get('Authorization'),'Bearer '+access);
    if(request.method==='GET'){
      assert.equal(url.pathname+url.search,'/v2/user/info/?fields=open_id,display_name');
      return ok({user:profile});
    }
    assert.equal(request.method,'POST');
    assert.equal(url.search,'');
    assert.match(request.headers.get('Content-Type'),/^application\/json\b/i);
    const body=await request.json();
    if(url.pathname==='/v2/post/publish/inbox/video/init/'){
      const ticketURL=body.source_info?.video_url;
      uploads.push(ticketURL);
      assert.match(ticketURL,/^https:\/\/media\.example\.org\/tiktok-media\/[A-Za-z0-9_-]{43}$/);
      assert.deepEqual(body,{source_info:{source:'PULL_FROM_URL',video_url:ticketURL}});
      if(provider.onInit)await provider.onInit(ticketURL);
      if(provider.outcome==='timeout')throw lost;
      if(provider.outcome==='incomplete')return ok({});
      if(provider.outcome==='rejected')return failure('url_ownership_unverified',403);
      return ok({publish_id:uploads.length===1?publishId:publishId+uploads.length});
    }
    assert.ok(uploads.some((_,i)=>body.publish_id===(i===0?publishId:publishId+(i+1))));
    assert.deepEqual(Object.keys(body),['publish_id']);
    if(url.pathname==='/v2/post/publish/status/fetch/'){
      checks.push(body);
      const {status,failure:reason}=provider;
      if(provider.onCheck)await provider.onCheck();
      if(provider.checkError==='timeout')throw lost;
      if(provider.checkError)return failure(provider.checkError,provider.checkError==='rate_limit_exceeded'?429:400);
      return ok({status,...(reason?{fail_reason:reason}:{}),
        ...(status==='PUBLISH_COMPLETE'?{publicaly_available_post_id:[]}:{})});
    }
    assert.equal(url.pathname,'/v2/post/publish/cancel/');
    cancels.push(body);
    if(provider.cancelError==='timeout')throw lost;
    if(provider.cancelError)return failure(provider.cancelError,400);
    return ok({});
  }
  t.mock.method(Date,'now',()=>time);
  const network=t.mock.method(globalThis,'fetch',async request=>{
    try{return await transport(request);}
    catch(error){if(error!==lost)errors.push(error.message);throw error;}
  });
  const {default:worker}=await import('../../dist/server/index.js?test='+encodeURIComponent(t.name));
  const {default:scheduler}=await import('../../dist/scheduler/index.js');
  const media=(url,options={})=>worker.fetch(new Request(url,options),env);
  async function tick(timestamp){
    time=timestamp;
    await worker.scheduled({scheduledTime:time},env);
    await scheduler.scheduled({scheduledTime:time},env);
  }
  async function call(path,body,{owner='alice',headers={},site=origin}={}){
    const route=path.startsWith('/')?path:publishing+path;
    const response=await worker.fetch(new Request(site+route,{
      method:body===undefined?'GET':'POST',
      headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),
        ...(body===undefined?{}:{Origin:site,'Content-Type':'application/json','X-Planner-Request':'1'}),...headers},
      body:body===undefined?undefined:JSON.stringify(body)
    }),env);
    const raw=await response.text();
    const serialized=raw+JSON.stringify([...response.headers]);
    for(const sensitive of [secret,code,key,token,refresh,publishId,subject,'/tiktok-media/','alice/video','trace-id']){
      assert.ok(!serialized.includes(sensitive),'Credential, media ticket or provider details leaked at '+route.split('?')[0]);
    }
    const data=response.headers.get('Content-Type')?.includes('application/json')?JSON.parse(raw):raw;
    return {status:response.status,headers:response.headers,data};
  }
  async function read(...args){
    const {status,data}=await call(...args);
    assert.equal(status,200,JSON.stringify(data).slice(0,200));
    return data;
  }
  async function account(){
    const result=await read('/api/providers/social/readiness');
    return result.providers.find(item=>item.provider==='tiktok');
  }
  async function link(){
    const start=await call(oauth+'start',{});
    assert.equal(start.status,200);
    const url=new URL(start.data.authorizationUrl);
    assert.equal(url.origin+url.pathname,'https://www.tiktok.com/v2/auth/authorize/');
    assert.equal(url.searchParams.get('client_key'),clientKey);
    assert.equal(url.searchParams.get('response_type'),'code');
    assert.equal(url.searchParams.get('scope'),writing()?'user.info.basic,video.upload':'user.info.basic');
    assert.equal(url.searchParams.get('redirect_uri'),origin+oauth+'callback');
    const cookie=start.headers.get('Set-Cookie').split(';')[0];
    const qs=new URLSearchParams({state:url.searchParams.get('state'),code,scopes:url.searchParams.get('scope')});
    const callback=await call(oauth+'callback?'+qs,undefined,{headers:{...landingHeaders,Cookie:cookie}});
    assert.equal(callback.status,303);
    assert.equal(callback.headers.get('Location'),origin+'/?tiktok=linked#connections');
    return (await account()).connection;
  }
  async function update(action,{id,revision}){
    const result=await call(oauth+action,{connectionId:id,revision});
    assert.equal(result.status,204);
  }
  const repository=new PlannerRepository(DB,{hasBucket:true});
  async function addMedia(id,{owner='alice',bytes=mp4,mimeType=video.type,filename=video.name}={}){
    const key=owner+'/'+id;
    await BUCKET.put(key,bytes);
    await repository.addMedia(owner,{id,key,filename,mimeType,size:bytes.length,altText:'Blumen im Garten'});
  }
  await addMedia(video.id);
  async function plan({revision=0,body=text,platform='tiktok',mediaIds=[video.id],cover=null,enabled=true}={}){
    const postId='launch',channelId='channel-1',scheduledAt=new Date(due).toISOString();
    const saved=await repository.save('alice',{schemaVersion:3,revision,settings:{timezone},
      channels:[{id:channelId,platform,name:'Studio',postingSchedule:null,enabled}],
      posts:[{id:postId,title:'Frühling',body:'Basistext',stage:'planned',scheduleBinding:null,timezone,scheduledAt,cover,
        variants:[{id:'variant-1',channelId,body,inheritsBody:false,format:'post',status:'planned',scheduledAt,timezone,mediaIds}]}]});
    return {channelId,postId,revision:saved.revision};
  }
  async function start(input=direct){
    const {id}=await read('preview',input);
    return read('upload',confirm(id));
  }
  return {env,network,profile,provider,uploads,checks,cancels,call,read,account,link,update,plan,addMedia,start,media,tick,
    status:id=>read('status?id='+id),setTime:value=>time=value};
}

const bodyBytes=async response=>Buffer.from(await response.arrayBuffer());
async function unavailable(h,url,options){
  const response=await h.media(url,options);
  assert.ok(response.status>=400,'No media should be available');
  assert.equal(response.headers.get('Location'),null);
  assert.notDeepEqual(await bodyBytes(response),mp4);
}

function record(receipt,sourceMatches=null){
  const {text,canCheck,canCancel,...row}=receipt;
  return {...row,sourceMatches};
}

test('TikTok keeps profile access separate, rotates the grant in place and requires a verified media origin',async t=>{
  const h=await harness(t);
  const {env}=h;
  env.TAKT_TIKTOK_UPLOAD_ENABLED='false';
  assert.equal((await h.link()).label,label);
  assert.deepEqual(await h.read('readiness'),{ready:false,targetLabel:null});
  env.TAKT_TIKTOK_UPLOAD_ENABLED='true';
  assert.equal((await h.account()).connection,null);
  assert.equal((await h.call('preview',direct)).data.error.code,'SOCIAL_DISABLED');
  let grant=await h.link();
  assert.equal((await h.account()).publishingEnabled,true);
  assert.deepEqual(await h.read('readiness'),{ready:true,targetLabel:label});
  const calls=h.network.mock.callCount();
  for(const name of ['',origin+'/',mediaOrigin+'/path','http://media.example.org','https://127.0.0.1','https://other.example.org']){
    env.TAKT_TIKTOK_MEDIA_ORIGIN=name;
    assert.equal((await h.read('readiness')).ready,false);
    assert.deepEqual((await h.read(history)).readyProviders,[]);
  }
  env.TAKT_TIKTOK_MEDIA_ORIGIN=mediaOrigin;
  const bucket=env.BUCKET;
  delete env.BUCKET;
  assert.equal((await h.read('readiness')).ready,false);
  env.BUCKET=bucket;
  assert.deepEqual((await h.read(history)).readyProviders,['tiktok']);
  assert.equal(h.network.mock.callCount(),calls);
  for(let i=0;i<2;i++){
    const row=env.DB.sql.prepare("SELECT * FROM planner_social_credentials WHERE provider='tiktok'").get();
    assert.ok(row.refresh_envelope&&row.access_envelope);
    for(const credential of [token,refresh])assert.ok(!JSON.stringify(row).includes(credential));
    h.setTime(grant.expiresAtMs);
    const calls=h.network.mock.callCount();
    assert.equal((await h.account()).connection.canRefresh,true);
    const data=await h.read(history);
    assert.deepEqual(data.readyProviders,[]);
    assert.deepEqual(data.renewableProviders,[{provider:'tiktok',connectionId:grant.id,revision:grant.revision}]);
    assert.equal(h.network.mock.callCount(),calls);
    await h.update('refresh',grant);
    const next=(await h.account()).connection;
    assert.equal(next.id,grant.id);
    assert.equal(next.revision,grant.revision+1);
    assert.ok(next.expiresAtMs>grant.expiresAtMs);
    grant=next;
  }
  assert.deepEqual(h.uploads,[]);
});

test('TikTok only receives the confirmed private video URL and reports inbox delivery separately from publication',async t=>{
  const h=await harness(t);
  await h.link();
  const source=await h.plan();
  const calls=h.network.mock.callCount();
  const review=await h.read('preview',{source});
  const {id,expiresAtMs}=review;
  assert.match(id,/^[a-zA-Z0-9_-]{43}$/);
  assert.ok(expiresAtMs>now);
  assert.deepEqual(review,{id,provider:'tiktok',state:'review',targetLabel:label,expiresAtMs,text,video});
  assert.deepEqual(await h.status(id),review);
  assert.deepEqual((await h.read(history)).receipts,[]);
  await unavailable(h,mediaOrigin+'/tiktok-media/'+id);
  assert.equal(h.network.mock.callCount(),calls);
  // A provider can fetch the file as soon as it receives the URL, before init returns.
  h.provider.onInit=async ticketURL=>{
    assert.notEqual(ticketURL.split('/').at(-1),id);
    assert.deepEqual(await bodyBytes(await h.media(ticketURL)),mp4);
  };
  const receipt=await h.read('upload',confirm(id));
  assert.deepEqual(receipt,{id,provider:'tiktok',state:'processing',targetLabel:label,text,canCheck:true,canCancel:true,
    postId:source.postId,channelId:source.channelId,recordedAt:new Date(now).toISOString(),scheduledAt:null,timezone:null,remoteUrl:null});
  assert.equal(h.uploads.length,1);
  assert.deepEqual(await h.status(id),receipt);
  assert.deepEqual(await h.read('upload',confirm(id)),receipt);
  assert.deepEqual((await h.read(history)).receipts,[record(receipt,true)]);
  assert.equal(h.network.mock.callCount(),calls+1);
  const processing=await h.read('check',{id});
  assert.equal(processing.state,'processing');
  assert.equal((await h.call('check',{id})).status,429);
  assert.equal((await h.call('cancel',confirm(id))).status,429);
  assert.equal(h.checks.length,1);
  assert.equal(h.cancels.length,0);
  h.setTime(now+3000);
  h.provider.status='SEND_TO_USER_INBOX';
  const inbox=await h.read('check',{id});
  assert.equal(inbox.state,'inbox');
  assert.equal(inbox.text,text);
  assert.equal(inbox.canCheck,true);
  assert.equal(inbox.canCancel,false);
  await unavailable(h,h.uploads[0]);
  assert.deepEqual((await h.read(history)).receipts,[record(inbox,true)]);
  h.setTime(now+6000);
  h.provider.status='PUBLISH_COMPLETE';
  const posted=await h.read('check',{id});
  assert.equal(posted.state,'published');
  assert.equal(posted.remoteUrl,null);
  assert.equal(posted.canCheck,false);
  assert.equal(posted.canCancel,false);
  assert.deepEqual(await h.status(id),posted);
  assert.deepEqual((await h.read(history)).receipts,[record(posted,true)]);
  const copy=await h.plan({revision:source.revision,body:'Nur eine andere Kopiervorlage'});
  assert.deepEqual((await h.read(history)).receipts,[record(posted,true)]);
  await h.addMedia('new-video',{bytes:other});
  await h.plan({revision:copy.revision,mediaIds:['new-video']});
  assert.deepEqual((await h.read(history)).receipts,[record(posted,false)]);
  assert.equal(h.uploads.length,1);
  assert.equal(h.checks.length,3);
  assert.equal(h.cancels.length,0);
});

test('TikTok keeps the upload account through a storage outage without enabling video delivery or relay',async t=>{
  const h=await harness(t);
  const bucket=h.env.BUCKET;
  delete h.env.BUCKET;
  const connection=await h.link();
  const blocked={provider:'tiktok',stage:'linked',connection,publishingEnabled:false,mediaUnavailable:true};
  assert.deepEqual(await h.account(),blocked);
  assert.equal((await h.call('preview',direct)).data.error.code,'SOCIAL_DISABLED');
  h.env.BUCKET=bucket;
  assert.deepEqual(await h.account(),{provider:'tiktok',stage:'linked',connection,publishingEnabled:true});
  const receipt=await h.start();
  const calls=h.network.mock.callCount();
  h.env.BUCKET={get:true};
  assert.deepEqual(await h.account(),blocked);
  assert.equal((await h.read('readiness')).ready,false);
  assert.deepEqual((await h.read(history)).readyProviders,[]);
  assert.deepEqual(await h.status(receipt.id),receipt);
  await unavailable(h,h.uploads[0]);
  h.setTime(connection.expiresAtMs);
  assert.deepEqual(await h.account(),{...blocked,stage:'expired',connection:{...connection,canRefresh:true}});
  assert.equal((await h.read(history)).renewableProviders,undefined);
  await h.update('disconnect',connection);
  assert.equal((await h.account()).stage,'ready');
  assert.equal(h.network.mock.callCount(),calls);
});

test('TikTok media handles HEAD, GET, byte ranges, content identity, origin restrictions and expiry',async t=>{
  const h=await harness(t);
  await h.link();
  const receipt=await h.start();
  assert.equal(receipt.state,'processing');
  const calls=h.network.mock.callCount();
  assert.equal(receipt.postId,null);
  assert.equal(receipt.text,'');
  const ticketURL=h.uploads[0],ticket=ticketURL.split('/').at(-1);
  const row=h.env.DB.sql.prepare('SELECT * FROM tiktok_publications WHERE id=?').get(receipt.id);
  assert.equal(row.ticket_hash,hash(ticket));
  assert.ok(!JSON.stringify(row).includes(ticket));
  assert.ok(row.ticket_until_ms>now&&row.ticket_until_ms<=now+hour);
  for(const method of ['GET','HEAD']){
    const response=await h.media(ticketURL,{method});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('Content-Type'),video.type);
    assert.equal(response.headers.get('Content-Length'),String(mp4.length));
    assert.equal(response.headers.get('Accept-Ranges'),'bytes');
    assert.match(response.headers.get('Cache-Control'),/no-store/);
    assert.equal(response.headers.get('Set-Cookie'),null);
    assert.deepEqual(await bodyBytes(response),method==='HEAD'?Buffer.alloc(0):mp4);
  }
  for(const [range,start,end] of [['bytes=2-10',2,10],['bytes=30-',30,31],['bytes=-4',28,31]]){
    const response=await h.media(ticketURL,{headers:{Range:range}});
    assert.equal(response.status,206);
    assert.equal(response.headers.get('Content-Length'),String(end-start+1));
    assert.equal(response.headers.get('Content-Range'),'bytes '+start+'-'+end+'/'+mp4.length);
    assert.deepEqual(await bodyBytes(response),mp4.subarray(start,end+1));
  }
  const invalid=await h.media(ticketURL,{headers:{Range:'bytes=400-500'}});
  assert.equal(invalid.status,416);
  assert.equal(invalid.headers.get('Content-Range'),'bytes */'+mp4.length);
  for(const url of [ticketURL+'?x=1',ticketURL+'/',ticketURL.slice(0,-1),ticketURL.replace(mediaOrigin,origin),
      ticketURL.replace(mediaOrigin,'https://other.example.com'),ticketURL.replace(ticket,receipt.id)]){
    await unavailable(h,url);
  }
  for(const method of ['POST','OPTIONS','PUT','DELETE'])await unavailable(h,ticketURL,{method});
  for(const [field,value] of [['TAKT_SITE_ORIGIN','https://other.example'],['TAKT_SITE_ID','other-site'],
      ['TAKT_TIKTOK_UPLOAD_ENABLED','false'],['TAKT_TIKTOK_MEDIA_ORIGIN','https://other.example.org']]){
    const previous=h.env[field];
    h.env[field]=value;
    await unavailable(h,ticketURL);
    h.env[field]=previous;
  }
  await h.env.BUCKET.put('alice/video',other);
  await unavailable(h,ticketURL);
  await h.env.BUCKET.put('alice/video',mp4);
  h.setTime(row.ticket_until_ms-1);
  assert.deepEqual(await bodyBytes(await h.media(ticketURL)),mp4);
  h.setTime(row.ticket_until_ms);
  await unavailable(h,ticketURL);
  const local=await h.status(receipt.id);
  assert.equal(local.canCheck,true);
  assert.equal(local.canCancel,false);
  assert.equal(h.network.mock.callCount(),calls);
  assert.equal(h.checks.length,0);
  assert.equal(h.uploads.length,1);
});

test('TikTok cancellation closes the ticket, but only a status check confirms cancellation',async t=>{
  const h=await harness(t);
  await h.link();
  await h.addMedia('webm',{bytes:webm,mimeType:'video/webm',filename:'Garten.webm'});
  const source=await h.plan({body:'',mediaIds:['webm']});
  const {id}=await h.start({source});
  const response=await h.media(h.uploads[0]);
  assert.equal(response.headers.get('Content-Type'),'video/webm');
  assert.deepEqual(await bodyBytes(response),webm);
  const pending=await h.read('cancel',confirm(id));
  assert.equal(pending.state,'processing');
  assert.equal(pending.canCancel,false);
  assert.equal(pending.canCheck,true);
  await unavailable(h,h.uploads[0]);
  h.setTime(now+3000);
  h.provider.status='FAILED';
  h.provider.failure='publish_cancelled';
  const cancelled=await h.read('check',{id});
  assert.equal(cancelled.state,'cancelled');
  assert.equal(cancelled.canCancel,false);
  assert.equal(cancelled.canCheck,false);
  h.setTime(now+6000);
  await h.call('cancel',confirm(id));
  assert.deepEqual((await h.read(history)).receipts,[record(cancelled,true)]);
  assert.equal(h.cancels.length,1);
  assert.equal(h.uploads.length,1);
  assert.equal(h.checks.length,1);
});

test('TikTok media-only relay needs neither OAuth secrets nor a user session and exposes no planner route',async t=>{
  const h=await harness(t);
  await h.link();
  const {id}=await h.start();
  const {default:relay}=await import('../../dist/tiktok-media/index.js');
  const {DB,BUCKET,TAKT_SITE_ID,TAKT_SITE_ORIGIN,TAKT_TIKTOK_MEDIA_ORIGIN,TAKT_TIKTOK_UPLOAD_ENABLED}=h.env;
  const env={DB,BUCKET,TAKT_SITE_ID,TAKT_SITE_ORIGIN,TAKT_TIKTOK_MEDIA_ORIGIN,TAKT_TIKTOK_UPLOAD_ENABLED};
  const get=(url,options)=>relay.fetch(new Request(url,options),env);
  const ticket=h.uploads[0];
  const response=await get(ticket);
  assert.equal(response.status,200);
  assert.deepEqual(await bodyBytes(response),mp4);
  const partial=await get(ticket,{headers:{Range:'bytes=0-4'}});
  assert.equal(partial.status,206);
  assert.deepEqual(await bodyBytes(partial),mp4.subarray(0,5));
  for (const path of ['/','/api/planner/media/video',oauth+'start',publishing+'status?id='+id,history]){
    assert.equal((await get(mediaOrigin+path,{headers:{'oai-authenticated-user-id':'alice'}})).status,404);
  }
  h.provider.status='SEND_TO_USER_INBOX';
  assert.equal((await h.read('check',{id})).state,'inbox');
  assert.equal((await get(ticket)).status,404);
});

test('TikTok preview accepts only owner-scoped stored video bytes with a valid signature and size',async t=>{
  const h=await harness(t);
  await h.link();
  await h.addMedia('image',{mimeType:'image/png',filename:'f.png',bytes:png});
  await h.addMedia('foreign',{owner:'bob'});
  await h.addMedia('fake',{bytes:png});
  await h.addMedia('missing');
  await h.env.BUCKET.delete('alice/missing');
  const maxBytes=Buffer.alloc(8388608);
  mp4.copy(maxBytes);
  await h.addMedia('maximum',{bytes:maxBytes});
  await h.addMedia('oversize',{bytes:Buffer.concat([maxBytes,Buffer.from([0])])});
  assert.equal((await h.read('preview',{mediaId:'maximum'})).video.size,maxBytes.length);
  for(const mediaId of ['image','foreign','missing','fake','oversize','unknown']){
    assert.equal((await h.call('preview',{mediaId})).data.error.code,'TIKTOK_MEDIA_INVALID',mediaId);
  }
  for(const input of [{},{url:'https://example.com/v.mp4'},{...direct,source:{}},{...direct,text},{...direct,provider:'tiktok'}]){
    assert.equal((await h.call('preview',input)).status,400);
  }
  const {id}=await h.read('preview',direct);
  await h.env.BUCKET.put('alice/video',other);
  assert.equal((await h.call('upload',confirm(id))).data.error.code,'SOCIAL_SOURCE_CHANGED');
  assert.deepEqual(h.uploads,[]);
  assert.deepEqual((await h.read(history)).receipts,[]);
});

test('TikTok validates the channel, content and planner revision and never schedules uploads via cron',async t=>{
  const h=await harness(t);
  await h.link();
  await h.addMedia('second');
  let revision=0;
  for(const change of [{platform:'reddit'},{enabled:false},{mediaIds:[]},{mediaIds:['video','second']},{cover:'studio'},
    {body:'x'.repeat(2201)}]){
    const source=await h.plan({revision,...change});
    revision=source.revision;
    assert.ok((await h.call('preview',{source})).status>=400,JSON.stringify(change).slice(0,100));
  }
  const source=await h.plan({revision,body:'🙂'.repeat(2200)});
  const review=await h.read('preview',{source});
  assert.equal(review.text,'🙂'.repeat(2200));
  const calls=h.network.mock.callCount();
  for(const action of ['publish','schedule']){
    assert.ok((await h.call(action,confirm(review.id))).status>=400);
  }
  await h.plan({revision:source.revision,body:'Neuere Fassung'});
  assert.equal((await h.call('preview',{source})).data.error.code,'SOCIAL_SOURCE_CHANGED');
  assert.equal((await h.call('upload',confirm(review.id))).data.error.code,'SOCIAL_SOURCE_CHANGED');
  await h.tick(due);
  assert.equal(h.network.mock.callCount(),calls);
  assert.deepEqual((await h.read(history)).receipts,[]);
  assert.deepEqual(h.uploads,[]);
});

test('TikTok rejects stale or altered confirmations across owners and deployments before any upload',async t=>{
  const h=await harness(t);
  await h.link();
  const review=await h.read('preview',direct);
  const {id,expiresAtMs}=review;
  const calls=h.network.mock.callCount();
  for(const [options,status] of [[{owner:null},401],[{headers:{Origin:'https://other.example'}},403],
    [{headers:{'X-Planner-Request':'0'}},403],[{headers:{'Content-Type':'text/plain'}},415]]){
    assert.equal((await h.call('upload',confirm(id),options)).status,status);
  }
  for(const input of [{id},{id,confirm:false},{id,confirm:'true'},{...confirm(id),owner:'alice'},
    {...confirm(id),mediaId:video.id},{...confirm(id),video_url:'https://example.org/a'}]){
    assert.equal((await h.call('upload',input)).status,400);
  }
  for(const options of [{owner:'bob'},{site:'https://other.example'}]){
    for(const [route,input] of [['preview',direct],['status?id='+id],['upload',confirm(id)],['check',{id}],['cancel',confirm(id)]]){
      assert.ok((await h.call(route,input,options)).status>=400,route);
    }
    assert.deepEqual((await h.read(history,undefined,options)).receipts,[]);
  }
  h.env.TAKT_SITE_ID='other-site';
  assert.equal((await h.call('status?id='+id)).status,404);
  h.env.TAKT_SITE_ID='test-site';
  h.setTime(expiresAtMs);
  assert.equal((await h.call('upload',confirm(id))).data.error.code,'SOCIAL_REVIEW_EXPIRED');
  assert.equal(h.network.mock.callCount(),calls);
  assert.deepEqual(h.uploads,[]);
});

for(const change of ['channel','manual receipt','account']){
  test('TikTok stops an upload if the '+change+' changes during the final R2 read',async t=>{
    const h=await harness(t);
    const grant=await h.link();
    const source=await h.plan();
    const {id}=await h.read('preview',{source});
    const bucket=h.env.BUCKET;
    const get=bucket.get.bind(bucket);
    let changed=false;
    t.mock.method(bucket,'get',async(...args)=>{
      const result=await get(...args);
      if(!changed){
        changed=true;
        if(change==='channel'){
          await h.plan({revision:source.revision,enabled:false});
        }else if(change==='manual receipt'){
          const response=await h.call('/api/planner/publications/manual',{
            postId:source.postId,channelId:source.channelId,expectedPlannerRevision:source.revision,url:null});
          assert.equal(response.status,201);
        }else{
          await h.update('disconnect',grant);
          h.profile.open_id='other-user';
          h.profile.display_name='Andere Person';
          assert.notEqual((await h.link()).id,grant.id);
        }
      }
      return result;
    });
    const result=await h.call('upload',confirm(id));
    assert.equal(changed,true);
    assert.equal(result.status,409);
    assert.deepEqual((await h.read(history)).receipts,[]);
    assert.deepEqual(h.uploads,[]);
  });
}

test('TikTok cannot read media or query a former account’s receipt after disconnection',async t=>{
  const h=await harness(t);
  const grant=await h.link();
  const {id}=await h.start();
  const {BUCKET}=h.env;
  const get=BUCKET.get.bind(BUCKET);
  const race=t.mock.method(BUCKET,'get',async(...args)=>{
    const result=await get(...args);
    await h.update('disconnect',grant);
    return result;
  });
  await unavailable(h,h.uploads[0]);
  assert.equal(race.mock.callCount(),1);
  race.mock.restore();
  h.profile.open_id='other-user';
  h.profile.display_name='Andere Person';
  await h.link();
  await unavailable(h,h.uploads[0]);
  for(const [action,input] of [['check',{id}],['cancel',confirm(id)]]){
    const response=await h.call(action,input);
    assert.equal(response.status,409);
    assert.equal(response.data.error.code,'TIKTOK_ACCOUNT_CHANGED');
  }
  assert.equal((await h.status(id)).targetLabel,label);
  assert.deepEqual(h.checks,[]);
  assert.deepEqual(h.cancels,[]);
});

test('An expired TikTok grant must be renewed on the same connection to resume status checks',async t=>{
  const h=await harness(t,{lifetime:1800});
  const grant=await h.link();
  const {id}=await h.start();
  h.setTime(grant.expiresAtMs);
  await unavailable(h,h.uploads[0]);
  assert.equal((await h.call('check',{id})).data.error.code,'TIKTOK_ACCOUNT_CHANGED');
  assert.equal(h.checks.length,0);
  await h.update('refresh',grant);
  h.provider.status='SEND_TO_USER_INBOX';
  assert.equal((await h.read('check',{id})).state,'inbox');
  assert.equal(h.checks.length,1);
  assert.equal(h.uploads.length,1);
});

for(const outcome of ['rejected','timeout','incomplete']){
  test('TikTok revokes the ticket and never resends an init after '+outcome,async t=>{
    const h=await harness(t,{outcome});
    await h.link();
    const receipt=await h.start();
    assert.equal(receipt.state,outcome==='rejected'?'rejected':'unconfirmed');
    assert.equal(receipt.canCancel,false);
    assert.equal(receipt.canCheck,false);
    const calls=h.network.mock.callCount();
    await unavailable(h,h.uploads[0]);
    assert.deepEqual(await h.status(receipt.id),receipt);
    assert.deepEqual(await h.read('upload',confirm(receipt.id)),receipt);
    assert.deepEqual((await h.read(history)).receipts,[record(receipt)]);
    if(receipt.state==='unconfirmed'){
      const retry=await h.read('preview',direct);
      assert.equal((await h.call('upload',confirm(retry.id))).data.error.code,'SOCIAL_DUPLICATE');
    }
    await h.tick(due);
    assert.equal(h.network.mock.callCount(),calls);
    assert.equal(h.uploads.length,1);
  });
}

test('TikTok claims a video once across competing reviews, copied files and an existing inbox receipt',async t=>{
  const h=await harness(t);
  await h.link();
  await h.addMedia('copy');
  const source=await h.plan();
  const [a,b]=await Promise.all([h.read('preview',{source}),h.read('preview',{mediaId:'copy'})]);
  const results=await Promise.all([a,b].map(({id})=>h.call('upload',confirm(id))));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal(results.find(r=>r.status===409).data.error.code,'SOCIAL_DUPLICATE');
  const receipt=results.find(r=>r.status===200).data;
  assert.equal(receipt.state,'processing');
  h.provider.status='SEND_TO_USER_INBOX';
  assert.equal((await h.read('check',{id:receipt.id})).state,'inbox');
  const another=await h.read('preview',direct);
  assert.equal((await h.call('upload',confirm(another.id))).data.error.code,'SOCIAL_DUPLICATE');
  assert.equal(h.uploads.length,1);
  assert.equal((await h.read(history)).receipts.length,1);
});

test('TikTok interrupted receipt persistence leaves a closed URL and durable unconfirmed outcome',async t=>{
  const h=await harness(t);
  await h.link();
  const {id}=await h.read('preview',direct);
  const {sql}=h.env.DB;
  sql.exec("CREATE TRIGGER lose_tiktok_receipt BEFORE UPDATE ON tiktok_publications "+
    "WHEN OLD.state='sending' AND NEW.state='processing' BEGIN SELECT RAISE(ABORT,'Lost receipt'); END");
  const failed=await h.call('upload',confirm(id));
  assert.equal(failed.status,503);
  sql.exec('DROP TRIGGER lose_tiktok_receipt');
  const receipt=await h.status(id);
  assert.equal(receipt.state,'unconfirmed');
  await unavailable(h,h.uploads[0]);
  assert.deepEqual(await h.read('upload',confirm(id)),receipt);
  assert.deepEqual((await h.read(history)).receipts,[record(receipt)]);
  const retry=await h.read('preview',direct);
  assert.equal((await h.call('upload',confirm(retry.id))).data.error.code,'SOCIAL_DUPLICATE');
  assert.equal(h.uploads.length,1);
});

test('TikTok follow-ups require the exact command, throttle competing checks and never downgrade delivery',async t=>{
  const h=await harness(t);
  await h.link();
  const {id}=await h.start();
  for(const [action,input] of [['cancel',{id}],['cancel',{id,confirm:false}],['check',confirm(id)],['check',{id,publishId}]]){
    assert.equal((await h.call(action,input)).status,400);
  }
  for(const [action,input] of [['cancel',confirm(id)],['check',{id}]]){
    assert.equal((await h.call(action,input,{owner:'bob'})).status,404);
    assert.equal((await h.call(action,input,{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
  }
  assert.equal(h.checks.length,0);
  assert.equal(h.cancels.length,0);
  h.provider.status='SEND_TO_USER_INBOX';
  const results=await Promise.all([h.call('check',{id}),h.call('check',{id})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,429]);
  assert.equal(h.checks.length,1);
  h.setTime(now+3000);
  assert.equal((await h.call('cancel',confirm(id))).data.error.code,'TIKTOK_CANCEL_FAILED');
  h.provider.status='PROCESSING_DOWNLOAD';
  assert.equal((await h.call('check',{id})).data.error.code,'TIKTOK_CHECK_FAILED');
  assert.equal((await h.status(id)).state,'inbox');
  await unavailable(h,h.uploads[0]);
  assert.equal(h.cancels.length,0);
});

test('TikTok lost, rate-limited and unauthorized checks never repeat init or infer publication',async t=>{
  const h=await harness(t);
  await h.link();
  const {id}=await h.start();
  const failures=['timeout','rate_limit_exceeded','token_not_authorized_for_specified_publish_id'];
  for(const [index,code] of failures.entries()){
    h.setTime(now+index*3000);
    h.provider.checkError=code;
    const result=await h.call('check',{id});
    assert.equal(result.data.error.code,code==='rate_limit_exceeded'?'TIKTOK_RATE_LIMIT':'TIKTOK_CHECK_FAILED');
    assert.equal((await h.status(id)).state,'processing');
    assert.equal((await h.call('check',{id})).status,429);
    assert.equal(h.checks.length,index+1);
  }
  h.setTime(now+failures.length*3000);
  h.provider.checkError=null;
  h.provider.status='FAILED';
  h.provider.failure='video_format_check_failed';
  const rejected=await h.read('check',{id});
  assert.equal(rejected.state,'rejected');
  assert.equal(rejected.canCheck,false);
  assert.equal(rejected.canCancel,false);
  await unavailable(h,h.uploads[0]);
  assert.equal(h.uploads.length,1);
});

test('An ambiguous TikTok cancellation stops serving media, does not retry and allows later inbox delivery',async t=>{
  const h=await harness(t);
  await h.link();
  const {id}=await h.start();
  h.provider.cancelError='timeout';
  assert.equal((await h.call('cancel',confirm(id))).data.error.code,'TIKTOK_CANCEL_FAILED');
  const pending=await h.status(id);
  assert.equal(pending.state,'processing');
  assert.equal(pending.canCancel,false);
  assert.equal(pending.canCheck,true);
  await unavailable(h,h.uploads[0]);
  h.setTime(now+3000);
  assert.equal((await h.call('cancel',confirm(id))).data.error.code,'TIKTOK_CANCEL_FAILED');
  h.provider.status='SEND_TO_USER_INBOX';
  assert.equal((await h.read('check',{id})).state,'inbox');
  assert.equal(h.cancels.length,1);
  assert.equal(h.uploads.length,1);
});

test('TikTok ignores an older failed status response arriving after confirmed publication',async t=>{
  const h=await harness(t);
  await h.link();
  const {id}=await h.start();
  h.provider.status='FAILED';
  h.provider.failure='video_format_check_failed';
  let latest;
  h.provider.onCheck=async()=>{
    h.provider.onCheck=null;
    h.setTime(now+3000);
    h.provider.status='PUBLISH_COMPLETE';
    h.provider.failure=null;
    latest=await h.read('check',{id});
  };
  const initial=await h.read('check',{id});
  assert.equal(latest.state,'published');
  assert.deepEqual(initial,latest);
  assert.deepEqual(await h.status(id),latest);
  assert.deepEqual((await h.read(history)).receipts,[record(latest)]);
  assert.equal(h.checks.length,2);
  assert.equal(h.uploads.length,1);
  await unavailable(h,h.uploads[0]);
});

async function clip(h,index){
  const mediaId='clip-'+index;
  const bytes=Buffer.from(mp4);
  bytes[15]=index;
  await h.addMedia(mediaId,{bytes});
  return {mediaId};
}

test('TikTok blocks a sixth pending handoff within 24 hours across processing, inbox and unconfirmed receipts',async t=>{
  const h=await harness(t);
  await h.link();
  const first=await h.start(await clip(h,1));
  h.provider.status='SEND_TO_USER_INBOX';
  assert.equal((await h.read('check',{id:first.id})).state,'inbox');
  for(let i=2;i<=4;i++)assert.equal((await h.start(await clip(h,i))).state,'processing');
  h.provider.outcome='timeout';
  assert.equal((await h.start(await clip(h,5))).state,'unconfirmed');
  h.provider.outcome='accepted';
  const extra=await clip(h,6);
  h.setTime(now+24*hour-60000);
  const review=await h.read('preview',extra);
  const limited=await h.call('upload',confirm(review.id));
  assert.equal(limited.status,429);
  assert.equal(limited.data.error.code,'TIKTOK_RATE_LIMIT');
  assert.equal(h.uploads.length,5);
  assert.equal((await h.read(history)).receipts.length,5);
  // A renewed grant for the same account can submit another distinct video after 24 h.
  const grant=(await h.account()).connection;
  h.setTime(now+24*hour+1);
  await h.update('refresh',grant);
  assert.equal((await h.start(extra)).state,'processing');
  assert.equal(h.uploads.length,6);
});

test('TikTok counts rejected attempts towards six initializations per minute without consuming pending slots',async t=>{
  const h=await harness(t,{outcome:'rejected'});
  await h.link();
  for(let i=1;i<=6;i++)assert.equal((await h.start(await clip(h,i))).state,'rejected');
  const review=await h.read('preview',await clip(h,7));
  h.setTime(now+59999);
  const limited=await h.call('upload',confirm(review.id));
  assert.equal(limited.status,429);
  assert.equal(limited.data.error.code,'TIKTOK_RATE_LIMIT');
  assert.equal(h.uploads.length,6);
  assert.equal((await h.read(history)).receipts.length,6);
  h.setTime(now+60001);
  h.provider.outcome='accepted';
  assert.equal((await h.read('upload',confirm(review.id))).state,'processing');
  assert.equal(h.uploads.length,7);
});
