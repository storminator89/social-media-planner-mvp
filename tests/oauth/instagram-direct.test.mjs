import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createSitesHandler} from '../../worker/handler.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
import {landingHeaders} from '../worker/oauth-landing-support.mjs';

const origin='https://planner.example';
const auth='/api/providers/instagram/oauth/';
const metaStatus='/api/providers/meta/oauth/readiness';
const publishing='/api/providers/meta/publishing/';
const callback=origin+auth+'callback';
const graph='https://graph.instagram.com';
const account='17841405793187219';
const permissions='instagram_business_basic,instagram_business_content_publish';
const appSecret='standalone-instagram-app-fixture';
const code='one-time-instagram-code';
const shortToken='standalone-short-lived-credential';
const longToken='standalone-long-lived-credential';
const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
const jpg=Uint8Array.of(255,216,255,1,2,3);
const mp4=Uint8Array.of(0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0);
const input={provider:'instagram',text:'Neu im Studio',mediaId:'asset'};
const confirm=id=>({id,confirm:true});
const startTime=1796000000000;
const journal=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url),'utf8'));

function assertRedacted(value) {
  const serialized=JSON.stringify(value);
  for(const item of [code,appSecret,shortToken,longToken])assert.ok(!serialized.includes(item),'Instagram credential exposed');
}

function harness(t,{granted=permissions,subject=account}={}) {
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of journal.entries.slice(8,25)){
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  }
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin,
    TAKT_INSTAGRAM_LOGIN_ENABLED:'true',TAKT_INSTAGRAM_CLIENT_ID:'91827364',TAKT_INSTAGRAM_CLIENT_SECRET:appSecret,
    TAKT_SOCIAL_KEYRING_JSON:keyring,TAKT_META_ENABLED:'true',TAKT_META_PUBLISHING_ENABLED:'true',
    TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED:'true'};
  let now=startTime,submittedMedia;
  const calls=[];
  async function transport(request) {
    const url=new URL(request.url);
    const endpoint=request.method+' '+url.origin+url.pathname;
    calls.push(endpoint);
    let response;
    if(endpoint==='POST https://api.instagram.com/oauth/access_token'){
      const form=await request.formData();
      assert.equal(form.get('code'),code);
      assert.equal(form.get('redirect_uri'),callback);
      assert.equal(form.get('client_secret'),appSecret);
      response={data:[{access_token:shortToken,user_id:account,permissions:granted}]};
    }else if(endpoint==='GET '+graph+'/access_token'){
      assert.equal(url.searchParams.get('access_token'),shortToken);
      assert.equal(url.searchParams.get('grant_type'),'ig_exchange_token');
      response={access_token:longToken,token_type:'bearer',expires_in:5183944};
    }else{
      assert.equal(request.headers.get('Authorization'),'Bearer '+longToken);
      assert.equal(url.searchParams.has('access_token'),false);
      switch(endpoint){
        case 'GET '+graph+'/v27.0/me':
          response={user_id:subject,username:'studio.nord'};
          break;
        case 'POST '+graph+'/v27.0/'+account+'/media':
          submittedMedia=Object.fromEntries(await request.formData());
          response={id:'789'};
          break;
        case 'GET '+graph+'/v27.0/789':
          assert.equal(url.searchParams.get('fields'),'status_code');
          response={id:'789',status_code:'FINISHED'};
          break;
        case 'POST '+graph+'/v27.0/'+account+'/media_publish':
          assert.equal((await request.formData()).get('creation_id'),'789');
          response={id:'4567'};
          break;
        default:assert.fail('Unexpected provider request');
      }
    }
    const result=Response.json(response);
    Object.defineProperty(result,'url',{value:request.url});
    return result;
  }
  const assets={'/meta.html':{type:'text/html',body:'<h1>Instagram</h1>'}};
  const worker=createSitesHandler({assets,oauthTransport:transport,clock:()=>now});
  const send=(route,body,{owner='alice',headers={}}={})=>worker.fetch(new Request(origin+route,{
    method:body===undefined?'GET':'POST',
    headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),
      ...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'}),...headers},
    body:body===undefined?undefined:JSON.stringify(body)
  }),env);
  async function read(route,body,options) {
    const response=await send(route,body,options);
    const data=await response.json();
    assertRedacted(data);
    assert.equal(response.status,200,JSON.stringify(data));
    return data;
  }
  const status=owner=>read(auth+'readiness',undefined,{owner});
  async function start() {
    const response=await send(auth+'start',{});
    assert.equal(response.status,200);
    const payload=await response.json();
    assertRedacted(payload);
    const url=new URL(payload.authorizationUrl);
    assert.equal(url.origin+url.pathname,'https://www.instagram.com/oauth/authorize');
    assert.equal(url.searchParams.get('client_id'),env.TAKT_INSTAGRAM_CLIENT_ID);
    assert.equal(url.searchParams.get('response_type'),'code');
    assert.equal(url.searchParams.get('enable_fb_login'),'false');
    assert.equal(url.searchParams.get('redirect_uri'),callback);
    assert.equal(url.searchParams.get('scope'),permissions);
    const state=url.searchParams.get('state');
    assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
    const cookie=response.headers.get('Set-Cookie');
    assert.match(cookie,/^__Host-.*; Secure; HttpOnly; SameSite=Lax;/);
    return {state,cookie:cookie.split(';')[0],expiresAtMs:payload.expiresAtMs};
  }
  async function finish(attempt,{owner='alice',cookie=attempt.cookie,query='code='+code}={}) {
    const response=await send(auth+'callback?state='+attempt.state+'&'+query,undefined,{owner,headers:{...landingHeaders,Cookie:cookie}});
    assert.equal(response.status,303);
    assertRedacted(Object.fromEntries(response.headers));
    const location=response.headers.get('Location');
    const result=new URL(location).searchParams.get('instagram');
    assert.equal(location,origin+'/meta.html?instagram='+result);
    assert.equal((await send(location.slice(origin.length),undefined,{headers:landingHeaders})).status,200);
    return result;
  }
  async function link() {
    assert.equal(await finish(await start()),'linked');
    const ready=await status();
    assert.equal(ready.stage,'linked');
    return ready.connection;
  }
  async function saveMedia(reel=false) {
    const key='alice/asset',bytes=reel?mp4:jpg;
    await env.BUCKET.put(key,bytes);
    await new PlannerRepository(DB).addMedia('alice',{id:'asset',key,filename:reel?'video.mp4':'bild.jpg',
      mimeType:reel?'video/mp4':'image/jpeg',size:bytes.length,altText:'Titelbild'});
  }
  const disconnect=connection=>send(auth+'disconnect',{connectionId:connection.id,revision:connection.revision});
  const tick=time=>{
    now=time;
    return worker.scheduled({scheduledTime:time},env);
  };
  return {env,send,read,status,start,finish,link,saveMedia,disconnect,calls,tick,get media(){return submittedMedia;},setTime:time=>now=time};
}

