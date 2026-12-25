import assert from 'node:assert/strict';
import {hash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createAutomationHandler} from '../../modules/automation/http.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {resolveMetaOAuthRuntime} from '../../modules/meta/oauth-contract.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
import {createProviderFixture,fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from './oauth-landing-support.mjs';

const origin='https://planner.example',apiOrigin='https://api.example',owner='alice',siteId='pin-test';
// Random bearer token for this test process. The API expects the SHA-256
// fingerprint of the token's wire representation, never a user's password.
const apiKey=randomBytes(32).toString('hex');
const fingerprint=hash('sha256',Buffer.from(apiKey,'ascii'),'hex');
const posts='/api/v1/posts',boards='/api/v1/pinterest/boards';
const start=Date.parse('2030-05-04T08:30:18Z'),minute=60000,due=start-start%minute+10*minute;
const scheduledAt=new Date(due).toISOString(),timezone='Europe/Berlin';
const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
const pinToken='fixture-pin-access',scope='user_accounts:read,boards:read,boards:write,pins:read,pins:write';
const boardId='1234567890123456789',boardName='Ideen fürs Atelier',secondId='2234567890123456789',bookmark='Y3Vyc29yLTE=';
const pageId='104830012039816',remoteId='9876543210987654321';
const title='Im Atelier',alt='Blüte am Fenster',description='Frühling im Atelier 🌱\n#Farbe';
const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const replacement='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const expectedPin={board_id:boardId,title,description,alt_text:alt,
  media_source:{source_type:'image_base64',content_type:'image/png',data:image}};
const journal=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url),'utf8'));

