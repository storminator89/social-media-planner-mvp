import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
import {fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from '../worker/oauth-landing-support.mjs';

const origin='https://planner.example';
const oauth='/api/providers/pinterest/oauth/';
const publishing='/api/providers/pinterest/publishing/';
const history='/api/providers/social/publishing/history';
const confirm=id=>({id,confirm:true});
const scope='user_accounts:read,boards:read,boards:write,pins:read,pins:write';
const clientId='91827364',secret='fixture-pinterest-client-secret',code='fixture-pin-code';
const token='fixture-pinterest-access-token',refresh='fixture-pinterest-refresh-token';
const key=Buffer.alloc(32,27).toString('base64');
const basic='Basic '+btoa(clientId+':'+secret);
const now=Date.UTC(2026,11,12,10),minute=60000,due=now+10*minute;
const scheduledAt=new Date(due).toISOString(),timezone='Europe/Berlin';
const boardId='1234567890123456789',boardName='Ideen für Küche & Garten',bookmark='Y3Vyc29yLTE=';
const remoteId='9876543210987654321',remoteUrl='https://www.pinterest.com/pin/'+remoteId+'/';
const base64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
// Two valid same-size PNGs with different pixels. Metadata alone cannot distinguish them.
const otherBase64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const png=Buffer.from(base64,'base64'),otherPng=Buffer.from(otherBase64,'base64');
const image={id:'asset',name:'garten.png',type:'image/png',size:png.length,alt:'Gelbe Blüte'};
const title='Im Garten',description='Frühling im Garten 🌱\nSäen & ernten.';
const fields={title,alt:'Sonnenblume im Garten',boardId,link:'https://example.net/garten?src=pin&lang=de'};
const direct={...fields,description,mediaId:image.id};
const payload={title,description,alt_text:fields.alt,board_id:boardId,link:fields.link,
  media_source:{source_type:'image_base64',content_type:image.type,data:base64}};
const journal=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url),'utf8'));