test('standalone Instagram is opt-in and does not override an existing pinned Meta target',async t=>{
  const h=harness(t);
  delete h.env.TAKT_INSTAGRAM_LOGIN_ENABLED;
  assert.equal((await h.status()).stage,'not_configured');
  assert.equal((await h.send(auth+'start',{})).ok,false);
  h.env.TAKT_INSTAGRAM_LOGIN_ENABLED='true';
  assert.equal((await h.read(metaStatus)).directInstagram,true);
  h.env.TAKT_META_CONFIGURATION=JSON.stringify({siteId:'test-site',siteOrigin:origin,appId:'213456',loginConfigId:'765432',
    appConfigVersion:'1',apiVersion:'v26.0',redirectUri:origin+'/api/providers/meta/oauth/callback',pageId:'1234',instagramAccountId:'47890123456789012'});
  h.env.TAKT_META_APP_SECRET='facebook-app-fixture-only';
  h.env.TAKT_META_KEYRING_JSON=keyring;
  const meta=await h.read(metaStatus);
  assert.equal(meta.stage,'ready');
  assert.notEqual(meta.directInstagram,true);
  assert.equal((await h.send(auth+'start',{})).ok,false);
  assert.equal(h.calls.length,0);
});

test('direct Instagram verifies owner, browser and exact account and keeps credentials server-side',async t=>{
  const h=harness(t);
  assert.equal((await h.status()).stage,'ready');
  assert.equal((await h.send(auth+'start',{},{owner:null})).status,401);
  assert.equal((await h.send(auth+'start',{},{headers:{Origin:'https://other.example'}})).status,403);
  const attempt=await h.start();
  assert.equal(await h.finish(attempt,{owner:'bob'}),'failed');
  assert.equal(await h.finish(attempt,{cookie:''}),'failed');
  assert.equal(h.calls.length,0);
  assert.equal(await h.finish(attempt),'linked');
  assert.equal(await h.finish(attempt),'failed');
  assert.equal(h.calls.length,3);
  const {provider,stage,connection,publishingEnabled}=await h.status();
  assert.equal(provider,'instagram');
  assert.equal(stage,'linked');
  assert.equal(publishingEnabled,true);
  assert.equal(connection.label,'@studio.nord');
  assert.equal(connection.subject,account);
  assert.equal((await h.status('bob')).connection,null);
  const stored=h.env.DB.sql.prepare("SELECT * FROM planner_social_credentials WHERE provider='instagram'").get();
  assertRedacted(stored);
  assert.equal(JSON.parse(stored.access_envelope).algorithm,'A256GCM');
  assert.equal(h.env.DB.sql.prepare('SELECT count(*) n FROM planner_meta_credentials').get().n,0);
  assert.equal((await h.disconnect({...connection,revision:connection.revision+1})).status,409);
  assert.equal((await h.disconnect(connection)).status,204);
  assert.equal((await h.status()).stage,'ready');
  assert.equal(h.env.DB.sql.prepare("SELECT access_envelope FROM planner_social_credentials WHERE provider='instagram'").get().access_envelope,null);
});

