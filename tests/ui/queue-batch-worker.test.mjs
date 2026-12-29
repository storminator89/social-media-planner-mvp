import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {resolveMetaOAuthRuntime} from '../../modules/meta/oauth-contract.mjs';
import {createPlannerClient} from '../../public/data-client/client.mjs';
import {createTaktStore} from '../../public/data-client/takt-adapter.mjs';
import {batchCandidates} from '../../public/queue-batch-candidates.js';
import {approveMetaSlot,previewMetaSlot} from '../../public/queue-batch-meta.js';
import {approvePinSlot,previewPinSlot,readBatchBoards} from '../../public/queue-batch-pinterest.js';
import {createBatchSession} from '../../public/queue-batch-session.js';
import {approveSocialSlot,previewSocialSlot} from '../../public/queue-batch-social.js';
import {readQueueMetaLogins} from '../../public/queue-login-meta.js';
import {readPublicationSnapshot} from '../../public/publication-history.js';
import {releaseWeek,weekEntries} from '../../public/week-release-model.js';
import {prepareWeek,approveWeekItem,previewWeekItem} from '../../public/week-release-providers.js';
import {createWeekSession} from '../../public/week-release-session.js';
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
const labels={facebook:'Atelier Nord',instagram:'@atelier.nord',linkedin:'Nora Beispiel',threads:'@studio.nord',pinterest:'@atelier_nord'};
const jpeg=Uint8Array.of(255,216,255,224,0,16,74,70,73,70);
const pinterest=api+'pinterest/publishing/',pinTitle='Frühling im Atelier',pinAlt='Blüte am Fenster';
const pinImage='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const board={id:'1234567890123456789',name:'Ideen fürs Atelier'},otherBoard={id:'2234567890123456789',name:'Frühjahr'};
const bookmark='Y3Vyc29yLTE=';
const isMeta=item=>item.provider==='facebook'||item.provider==='instagram';
const preview=(item,options)=>(isMeta(item)?previewMetaSlot:item.provider==='pinterest'?previewPinSlot:previewSocialSlot)(item,options);
const approve=(item,review,options)=>(isMeta(item)?approveMetaSlot:item.provider==='pinterest'?approvePinSlot:approveSocialSlot)(item,review,options);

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