// Capture every provider request, including those from both generated cron handlers.
async function harness(t,{loseReply=false,lifetime=2592000}={}){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of journal.entries.slice(8)){
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  }
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin,
    TAKT_PINTEREST_CLIENT_ID:clientId,TAKT_PINTEREST_CLIENT_SECRET:secret,
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:key}}),
    TAKT_PINTEREST_PUBLISHING_ENABLED:'true',TAKT_SOCIAL_SCHEDULING_ENABLED:'true'};
  const profile={id:'123',username:'studio'};
  const board={id:boardId,name:boardName,owner:{username:'studio'},privacy:'PUBLIC'};
  const writes=[],errors=[],lost=new Error('Lost provider reply '+token);
  t.after(()=>assert.deepEqual(errors,[]));
  let time=now,onBoardRead;
  const grant=()=>env.TAKT_PINTEREST_PUBLISHING_ENABLED==='true'?scope:'user_accounts:read';
  async function transport(request){
    const url=new URL(request.url);
    const reply=(data,status)=>fixtureResponse(request.url,data,{status});
    assert.equal(url.origin,'https://api.pinterest.com');
    assert.ok(['error','manual'].includes(request.redirect));
    assert.equal(request.headers.get('Cookie'),null);
    assert.equal(request.headers.get('oai-authenticated-user-id'),null);
    if(url.pathname!=='/v5/boards')assert.equal(url.search,'');
    if(url.pathname==='/v5/oauth/token'){
      assert.equal(request.method,'POST');
      assert.equal(request.headers.get('Authorization'),basic);
      const form=new URLSearchParams(await request.text());
      assert.equal(form.get('grant_type'),'authorization_code');
      assert.equal(form.get('code'),code);
      assert.equal(form.get('redirect_uri'),origin+oauth+'callback');
      return reply({access_token:token,refresh_token:refresh,expires_in:lifetime,token_type:'bearer',
        refresh_token_expires_in:5184000,scope:grant()});
    }
    assert.equal(request.headers.get('Authorization'),'Bearer '+token);
    switch(request.method+' '+url.pathname){
      case 'GET /v5/user_account':return reply(profile);
      case 'GET /v5/boards':{
        assert.equal(url.searchParams.get('privacy'),'PUBLIC');
        assert.equal(url.searchParams.get('page_size'),'20');
        if(url.searchParams.has('bookmark')){
          assert.equal(url.searchParams.get('bookmark'),bookmark);
          return reply({items:[],bookmark:null});
        }
        return reply({items:[board,{...board,id:'200',privacy:'SECRET'},
          {...board,id:'201',owner:{username:'someone_else'}},{...board,id:'202',is_ads_only:true}],bookmark});
      }
      case 'GET /v5/boards/'+boardId:{
        const result=reply(board);
        if(onBoardRead){
          const fn=onBoardRead;
          onBoardRead=null;
          await fn();
        }
        return result;
      }
      case 'POST /v5/pins':
        writes.push(await request.json());
        if(loseReply)throw lost;
        return reply({id:(BigInt(remoteId)+BigInt(writes.length-1)).toString(),board_id:boardId},201);
      default:assert.fail('Unexpected Pinterest request '+request.method+' '+url.pathname);
    }
  }
  t.mock.method(Date,'now',()=>time);
  const network=t.mock.method(globalThis,'fetch',async request=>{
    try{return await transport(request);}
    catch(error){if(error!==lost)errors.push(error.message);throw error;}
  });
  const {default:worker}=await import('../../dist/server/index.js?test='+encodeURIComponent(t.name));
  const {default:scheduler}=await import('../../dist/scheduler/index.js');
  const tick=(timestamp,runner=worker)=>{
    time=timestamp;
    return runner.scheduled({scheduledTime:time},env);
  };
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
    for(const sensitive of [secret,code,key,basic,token,refresh,base64,otherBase64,'alice/asset']){
      assert.ok(!serialized.includes(sensitive),'Credential or private media leak at '+route.split('?')[0]);
    }
    const data=response.headers.get('Content-Type')?.includes('application/json')?JSON.parse(raw):raw;
    return {status:response.status,headers:response.headers,data};
  }
  async function read(...args){
    const {status,data}=await call(...args);
    assert.equal(status,200,JSON.stringify(data).slice(0,200));
    return data;
  }
  async function link(){
    const start=await call(oauth+'start',{});
    assert.equal(start.status,200);
    const url=new URL(start.data.authorizationUrl);
    assert.equal(url.origin+url.pathname,'https://www.pinterest.com/oauth/');
    assert.equal(url.searchParams.get('scope'),grant());
    assert.equal(url.searchParams.get('redirect_uri'),origin+oauth+'callback');
    const cookie=start.headers.get('Set-Cookie').split(';')[0];
    const page=await read(oauth+'callback?state='+url.searchParams.get('state')+'&code='+code,undefined,
      {headers:{...landingHeaders,Cookie:cookie}});
    assert.ok(page.includes('<script src="/pinterest-return.js" data-outcome="linked">'),'Pinterest OAuth callback failed');
    const result=await read('/api/providers/social/readiness');
    return result.providers.find(item=>item.provider==='pinterest').connection;
  }
  async function disconnect(connection){
    const result=await call(oauth+'disconnect',{connectionId:connection.id,revision:connection.revision});
    assert.equal(result.status,204);
  }
  const repository=new PlannerRepository(DB,{hasBucket:true});
  async function addMedia(id,{owner='alice',bytes=png,mimeType=image.type}={}){
    const key=owner+'/'+id;
    await env.BUCKET.put(key,bytes);
    await repository.addMedia(owner,{id,key,filename:image.name,mimeType,size:bytes.length,altText:image.alt});
  }
  await addMedia(image.id);
  async function plan({revision=0,body=description,platform='pinterest',mediaIds=[image.id],when=due}={}){
    const postId='launch',channelId='channel-1',scheduledAt=new Date(when).toISOString();
    const saved=await repository.save('alice',{schemaVersion:3,revision,settings:{timezone},
      channels:[{id:channelId,platform,name:'Studio',postingSchedule:null}],
      posts:[{id:postId,title,body:'Basistext',stage:'planned',scheduleBinding:null,timezone,scheduledAt,
        variants:[{id:'variant-1',channelId,body,inheritsBody:false,format:'post',status:'planned',scheduledAt,timezone,mediaIds}]}]});
    return {channelId,postId,revision:saved.revision};
  }
  async function schedule(){
    await tick(now,scheduler);
    const source=await plan();
    const review=await read('preview',{source,...fields});
    assert.equal(review.canSchedule,true);
    const receipt=await read('schedule',confirm(review.id));
    assert.equal(receipt.state,'scheduled');
    assert.equal(receipt.scheduledAt,scheduledAt);
    assert.equal(receipt.timezone,timezone);
    assert.equal(writes.length,0);
    return {id:review.id,source};
  }
  return {env,network,writes,board,profile,tick,scheduler,call,read,link,disconnect,addMedia,plan,schedule,
    onNextBoardRead:fn=>onBoardRead=fn,
    status:id=>read('status?id='+id),setTime:value=>time=value};
}