test('direct Instagram preserves the account and publishing permission across storage outages',async t=>{
  const h=harness(t);
  const bucket=h.env.BUCKET;
  const unavailable={provider:'instagram',stage:'ready',connection:null,publishingEnabled:false,mediaUnavailable:true};
  delete h.env.BUCKET;
  assert.deepEqual(await h.status(),unavailable);
  h.env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED='false';
  assert.deepEqual(await h.status(),{provider:'instagram',stage:'ready',connection:null,publishingEnabled:false});
  h.env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED='true';
  const connection=await h.link();
  for(const storage of [null,{}, {get:true}]) {
    h.env.BUCKET=storage;
    assert.deepEqual(await h.status(),{...unavailable,stage:'linked',connection});
  }
  h.env.BUCKET=bucket;
  assert.deepEqual(await h.status(),{provider:'instagram',stage:'linked',connection,publishingEnabled:true});
  h.env.BUCKET={get:'broken'};
  h.setTime(connection.expiresAtMs);
  assert.deepEqual(await h.status(),{...unavailable,stage:'expired',connection});
  assert.equal((await h.disconnect(connection)).status,204);
  assert.deepEqual(await h.status(),unavailable);
  assert.equal(h.calls.length,3);
});

test('cancelled, replayed and expired Instagram callbacks make no provider request',async t=>{
  const h=harness(t);
  const attempt=await h.start();
  assert.equal(await h.finish(attempt,{query:'error=access_denied&error_description='+appSecret}),'cancelled');
  assert.equal(await h.finish(attempt),'failed');
  const late=await h.start();
  h.setTime(late.expiresAtMs);
  assert.equal(await h.finish(late),'failed');
  assert.equal(h.calls.length,0);
});

test('a different verified Instagram identity or missing content scope prevents connection',async t=>{
  for(const options of [{subject:'884455'},{granted:'instagram_business_basic'}]){
    const h=harness(t,options);
    assert.equal(await h.finish(await h.start()),'failed');
    assert.equal((await h.status()).stage,'ready');
    assert.equal(h.env.DB.sql.prepare('SELECT count(*) n FROM planner_social_credentials').get().n,0);
  }
});

for(const reel of [false,true]){
  test('direct Instagram sends a reviewed '+(reel?'Reel':'photo')+' once via graph.instagram.com',async t=>{
    const h=harness(t);
    await h.link();
    await h.saveMedia(reel);
    const review=await h.read(publishing+'preview',input);
    assert.equal(review.state,'review');
    assert.deepEqual(review.target,{id:account,label:'@studio.nord'});
    assert.equal(review.media.name,reel?'video.mp4':'bild.jpg');
    assert.equal(review.media.kind,reel?'reel':undefined);
    assert.equal((await h.send(publishing+'submit',{id:review.id,confirm:false})).status,400);
    assert.equal((await h.send(publishing+'submit',confirm(review.id),{owner:'bob'})).status,404);
    assert.equal(h.calls.length,3);
    const job=confirm(review.id);
    assert.equal((await h.read(publishing+'submit',job)).state,'processing');
    assert.equal((await h.read(publishing+'submit',job)).state,'processing');
    assert.equal(h.calls.length,4);
    assert.equal(h.media.caption,input.text);
    assert.equal(h.media.media_type,reel?'REELS':undefined);
    const media=new URL(reel?h.media.video_url:h.media.image_url);
    assert.equal(media.origin,origin);
    assert.match(media.pathname,/^\/api\/providers\/meta\/media\/[a-f0-9]{64}$/);
    const bytes=await h.send(media.pathname,undefined,{owner:null});
    assert.equal(bytes.status,200);
    assert.deepEqual(new Uint8Array(await bytes.arrayBuffer()),reel?mp4:jpg);
    const published=await h.read(publishing+'advance',job);
    assert.equal(published.state,'published');
    assert.equal(published.remoteId,'4567');
    assert.deepEqual(await h.read(publishing+'advance',job),published);
    assert.deepEqual(h.calls.slice(3),['POST '+graph+'/v27.0/'+account+'/media','GET '+graph+'/v27.0/789','POST '+graph+'/v27.0/'+account+'/media_publish']);
  });
}