async function setup(t,{withPin=false,moreBoards=false,reportedBoardId}={}) {
  const targets=withPin?[...providers,'pinterest']:providers;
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
    TAKT_PINTEREST_CLIENT_ID:'91827365',TAKT_PINTEREST_CLIENT_SECRET:'fixture-pin-secret',TAKT_PINTEREST_PUBLISHING_ENABLED:'true',
    TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_TOKEN_KEYRING_JSON:keyring,
    TAKT_LINKEDIN_CLIENT_SECRET:li.clientSecret,TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,
      clientId:li.clientId,redirectUri:origin+api+'linkedin/oauth/callback',accountType:'personal',appConfigVersion:'v1',
      expectedIssuer:li.issuer,reviewedSiteIdentity:true,reviewedNonceContract:true,approvedPersonalAccount:true})};
  await installMeta(env);

  const submissions=[],posts=[],errors=[],batchWrites=[],pins=[];
  const username=labels.pinterest.slice(1);
  const boards=[board,otherBoard].map(item=>({...item,privacy:'PUBLIC',owner:{username}}));
  t.after(()=>assert.deepEqual(errors,[]));
  t.mock.method(globalThis,'fetch',()=>{errors.push('Unexpected global fetch');throw Error('offline');});
  async function transport(request) {
    const url=new URL(request.url);
    const reply=value=>fixtureResponse(request.url,value);
    const path=request.method+' '+url.hostname+url.pathname;
    assert.equal(request.headers.get('oai-authenticated-user-id'),null);
    if(url.hostname==='api.pinterest.com'&&url.pathname!=='/v5/oauth/token')
      assert.equal(request.headers.get('Authorization'),'Bearer fixture-pin-access');
    switch(path) {
      case 'POST api.pinterest.com/v5/oauth/token':
        return reply({access_token:'fixture-pin-access',refresh_token:'fixture-pin-refresh',token_type:'bearer',
          expires_in:2592000,refresh_token_expires_in:5184000,scope:'user_accounts:read,boards:read,boards:write,pins:read,pins:write'});
      case 'GET api.pinterest.com/v5/user_account':return reply({id:'123456789',username});
      case 'GET api.pinterest.com/v5/boards':
        if(url.searchParams.has('bookmark')){
          assert.ok(moreBoards);
          assert.equal(url.searchParams.get('bookmark'),bookmark);
          return reply({items:[boards[1]],bookmark:null});
        }
        return reply({items:[boards[0],{...boards[0],id:'333',privacy:'SECRET'}],bookmark:moreBoards?bookmark:null});
      case 'GET api.pinterest.com/v5/boards/'+board.id:return reply(boards[0]);
      case 'GET api.pinterest.com/v5/boards/'+otherBoard.id:return reply(boards[1]);
      case 'POST api.pinterest.com/v5/pins':{
        const pin=await request.json();
        pins.push(pin);
        submissions.push({provider:'pinterest',text:pin.description,time});
        posts.push('pinterest');
        return fixtureResponse(request.url,{id:'9876543210987654321',board_id:reportedBoardId??pin.board_id},{status:201});
      }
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
  // Pinterest serves the planner landing document without a second redirect.
  const assets={'/index.html':{body:'<head></head>',type:'text/html'}};
  const worker=createSitesHandler({assets,clock:now,oauthTransport:async request=>{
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
  for(const provider of targets.filter(provider=>!isMeta({provider}))) {
    const prefix=api+provider+'/oauth/';
    const start=await send(prefix+'start',{method:'POST',headers:{'Content-Type':'application/json','X-Planner-Request':'1'},
      body:JSON.stringify(provider==='linkedin'?{accountType:'personal'}:{})});
    const params=new URL((await start.json()).authorizationUrl).searchParams;
    if(provider==='linkedin')li.setNonce(params.get('nonce'));
    const Cookie=start.headers.get('Set-Cookie').split(';')[0];
    const callback=await send(prefix+'callback?state='+params.get('state')+'&code=fixture-code',{headers:{...landingHeaders,Cookie}});
    if(provider==='pinterest') assert.match(await callback.text(),/pinterest-return\.js" data-outcome="linked"/);
    else assert.equal(callback.headers.get('Location'),origin+'/?'+provider+'=linked#connections');
  }
  const picture=await json('/api/planner/media',{method:'POST',headers:{'Content-Type':'image/jpeg',
    'X-Planner-File-Name':'atelier.jpg','X-Planner-Alt-Text':'Tasche im Atelier','X-Planner-Request':'1'},body:jpeg});
  const pinPicture=withPin&&await json('/api/planner/media',{method:'POST',headers:{'Content-Type':'image/png',
    'X-Planner-File-Name':'blume.png','X-Planner-Alt-Text':encodeURIComponent(pinAlt),'X-Planner-Request':'1'},
    body:Buffer.from(pinImage,'base64')});
  const save=state=>mutate('/api/planner/state',state,'PUT');
  const saved=await save({schemaVersion:3,revision:0,settings:{timezone},
    channels:targets.map(platform=>({id:'channel-'+platform,platform,name:platform,postingSchedule:null})),
    posts:[{id:postId,stage:'planned',scheduledAt,timezone,title:pinTitle,body:'Gemeinsamer Basistext',scheduleBinding:null,
      variants:targets.map(provider=>({id:'variant-'+provider,channelId:'channel-'+provider,
        body:'Frühling im Atelier 🌱 · '+provider,inheritsBody:false,format:'post',status:'planned',scheduledAt,timezone,
        mediaIds:provider==='instagram'?[picture.id]:provider==='pinterest'?[pinPicture.id]:[]}))}]});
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
    const loginRoutes=await readQueueMetaLogins({siteOrigin:origin,fetcher,now},targets);
    return batchCandidates(state,{phase:'ready',plannerState:state,schedule,loginRoutes,
      readyProviders:journal.readyProviders,social:journal.receipts,meta:(await json(meta+'history')).receipts,
      manual:[],historyCoverage:{manual:true,meta:true,schedule:true,social:true}},postId,{now:now(),getStoredMediaSize:store.getStoredMediaSize});
  }
  const items=await candidates();
  assert.deepEqual(items.map(item=>item.provider).sort(),[...targets].sort());
  async function jobs() {
    const schedule=await json(meta+'schedule'),journal=await json(social+'history');
    assert.equal(schedule.runnerReady,true);
    assert.ok(!schedule.hasMore&&!journal.hasMore);
    return [...schedule.jobs,...journal.receipts];
  }
  return {options:{fetcher,now},tick,items,submissions,posts,batchWrites,saved,save,json,jobs,candidates,targets,pins,boards,store};
}

function openSession(t,h,fetcher=h.options.fetcher){
  let state;
  const session=createBatchSession(h.items,{current:()=>true,now:h.options.now,onChange:value=>{state=value;},
    readBoards:(bookmark,options)=>readBatchBoards(bookmark,{...options,fetcher}),
    preview:(item,options)=>preview(item,{...options,fetcher}),
    approve:(item,review,options)=>approve(item,review,{...options,fetcher})});
  t.after(()=>session.close());
  return {...session,get state(){return state;}};
}

function assertPin(h,selected){
  const {text}=h.items.find(item=>item.provider==='pinterest');
  assert.deepEqual(h.pins,[{board_id:selected.id,title:pinTitle,description:text,alt_text:pinAlt,
    media_source:{source_type:'image_base64',content_type:'image/png',data:pinImage}}]);
}

test('one approved slot schedules five saved variants and each is sent once at its own target',async t=>{
  const h=await setup(t,{withPin:true});
  const page=await readBatchBoards(null,h.options);
  assert.deepEqual(page,{boards:[board],bookmark:null,targetLabel:labels.pinterest});
  const entries=await Promise.all(h.items.map(async item=>{
    const review=await preview(item,item.provider==='pinterest'?{...h.options,board:page.boards[0]}:h.options);
    assert.equal(review.issue,undefined);
    assert.equal(review.targetLabel,labels[item.provider]);
    assert.ok(review.expiresAtMs>start);
    if(item.provider==='pinterest'){
      assert.deepEqual(review.board,board);
      assert.equal(item.imageSize,Buffer.byteLength(pinImage,'base64'));
      assert.equal(item.title,pinTitle);
    }
    return {item,review};
  }));
  assert.deepEqual(await h.jobs(),[]);
  assert.deepEqual(h.submissions,[]);
  for(const {item,review} of entries) {
    const result=await approve(item,review,h.options);
    assert.equal(result.state,'scheduled',JSON.stringify(result));
  }
  const jobs=await h.jobs();
  assert.equal(jobs.length,5);
  for(const {item,review} of entries) {
    const job=jobs.find(job=>job.provider===item.provider);
    assert.equal(job.id,review.id);
    assert.equal(job.channelId,item.channelId);
    assert.equal(job.postId,postId);
    assert.equal(job.targetLabel,labels[item.provider]);
    if(item.provider==='pinterest')assert.equal(job.boardName,board.name);
    assert.equal(job.state,'scheduled');
    assert.equal(job.scheduledAt,scheduledAt);
    assert.equal(job.timezone,timezone);
  }
  assert.ok(h.batchWrites.every(path=>path===pinterest+'source'||/\/publishing\/(preview|schedule)$/.test(path)));
  assert.equal(h.batchWrites.filter(path=>path===pinterest+'source').length,1);
  assert.equal(h.batchWrites.length,11);
  assert.deepEqual(await h.candidates(),[]);
  assert.deepEqual(h.submissions,[]);
  await h.tick(due-1);
  assert.deepEqual(h.submissions,[]);
  await h.tick(due);
  assert.equal(h.submissions.length,5);
  for(const {provider,text} of h.items) assert.deepEqual(h.submissions.find(job=>job.provider===provider),{provider,text,time:due});
  await h.tick(due+minute); // Instagram checks the container and publishes the finished media.
  await h.tick(due+2*minute);
  assert.deepEqual(h.posts.sort(),[...h.targets].sort());
  assert.equal(h.submissions.length,5);
  assertPin(h,board);
  const receipts=[...(await h.json(meta+'history')).receipts,...(await h.json(social+'history')).receipts];
  assert.equal(receipts.length,5);
  for(const {item,review} of entries) {
    const row=receipts.find(row=>row.id===review.id);
    assert.equal(row.state,'published');
    assert.equal(row.provider,item.provider);
    assert.equal(row.postId,postId);
    assert.equal(row.channelId,item.channelId);
    assert.equal(row.sourceMatches,true);
    if(item.provider==='pinterest')assert.equal(row.remoteUrl,'https://www.pinterest.com/pin/9876543210987654321/');
  }
});

test('closing a four-channel preview leaves the same slot available for one later approval',async t=>{
  const h=await setup(t);
  const open=async()=>{
    const items=await h.candidates();
    assert.deepEqual(items,h.items);
    const session=openSession(t,{...h,items});
    await session.start();
    const {state}=session;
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

test('a double click and lost or inconsistent approval replies keep one job per target and a usable receipt link',async t=>{
  const h=await setup(t,{withPin:true});
  const fetcher=async(path,options)=>{
    const response=await h.options.fetcher(path,options);
    if(path===meta+'schedule' && response.ok) throw Error('Lost response after commit');
    if(path===pinterest+'schedule' && response.ok) return Response.json({...await response.json(),boardName:otherBoard.name});
    return response;
  };
  const session=openSession(t,h,fetcher);
  await session.start();
  assert.equal(session.state.phase,'ready');
  assert.equal(session.state.picker.boardId,board.id);
  assert.equal(session.state.rows.find(row=>row.provider==='pinterest').selected,true);
  session.choose('instagram',false);
  session.choose('linkedin',false);
  await Promise.all([session.confirm(),session.confirm()]);
  const {state}=session;
  assert.equal(state.phase,'done');
  assert.deepEqual(Object.fromEntries(state.rows.map(row=>[row.provider,row.state])),
    {facebook:'unconfirmed',instagram:'skipped',threads:'scheduled',linkedin:'skipped',pinterest:'unconfirmed'});
  const jobs=await h.jobs();
  assert.deepEqual(jobs.map(job=>job.provider).sort(),['facebook','pinterest','threads']);
  for(const job of jobs) {
    const row=state.rows.find(item=>item.provider===job.provider);
    assert.ok(row.href.endsWith('#receipt='+job.id));
    assert.equal(job.state,'scheduled');
  }
  assert.equal(h.batchWrites.filter(path=>path.endsWith('/schedule')).length,3);
  assert.deepEqual(h.submissions,[]);
  await h.tick(due);
  await h.tick(due+minute);
  assert.deepEqual(h.posts.sort(),['facebook','pinterest','threads']);
  assertPin(h,board);
});

test('a concurrent edit after the batch reviews invalidates all changed variants before approval',async t=>{
  const h=await setup(t,{withPin:true});
  const page=await readBatchBoards(null,h.options);
  const reviews=await Promise.all(h.items.map(item=>preview(item,{...h.options,board:page.boards[0]})));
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

test('switching boards drops the first review before approval and schedules only the final board alongside four channels',async t=>{
  const h=await setup(t,{withPin:true,moreBoards:true});
  const reviews=[];
  const session=openSession(t,h,async(path,options)=>{
    const response=await h.options.fetcher(path,options);
    if(path===pinterest+'preview'&&response.ok)reviews.push(await response.clone().json());
    return response;
  });
  const pin=()=>session.state.rows.find(row=>row.provider==='pinterest');
  await session.start();
  assert.equal(session.state.phase,'ready');
  assert.equal(pin().state,'choose');
  assert.equal(pin().selected,false);
  assert.equal(session.state.picker.hasMore,true);
  assert.deepEqual(reviews,[],'A single result with another page must not be preselected');
  await session.selectBoard(board.id);
  assert.equal(pin().boardName,board.name);
  assert.equal(pin().selected,true);
  await session.moreBoards();
  assert.deepEqual(session.state.picker.boards,[board,otherBoard]);
  const changing=session.selectBoard(otherBoard.id);
  assert.equal(pin().state,'loading');
  assert.equal(pin().selected,false);
  assert.equal(pin().boardName,undefined);
  await session.confirm(); // A click during the new review must not approve the old one.
  await changing;
  assert.deepEqual(await h.jobs(),[]);
  assert.ok(!h.batchWrites.some(path=>path.endsWith('/schedule')));
  assert.deepEqual(reviews.map(review=>review.pin.boardId),[board.id,otherBoard.id]);
  assert.notEqual(reviews[0].id,reviews[1].id);
  assert.equal(pin().boardName,otherBoard.name);
  assert.equal(pin().selected,true);
  await Promise.all([session.confirm(),session.confirm()]);
  assert.equal(session.state.phase,'done');
  assert.ok(session.state.rows.every(row=>row.state==='scheduled'));
  const jobs=await h.jobs();
  assert.deepEqual(jobs.map(job=>job.provider).sort(),[...h.targets].sort());
  const job=jobs.find(job=>job.provider==='pinterest');
  assert.equal(job.id,reviews[1].id);
  assert.equal(job.boardName,otherBoard.name);
  assert.equal(h.batchWrites.filter(path=>path===pinterest+'schedule').length,1);
  // Another tab can still hold the previous valid review. It cannot reserve the same variant on board one.
  const stale=await h.options.fetcher(pinterest+'schedule',{method:'POST',
    headers:{'Content-Type':'application/json','X-Planner-Request':'1'},body:JSON.stringify({id:reviews[0].id,confirm:true})});
  assert.equal(stale.status,409);
  assert.equal((await stale.json()).error.code,'SOCIAL_DUPLICATE');
  assert.deepEqual((await h.jobs()).filter(row=>row.provider==='pinterest'),[job]);
  assert.deepEqual(h.submissions,[]);
  await h.tick(due);
  await h.tick(due+minute);
  assert.deepEqual(h.posts.sort(),[...h.targets].sort());
  assertPin(h,otherBoard);
});

test('a provider response naming another board leaves an unconfirmed pin without a second attempt',async t=>{
  const h=await setup(t,{withPin:true,reportedBoardId:otherBoard.id});
  const session=openSession(t,h);
  await session.start();
  for(const provider of providers)session.choose(provider,false);
  await session.confirm();
  const [job]=await h.jobs();
  assert.equal(job.boardName,board.name);
  assert.deepEqual((await h.candidates()).map(item=>item.provider).sort(),[...providers].sort());
  assert.deepEqual(h.submissions,[]);
  await h.tick(due);
  await h.tick(due+minute);
  assertPin(h,board);
  const [receipt]=await h.jobs();
  assert.equal(receipt.id,job.id);
  assert.equal(receipt.state,'unconfirmed');
  assert.equal(receipt.remoteUrl,null);
});

for(const change of ['a renamed board','an expired review']){
  test('Pinterest does not schedule or publish a saved pin after '+change,async t=>{
    const h=await setup(t,{withPin:true});
    const item=h.items.find(item=>item.provider==='pinterest');
    const page=await readBatchBoards(null,h.options);
    const review=await previewPinSlot(item,{...h.options,board:page.boards[0]});
    assert.equal(review.issue,undefined);
    if(change==='a renamed board')h.boards[0].name='Neue Pinnwand';
    else {
      await h.tick(review.expiresAtMs);
      assert.equal((await approvePinSlot(item,review,h.options)).state,'blocked');
      assert.ok(!h.batchWrites.includes(pinterest+'schedule'));
    }
    // Even a browser whose clock still considers the review valid must respect the Worker rejection.
    const staleClock={...h.options,now:()=>start};
    const results=await Promise.all([approvePinSlot(item,review,staleClock),approvePinSlot(item,review,staleClock)]);
    assert.deepEqual(results.map(result=>result.state),['blocked','blocked']);
    assert.equal(h.batchWrites.filter(path=>path===pinterest+'schedule').length,1);
    assert.deepEqual(await h.jobs(),[]);
    await h.tick(due);
    await h.tick(due+minute);
    assert.deepEqual(h.submissions,[]);
  });
}

test('one weekly approval stores independent jobs for five channels and a later single target, then dispatches unattended exactly once',async t=>{
  const h=await setup(t,{withPin:true});
  // Use the real browser adapters and Worker handlers with isolated D1 and R2.
  globalThis.fetch.mock.mockImplementation(h.options.fetcher);
  const later=due+180*minute;
  const slot=new Date(later).toISOString();
  const extra=structuredClone(h.saved.posts[0]);
  const fb=extra.variants.find(v=>v.channelId==='channel-facebook');
  Object.assign(extra,{id:'later',scheduledAt:slot,variants:[{...fb,id:'extra-facebook',
    scheduledAt:slot,body:'Noch ein Ateliertermin'}]});
  h.saved.posts.push(extra);
  await h.save(h.saved);
  const plan=await h.store.load();
  const entries=weekEntries(plan,releaseWeek(new Date('2030-05-04T12:00')),timezone);
  assert.equal(entries.length,2);
  const prepare=()=>prepareWeek(plan,entries,{
    signal:new AbortController().signal,siteOrigin:origin,now:h.options.now,getStoredMediaSize:h.store.getStoredMediaSize,
    readHistory:(state,providers,signal,weekPosts)=>readPublicationSnapshot(state,{hosted:true,providers,signal,weekPosts,manual:{list:async()=>[]}})
  });
  const data=await prepare();
  let view;
  const session=createWeekSession(data.rows,{...data,now:h.options.now,current:()=>true,
    onChange:next=>view=next,preview:previewWeekItem,approve:approveWeekItem});
  t.after(()=>session.close());
  await session.start();
  assert.equal(view.counts.posts,2);
  assert.equal(view.counts.total,6);
  assert.equal(view.counts.ready,5,JSON.stringify(view.rows.map(r=>[r.provider,r.state,r.message])));
  assert.equal(view.rows.find(r=>r.provider==='linkedin').state,'choose');
  await session.chooseTarget('linkedin','member');
  assert.equal(view.counts.selected,6,JSON.stringify(view.rows.map(r=>[r.provider,r.state,r.message])));
  assert.deepEqual(await h.jobs(),[]);
  assert.deepEqual(h.posts,[]);
  await Promise.all([session.confirm(),session.confirm()]);
  assert.equal(view.counts.accepted,6,JSON.stringify(view.rows.map(r=>[r.provider,r.state,r.message])));
  assert.equal(h.batchWrites.filter(path=>path.endsWith('/schedule')).length,6);
  assert.equal(session.close(),true);
  assert.equal((await h.jobs()).length,6);
  assert.deepEqual((await prepare()).rows.map(r=>r.state),Array(6).fill('scheduled'));
  assert.deepEqual(h.submissions,[]);
  await h.tick(due-1);
  assert.deepEqual(h.submissions,[]);
  await h.tick(due);
  await h.tick(due+minute);
  assert.equal(h.submissions.length,5);
  await h.tick(later);
  await h.tick(later+minute);
  assert.equal(h.submissions.length,6);
  assert.deepEqual(h.submissions.at(-1),{provider:'facebook',text:extra.variants[0].body,time:later});
  assert.deepEqual(h.posts.sort(),[...h.targets,'facebook'].sort());
  assert.deepEqual((await prepare()).rows.map(r=>r.state),Array(6).fill('published'));

  // When the global account history is truncated, the dedicated lookup
  // must find only the selected source IDs, including old and completed jobs.
  const truncated=async()=>({hasMore:true,receipts:[],jobs:[],readyProviders:[]});
  const lookup=(posts,revision=plan.revision)=>readPublicationSnapshot({...plan,revision},{
    hosted:true,providers:h.targets,weekPosts:posts,manual:{list:async()=>[]},
    load:{meta:truncated,schedule:truncated,social:truncated}
  });
  const subset=await lookup([postId]);
  assert.equal(subset.historyCoverage.meta,true);
  assert.equal(subset.historyCoverage.schedule,true);
  assert.equal(subset.historyCoverage.social,true);
  assert.equal(subset.meta.length,2);
  assert.equal(subset.schedule.jobs.length,2);
  assert.equal(subset.social.length,3);
  assert.ok([...subset.meta,...subset.schedule.jobs,...subset.social].every(row=>row.postId===postId));
  assert.equal((await lookup([postId,'later'])).schedule.jobs.length,3);
  for(const [ids,revision] of [[[postId],plan.revision-1],[['missing']],[[postId,postId]]]){
    const invalid=await lookup(ids,revision);
    for(const source of ['meta','schedule','social'])assert.equal(invalid.historyCoverage[source],false);
  }
  for(const base of [meta+'history',meta+'schedule',social+'history']){
    const query='?revision='+plan.revision+'&posts='+postId;
    for(const [url,headers] of [[base+query,{}],[base+query+'&posts=other',{'X-Planner-Request':'1'}],
      [base+query+'&target=external',{'X-Planner-Request':'1'}],[base+query+',other',{'X-Planner-Request':'1'}]]){
      assert.equal((await h.options.fetcher(url,{headers})).status,400);
    }
  }
  globalThis.fetch.mock.mockImplementation(async url=>Response.json({
    receipts:[],hasMore:false,readyProviders:[],jobs:[],enabled:true,runnerReady:true,
    scope:{revision:plan.revision,posts:['later']}
  }));
  const wrong=await lookup([postId]);
  for(const source of ['meta','schedule','social'])assert.equal(wrong.historyCoverage[source],false);
  assert.equal(h.submissions.length,6);
});