test('Pinterest OAuth requires fresh publishing permission and only lists the owner’s public boards',async t=>{
  const h=await harness(t);
  assert.equal((await h.read('readiness')).ready,false);
  h.env.TAKT_PINTEREST_PUBLISHING_ENABLED='false';
  await h.link();
  h.env.TAKT_PINTEREST_PUBLISHING_ENABLED='true';
  assert.equal((await h.read('readiness')).ready,false);
  assert.equal((await h.call('boards')).data.error.code,'SOCIAL_DISABLED');
  assert.equal((await h.call('preview',direct)).data.error.code,'SOCIAL_DISABLED');
  await h.link();
  const calls=h.network.mock.callCount();
  assert.deepEqual(await h.read('readiness'),{ready:true,targetLabel:'@studio'});
  assert.deepEqual((await h.read(history)).readyProviders,['pinterest']);
  assert.equal(h.network.mock.callCount(),calls);
  assert.deepEqual(await h.read('boards'),{boards:[{id:boardId,name:boardName}],bookmark});
  assert.deepEqual(await h.read('boards?bookmark='+encodeURIComponent(bookmark)),{boards:[],bookmark:null});
  assert.equal((await h.call('boards?bookmark=one&bookmark=two')).status,400);
  assert.deepEqual(h.writes,[]);
});

test('expired Pinterest permissions allow explicit queue renewal only with storage and publishing enabled',async t=>{
  const h=await harness(t);
  const grant=await h.link();
  h.setTime(grant.expiresAtMs);
  const calls=h.network.mock.callCount();
  const expired=await h.read(history);
  assert.deepEqual(expired.readyProviders,[]);
  assert.deepEqual(expired.renewableProviders,[{provider:'pinterest',connectionId:grant.id,revision:grant.revision}]);
  const bucket=h.env.BUCKET;
  for(const storage of [undefined,{get:true}]) {
    h.env.BUCKET=storage;
    assert.equal((await h.read(history)).renewableProviders,undefined);
    const data=await h.read('/api/providers/social/readiness');
    assert.deepEqual(data.providers.find(p=>p.provider==='pinterest'),{provider:'pinterest',stage:'expired',
      connection:{...grant,canRefresh:true},publishingEnabled:false,mediaUnavailable:true});
  }
  h.env.BUCKET=bucket;
  h.env.TAKT_PINTEREST_PUBLISHING_ENABLED='false';
  assert.equal((await h.read(history)).renewableProviders,undefined);
  assert.equal(h.network.mock.callCount(),calls);
});