test('direct Instagram cannot grant Facebook access or send through disabled media or stale credentials',async t=>{
  const h=harness(t);
  const connection=await h.link();
  await h.saveMedia();
  const preview=publishing+'preview';
  assert.equal((await h.send(preview,{...input,provider:'facebook'})).status,409);
  h.env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED='false';
  assert.equal((await h.status()).publishingEnabled,false);
  assert.equal((await h.send(preview,input)).status,503);
  h.env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED='true';
  const review=await h.read(preview,input);
  assert.equal((await h.disconnect(connection)).status,204);
  assert.equal((await h.send(publishing+'submit',confirm(review.id))).status,409);
  const fresh=await h.link();
  assert.notEqual(fresh.id,connection.id);
  assert.equal((await h.send(publishing+'submit',confirm(review.id))).status,409);
  h.setTime(fresh.expiresAtMs);
  assert.equal((await h.status()).stage,'expired');
  assert.equal((await h.send(preview,input)).status,409);
  assert.equal(h.calls.length,6);
});

test('disconnecting Instagram while loading the reviewed asset stops the provider write',async t=>{
  const h=harness(t);
  const connection=await h.link();
  await h.saveMedia();
  const review=await h.read(publishing+'preview',input);
  const get=h.env.BUCKET.get.bind(h.env.BUCKET);
  h.env.BUCKET.get=async key=>{
    assert.equal((await h.disconnect(connection)).status,204);
    return get(key);
  };
  const submit=await h.send(publishing+'submit',confirm(review.id));
  assert.equal(submit.status,409);
  assert.equal((await h.status()).stage,'ready');
  assert.equal(h.calls.length,3);
});

test('native scheduler publishes only the approved Instagram variant at its due time without Facebook credentials',async t=>{
  const h=harness(t);
  h.env.TAKT_META_SCHEDULING_ENABLED='true';
  await h.link();
  await h.saveMedia(true);
  const due=startTime+300000;
  const scheduledAt=new Date(due).toISOString();
  const timezone='Europe/Berlin';
  const channelId='ig',postId='launch';
  const saved=await new PlannerRepository(h.env.DB).save('alice',{
    schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:channelId,platform:'instagram',name:'Studio',postingSchedule:null}],
    posts:[{id:postId,body:input.text,stage:'planned',scheduleBinding:null,timezone,scheduledAt,
      variants:[{id:'launch-ig',channelId,body:input.text,inheritsBody:true,format:'post',
        status:'planned',scheduledAt,timezone,mediaIds:[input.mediaId]}]}]
  });
  await h.tick(startTime);
  assert.equal((await h.read(publishing+'schedule')).runnerReady,true);
  const review=await h.read(publishing+'preview',{...input,source:{channelId,postId,revision:saved.revision}});
  assert.deepEqual(review.schedule,{scheduledAt,timezone});
  const scheduled=await h.read(publishing+'schedule',confirm(review.id));
  assert.equal(scheduled.state,'scheduled');
  await h.tick(due-1);
  assert.equal(h.calls.length,3);
  await h.tick(due);
  assert.equal(h.media.media_type,'REELS');
  assert.equal(h.calls.length,4);
  const status=publishing+'status?id='+review.id;
  assert.equal((await h.read(status)).state,'processing');
  await h.tick(due+60000);
  const receipt=await h.read(status);
  assert.equal(receipt.state,'published');
  assert.equal(receipt.remoteId,'4567');
  assert.equal(receipt.targetLabel,'@studio.nord');
  await h.tick(due+120000);
  const history=await h.read(publishing+'history');
  delete h.env.BUCKET;
  assert.equal((await h.status()).mediaUnavailable,true);
  assert.deepEqual(await h.read(status),receipt);
  assert.deepEqual(await h.read(publishing+'history'),history);
  assert.equal(h.calls.length,6);
});
