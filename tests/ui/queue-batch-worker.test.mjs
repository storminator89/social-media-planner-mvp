import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {resolveMetaOAuthRuntime} from '../../modules/meta/oauth-contract.mjs';
import {createPlannerClient} from '../../public/data-client/client.mjs';
import {createTaktStore} from '../../public/data-client/takt-adapter.mjs';
import {batchCandidates} from '../../public/queue-batch-candidates.js';
import {approveMetaSlot,previewMetaSlot} from '../../public/queue-batch-meta.js';
import {createBatchSession} from '../../public/queue-batch-session.js';
import {approveSocialSlot,previewSocialSlot} from '../../public/queue-batch-social.js';
import {readQueueMetaLogins} from '../../public/queue-login-meta.js';
import {createSitesHandler} from '../../worker/handler.mjs';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
import {createProviderFixture,fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from '../worker/oauth-landing-support.mjs';

const origin='https://planner.example',owner='alice',siteId='batch-test';
const api='/api/providers/',meta=api+'meta/publishing/',social=api+'social/publishing/';
const threadId='17841405793187219',pageId='104830012039816',instagramId='17890123456789012';
const postId='atelier',timezone='Europe/Berlin';
const start=Date.parse('2030-05-04T08:30:00.000Z'),minute=60000,due=start+12*minute;
const scheduledAt=new Date(due).toISOString();
const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
const providers=['facebook','instagram','linkedin','threads'];
const labels={facebook:'Atelier Nord',instagram:'@atelier.nord',linkedin:'Nora Beispiel',threads:'@studio.nord'};
const jpeg=Uint8Array.of(255,216,255,224,0,16,74,70,73,70);
const isMeta=item=>item.provider==='facebook'||item.provider==='instagram';
const preview=(item,options)=>(isMeta(item)?previewMetaSlot:previewSocialSlot)(item,options);
const approve=(item,review,options)=>(isMeta(item)?approveMetaSlot:approveSocialSlot)(item,review,options);

// Install the synthetic Page and Instagram target using the production cipher and grant binding.
async function installMeta(env) {
  const {db,cipher,config}=await resolveMetaOAuthRuntime(env,origin);
  const connectionId=crypto.randomUUID(),userId='87654321',expiresAtMs=start+24*60*minute;
  const seal=async (purpose,subject)=>JSON.stringify(await cipher.seal({
    siteId,ownerId:owner,provider:'meta',configFingerprint:config.configFingerprint,
    contextFingerprint:config.contextFingerprint,connectionId:connectionId+':'+purpose
  },{revision:1,epoch:1,subject,scopes:config.scopes,expiresAtMs},'fixture-meta-'+purpose+'-token'));
  db.sql.prepare(`INSERT INTO planner_meta_credentials
    (site_id,owner_id,config_fingerprint,connection_id,revision,user_id,page_id,page_name,instagram_account_id,
     instagram_username,expires_at_ms,user_envelope,page_envelope,updated_at_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(siteId,owner,config.configFingerprint,connectionId,1,userId,pageId,labels.facebook,instagramId,
      labels.instagram.slice(1),expiresAtMs,await seal('user',userId),await seal('page',pageId),start);
}

async function setup(t) {
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  const migrations=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
  for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  let time=start;
  const now=()=>time;
  const li=await createProviderFixture({clock:now});
  li.options.userinfo.name=labels.linkedin;
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:origin,
    TAKT_META_ENABLED:'true',TAKT_META_PUBLISHING_ENABLED:'true',TAKT_META_SCHEDULING_ENABLED:'true',
    TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED:'true',TAKT_META_APP_SECRET:'fixture_meta_app_secret',
    TAKT_META_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,appId:'213456',loginConfigId:'765432',
      appConfigVersion:'1',apiVersion:'v26.0',redirectUri:origin+api+'meta/oauth/callback',pageId,instagramAccountId:instagramId}),
    TAKT_META_KEYRING_JSON:keyring,TAKT_SOCIAL_SCHEDULING_ENABLED:'true',TAKT_SOCIAL_KEYRING_JSON:keyring,
    TAKT_THREADS_CLIENT_ID:'91827364',TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',TAKT_THREADS_PUBLISHING_ENABLED:'true',
    TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_TOKEN_KEYRING_JSON:keyring,
    TAKT_LINKEDIN_CLIENT_SECRET:li.clientSecret,TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,
      clientId:li.clientId,redirectUri:origin+api+'linkedin/oauth/callback',accountType:'personal',appConfigVersion:'v1',
      expectedIssuer:li.issuer,reviewedSiteIdentity:true,reviewedNonceContract:true,approvedPersonalAccount:true})};
  await installMeta(env);

  const submissions=[],posts=[],errors=[],batchWrites=[];
  t.after(()=>assert.deepEqual(errors,[]));
  t.mock.method(globalThis,'fetch',()=>{errors.push('Unexpected global fetch');throw Error('offline');});
  async function transport(request) {
    const url=new URL(request.url);
    const reply=value=>fixtureResponse(request.url,value);
    const path=request.method+' '+url.hostname+url.pathname;
    assert.equal(request.headers.get('oai-authenticated-user-id'),null);
    switch(path) {
      case 'POST graph.threads.com/oauth/access_token':return reply({access_token:'fixture-short',token_type:'bearer',user_id:threadId});
      case 'GET graph.threads.com/access_token':return reply({access_token:'fixture-long',token_type:'bearer',expires_in:86400});
      case 'GET graph.threads.com/v1.0/me':return reply({id:threadId,username:labels.threads.slice(1)});
      case 'GET graph.threads.com/v1.0/debug_token':return reply({data:{type:'USER',is_valid:true,user_id:threadId,
        scopes:['threads_basic','threads_content_publish'],expires_at:Math.floor(start/1000)+86400}});
      case 'POST graph.threads.com/v1.0/'+threadId+'/threads':
        submissions.push({provider:'threads',text:(await request.formData()).get('text'),time});
        posts.push('threads');
        return reply({id:'17999999999999999'});
      case 'POST api.linkedin.com/v2/ugcPosts':
        submissions.push({provider:'linkedin',text:(await request.json()).specificContent['com.linkedin.ugc.ShareContent'].shareCommentary.text,time});
        posts.push('linkedin');
        return fixtureResponse(request.url,{}, {status:201,headers:{'X-RestLi-Id':'urn:li:share:7456123901234567890'}});
      case 'POST graph.facebook.com/v26.0/'+pageId+'/feed':
        submissions.push({provider:'facebook',text:(await request.formData()).get('message'),time});
        posts.push('facebook');
        return reply({id:pageId+'_133785208712415'});
      case 'POST graph.facebook.com/v26.0/'+instagramId+'/media':{
        const body=await request.formData();
        const ticket=new URL(body.get('image_url'));
        assert.equal(ticket.origin,origin);
        assert.match(ticket.pathname,/^\/api\/providers\/meta\/media\/[a-f0-9]{64}$/);
        assert.deepEqual(new Uint8Array(await (await worker.fetch(new Request(ticket),env)).arrayBuffer()),jpeg);
        submissions.push({provider:'instagram',text:body.get('caption'),time});
        return reply({id:'17890123456789001'});
      }
      case 'GET graph.facebook.com/v26.0/17890123456789001':return reply({id:'17890123456789001',status_code:'FINISHED'});
      case 'POST graph.facebook.com/v26.0/'+instagramId+'/media_publish':
        assert.equal((await request.formData()).get('creation_id'),'17890123456789001');
        posts.push('instagram');
        return reply({id:'17890123456789013'});
      default:
        if(['www.linkedin.com','api.linkedin.com'].includes(url.hostname)) return li.transport(request);
        assert.fail('Unexpected provider request '+path);
    }
  }
  const worker=createSitesHandler({clock:now,oauthTransport:async request=>{
    try{return await transport(request);}catch(error){errors.push(error.message);throw error;}
  }});
  function send(path,options={}) {
    const url=new URL(path,origin);
    assert.equal(url.origin,origin);
    const headers=new Headers(options.headers);
    headers.set('oai-authenticated-user-id',owner);
    if(options.method && options.method!=='GET') headers.set('Origin',origin);
    return worker.fetch(new Request(url,{...options,headers}),env);
  }
  async function json(path,options) {
    const response=await send(path,options);
    const body=await response.json();
    assert.ok(response.ok,path+' '+JSON.stringify(body));
    return body;
  }
  const mutate=(path,value,method='POST')=>json(path,{method,
    headers:{'Content-Type':'application/json','X-Planner-Request':'1'},body:JSON.stringify(value)});
  for(const provider of ['threads','linkedin']) {
    const prefix=api+provider+'/oauth/';
    const start=await send(prefix+'start',{method:'POST',headers:{'Content-Type':'application/json','X-Planner-Request':'1'},
      body:JSON.stringify(provider==='linkedin'?{accountType:'personal'}:{})});
    const params=new URL((await start.json()).authorizationUrl).searchParams;
    if(provider==='linkedin')li.setNonce(params.get('nonce'));
    const Cookie=start.headers.get('Set-Cookie').split(';')[0];
    const callback=await send(prefix+'callback?state='+params.get('state')+'&code=fixture-code',{headers:{...landingHeaders,Cookie}});
    assert.equal(callback.headers.get('Location'),origin+'/?'+provider+'=linked#connections');
  }
  const picture=await json('/api/planner/media',{method:'POST',headers:{'Content-Type':'image/jpeg',
    'X-Planner-File-Name':'atelier.jpg','X-Planner-Alt-Text':'Tasche im Atelier','X-Planner-Request':'1'},body:jpeg});
  const save=state=>mutate('/api/planner/state',state,'PUT');
  const saved=await save({schemaVersion:3,revision:0,settings:{timezone},
    channels:providers.map(platform=>({id:'channel-'+platform,platform,name:platform,postingSchedule:null})),
    posts:[{id:postId,stage:'planned',scheduledAt,timezone,body:'Gemeinsamer Basistext',scheduleBinding:null,
      variants:providers.map(provider=>({id:'variant-'+provider,channelId:'channel-'+provider,
        body:'Frühling im Atelier 🌱 · '+provider,inheritsBody:false,format:'post',status:'planned',scheduledAt,timezone,
        mediaIds:provider==='instagram'?[picture.id]:[]}))}]});
  const tick=at=>{
    time=at;
    return worker.scheduled({scheduledTime:time},env);
  };
  await tick(start);
  const fetcher=(path,options)=>{
    if(options.method==='POST') batchWrites.push(path);
    return send(path,options);
  };
  const store=createTaktStore({client:createPlannerClient({fetcher:send}),timezone,channels:saved.channels});
  const state=await store.load();
  async function candidates() {
    const schedule=await json(meta+'schedule'),journal=await json(social+'history');
    const loginRoutes=await readQueueMetaLogins({siteOrigin:origin,fetcher,now},providers);
    return batchCandidates(state,{phase:'ready',plannerState:state,schedule,loginRoutes,
      readyProviders:journal.readyProviders,social:journal.receipts,meta:(await json(meta+'history')).receipts,
      manual:[],historyCoverage:{manual:true,meta:true,schedule:true,social:true}},postId,{now:now()});
  }
  const items=await candidates();
  assert.deepEqual(items.map(item=>item.provider).sort(),[...providers].sort());
  async function jobs() {
    const schedule=await json(meta+'schedule'),journal=await json(social+'history');
    assert.equal(schedule.runnerReady,true);
    assert.ok(!schedule.hasMore&&!journal.hasMore);
    return [...schedule.jobs,...journal.receipts];
  }
  return {options:{fetcher,now},tick,items,submissions,posts,batchWrites,saved,save,json,jobs,candidates};
}

test('one approved slot schedules four saved variants and each is sent once at its own target',async t=>{
  const h=await setup(t);
  const entries=await Promise.all(h.items.map(async item=>{
    const review=await preview(item,h.options);
    assert.equal(review.issue,undefined);
    assert.equal(review.targetLabel,labels[item.provider]);
    assert.ok(review.expiresAtMs>start);
    return {item,review};
  }));
  assert.deepEqual(await h.jobs(),[]);
  assert.deepEqual(h.submissions,[]);
  for(const {item,review} of entries) {
    const result=await approve(item,review,h.options);
    assert.equal(result.state,'scheduled',JSON.stringify(result));
  }
  const jobs=await h.jobs();
  assert.equal(jobs.length,4);
  for(const {item,review} of entries) {
    const job=jobs.find(job=>job.provider===item.provider);
    assert.equal(job.id,review.id);
    assert.equal(job.channelId,item.channelId);
    assert.equal(job.postId,postId);
    assert.equal(job.targetLabel,labels[item.provider]);
    assert.equal(job.state,'scheduled');
    assert.equal(job.scheduledAt,scheduledAt);
    assert.equal(job.timezone,timezone);
  }
  assert.ok(h.batchWrites.every(path=>/\/publishing\/(preview|schedule)$/.test(path)));
  assert.equal(h.batchWrites.length,8);
  assert.deepEqual(await h.candidates(),[]);
  assert.deepEqual(h.submissions,[]);
  await h.tick(due-1);
  assert.deepEqual(h.submissions,[]);
  await h.tick(due);
  assert.equal(h.submissions.length,4);
  for(const {provider,text} of h.items) assert.deepEqual(h.submissions.find(job=>job.provider===provider),{provider,text,time:due});
  await h.tick(due+minute); // Instagram checks the container and publishes the finished media.
  await h.tick(due+2*minute);
  assert.deepEqual(h.posts.sort(),[...providers].sort());
  assert.equal(h.submissions.length,4);
  const receipts=[...(await h.json(meta+'history')).receipts,...(await h.json(social+'history')).receipts];
  assert.equal(receipts.length,4);
  for(const {item,review} of entries) {
    const row=receipts.find(row=>row.id===review.id);
    assert.equal(row.state,'published');
    assert.equal(row.provider,item.provider);
    assert.equal(row.postId,postId);
    assert.equal(row.channelId,item.channelId);
    assert.equal(row.sourceMatches,true);
  }
});

test('closing a four-channel preview leaves the same slot available for one later approval',async t=>{
  const h=await setup(t);
  const open=async()=>{
    const items=await h.candidates();
    assert.deepEqual(items,h.items);
    let state;
    const session=createBatchSession(items,{current:()=>true,now:h.options.now,onChange:value=>{state=value;},
      preview:(item,options)=>preview(item,{...options,fetcher:h.options.fetcher}),
      approve:(item,review,options)=>approve(item,review,{...options,fetcher:h.options.fetcher})});
    t.after(()=>session.close());
    await session.start();
    assert.equal(state.phase,'ready');
    assert.deepEqual(state.rows.map(row=>row.provider).sort(),[...providers].sort());
    assert.ok(state.rows.every(row=>row.state==='ready'&&row.selected&&row.targetLabel===labels[row.provider]));
    assert.deepEqual(await h.jobs(),[]);
    assert.deepEqual(h.submissions,[]);
    assert.ok(h.batchWrites.every(path=>path.endsWith('/preview')));
    return session;
  };
  const first=await open();
  assert.equal(first.close(),true);
  await h.tick(start+minute); // Reopen while the abandoned server reviews are still valid.
  const reopened=await open();
  assert.equal(h.batchWrites.length,8);
  await reopened.confirm();
  assert.equal(h.batchWrites.filter(path=>path.endsWith('/schedule')).length,4);
  const jobs=await h.jobs();
  assert.deepEqual(jobs.map(job=>job.provider).sort(),[...providers].sort());
  assert.ok(jobs.every(job=>job.postId===postId&&job.state==='scheduled'&&job.scheduledAt===scheduledAt&&job.timezone===timezone));
  assert.deepEqual(h.submissions,[]);
  await h.tick(due);
  await h.tick(due+minute);
  assert.equal(h.submissions.length,4);
  assert.deepEqual(h.posts.sort(),[...providers].sort());
});

test('a double click and a lost approval response keep one job per selected channel and a usable receipt link',async t=>{
  const h=await setup(t);
  let state;
  const fetcher=async(path,options)=>{
    const response=await h.options.fetcher(path,options);
    if(path===meta+'schedule' && response.ok) throw Error('Lost response after commit');
    return response;
  };
  const session=createBatchSession(h.items,{current:()=>true,now:h.options.now,onChange:value=>{state=value;},
    preview:(item,options)=>preview(item,{...options,fetcher}),
    approve:(item,review,options)=>approve(item,review,{...options,fetcher})});
  t.after(()=>session.close());
  await session.start();
  assert.equal(state.phase,'ready');
  session.choose('instagram',false);
  session.choose('linkedin',false);
  await Promise.all([session.confirm(),session.confirm()]);
  assert.equal(state.phase,'done');
  assert.deepEqual(Object.fromEntries(state.rows.map(row=>[row.provider,row.state])),
    {facebook:'unconfirmed',instagram:'skipped',threads:'scheduled',linkedin:'skipped'});
  const jobs=await h.jobs();
  assert.deepEqual(jobs.map(job=>job.provider).sort(),['facebook','threads']);
  for(const job of jobs) {
    const row=state.rows.find(item=>item.provider===job.provider);
    assert.ok(row.href.endsWith('#receipt='+job.id));
    assert.equal(job.state,'scheduled');
  }
  assert.equal(h.batchWrites.filter(path=>path.endsWith('/schedule')).length,2);
  assert.deepEqual(h.submissions,[]);
  await h.tick(due);
  await h.tick(due+minute);
  assert.deepEqual(h.posts.sort(),['facebook','threads']);
});

test('a concurrent edit after the batch reviews invalidates all changed variants before approval',async t=>{
  const h=await setup(t);
  const reviews=await Promise.all(h.items.map(item=>preview(item,h.options)));
  for(const variant of h.saved.posts[0].variants) variant.body+=' Änderung.';
  await h.save(h.saved);
  for(const [index,item] of h.items.entries()) {
    const result=await approve(item,reviews[index],h.options);
    assert.equal(result.state,'blocked',JSON.stringify(result));
  }
  assert.deepEqual(await h.jobs(),[]);
  await h.tick(due);
  assert.deepEqual(h.submissions,[]);
});