test('Pinterest cannot list boards, preview, approve, schedule or run a Pin without readable storage',async t=>{
  const h=await harness(t);
  const grant=await h.link();
  const bucket=h.env.BUCKET;
  const {id,source}=await h.schedule();
  const review=await h.read('preview',direct);
  const calls=h.network.mock.callCount();
  for(const storage of [undefined,{get:'disabled'}]) {
    h.env.BUCKET=storage;
    assert.deepEqual(await h.read('readiness'),{ready:false,targetLabel:null});
    for (const [action,body] of [['boards'],['source',{source}],['preview',direct]]) {
      assert.equal((await h.call(action,body)).data.error.code,'SOCIAL_DISABLED');
    }
    for (const action of ['publish','schedule']) assert.equal((await h.call(action,confirm(review.id))).status,409);
    await h.tick(due,h.scheduler);
    await h.tick(due);
    assert.equal((await h.status(id)).state,'scheduled');
    const journal=await h.read(history);
    assert.deepEqual(journal.readyProviders,[]);
    assert.equal(journal.receipts[0].id,id);
  }
  assert.equal(h.network.mock.callCount(),calls);
  assert.deepEqual(h.writes,[]);
  h.env.BUCKET=bucket;
  await h.tick(due+minute,h.scheduler);
  assert.deepEqual(h.writes,[payload]);
  delete h.env.BUCKET;
  await h.disconnect(grant);
  const sent=await h.status(id);
  assert.equal(sent.state,'published');
  assert.deepEqual((await h.read(history)).receipts,[{...sent,sourceMatches:true}]);
});

test('direct pin approval sends the exact image and metadata once and keeps its receipt after disconnect',async t=>{
  const h=await harness(t);
  const grant=await h.link();
  const review=await h.read('preview',direct);
  assert.equal(review.provider,'pinterest');
  assert.equal(review.state,'review');
  assert.equal(review.targetLabel,'@studio');
  assert.match(review.id,/^[A-Za-z0-9_-]{43}$/);
  assert.ok(review.expiresAtMs>now);
  assert.equal(review.canSchedule,false);
  assert.ok(!('scheduleIssue' in review));
  assert.deepEqual(review.pin,{...direct,boardName,type:image.type});
  assert.deepEqual(await h.status(review.id),review);
  assert.deepEqual((await h.read(history)).receipts,[]);
  assert.equal(h.writes.length,0);
  const result=await h.read('publish',confirm(review.id));
  assert.equal(result.state,'published');
  assert.equal(result.provider,'pinterest');
  assert.equal(result.id,review.id);
  assert.equal(result.remoteUrl,remoteUrl);
  assert.equal(result.boardName,boardName);
  assert.deepEqual(await h.read('publish',confirm(review.id)),result);
  assert.deepEqual(h.writes,[payload]);
  await h.disconnect(grant);
  assert.deepEqual(await h.status(review.id),result);
  assert.deepEqual((await h.read(history)).receipts,[{...result,sourceMatches:null}]);
});

test('confirmation binds the site, owner, account, review expiry and unmodified pin',async t=>{
  const h=await harness(t);
  const grant=await h.link();
  const source=await h.plan();
  const {id}=await h.read('preview',{source,...fields,link:null});
  const body=confirm(id);
  for(const [options,status] of [[{owner:null},401],[{headers:{Origin:'https://other.example'}},403],
    [{headers:{'X-Planner-Request':'0'}},403],[{headers:{'Content-Type':'text/plain'}},415]]){
    assert.equal((await h.call('publish',body,options)).status,status);
  }
  for(const invalid of [{id},{id,confirm:false},{...body,owner:'alice'},{...body,boardId:'99'},{...body,title:'Changed'}]){
    assert.equal((await h.call('publish',invalid)).status,400);
  }
  for(const options of [{owner:'bob'},{site:'https://other.example'}]){
    for(const [route,input] of [['boards'],['source',{source}],['status?id='+id],['publish',body],['schedule',body]]){
      assert.ok((await h.call(route,input,options)).status>=400,route);
    }
  }
  const site=h.env.TAKT_SITE_ID;
  h.env.TAKT_SITE_ID='other-site';
  assert.equal((await h.call('status?id='+id)).status,404);
  assert.ok((await h.call('publish',body)).status>=400);
  h.env.TAKT_SITE_ID=site;
  await h.disconnect(grant);
  await h.link();
  assert.ok((await h.call('publish',body)).status>=400);
  const fresh=await h.read('preview',direct);
  h.setTime(fresh.expiresAtMs);
  assert.equal((await h.call('publish',confirm(fresh.id))).data.error.code,'SOCIAL_REVIEW_EXPIRED');
  assert.deepEqual(h.writes,[]);
});