// A synthetic Facebook grant, sealed with the same context as the hosted callback.
async function installPage(env) {
  const {db,cipher,config}=await resolveMetaOAuthRuntime(env,origin);
  const connectionId=crypto.randomUUID(),userId='87654321',expiresAtMs=start+24*60*minute;
  const seal=async (purpose,subject)=>JSON.stringify(await cipher.seal({
    siteId,ownerId:owner,provider:'meta',configFingerprint:config.configFingerprint,
    contextFingerprint:config.contextFingerprint,connectionId:connectionId+':'+purpose
  },{revision:1,epoch:1,subject,scopes:config.scopes,expiresAtMs},'fixture-meta-'+purpose+'-token'));
  db.sql.prepare(`INSERT INTO planner_meta_credentials
    (site_id,owner_id,config_fingerprint,connection_id,revision,user_id,page_id,page_name,instagram_account_id,
     instagram_username,expires_at_ms,user_envelope,page_envelope,updated_at_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(siteId,owner,config.configFingerprint,connectionId,1,userId,pageId,'Atelier Nord',null,
      null,expiresAtMs,await seal('user',userId),await seal('page',pageId),start);
}

async function setup(t,{mixed=false,ready=true,loseReply=false,bundled=false}={}) {
  const DB=new D1TestAdapter(),BUCKET=new R2TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of journal.entries.slice(8)) DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  let time=start,onRead;
  const clock=()=>time;
  const env={DB,BUCKET,TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:origin,
    TAKT_AUTOMATION_TOKEN_SHA256:fingerprint,
    TAKT_AUTOMATION_OWNER_ID:owner,TAKT_AUTOMATION_SITE_ORIGIN:origin,TAKT_AUTOMATION_PUBLISH_ENABLED:'true',
    TAKT_SOCIAL_AUTOMATION_ENABLED:'true',TAKT_SOCIAL_SCHEDULING_ENABLED:'true',TAKT_SOCIAL_KEYRING_JSON:keyring,
    TAKT_PINTEREST_CLIENT_ID:'91827364',TAKT_PINTEREST_CLIENT_SECRET:'fixture-pin-secret',
    TAKT_PINTEREST_PUBLISHING_ENABLED:'true',TAKT_PINTEREST_AUTOMATION_ENABLED:'true'};
  const li=mixed&&await createProviderFixture({clock});
  if(mixed){
    li.options.userinfo.name='Nora Beispiel';
    Object.assign(env,{
      TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_TOKEN_KEYRING_JSON:keyring,
      TAKT_LINKEDIN_CLIENT_SECRET:li.clientSecret,TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,
        clientId:li.clientId,redirectUri:origin+'/api/providers/linkedin/oauth/callback',accountType:'personal',appConfigVersion:'v1',
        expectedIssuer:li.issuer,reviewedSiteIdentity:true,reviewedNonceContract:true,approvedPersonalAccount:true}),
      TAKT_META_ENABLED:'true',TAKT_META_PUBLISHING_ENABLED:'true',TAKT_META_SCHEDULING_ENABLED:'true',
      TAKT_META_KEYRING_JSON:keyring,TAKT_META_APP_SECRET:'fixture_meta_app_secret',
      TAKT_META_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,appId:'213456',loginConfigId:'765432',
        appConfigVersion:'1',apiVersion:'v26.0',redirectUri:origin+'/api/providers/meta/oauth/callback',pageId,instagramAccountId:null})
    });
    await installPage(env);
  }

  const board={id:boardId,name:boardName,privacy:'PUBLIC',owner:{username:'studio'}};
  const apiReads=[],cronReads=[],writes=[],errors=[];
  const lost=Error('Simulated lost provider acknowledgement');
  t.after(()=>assert.deepEqual(errors,[]));
  // The automation Worker is never given a write transport, even in publish mode.
  function transport(automation){
    return async request=>{
      try {
        const url=new URL(request.url);
        const reply=(value,status=200)=>fixtureResponse(request.url,value,{status});
        assert.equal(request.headers.get('Cookie'),null);
        assert.equal(request.headers.get('oai-authenticated-user-id'),null);
        if(automation){
          assert.equal(request.method,'GET');
          assert.equal(url.origin,'https://api.pinterest.com');
          assert.ok(url.pathname==='/v5/boards'||url.pathname==='/v5/boards/'+boardId);
          apiReads.push(url.pathname);
          if(onRead){
            const action=onRead;
            onRead=null;
            await action();
          }
        }
        if(url.hostname==='api.pinterest.com'&&url.pathname!=='/v5/oauth/token')
          assert.equal(request.headers.get('Authorization'),'Bearer '+pinToken);
        switch(request.method+' '+url.hostname+url.pathname){
          case 'POST api.pinterest.com/v5/oauth/token':return reply({access_token:pinToken,refresh_token:'fixture-pin-refresh',
            token_type:'bearer',expires_in:2592000,refresh_token_expires_in:5184000,scope});
          case 'GET api.pinterest.com/v5/user_account':return reply({id:'123456789',username:'studio'});
          case 'GET api.pinterest.com/v5/boards':
            assert.equal(url.searchParams.get('privacy'),'PUBLIC');
            assert.equal(url.searchParams.get('page_size'),'20');
            if(board.offline)return reply({error:'offline'},503);
            if(url.searchParams.has('bookmark')){
              assert.equal(url.searchParams.get('bookmark'),bookmark);
              return reply({items:[{...board,id:secondId,name:'Skizzen'}],bookmark:null});
            }
            return reply({items:[board,{...board,id:'333',privacy:'SECRET'},{...board,id:'444',owner:{username:'elsewhere'}}],bookmark});
          case 'GET api.pinterest.com/v5/boards/'+boardId:
            assert.equal(url.search,'');
            if(!automation)cronReads.push(url.pathname);
            return board.offline?reply({error:'offline'},503):reply(board);
          case 'POST api.pinterest.com/v5/pins':
            writes.push({provider:'pinterest',pin:await request.json()});
            if(loseReply)throw lost;
            return reply({id:remoteId,board_id:boardId},201);
          case 'POST graph.facebook.com/v26.0/'+pageId+'/feed':
            writes.push({provider:'facebook',text:(await request.formData()).get('message')});
            return reply({id:pageId+'_133785208712415'});
          case 'POST api.linkedin.com/v2/ugcPosts':
            writes.push({provider:'linkedin',text:(await request.json()).specificContent['com.linkedin.ugc.ShareContent'].shareCommentary.text});
            return fixtureResponse(request.url,{},{status:201,headers:{'X-RestLi-Id':'urn:li:share:7456123901234567890'}});
          default:
            if(mixed&&['www.linkedin.com','api.linkedin.com'].includes(url.hostname))return await li.transport(request);
            assert.fail('Unexpected provider request '+url.pathname);
        }
      }catch(error){if(error!==lost)errors.push(error.message);throw error;}
    };
  }
  const oauthTransport=transport(false),pinterestTransport=transport(true);
  let apiRequests=0;
  if(bundled)t.mock.method(Date,'now',clock);
  t.mock.method(globalThis,'fetch',request=>{
    if(!bundled){errors.push('Unexpected global fetch');throw Error('offline');}
    return apiRequests?pinterestTransport(request):oauthTransport(request);
  });
  const sites=bundled?(await import('../../dist/server/index.js?pin-test')).default:
    createSitesHandler({clock,oauthTransport,assets:{'/index.html':{body:'<head></head>',type:'text/html'}}});
  const automation=bundled?(await import('../../dist/automation/index.js?pin-test')).default:
    createAutomationHandler({clock,pinterestTransport});
  const scheduler=bundled?(await import('../../dist/scheduler/index.js?pin-test')).default:sites;
  const site=(path,{headers,body}={})=>sites.fetch(new Request(origin+path,{
    method:body?'POST':'GET',headers:{'oai-authenticated-user-id':owner,...headers,
      ...(body&&{Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'})},
    body:body?JSON.stringify(body):undefined}),env);
  async function link(provider='pinterest'){
    const prefix='/api/providers/'+provider+'/oauth/';
    const start=await site(prefix+'start',{body:provider==='linkedin'?{accountType:'personal'}:{}});
    assert.equal(start.status,200);
    const params=new URL((await start.json()).authorizationUrl).searchParams;
    if(provider==='linkedin')li.setNonce(params.get('nonce'));
    else assert.equal(params.get('scope'),scope);
    const Cookie=start.headers.get('Set-Cookie').split(';')[0];
    const callback=await site(prefix+'callback?state='+params.get('state')+'&code=fixture-code',{headers:{...landingHeaders,Cookie}});
    if(provider==='pinterest')assert.match(await callback.text(),/pinterest-return\.js" data-outcome="linked"/);
    else assert.equal(callback.headers.get('Location'),origin+'/?linkedin=linked#connections');
  }
  async function reconnect(){
    const status=await (await site('/api/providers/social/readiness')).json();
    const {id,revision}=status.providers.find(item=>item.provider==='pinterest').connection;
    const removal=await site('/api/providers/pinterest/oauth/disconnect',{body:{connectionId:id,revision}});
    assert.equal(removal.status,204);
    await link();
  }
  const tick=at=>{
    time=at;
    return scheduler.scheduled({scheduledTime:at},env);
  };
  if(ready) {
    await link();
    if(mixed)await link('linkedin');
    await tick(start);
  }

  async function api(path,{body,key,headers,override}={}){
    const json=body!==undefined&&!(body instanceof Uint8Array);
    const request=new Request(apiOrigin+path,{
      method:body===undefined?'GET':'POST',
      headers:{Authorization:'Bearer '+apiKey,'oai-authenticated-user-id':'bob',...headers,
        ...(json&&{'Content-Type':'application/json'}),...(key&&{'Idempotency-Key':key})},
      body:json?JSON.stringify(body):body
    });
    apiRequests++;
    const response=await automation.fetch(request,{...env,...override}).finally(()=>apiRequests--);
    const raw=await response.text();
    for(const secret of [apiKey,pinToken,'fixture-pin-refresh','fixture-pin-secret',image,'planner-media/'])
      assert.ok(!raw.includes(secret),'API disclosed a credential or private object');
    return {status:response.status,headers:response.headers,data:JSON.parse(raw)};
  }
  const upload=async(bytes=Buffer.from(image,'base64'),type='image/png',override)=>{
    const result=await api('/api/v1/media',{body:bytes,override,headers:{'Content-Type':type,
      'X-Planner-File-Name':'blume.png','X-Planner-Alt-Text':encodeURIComponent(alt)}});
    assert.equal(result.status,201);
    return result.data;
  };
  const media=await upload();
  const pin={id:'pinterest',mediaIds:[media.id],boardId};
  const publish={mode:'publish',title,text:description,channels:[pin]};
  const schedule={...publish,mode:'schedule',scheduledAt,timezone};
  const create=(body,key='atelier',override)=>api(posts,{body,key,override});
  const channels=async override=>{
    const result=await api('/api/v1/channels',{override});
    assert.equal(result.status,200);
    return Object.fromEntries(result.data.channels.map(item=>[item.provider,item.canPublish]));
  };
  const repository=new PlannerRepository(DB);
  const planner=()=>repository.load(owner);
  const history=async()=>(await (await site('/api/providers/social/publishing/history')).json()).receipts;
  const replace=async bytes=>BUCKET.put((await repository.getMedia(owner,media.id)).object_key,bytes);
  return {env,link,tick,api,site,upload,create,channels,planner,history,replace,board,apiReads,cronReads,writes,pin,publish,schedule,
    reconnectOnNextBoardRead(){onRead=reconnect;},setTime(at){time=at;}};
}

function expectError(result,status,code){
  assert.equal(result.status,status,JSON.stringify(result.data));
  assert.equal(result.data.error.code,code);
}

test('generated Sites, API and scheduler artifacts share the approved pin without sharing their routes',async t=>{
  const h=await setup(t,{bundled:true,mixed:true});
  assert.equal((await h.site(boards)).status,404);
  assert.equal((await h.api('/api/providers/pinterest/publishing/boards')).status,404);
  const disabled={TAKT_PINTEREST_AUTOMATION_ENABLED:undefined};
  assert.equal((await h.channels(disabled)).pinterest,false);
  expectError(await h.api(boards,{override:disabled}),409,'SOCIAL_TARGET_UNAVAILABLE');
  expectError(await h.create(h.publish,'bundle',disabled),409,'SOCIAL_TARGET_UNAVAILABLE');
  assert.deepEqual(h.apiReads,[]);
  assert.equal((await h.channels()).pinterest,true);
  const result=await h.api(boards);
  assert.deepEqual(result.data.boards,[{id:boardId,name:boardName}]);
  const body={...h.publish,channels:[{...h.pin,boardId:result.data.boards[0].id},{id:'linkedin'},{id:'facebook'}]};
  const submitted=await h.create(body,'bundle');
  assert.equal(submitted.status,202,JSON.stringify(submitted.data));
  assert.equal(submitted.data.state,'scheduled');
  assert.deepEqual(h.writes,[]);
  await h.tick(start+minute);
  await h.tick(start+2*minute);
  const status=await h.api(submitted.headers.get('Location'));
  assert.equal(status.data.state,'published');
  assert.deepEqual(status.data.publications.map(row=>row.provider),['pinterest','linkedin','facebook']);
  assert.equal(status.data.publications[0].boardName,boardName);
  assert.equal(status.data.publications[0].remoteId,remoteId);
  assert.deepEqual((await h.create(body,'bundle')).data,status.data);
  assert.deepEqual(h.apiReads,['/v5/boards','/v5/boards/'+boardId]);
  assert.deepEqual(h.cronReads,['/v5/boards/'+boardId]);
  assert.deepEqual(h.writes.map(row=>row.provider).sort(),['facebook','linkedin','pinterest']);
  assert.deepEqual(h.writes.find(row=>row.provider==='pinterest').pin,expectedPin);
});

test('planning a pin needs no live account and cannot silently accept publishing fields',async t=>{
  const h=await setup(t,{ready:false});
  h.env.TAKT_PINTEREST_AUTOMATION_ENABLED='false';
  const channel={id:'pinterest',mediaIds:h.pin.mediaIds};
  for(const body of [{...h.schedule,mode:'plan'},{...h.publish,mode:'draft'},
    {...h.publish,channels:[{id:'linkedin',boardId}]}]){
    expectError(await h.create(body),400,'INVALID_CHANNELS');
  }
  const plan={...h.schedule,mode:'plan',channels:[channel]};
  const result=await h.create(plan);
  assert.equal(result.status,201);
  assert.equal(result.data.state,'planned');
  assert.deepEqual(result.data.publications,[]);
  assert.deepEqual((await h.create(plan)).data,result.data);
  const [saved]=(await h.planner()).posts;
  assert.equal(saved.title,title);
  assert.equal(saved.scheduledAt,scheduledAt);
  assert.deepEqual(saved.variants[0].mediaIds,channel.mediaIds);
  await h.tick(due);
  assert.deepEqual(await h.history(),[]);
  assert.deepEqual(h.apiReads,[]);
  assert.deepEqual(h.writes,[]);
});

test('the Bearer API returns owned public boards page by page without creating a job',async t=>{
  const h=await setup(t);
  const first=await h.api(boards);
  assert.equal(first.status,200);
  assert.deepEqual(first.data,{targetLabel:'@studio',boards:[{id:boardId,name:boardName}],bookmark});
  const next=await h.api(boards+'?bookmark='+encodeURIComponent(first.data.bookmark));
  assert.equal(next.status,200);
  assert.deepEqual(next.data,{targetLabel:'@studio',boards:[{id:secondId,name:'Skizzen'}],bookmark:null});
  h.board.offline=true;
  expectError(await h.api(boards),503,'PIN_BOARDS_UNAVAILABLE');
  assert.deepEqual(h.apiReads,Array(3).fill('/v5/boards'));
  assert.equal((await h.planner()).posts.length,0);
  assert.deepEqual(await h.history(),[]);
  assert.deepEqual(h.writes,[]);
});

test('board discovery and automation require a live grant, a fresh scheduler, readable media and every opt-in',async t=>{
  const h=await setup(t,{ready:false});
  async function unavailable(override={}){
    assert.equal((await h.channels(override)).pinterest,false);
    expectError(await h.api(boards,{override}),409,'SOCIAL_TARGET_UNAVAILABLE');
    const result=await h.create(h.publish,'gated',override);
    if(override.TAKT_AUTOMATION_PUBLISH_ENABLED==='false')expectError(result,503,'AUTOMATION_PUBLISH_DISABLED');
    else expectError(result,409,'SOCIAL_TARGET_UNAVAILABLE');
  }
  await unavailable();
  await h.link();
  await unavailable();
  await h.tick(start);
  assert.equal((await h.channels()).pinterest,true);
  for(const override of [
    {TAKT_PINTEREST_AUTOMATION_ENABLED:undefined},{TAKT_PINTEREST_AUTOMATION_ENABLED:'false'},
    {TAKT_SOCIAL_AUTOMATION_ENABLED:'false'},{TAKT_AUTOMATION_PUBLISH_ENABLED:'false'},
    {TAKT_PINTEREST_PUBLISHING_ENABLED:'false'},{TAKT_SOCIAL_SCHEDULING_ENABLED:'false'},
    {BUCKET:undefined},{BUCKET:{get:true}},{TAKT_AUTOMATION_SITE_ORIGIN:'https://other.example'}
  ])await unavailable(override);
  expectError(await h.api(boards,{override:{TAKT_AUTOMATION_OWNER_ID:'bob'}}),409,'SOCIAL_TARGET_UNAVAILABLE');
  h.setTime(start+6*minute);
  await unavailable();
  assert.deepEqual(h.apiReads,[]);
  assert.equal((await h.planner()).posts.length,0);
  assert.deepEqual(await h.history(),[]);
  assert.deepEqual(h.writes,[]);
});

test('a same-name reconnection during a board lookup invalidates both lists and pending approvals',async t=>{
  const h=await setup(t);
  h.reconnectOnNextBoardRead();
  expectError(await h.api(boards),409,'SOCIAL_TARGET_UNAVAILABLE');
  h.reconnectOnNextBoardRead();
  expectError(await h.create(h.schedule),409,'SOCIAL_TARGET_UNAVAILABLE');
  assert.equal((await h.channels()).pinterest,true);
  assert.equal((await h.planner()).posts.length,0);
  assert.deepEqual(await h.history(),[]);
  assert.deepEqual(h.writes,[]);
});

test('invalid pin input, another owner’s image and damaged storage never reach Pinterest',async t=>{
  const h=await setup(t);
  const webp=await h.upload(Buffer.from('RIFF0000WEBP'),'image/webp');
  const foreign=await h.upload(undefined,undefined,{TAKT_AUTOMATION_OWNER_ID:'bob'});
  const send=fields=>h.create({...h.publish,channels:[{...h.pin,...fields}]});
  for(const boardId of [undefined,1234,'012','1/2','9'.repeat(33)])expectError(await send({boardId}),400,'PIN_BOARD_INVALID');
  for(const mediaIds of [[],[webp.id],[...h.pin.mediaIds,webp.id]])expectError(await send({mediaIds}),422,'INVALID_PIN_POST');
  expectError(await send({mediaIds:[foreign.id]}),400,'UNKNOWN_MEDIA');
  expectError(await send({text:'🌸'.repeat(801)}),422,'INVALID_PIN_POST');
  expectError(await h.create({...h.schedule,title:'x'.repeat(101)}),422,'INVALID_PIN_POST');
  await h.replace(Uint8Array.of(1,2,3));
  expectError(await h.create(h.schedule),409,'PIN_MEDIA_INVALID');
  assert.deepEqual(h.apiReads,[]);
  assert.equal((await h.planner()).posts.length,0);
  assert.deepEqual(h.writes,[]);
});

test('a private, shared, mismatched or unavailable board prevents every job in a mixed request',async t=>{
  const h=await setup(t,{mixed:true});
  const body={...h.schedule,channels:[{id:'linkedin'},h.pin,{id:'facebook'}]};
  const original={...h.board};
  for(const change of [{privacy:'SECRET'},{owner:{username:'another_studio'}},{id:secondId},{offline:true}]){
    Object.assign(h.board,original,change);
    expectError(await h.create(body),409,'PIN_BOARD_INVALID');
  }
  assert.deepEqual(h.apiReads,Array(4).fill('/v5/boards/'+boardId));
  assert.equal((await h.planner()).posts.length,0);
  assert.deepEqual(await h.history(),[]);
  await h.tick(due);
  assert.deepEqual(h.writes,[]);
});

test('a single scheduled request binds Pinterest, LinkedIn and Facebook and dispatches each real job once',async t=>{
  const h=await setup(t,{mixed:true});
  const available=await h.channels();
  for(const provider of ['pinterest','linkedin','facebook'])assert.equal(available[provider],true);
  assert.deepEqual(h.apiReads,[]);
  const body={...h.schedule,text:'Basistext',channels:[
    {id:'linkedin',text:'Fassung für LinkedIn'},{...h.pin,text:description},{id:'facebook',text:'Fassung für Facebook'}
  ]};
  const created=await h.create(body);
  assert.equal(created.status,202,JSON.stringify(created.data));
  const location=created.headers.get('Location');
  assert.equal(location,posts+'/'+created.data.id);
  assert.equal(created.headers.get('Retry-After'),'15');
  assert.equal(created.data.state,'scheduled');
  const rows=created.data.publications;
  assert.deepEqual(rows.map(row=>row.provider),['linkedin','pinterest','facebook']);
  assert.ok(rows.every(row=>row.scheduledAt===scheduledAt&&row.state==='scheduled'&&row.provider===row.channelId));
  const pin=rows[1];
  assert.match(pin.id,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(pin.boardName,boardName);
  assert.ok(!('boardName' in rows[0])&&!('boardName' in rows[2]));
  assert.deepEqual((await h.api(location)).data,created.data);
  assert.deepEqual((await h.create(body)).data,created.data);
  const changed=structuredClone(body);
  changed.channels[1].boardId=secondId;
  expectError(await h.create(changed),409,'IDEMPOTENCY_CONFLICT');
  assert.equal((await h.api(location,{override:{TAKT_AUTOMATION_OWNER_ID:'bob'}})).status,404);
  assert.equal((await h.planner()).posts.length,1);
  assert.deepEqual(h.apiReads,['/v5/boards/'+boardId]);
  await h.tick(due-1);
  assert.deepEqual(h.cronReads,[]);
  assert.deepEqual(h.writes,[]);
  await h.tick(due);
  await h.tick(due+minute);
  assert.deepEqual(h.cronReads,['/v5/boards/'+boardId]);
  assert.deepEqual(h.writes.sort((a,b)=>a.provider.localeCompare(b.provider)),[
    {provider:'facebook',text:'Fassung für Facebook'},{provider:'linkedin',text:'Fassung für LinkedIn'},
    {provider:'pinterest',pin:expectedPin}
  ]);
  h.env.TAKT_PINTEREST_AUTOMATION_ENABLED='false';
  const status=await h.api(location);
  assert.equal(status.status,200);
  assert.equal(status.data.state,'published');
  assert.equal(status.headers.get('Retry-After'),null);
  const published=status.data.publications[1];
  assert.equal(published.id,pin.id);
  assert.equal(published.remoteId,remoteId);
  assert.equal(published.boardName,boardName);
  const receipt=(await h.history()).find(row=>row.id===pin.id);
  assert.equal(receipt.state,'published');
  assert.equal(receipt.sourceMatches,true);
  assert.equal(receipt.boardName,boardName);
  assert.deepEqual((await h.create(body)).data,status.data);
  assert.deepEqual(h.apiReads,['/v5/boards/'+boardId]);
});

test('concurrent publish requests and scheduler ticks leave a single public pin',async t=>{
  const h=await setup(t);
  const [first,again]=await Promise.all([h.create(h.publish),h.create(h.publish)]);
  assert.equal(first.status,202,JSON.stringify(first.data));
  assert.deepEqual(again.data,first.data);
  assert.equal(first.data.state,'scheduled');
  assert.equal(first.data.publications[0].boardName,boardName);
  assert.equal((await h.planner()).posts.length,1);
  const duplicate=await h.create(h.publish,'different-key');
  assert.equal(duplicate.data.state,'blocked');
  assert.deepEqual(h.writes,[]);
  await Promise.all([h.tick(start+minute),h.tick(start+minute)]);
  await h.tick(start+2*minute);
  assert.deepEqual(h.writes,[{provider:'pinterest',pin:expectedPin}]);
  const published=await h.api(first.headers.get('Location'));
  assert.equal(published.data.state,'published');
  assert.equal(published.data.publications[0].remoteId,remoteId);
  assert.equal((await h.api(duplicate.headers.get('Location'))).data.state,'blocked');
  assert.deepEqual((await h.create(h.publish)).data,published.data);
});

test('concurrent keys for identical image bytes on one board cannot reserve two public writes',async t=>{
  const h=await setup(t);
  const copy=await h.upload();
  assert.notEqual(copy.id,h.pin.mediaIds[0]);
  const other={...h.publish,text:'Anderer Text',channels:[{...h.pin,mediaIds:[copy.id]}]};
  const results=await Promise.all([h.create(h.publish,'original'),h.create(other,'copy')]);
  assert.deepEqual(results.map(r=>r.data.state).sort(),['blocked','scheduled']);
  const approved=results.findIndex(r=>r.data.state==='scheduled');
  assert.deepEqual(h.writes,[]);
  await h.tick(start+minute);
  await h.tick(start+2*minute);
  assert.deepEqual(h.writes,[{provider:'pinterest',pin:{...expectedPin,description:approved===0?description:other.text}}]);
  assert.deepEqual((await h.history()).map(row=>row.state).sort(),['blocked','published']);
});

for(const change of ['renamed board','replaced image','lost acknowledgement']){
  test('scheduled Pinterest job never retries after '+change,async t=>{
    const lost=change==='lost acknowledgement';
    const h=await setup(t,{loseReply:lost});
    const result=await h.create(h.schedule);
    assert.equal(result.status,202,JSON.stringify(result.data));
    if(change==='renamed board')h.board.name='Neue Pinnwand';
    if(change==='replaced image')await h.replace(Buffer.from(replacement,'base64'));
    await h.tick(due);
    const final=await h.api(result.headers.get('Location'));
    assert.equal(final.data.state,lost?'unconfirmed':'blocked');
    assert.equal(final.data.publications[0].remoteId,undefined);
    assert.equal(final.data.publications[0].boardName,boardName);
    assert.deepEqual((await h.create(h.schedule)).data,final.data);
    await h.tick(due+minute);
    assert.deepEqual(h.apiReads,['/v5/boards/'+boardId]);
    assert.deepEqual(h.writes,lost?[{provider:'pinterest',pin:expectedPin}]:[]);
  });
}