test('preview rejects foreign, missing or invalid media, non-public boards and invalid pin fields',async t=>{
  const h=await harness(t);
  await h.link();
  await h.addMedia('foreign',{owner:'bob'});
  await h.addMedia('broken',{bytes:Uint8Array.of(1,2,3)});
  await h.addMedia('movie',{mimeType:'video/mp4'});
  await h.addMedia('missing');
  await h.env.BUCKET.delete('alice/missing');
  const tooLarge=new Uint8Array(2*1024*1024+1);
  tooLarge.set(png);
  await h.addMedia('large',{bytes:tooLarge});
  const calls=h.network.mock.callCount();
  for(const mediaId of ['foreign','broken','movie','missing','absent','large']){
    const result=await h.call('preview',{...direct,mediaId});
    assert.equal(result.status,409,mediaId);
    assert.equal(result.data.error.code,'PIN_MEDIA_INVALID');
  }
  for(const change of [{boardId:'abc'},{title:'x'.repeat(101)},{description:'x'.repeat(801)},
      {alt:'x'.repeat(501)},{link:'http://example.org/'},{link:'https://user:password@example.org/'}]){
    const result=await h.call('preview',{...direct,...change});
    assert.equal(result.status,400,JSON.stringify(change));
  }
  assert.equal(h.network.mock.callCount(),calls,'local validation failures must not reach Pinterest');
  h.board.privacy='SECRET';
  assert.equal((await h.call('preview',direct)).data.error.code,'PIN_BOARD_INVALID');
  h.board.privacy='PUBLIC';
  h.board.owner.username='other';
  assert.equal((await h.call('preview',direct)).data.error.code,'PIN_BOARD_INVALID');
  assert.deepEqual((await h.read(history)).receipts,[]);
  assert.deepEqual(h.writes,[]);
});

test('source requires one image on a current Pinterest variant and disallows client overrides',async t=>{
  const h=await harness(t);
  await h.link();
  await h.addMedia('second');
  let revision=0;
  for(const change of [{platform:'threads'},{mediaIds:[]},{mediaIds:[image.id,'second']}]){
    const source=await h.plan({revision,...change});
    revision=source.revision;
    assert.equal((await h.call('source',{source})).data.error.code,'SOCIAL_SOURCE_CHANGED');
    assert.equal((await h.call('preview',{source,...fields})).data.error.code,'SOCIAL_SOURCE_CHANGED');
  }
  const source=await h.plan({revision});
  assert.deepEqual(await h.read('source',{source}),{title,description,image,scheduledAt,timezone});
  assert.equal((await h.call('preview',{...direct,source})).status,400);
  const review=await h.read('preview',{source,...fields});
  assert.deepEqual(review.pin,{...direct,boardName,type:image.type});
  assert.equal(review.canSchedule,false,'no scheduler heartbeat yet');
  assert.equal(review.scheduleIssue,'offline');
  assert.equal((await h.call('schedule',confirm(review.id))).data.error.code,'SOCIAL_SCHEDULE_UNAVAILABLE');
  await h.plan({revision:source.revision,body:'Neuere Fassung'});
  await h.tick(now);
  assert.equal((await h.status(review.id)).scheduleIssue,'unavailable');
  assert.equal((await h.call('source',{source})).data.error.code,'SOCIAL_SOURCE_CHANGED');
  assert.equal((await h.call('preview',{source,...fields})).data.error.code,'SOCIAL_SOURCE_CHANGED');
  assert.equal((await h.call('publish',confirm(review.id))).data.error.code,'SOCIAL_SOURCE_CHANGED');
  assert.deepEqual(h.writes,[]);
});

test('an account switch during board verification invalidates approval until the new owner reviews the pin',async t=>{
  const h=await harness(t);
  const grant=await h.link();
  const review=await h.read('preview',direct);
  h.onNextBoardRead(async()=>{
    await h.disconnect(grant);
    h.profile.id='999';
    h.profile.username=h.board.owner.username='other_studio';
    const replacement=await h.link();
    assert.notEqual(replacement.id,grant.id);
  });
  assert.equal((await h.call('publish',confirm(review.id))).status,409);
  assert.equal((await h.read('readiness')).targetLabel,'@other_studio');
  assert.equal((await h.call('status?id='+review.id)).status,409);
  assert.deepEqual(h.writes,[]);
  const fresh=await h.read('preview',direct);
  assert.equal(fresh.targetLabel,'@other_studio');
  const sent=await h.read('publish',confirm(fresh.id));
  assert.equal(sent.state,'published');
  assert.equal(sent.targetLabel,'@other_studio');
  assert.deepEqual(h.writes,[payload]);
});

test('changed board requires a new selection for both immediate and scheduled sends',async t=>{
  const h=await harness(t);
  await h.link();
  await h.tick(now);
  const source=await h.plan();
  const {id}=await h.read('preview',{source,...fields});
  h.board.name='Andere Pinnwand';
  for (const action of ['publish','schedule']) {
    const result=await h.call(action,confirm(id));
    assert.equal(result.status,409);
    assert.equal(result.data.error.code,'PIN_BOARD_INVALID');
  }
  assert.deepEqual(h.writes,[]);
  assert.deepEqual((await h.read(history)).receipts,[]);
});

test('scheduling rechecks the lead time after the remote board lookup',async t=>{
  const h=await harness(t);
  await h.link();
  await h.tick(now);
  const source=await h.plan({when:now+minute+1000});
  const review=await h.read('preview',{source,...fields});
  assert.equal(review.canSchedule,true);
  h.onNextBoardRead(async()=>h.setTime(now+1500));
  const result=await h.call('schedule',confirm(review.id));
  assert.equal(result.status,409);
  assert.equal(result.data.error.code,'SOCIAL_SCHEDULE_UNAVAILABLE');
  assert.equal((await h.status(review.id)).scheduleIssue,'too_soon');
  await h.tick(due);
  assert.deepEqual(h.writes,[]);
});

test('same-size image substitution after review prevents reopening, scheduling and publishing the original pin',async t=>{
  const h=await harness(t);
  await h.link();
  await h.tick(now);
  const source=await h.plan();
  const {id}=await h.read('preview',{source,...fields});
  assert.equal(png.byteLength,otherPng.byteLength);
  await h.env.BUCKET.put('alice/asset',otherPng);
  for(const [route,input] of [['status?id='+id],['schedule',confirm(id)],['publish',confirm(id)]]){
    const result=await h.call(route,input);
    assert.equal(result.status,409);
    assert.equal(result.data.error.code,'SOCIAL_SOURCE_CHANGED');
  }
  await h.tick(due);
  assert.deepEqual((await h.read(history)).receipts,[]);
  assert.deepEqual(h.writes,[]);
});

test('duplicate detection compares image bytes within a board and allows distinct images sharing one description',async t=>{
  const h=await harness(t);
  await h.link();
  await h.addMedia('copy');
  await h.addMedia('second',{bytes:otherPng});
  const first=await h.read('preview',direct);
  const copy=await h.read('preview',{...direct,title:'Anderer Titel',mediaId:'copy'});
  const second=await h.read('preview',{...direct,mediaId:'second'});
  const a=await h.read('publish',confirm(first.id));
  const duplicate=await h.call('publish',confirm(copy.id));
  assert.equal(duplicate.status,409);
  assert.equal(duplicate.data.error.code,'SOCIAL_DUPLICATE');
  const b=await h.read('publish',confirm(second.id));
  assert.equal(a.state,'published');
  assert.equal(b.state,'published');
  assert.notEqual(a.remoteUrl,b.remoteUrl);
  assert.deepEqual(h.writes,[payload,{...payload,media_source:{...payload.media_source,data:otherBase64}}]);
  assert.equal((await h.read(history)).receipts.length,2);
});

for(const loseReply of [false,true]){
  test('concurrent approvals cannot duplicate a pin after '+(loseReply?'a lost reply':'success'),async t=>{
    const h=await harness(t,{loseReply});
    await h.link();
    const [a,b]=await Promise.all([h.read('preview',direct),h.read('preview',direct)]);
    const results=await Promise.all([a,b].map(({id})=>h.call('publish',confirm(id))));
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    const receipt=results.find(r=>r.status===200).data;
    assert.equal(receipt.state,loseReply?'unconfirmed':'published');
    assert.equal(receipt.remoteUrl,loseReply?null:remoteUrl);
    assert.deepEqual(await h.status(receipt.id),receipt);
    assert.deepEqual(await h.read('publish',confirm(receipt.id)),receipt);
    assert.equal((await h.read(history)).receipts.length,1);
    assert.deepEqual(h.writes,[payload]);
  });
}

test('both generated schedulers share one claim and publish the approved Pinterest variant only when due',async t=>{
  const h=await harness(t);
  await h.link();
  const {id,source}=await h.schedule();
  assert.deepEqual((await h.read(history,undefined,{owner:'bob'})).receipts,[]);
  await h.tick(due-1);
  assert.equal((await h.status(id)).state,'scheduled');
  assert.equal(h.writes.length,0);
  await Promise.all([h.tick(due),h.tick(due,h.scheduler)]);
  await h.tick(due+minute,h.scheduler);
  assert.deepEqual(h.writes,[payload]);
  const receipt=await h.status(id);
  assert.equal(receipt.state,'published');
  assert.equal(receipt.remoteUrl,remoteUrl);
  assert.equal(receipt.postId,source.postId);
  assert.equal(receipt.channelId,source.channelId);
  assert.equal(receipt.boardName,boardName);
  assert.deepEqual((await h.read(history)).receipts,[{...receipt,sourceMatches:true}]);
  await h.plan({revision:source.revision,body:'Neuer Text'});
  assert.equal((await h.read(history)).receipts[0].sourceMatches,false);
});

test('a saved image without text needs storage and a recent Pinterest heartbeat for timed publishing',async t=>{
  const h=await harness(t);
  await h.link();
  const bucket=h.env.BUCKET;
  delete h.env.BUCKET;
  assert.equal((await h.read('readiness')).ready,false);
  assert.deepEqual((await h.read(history)).readyProviders,[]);
  await h.tick(now,h.scheduler);
  h.env.BUCKET=bucket;
  const source=await h.plan({body:''});
  const review=await h.read('preview',{source,boardId,link:null,title:'',alt:''});
  assert.equal(review.canSchedule,false);
  assert.equal(review.scheduleIssue,'offline');
  assert.equal(review.timezone,timezone);
  assert.equal(review.scheduledAt,scheduledAt);
  await h.tick(now);
  const active=await h.status(review.id);
  assert.equal(active.canSchedule,true);
  assert.ok(!('scheduleIssue' in active));
  h.env.TAKT_SOCIAL_SCHEDULING_ENABLED='false';
  assert.equal((await h.status(review.id)).scheduleIssue,'disabled');
  assert.equal((await h.call('schedule',confirm(review.id))).data.error.code,'SOCIAL_SCHEDULE_UNAVAILABLE');
  h.env.TAKT_SOCIAL_SCHEDULING_ENABLED='true';
  assert.equal((await h.read('schedule',confirm(review.id))).state,'scheduled');
  await h.tick(due,h.scheduler);
  assert.deepEqual(h.writes,[{board_id:boardId,media_source:payload.media_source}]);
  assert.equal((await h.status(review.id)).state,'published');
});

test('a Pinterest grant expiring before the due time cannot authorize scheduling',async t=>{
  const h=await harness(t,{lifetime:300});
  await h.link();
  await h.tick(now);
  const review=await h.read('preview',{source:await h.plan(),...fields});
  assert.equal(review.canSchedule,false);
  assert.equal(review.scheduleIssue,'access_expires');
  assert.equal((await h.call('schedule',confirm(review.id))).data.error.code,'SOCIAL_SCHEDULE_UNAVAILABLE');
  await h.tick(due);
  assert.equal((await h.read('readiness')).ready,false);
  assert.deepEqual(h.writes,[]);
});

for(const action of ['cancel','edit','reschedule','remove image','replace image','reconnect','private board','manual publication','timeout']){
  test('scheduled Pinterest approval stops after '+action,async t=>{
    const h=await harness(t);
    const grant=await h.link();
    const {id,source}=await h.schedule();
    let when=due,expected='blocked';
    const {revision}=source;
    switch(action){
      case 'cancel':
        assert.equal((await h.call('cancel',confirm(id),{owner:'bob'})).status,404);
        assert.equal((await h.read('cancel',confirm(id))).state,'cancelled');
        expected='cancelled';
        break;
      case 'edit':await h.plan({revision,body:'Neue Fassung'});break;
      case 'reschedule':await h.plan({revision,when:due+minute});break;
      case 'remove image':await h.env.BUCKET.delete('alice/asset');break;
      case 'replace image':await h.env.BUCKET.put('alice/asset',otherPng);break;
      case 'reconnect':await h.disconnect(grant);await h.link();break;
      case 'private board':h.board.privacy='SECRET';break;
      case 'manual publication':{
        const result=await h.call('/api/planner/publications/manual',{
          postId:source.postId,channelId:source.channelId,expectedPlannerRevision:revision,url:null});
        assert.equal(result.status,201);
        break;
      }
      case 'timeout':when+=120*minute;expected='expired';break;
    }
    await h.tick(when);
    assert.equal((await h.status(id)).state,expected);
    await h.tick(when+minute,h.scheduler);
    assert.deepEqual(h.writes,[]);
  });
}

test('interruption after Pinterest accepts the pin leaves an unconfirmed claim across cron ticks and retries',async t=>{
  const h=await harness(t);
  await h.link();
  const {id}=await h.schedule();
  const {sql}=h.env.DB;
  sql.exec(`CREATE TRIGGER lose_pin_receipt BEFORE UPDATE ON pinterest_publications
    WHEN OLD.state='sending' AND NEW.state='published'
    BEGIN SELECT RAISE(ABORT,'Simulated storage interruption'); END`);
  await assert.rejects(h.tick(due,h.scheduler),/SOCIAL_SCHEDULE_INCOMPLETE/);
  sql.exec('DROP TRIGGER lose_pin_receipt');
  assert.deepEqual(h.writes,[payload]);
  const receipt=await h.status(id);
  assert.equal(receipt.state,'unconfirmed');
  assert.equal(receipt.remoteUrl,null);
  await h.tick(due+minute);
  await h.tick(due+2*minute,h.scheduler);
  assert.deepEqual(await h.read('publish',confirm(id)),receipt);
  const retry=await h.read('preview',{...direct,title:'Noch einmal'});
  assert.equal((await h.call('publish',confirm(retry.id))).status,409);
  assert.equal((await h.read(history)).receipts[0].state,'unconfirmed');
  assert.deepEqual(h.writes,[payload]);
});
