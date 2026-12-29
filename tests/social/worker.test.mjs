import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hash,randomBytes} from 'node:crypto';
import {validateLinkedInAuthorization} from '../../public/linkedin-connection.js';
import {readLinkedInPages,previewLinkedInPageSlot,approveSocialSlot} from '../../public/queue-batch-social.js';
import {normalizeAIInput} from '../../modules/ai/contracts.mjs';
import test from 'node:test';
import {createAutomationHandler} from '../../modules/automation/http.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter,png} from '../data/support.mjs';
import {createProviderFixture,fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from '../worker/oauth-landing-support.mjs';

const origin='https://planner.example';
const root='/api/providers/';
const route=provider=>root+provider+'/publishing/';
const threads=route('threads');
const linkedin=route('linkedin');
const history=route('social')+'history';
const confirm=id=>({id,confirm:true});
const keyring=JSON.stringify({activeKeyId:'main',keys:{main:Buffer.alloc(32,27).toString('base64')}});
const graph='https://graph.threads.com';
const account='17841405793187219';
const shortToken='fixture-threads-short-token';
const token='fixture-threads-long-token';
const secret='fixture-threads-app-secret';
const code='fixture-code';
const scopes=['threads_basic','threads_content_publish'];
const now=Date.UTC(2026,11,12,10);
const minute=60000;
const due=now+10*minute;
const timezone='Europe/Berlin';
const text='Kanaltext mit ä, + und &.\nhttps://example.net/?a=1&b=2';
const journal=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url),'utf8'));

// The compiled handler captures Date.now at module evaluation. Give each test its own clock
// and replace global fetch before importing either artifact. No provider traffic leaves this test.
async function harness(t,{includeLinkedIn=false,loseReply=false,lifetime=5183944}={}){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of journal.entries.slice(8)){
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  }
  let time=now;
  const clock=()=>time;
  const env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin,TAKT_THREADS_CLIENT_ID:'91827364',
    TAKT_THREADS_CLIENT_SECRET:secret,TAKT_SOCIAL_KEYRING_JSON:keyring,TAKT_THREADS_PUBLISHING_ENABLED:'true',
    TAKT_SOCIAL_SCHEDULING_ENABLED:'true'};
  const secrets=[code,secret,shortToken,token];
  const li=includeLinkedIn?await createProviderFixture({clock}):null;
  if(li){
    li.options.userinfo.name='Nora Beispiel';
    const configuration={siteId:env.TAKT_SITE_ID,siteOrigin:origin,clientId:li.clientId,
      redirectUri:origin+root+'linkedin/oauth/callback',accountType:'personal',appConfigVersion:'v1',
      expectedIssuer:li.issuer,reviewedSiteIdentity:true,reviewedNonceContract:true,approvedPersonalAccount:true};
    Object.assign(env,{TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',
      TAKT_LINKEDIN_CONFIGURATION:JSON.stringify(configuration),TAKT_LINKEDIN_CLIENT_SECRET:li.clientSecret,
      TAKT_TOKEN_KEYRING_JSON:keyring});
    secrets.push(li.clientSecret,li.accessToken);
  }
  const writes=[],errors=[],images=[];
  t.after(()=>assert.deepEqual(errors,[]));
  async function transport(request){
    const url=new URL(request.url);
    const path=request.method+' '+url.origin+url.pathname;
    const reply=payload=>fixtureResponse(request.url,payload);
    assert.ok(['error','manual'].includes(request.redirect));
    assert.equal(request.headers.get('Cookie'),null);
    assert.equal(request.headers.get('oai-authenticated-user-id'),null);
    switch(path){
      case 'POST '+graph+'/oauth/access_token':{
        const form=await request.formData();
        assert.equal(form.get('client_secret'),secret);
        assert.equal(form.get('code'),code);
        assert.equal(form.get('redirect_uri'),origin+root+'threads/oauth/callback');
        return reply({access_token:shortToken,token_type:'bearer',user_id:account});
      }
      case 'GET '+graph+'/access_token':
        assert.equal(url.searchParams.get('access_token'),shortToken);
        return reply({access_token:token,token_type:'bearer',expires_in:lifetime});
      case 'GET '+graph+'/v1.0/me':
        assert.equal(request.headers.get('Authorization'),'Bearer '+token);
        return reply({id:account,username:'studio.nord'});
      case 'GET '+graph+'/v1.0/debug_token':
        assert.equal(url.searchParams.get('input_token'),token);
        return reply({data:{type:'USER',is_valid:true,user_id:account,scopes,expires_at:Math.floor(clock()/1000)+lifetime}});
      case 'POST '+graph+'/v1.0/'+account+'/threads':{
        assert.equal(request.headers.get('Authorization'),'Bearer '+token);
        assert.equal(url.search,'');
        const form=await request.formData();
        assert.equal(form.get('media_type'),'TEXT');
        assert.equal(form.get('auto_publish_text'),'true');
        writes.push({provider:'threads',text:form.get('text')});
        if(loseReply)throw Error('Simulated lost reply '+token);
        return reply({id:'17999999999999999'});
      }
      case 'GET https://api.linkedin.com/rest/organizationAcls':
        assert.equal(request.headers.get('LinkedIn-Version'),'202609');
        return reply({elements:[{role:li.role??'ADMINISTRATOR',state:'APPROVED',organization:'urn:li:organization:123',
          roleAssignee:'urn:li:person:OtherAppSubject'}]});
      case 'GET https://api.linkedin.com/rest/organizations/123':
        return reply({localizedName:'ForgeIdeas',id:123});
      case 'POST https://api.linkedin.com/rest/images':
        assert.equal((await request.json()).initializeUploadRequest.owner,'urn:li:organization:123');
        return reply({value:{image:'urn:li:image:abc',uploadUrl:li.pageUrl??'https://www.linkedin.com/dms-uploads/abc/feedshare-uploadedImage/0'}});
      case 'POST https://api.linkedin.com/rest/videos':
        return reply(url.search.includes('initializeUpload')?{value:{video:'urn:li:video:abc',uploadInstructions:[
          {firstByte:0,lastByte:19,uploadUrl:'https://www.linkedin.com/dms-uploads/abc/clip'}]}}:{});
      case 'PUT https://www.linkedin.com/dms-uploads/abc/clip':
        return fixtureResponse(request.url,{}, {status:201,headers:{etag:'part1'}});
      case 'GET https://api.linkedin.com/rest/videos/urn%3Ali%3Avideo%3Aabc':
        return reply({owner:'urn:li:organization:123',id:'urn:li:video:abc',status:'AVAILABLE'});
      case 'POST https://api.linkedin.com/rest/posts':
        writes.push(await request.json());
        return fixtureResponse(request.url,{}, {status:201,headers:{'X-RestLi-Id':'urn:li:share:7456123901234567890'}});
      case 'POST https://api.linkedin.com/v2/assets':{
        assert.equal(url.search,'?action=registerUpload');
        const {registerUploadRequest}=await request.json();
        assert.equal(registerUploadRequest.owner,'urn:li:person:'+li.subject);
        assert.deepEqual(registerUploadRequest.supportedUploadMechanism,['SYNCHRONOUS_UPLOAD']);
        images.push('register');
        if(li.registrationFailure)return fixtureResponse(request.url,{message:'hidden'},{status:403});
        return reply({value:{asset:'urn:li:digitalmediaAsset:abc',uploadMechanism:{
          'com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest':{
            uploadUrl:li.uploadUrl??'https://api.linkedin.com/mediaUpload/abc/feedshare-uploadedImage/0?ticket=1'}}}});
      }
      case 'PUT https://www.linkedin.com/dms-uploads/sp/v2/abc/uploaded-image/part_1-A/0':
        assert.equal(url.search,'?ticket=test&sync=0');
        assert.equal(request.redirect,'manual');
        // fall through to the shared binary and authentication checks
      case 'PUT https://www.linkedin.com/dms-uploads/abc/feedshare-uploadedImage/0':
      case 'PUT https://api.linkedin.com/mediaUpload/abc/feedshare-uploadedImage/0':{
        assert.equal(request.headers.get('Authorization'),'Bearer '+li.accessToken);
        assert.equal(request.headers.get('Content-Type'),'image/png');
        assert.deepEqual(new Uint8Array(await request.arrayBuffer()),png);
        images.push('upload');
        return fixtureResponse(request.url,{}, {status:li.uploadStatus??201});
      }
      case 'POST https://api.linkedin.com/v2/ugcPosts':{
        assert.equal(request.headers.get('Authorization'),'Bearer '+li.accessToken);
        const post=await request.json();
        assert.equal(post.author,'urn:li:person:'+li.subject);
        assert.equal(post.visibility['com.linkedin.ugc.MemberNetworkVisibility'],'PUBLIC');
        if(images.length){
          const content=post.specificContent['com.linkedin.ugc.ShareContent'];
          assert.equal(content.shareMediaCategory,'IMAGE');
          assert.equal(content.media[0].media,'urn:li:digitalmediaAsset:abc');
          images.push('post');
          if(li.duplicate)return fixtureResponse(request.url,{message:'Content is a duplicate of '+token},{status:422});
        }
        writes.push({provider:'linkedin',text:post.specificContent['com.linkedin.ugc.ShareContent'].shareCommentary.text});
        return fixtureResponse(request.url,{}, {status:201,headers:{'X-RestLi-Id':'urn:li:share:7456123901234567890'}});
      }
      default:
        if(li?.comments&&url.origin==='https://api.linkedin.com'&&url.pathname.startsWith('/rest/socialActions/')){
          assert.equal(request.headers.get('LinkedIn-Version'),'202609');
          assert.equal(request.headers.get('X-Restli-Protocol-Version'),'2.0.0');
          assert.equal(request.headers.get('Authorization'),'Bearer '+li.accessToken);
          return li.comments(request,url);
        }
        if(li&&['www.linkedin.com','api.linkedin.com'].includes(url.host))return li.transport(request);
        assert.fail('Unexpected provider request '+path);
    }
  }
  t.mock.method(Date,'now',clock);
  const network=t.mock.method(globalThis,'fetch',async request=>{
    try{return await transport(request);}
    catch(error){
      if(!loseReply||error.message!=='Simulated lost reply '+token)errors.push(error.message);
      throw error;
    }
  });
  const {default:worker}=await import('../../dist/server/index.js?test='+encodeURIComponent(t.name));
  const {default:scheduler}=await import('../../dist/scheduler/index.js');
  const tick=(timestamp,runner=worker)=>{
    time=timestamp;
    return runner.scheduled({scheduledTime:time},env);
  };
  function redact(raw,headers,path){
    const serialized=raw+JSON.stringify([...headers]);
    for(const value of secrets)assert.ok(!serialized.includes(value),'Credential leak at '+path.split('?')[0]);
  }
  async function call(path,body,{owner='alice',headers={},site=origin}={}){
    const response=await worker.fetch(new Request(site+path,{
      method:body===undefined?'GET':'POST',
      headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),
        ...(body===undefined?{}:{Origin:site,'Content-Type':'application/json','X-Planner-Request':'1'}),...headers},
      body:body===undefined?undefined:JSON.stringify(body)
    }),env);
    const raw=await response.text();
    redact(raw,response.headers,path);
    return {status:response.status,headers:response.headers,data:raw?JSON.parse(raw):null};
  }
  async function read(...args){
    const {status,data}=await call(...args);
    assert.equal(status,200,JSON.stringify(data));
    return data;
  }
  async function link(provider='threads'){
    const auth=root+provider+'/oauth/';
    const start=await call(auth+'start',provider==='linkedin'?{accountType:'personal'}:{});
    assert.equal(start.status,200);
    const params=new URL(start.data.authorizationUrl).searchParams;
    if(provider==='linkedin')li.setNonce(params.get('nonce'));
    else assert.equal(params.get('scope'),env.TAKT_THREADS_PUBLISHING_ENABLED==='true'?scopes.join(','):scopes[0]);
    const cookie=start.headers.get('Set-Cookie').split(';')[0];
    const callback=await call(auth+'callback?state='+params.get('state')+'&code='+code,undefined,{headers:{...landingHeaders,Cookie:cookie}});
    assert.equal(callback.status,303);
    assert.equal(callback.headers.get('Location'),origin+'/?'+provider+'=linked#connections');
    if(provider==='linkedin')return (await read(auth+'readiness')).connection;
    return (await read(root+'social/readiness')).providers.find(item=>item.provider==='threads').connection;
  }
  async function disconnect(connection){
    const result=await call(root+'threads/oauth/disconnect',{connectionId:connection.id,revision:connection.revision});
    assert.equal(result.status,204);
  }
  const repository=new PlannerRepository(DB);
  async function plan({when=due,body=text,revision=0,provider='threads',cover=null,mediaIds=[]}={}){
    const scheduledAt=when===null?null:new Date(when).toISOString();
    const stage=when===null?'draft':'planned';
    const channelId='channel-1',postId='launch';
    const saved=await repository.save('alice',{schemaVersion:3,revision,settings:{timezone},
      channels:[{id:channelId,platform:provider,name:'Studio',postingSchedule:null}],
      posts:[{id:postId,body:'Basistext',cover,stage,scheduleBinding:null,timezone,scheduledAt,
        variants:[{id:'variant-1',channelId,body,inheritsBody:false,format:'post',status:stage,scheduledAt,timezone,mediaIds}]}]});
    return {source:{channelId,postId,revision:saved.revision}};
  }
  async function schedule(){
    await tick(now);
    const source=await plan();
    const preview=await read(threads+'preview',source);
    assert.equal(preview.canSchedule,true);
    assert.equal(preview.text,text);
    assert.equal(preview.timezone,timezone);
    assert.equal(preview.scheduledAt,new Date(due).toISOString());
    const receipt=await read(threads+'schedule',confirm(preview.id));
    assert.equal(receipt.state,'scheduled');
    assert.equal(receipt.scheduledAt,preview.scheduledAt);
    assert.equal(writes.length,0);
    return {receipt,...source};
  }
  return {env,writes,images,li,tick,call,read,link,plan,disconnect,schedule,scheduler,repository,redact,network,
    status:id=>read(threads+'status?id='+id),setTime:value=>time=value};
}

test('compiled Worker verifies both accounts, isolates their receipts and publishes each approved text once',async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  assert.equal((await h.read(threads+'readiness')).ready,false);
  await h.link();
  await h.link('linkedin');
  const before=h.li.requests.length;
  assert.equal((await h.read(threads+'readiness')).targetLabel,'@studio.nord');
  assert.equal((await h.read(linkedin+'readiness')).ready,true);
  assert.deepEqual((await h.read(history)).readyProviders.sort(),['linkedin','threads']);
  assert.equal(h.li.requests.length,before,'reading publication availability must not contact LinkedIn');
  const a=await h.read(threads+'preview',{text});
  const b=await h.read(linkedin+'preview',{text});
  assert.equal(a.state,'review');
  assert.equal(a.canSchedule,false);
  assert.ok(!('scheduleIssue' in a) && !('scheduleIssue' in b));
  assert.match(a.id,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(b.targetLabel,'Nora Beispiel');
  assert.equal(h.writes.length,0);
  assert.equal((await h.read(history)).receipts.length,0);
  assert.ok((await h.call(linkedin+'publish',confirm(a.id))).status>=400);
  assert.ok((await h.call(threads+'publish',confirm(b.id))).status>=400);
  for(const [path,id] of [[threads,a.id],[linkedin,b.id]]){
    const receipt=await h.read(path+'publish',confirm(id));
    assert.equal(receipt.state,'published');
    assert.equal(receipt.id,id);
    assert.deepEqual(await h.read(path+'status?id='+id),receipt);
    assert.deepEqual(await h.read(path+'publish',confirm(id)),receipt);
  }
  assert.deepEqual(h.writes,[{provider:'threads',text},{provider:'linkedin',text}]);
  const published=(await h.read(history)).receipts;
  assert.equal(published.length,2);
  assert.ok(published.every(row=>row.state==='published'&&row.sourceMatches===null));
  assert.equal((await h.read(history,undefined,{owner:'bob'})).receipts.length,0);
});

test('publishing requires a write grant, same-origin owner, exact payload and explicit confirmation',async t=>{
  const h=await harness(t);
  h.env.TAKT_THREADS_PUBLISHING_ENABLED='false';
  await h.link();
  h.env.TAKT_THREADS_PUBLISHING_ENABLED='true';
  assert.equal((await h.read(threads+'readiness')).ready,false,'a profile grant cannot become a write grant');
  assert.ok((await h.call(threads+'preview',{text})).status>=400);
  const grant=await h.link();
  assert.equal((await h.call(threads+'preview',{text:'x'.repeat(501)})).status,400);
  const review=await h.read(threads+'preview',{text});
  const body=confirm(review.id);
  for(const [options,status] of [[{owner:null},401],[{headers:{'X-Planner-Request':'0'}},403],
    [{headers:{Origin:'https://elsewhere.example'}},403],[{headers:{'Content-Type':'text/plain'}},415]]){
    assert.equal((await h.call(threads+'publish',body,options)).status,status);
  }
  for(const invalid of [{id:review.id},{...body,confirm:false},{...body,text:'changed'},{...body,owner:'alice'}]){
    assert.equal((await h.call(threads+'publish',invalid)).status,400);
  }
  for(const options of [{owner:'bob'},{site:'https://elsewhere.example'}]){
    assert.ok((await h.call(threads+'status?id='+review.id,undefined,options)).status>=400);
    assert.ok((await h.call(threads+'publish',body,options)).status>=400);
  }
  await h.disconnect(grant);
  const newGrant=await h.link();
  assert.notEqual(newGrant.id,grant.id);
  assert.ok((await h.call(threads+'publish',body)).status>=400);
  const fresh=await h.read(threads+'preview',{text});
  h.setTime(fresh.expiresAtMs);
  assert.ok((await h.call(threads+'publish',confirm(fresh.id))).status>=400);
  assert.deepEqual(h.writes,[]);
});

for(const loseReply of [false,true]){
  test('duplicate reviews during concurrent sends are fenced even after '+(loseReply?'a lost reply':'success'),async t=>{
    const h=await harness(t,{loseReply});
    await h.link();
    const [a,b]=await Promise.all([h.read(threads+'preview',{text}),h.read(threads+'preview',{text})]);
    const requests=await Promise.all([a,b].map(review=>h.call(threads+'publish',confirm(review.id))));
    assert.deepEqual(h.writes,[{provider:'threads',text}]);
    assert.deepEqual(requests.map(result=>result.status).sort(),[200,409]);
    const expected=loseReply?'unconfirmed':'published';
    const receipt=requests.find(result=>result.status===200).data;
    assert.equal(receipt.state,expected);
    assert.equal((await h.status(receipt.id)).state,expected);
    assert.equal((await h.read(threads+'publish',confirm(receipt.id))).state,expected);
    const {receipts}=await h.read(history);
    assert.equal(receipts.length,1);
    assert.equal(receipts[0].state,expected);
    assert.equal(h.writes.length,1);
  });
}

test('scheduler heartbeat, supported slot and token lifetime are all required',async t=>{
  const h=await harness(t);
  await h.link();
  const first=await h.plan();
  const before=await h.read(threads+'preview',first);
  assert.equal(before.canSchedule,false);
  assert.equal(before.scheduleIssue,'offline');
  assert.ok((await h.call(threads+'schedule',confirm(before.id))).status>=400);
  await h.tick(now);
  let revision=first.source.revision;
  for(const [delay,issue] of [[-minute,'too_soon'],[minute-1,'too_soon'],[minute,null],[30*1440*minute,null],[30*1440*minute+1,'too_late']]){
    const planned=await h.plan({when:now+delay,revision});
    revision=planned.source.revision;
    const review=await h.read(threads+'preview',planned);
    assert.equal(review.scheduledAt,new Date(now+delay).toISOString());
    assert.equal(review.timezone,timezone);
    assert.equal(review.canSchedule,!issue);
    if(issue){
      assert.equal(review.scheduleIssue,issue);
      assert.equal((await h.call(threads+'schedule',confirm(review.id))).data.error.code,'SOCIAL_SCHEDULE_UNAVAILABLE');
    }else assert.ok(!('scheduleIssue' in review));
  }
  h.setTime(now+6*minute);
  const later=await h.read(threads+'preview',await h.plan({revision}));
  assert.equal(later.canSchedule,false,'a stale heartbeat must not enable scheduled sends');
  assert.equal(later.scheduleIssue,'offline');
  assert.equal(h.writes.length,0);
});

test('a grant that expires at the planned time cannot authorize scheduling',async t=>{
  const h=await harness(t,{lifetime:(due-now)/1000});
  await h.link();
  await h.tick(now);
  const review=await h.read(threads+'preview',await h.plan());
  assert.equal(review.canSchedule,false);
  assert.equal(review.scheduleIssue,'access_expires');
  assert.ok((await h.call(threads+'schedule',confirm(review.id))).status>=400);
  await h.tick(due);
  assert.equal((await h.read(threads+'readiness')).ready,false);
  assert.equal(h.writes.length,0);
});

test('LinkedIn only reports scheduling issues on saved slots and updates the hint on a status read',async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  const account=await h.link('linkedin');
  h.env.TAKT_SOCIAL_SCHEDULING_ENABLED='false';
  const draft=await h.plan({provider:'linkedin',when:null});
  const plain=await h.read(linkedin+'preview',draft);
  assert.equal(plain.scheduledAt,null);
  assert.equal(plain.canSchedule,false);
  assert.ok(!('scheduleIssue' in plain));
  const slot=await h.plan({provider:'linkedin',revision:draft.source.revision});
  const review=await h.read(linkedin+'preview',slot);
  assert.equal(review.scheduledAt,new Date(due).toISOString());
  assert.equal(review.timezone,timezone);
  const {scheduleIssue,...ready}=review;
  assert.equal(scheduleIssue,'disabled');
  h.env.TAKT_SOCIAL_SCHEDULING_ENABLED='true';
  const status=()=>h.read(linkedin+'status?id='+review.id);
  assert.equal((await status()).scheduleIssue,'offline');
  await h.tick(now);
  assert.deepEqual(await status(),{...ready,canSchedule:true});
  const late=await h.plan({provider:'linkedin',when:account.expiresAtMs,revision:slot.source.revision});
  assert.equal((await h.read(linkedin+'preview',late)).scheduleIssue,'access_expires');
  assert.equal((await status()).scheduleIssue,'unavailable');
  assert.equal((await h.call(linkedin+'schedule',confirm(review.id))).data.error.code,'SOCIAL_SOURCE_CHANGED');
  assert.deepEqual(h.writes,[]);
});

test('Threads reports an existing automatic or manual delivery without leaking another receipt',async t=>{
  const h=await harness(t);
  await h.link();
  const {receipt,source}=await h.schedule();
  const duplicate=await h.read(threads+'preview',{source});
  assert.equal(duplicate.canSchedule,false);
  assert.equal(duplicate.scheduleIssue,'unavailable');
  assert.ok(!JSON.stringify(duplicate).includes(receipt.id));
  assert.equal((await h.call(threads+'schedule',confirm(duplicate.id))).data.error.code,'SOCIAL_DUPLICATE');
  await h.read(threads+'cancel',confirm(receipt.id));
  assert.equal((await h.status(duplicate.id)).canSchedule,true);
  const manual=await h.call('/api/planner/publications/manual',{
    postId:source.postId,channelId:source.channelId,expectedPlannerRevision:source.revision,url:null});
  assert.equal(manual.status,201);
  assert.equal((await h.status(duplicate.id)).scheduleIssue,'unavailable');
  assert.deepEqual(h.writes,[]);
});

for(const change of ['heartbeat','lead time','account'])test('Threads cannot schedule if the '+change+' changes after preflight',async t=>{
  const h=await harness(t);
  const account=await h.link();
  await h.tick(now);
  const review=await h.read(threads+'preview',await h.plan({when:now+minute}));
  assert.equal(review.canSchedule,true);
  const db=h.env.DB,prepare=db.prepare.bind(db);
  let changed=false;
  t.mock.method(db,'prepare',sql=>{
    const stmt=prepare(sql);
    if(!changed && sql.startsWith('SELECT 1 FROM social_schedule_heartbeats')){
      const read=stmt.first.bind(stmt);
      stmt.first=async()=>{
        const row=await read();
        changed=true;
        if(change==='heartbeat')db.sql.exec('DELETE FROM social_schedule_heartbeats');
        else if(change==='account')await h.disconnect(account);
        else h.setTime(now+1);
        return row;
      };
    }
    return stmt;
  });
  const result=await h.call(threads+'schedule',confirm(review.id));
  assert.ok(changed);
  if(change==='account'){
    assert.equal(result.status,409);
    assert.equal(db.sql.prepare('SELECT state FROM social_publications WHERE id=?').get(review.id).state,'review');
  }else{
    assert.equal(result.data.error.code,'SOCIAL_SCHEDULE_UNAVAILABLE');
    const after=await h.status(review.id);
    assert.equal(after.state,'review');
    assert.equal(after.scheduleIssue,change==='heartbeat'?'offline':'too_soon');
  }
  await h.tick(due);
  assert.deepEqual(h.writes,[]);
});

test('both generated schedulers share one durable claim and deliver the selected variant only at due time',async t=>{
  const h=await harness(t);
  await h.link();
  const {receipt,source}=await h.schedule();
  await h.tick(due-1,h.scheduler);
  assert.equal(h.writes.length,0);
  assert.equal((await h.status(receipt.id)).state,'scheduled');
  await Promise.all([h.tick(due),h.tick(due,h.scheduler)]);
  assert.deepEqual(h.writes,[{provider:'threads',text}]);
  assert.equal((await h.status(receipt.id)).state,'published');
  await h.tick(due+minute);
  assert.equal(h.writes.length,1);
  const delivered=(await h.read(history)).receipts;
  assert.equal(delivered.length,1);
  assert.equal(delivered[0].id,receipt.id);
  assert.equal(delivered[0].sourceMatches,true);
  await h.plan({revision:source.revision,body:'Neuere Fassung'});
  assert.equal((await h.read(history)).receipts[0].sourceMatches,false);
});

test('standalone scheduler delivers an approved LinkedIn post without a Meta or Threads connection',async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  delete h.env.TAKT_THREADS_CLIENT_SECRET;
  await h.link('linkedin');
  await h.tick(now,h.scheduler);
  const review=await h.read(linkedin+'preview',await h.plan({provider:'linkedin'}));
  assert.equal(review.canSchedule,true);
  assert.equal((await h.read(linkedin+'schedule',confirm(review.id))).state,'scheduled');
  assert.equal(h.writes.length,0);
  await h.tick(due,h.scheduler);
  assert.deepEqual(h.writes,[{provider:'linkedin',text}]);
  const receipt=await h.read(linkedin+'status?id='+review.id);
  assert.equal(receipt.state,'published');
  assert.equal(receipt.remoteUrl,'https://www.linkedin.com/feed/update/urn:li:share:7456123901234567890/');
});

for(const action of ['cancel','manual','change text','move slot','reconnect','miss deadline']){
  test('scheduled send stops after '+action,async t=>{
    const h=await harness(t);
    const connection=await h.link();
    const {receipt,source}=await h.schedule();
    let when=due,expected='blocked';
    if(action==='cancel'){
      assert.ok((await h.call(threads+'cancel',confirm(receipt.id),{owner:'bob'})).status>=400);
      assert.equal((await h.read(threads+'cancel',confirm(receipt.id))).state,'cancelled');
      expected='cancelled';
    }else if(action==='manual'){
      const manual=await h.call('/api/planner/publications/manual',{
        postId:source.postId,channelId:source.channelId,expectedPlannerRevision:source.revision,url:null});
      assert.equal(manual.status,201);
    }else if(action==='change text')await h.plan({revision:source.revision,body:'Nach Freigabe geändert'});
    else if(action==='move slot')await h.plan({revision:source.revision,when:due+minute});
    else if(action==='reconnect'){
      await h.disconnect(connection);
      await h.link();
    }else{
      when=due+120*minute;
      expected='expired';
    }
    await h.tick(when);
    assert.equal((await h.status(receipt.id)).state,expected);
    await h.tick(when+minute);
    assert.equal(h.writes.length,0);
  });
}

test('text handoff refuses covers, the wrong channel, changed planner revisions and mixed source overrides',async t=>{
  const h=await harness(t);
  await h.link();
  const covered=await h.plan({cover:'sunrise'});
  assert.ok((await h.call(threads+'preview',covered)).status>=400);
  const other=await h.plan({revision:covered.source.revision,provider:'linkedin'});
  assert.ok((await h.call(threads+'preview',other)).status>=400);
  const valid=await h.plan({revision:other.source.revision});
  assert.equal((await h.call(threads+'preview',{...valid,text:'Override'})).status,400);
  const review=await h.read(threads+'preview',valid);
  await h.plan({revision:valid.source.revision,body:'Nachträglich geändert'});
  assert.ok((await h.call(threads+'preview',valid)).status>=400);
  assert.ok((await h.call(threads+'publish',confirm(review.id))).status>=400);
  assert.equal(h.writes.length,0);
});

test('site ID isolates status, cancellation, history, heartbeat and duplicate guards on a shared origin',async t=>{
  const h=await harness(t);
  await h.link();
  const originalSite=h.env.TAKT_SITE_ID;
  const {receipt,source}=await h.schedule();
  h.env.TAKT_SITE_ID='second-site';
  await h.link();
  assert.equal((await h.call(threads+'status?id='+receipt.id)).status,404);
  assert.equal((await h.call(threads+'cancel',confirm(receipt.id))).status,404);
  assert.deepEqual((await h.read(history)).receipts,[]);
  const preview=await h.read(threads+'preview',{source});
  assert.equal(preview.canSchedule,false,'a different site heartbeat cannot authorize this schedule');
  await h.tick(now);
  const own=await h.read(threads+'schedule',confirm(preview.id));
  assert.equal(own.state,'scheduled','a different site receipt cannot block this approval');
  assert.deepEqual((await h.read(history)).receipts.map(row=>row.id),[own.id]);
  assert.equal((await h.read(threads+'cancel',confirm(own.id))).state,'cancelled');
  h.env.TAKT_SITE_ID=originalSite;
  assert.equal((await h.status(receipt.id)).state,'scheduled');
  assert.deepEqual((await h.read(history)).receipts.map(row=>row.id),[receipt.id]);
  assert.equal(h.writes.length,0);
});

// Exercise the isolated API artifact against the same encrypted grants and planner DB as the Sites Worker.
const apiOrigin='https://api.example';
const postPath='/api/v1/posts';
const channelsPath='/api/v1/channels';
// Random bearer token for this test process. The API expects the SHA-256
// fingerprint of the token's wire representation, never a user's password.
const apiKey=randomBytes(32).toString('hex');
const fingerprint=hash('sha256',Buffer.from(apiKey,'ascii'),'hex');
const apiBody={mode:'publish',text,channels:[{id:'threads'}]};
const scheduledBody={...apiBody,mode:'schedule',scheduledAt:new Date(due).toISOString(),timezone};

async function automation(t,options){
  const h=await harness(t,options);
  const {default:worker}=await import('../../dist/automation/index.js?test='+encodeURIComponent(t.name));
  const config={TAKT_AUTOMATION_TOKEN_SHA256:fingerprint,
    TAKT_AUTOMATION_OWNER_ID:'alice',TAKT_AUTOMATION_SITE_ORIGIN:origin,
    TAKT_AUTOMATION_PUBLISH_ENABLED:'true',TAKT_SOCIAL_AUTOMATION_ENABLED:'true'};
  const changes=()=>h.env.DB.sql.prepare('SELECT total_changes() AS n').get().n;
  async function api(path,{body,key,env,credential=apiKey}={}){
    const headers={'oai-authenticated-user-id':'bob',Authorization:'Bearer '+credential};
    if(key)headers['Idempotency-Key']=key;
    if(body)headers['Content-Type']='application/json';
    const calls=h.network.mock.callCount(),prior=changes();
    const response=await worker.fetch(new Request(apiOrigin+path,{
      method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined
    }),{...h.env,...config,...env});
    const raw=await response.text();
    h.redact(raw,response.headers,path);
    assert.ok(!raw.includes(apiKey));
    assert.equal(h.network.mock.callCount(),calls,'the API worker must not contact a provider');
    if(!body)assert.equal(changes(),prior,'API GET must not change planner, grant or publication records');
    return {status:response.status,headers:response.headers,data:JSON.parse(raw)};
  }
  async function availability(env){
    const result=await api(channelsPath,{env});
    assert.equal(result.status,200);
    return Object.fromEntries(result.data.channels.map(item=>[item.provider,item.canPublish]));
  }
  return {...h,api,availability};
}

test('automation API requires explicit authorization, a grant and a live scheduler before storing any post',async t=>{
  const h=await automation(t);
  const request={key:'gated-job',body:apiBody};
  assert.equal((await h.api(postPath,{...request,credential:'0'.repeat(64)})).status,401);
  assert.equal((await h.availability()).threads,false);
  await h.link();
  assert.equal((await h.availability()).threads,false);
  assert.ok((await h.api(postPath,request)).status>=400,'lacking heartbeat');
  await h.tick(now,h.scheduler);
  assert.equal((await h.availability()).threads,true);
  for(const env of [{TAKT_SOCIAL_AUTOMATION_ENABLED:undefined},{TAKT_AUTOMATION_PUBLISH_ENABLED:'false'},
      {TAKT_SOCIAL_SCHEDULING_ENABLED:'false'},{TAKT_THREADS_PUBLISHING_ENABLED:'false'},
      {TAKT_AUTOMATION_OWNER_ID:'bob'},{TAKT_AUTOMATION_SITE_ORIGIN:'https://another.example'}]){
    assert.equal((await h.availability(env)).threads,false);
    assert.ok((await h.api(postPath,{...request,env})).status>=400);
  }
  h.setTime(now+6*minute);
  assert.equal((await h.availability()).threads,false);
  assert.ok((await h.api(postPath,request)).status>=400,'stale heartbeat');
  assert.equal((await h.repository.load('alice')).posts.length,0);
  assert.equal((await h.repository.load('bob')).posts.length,0);
  assert.equal((await h.read(history)).receipts.length,0);
  assert.deepEqual(h.writes,[]);
});

test('API schedule rejects a grant expiring before its target slot',async t=>{
  const h=await automation(t,{lifetime:300});
  await h.link();
  await h.tick(now);
  const result=await h.api(postPath,{key:'short-grant',body:scheduledBody});
  assert.equal(result.status,409);
  assert.equal(result.data.error.code,'SOCIAL_TARGET_UNAVAILABLE');
  assert.equal((await h.repository.load('alice')).posts.length,0);
  assert.equal((await h.read(history)).receipts.length,0);
  await h.tick(due);
  assert.deepEqual(h.writes,[]);
});

test('API mixed publish shares planner receipts and dispatches each channel once on the next cron',async t=>{
  const h=await automation(t,{includeLinkedIn:true});
  await h.link();
  await h.link('linkedin');
  await h.tick(now,h.scheduler);
  const available=await h.availability();
  assert.equal(available.threads,true);
  assert.equal(available.linkedin,true);
  assert.equal(available.facebook,false);
  const linkedText='Nur für LinkedIn';
  const body={...apiBody,channels:[{id:'threads'},{id:'linkedin',text:linkedText}]};
  const request={key:'two-channel-push',body};
  const queued=await h.api(postPath,request);
  assert.equal(queued.status,202,JSON.stringify(queued.data));
  const location=queued.headers.get('Location');
  assert.equal(location,postPath+'/'+queued.data.id);
  assert.equal(queued.headers.get('Retry-After'),'15');
  assert.equal(queued.data.state,'scheduled');
  const ids=queued.data.publications.map(item=>item.id).sort();
  assert.equal(new Set(ids).size,2);
  assert.ok(ids.every(id=>/^[A-Za-z0-9_-]{43}$/.test(id)));
  assert.deepEqual((await h.read(history)).receipts.map(item=>item.id).sort(),ids);
  assert.deepEqual((await h.api(location)).data,queued.data);
  assert.deepEqual((await h.api(postPath,request)).data,queued.data);
  assert.equal((await h.api(postPath,{...request,body:{...body,text:'Anderer Text'}})).status,409);
  assert.equal((await h.api(location,{env:{TAKT_AUTOMATION_OWNER_ID:'bob'}})).status,404);
  assert.equal((await h.repository.load('alice')).posts.length,1);
  assert.equal((await h.repository.load('bob')).posts.length,0);
  assert.deepEqual(h.writes,[],'the API never sends from a POST or GET');
  await h.tick(now+minute,h.scheduler);
  const result=await h.api(location);
  assert.equal(result.status,200);
  assert.equal(result.data.state,'published');
  assert.equal(result.headers.get('Retry-After'),null);
  assert.deepEqual(Object.fromEntries(result.data.publications.map(item=>[item.provider,item.remoteId])),
    {threads:'17999999999999999',linkedin:'urn:li:share:7456123901234567890'});
  assert.deepEqual(result.data.publications.map(item=>item.id).sort(),ids);
  assert.deepEqual((await h.api(postPath,request)).data,result.data);
  await h.tick(now+2*minute);
  assert.deepEqual(h.writes.sort((a,b)=>a.provider.localeCompare(b.provider)),
    [{provider:'linkedin',text:linkedText},{provider:'threads',text}]);
});

test('API does not silently drop owned attachments from LinkedIn and Threads text publications',async t=>{
  const h=await automation(t,{includeLinkedIn:true});
  await h.link();
  await h.link('linkedin');
  await h.tick(now);
  await h.repository.addMedia('alice',{id:'picture',key:'alice/picture',filename:'foto.jpg',mimeType:'image/jpeg',size:1024,altText:'Foto'});
  for(const provider of ['threads','linkedin']){
    const body={...scheduledBody,channels:[{id:provider,mediaIds:['picture']}]};
    const result=await h.api(postPath,{key:'image-'+provider,body});
    assert.equal(result.status,422,JSON.stringify(result.data));
    assert.equal(result.data.error.code,'INVALID_SOCIAL_POST');
  }
  assert.equal((await h.repository.load('alice')).posts.length,0);
  assert.equal((await h.read(history)).receipts.length,0);
  await h.tick(due);
  assert.deepEqual(h.writes,[]);
});

for(const action of ['deliver','cancel','disconnect','edit']){
  test('API scheduled post retains its original receipt and idempotency key after '+action,async t=>{
    const h=await automation(t);
    const grant=await h.link();
    await h.tick(now);
    const request={key:'scheduled-'+action,body:scheduledBody};
    const created=await h.api(postPath,request);
    assert.equal(created.status,202,JSON.stringify(created.data));
    assert.equal(created.data.state,'scheduled');
    const location=created.headers.get('Location');
    const [{id}]=created.data.publications;
    assert.equal((await h.status(id)).scheduledAt,scheduledBody.scheduledAt);
    await h.tick(due-1);
    assert.deepEqual(h.writes,[]);
    if(action==='edit'){
      const planner=await h.repository.load('alice');
      planner.posts[0].body='Nicht freigegebene Änderung';
      await h.repository.save('alice',planner);
    }else if(action==='cancel')assert.equal((await h.read(threads+'cancel',confirm(id))).state,'cancelled');
    else if(action==='disconnect')await h.disconnect(grant);
    const replay=await h.api(postPath,request);
    assert.equal(replay.data.id,created.data.id);
    assert.equal(replay.data.publications[0].id,id);
    assert.equal(replay.data.planner.sourceMatches,action!=='edit');
    await h.tick(due,h.scheduler);
    const latest=await h.api(location);
    assert.equal(latest.status,200);
    const state=action==='deliver'?'published':action==='cancel'?'cancelled':'blocked';
    assert.equal(latest.data.state,state);
    assert.equal(latest.data.publications[0].remoteId,action==='deliver'?'17999999999999999':undefined);
    assert.deepEqual((await h.api(postPath,request)).data,latest.data);
    await h.tick(due+minute);
    assert.equal((await h.read(history)).receipts.length,1);
    assert.equal((await h.repository.load('alice')).posts.length,1);
    assert.deepEqual(h.writes,action==='deliver'?[{provider:'threads',text}]:[]);
  });
}

test('API survives concurrent retries and never resends an ambiguous provider write',async t=>{
  const h=await automation(t,{loseReply:true});
  await h.link();
  await h.tick(now);
  const request={key:'concurrent-request',body:apiBody};
  const responses=await Promise.all([h.api(postPath,request),h.api(postPath,request)]);
  for(const result of responses)assert.equal(result.status,202,JSON.stringify(result.data));
  const [a,b]=responses;
  assert.equal(a.data.id,b.data.id);
  assert.equal(a.data.publications[0].id,b.data.publications[0].id);
  await h.tick(now+minute,h.scheduler);
  const status=await h.api(a.headers.get('Location'));
  assert.equal(status.data.state,'unconfirmed');
  assert.equal(status.data.publications[0].remoteId,undefined);
  assert.deepEqual((await h.api(postPath,request)).data,status.data);
  await h.tick(now+2*minute);
  assert.equal((await h.repository.load('alice')).posts.length,1);
  assert.equal((await h.read(history)).receipts.length,1);
  assert.deepEqual(h.writes,[{provider:'threads',text}]);
});

test('API GET reports an atomic planner and job commit after lost acknowledgement, same-key retry cannot duplicate it',async t=>{
  const h=await automation(t);
  await h.link();
  await h.tick(now);
  const {DB}=h.env;
  const batch=DB.batch.bind(DB);
  let interrupted=false;
  DB.batch=async statements=>{
    const result=await batch(statements);
    if(!interrupted&&DB.sql.prepare('SELECT 1 FROM planner_automation_requests LIMIT 1').get()){
      interrupted=true;
      throw Error('Simulated planner commit acknowledgement loss');
    }
    return result;
  };
  const request={key:'recover-committed-post',body:apiBody};
  const lost=await h.api(postPath,request);
  assert.equal(lost.status,503);
  assert.equal(interrupted,true);
  const [{id}]=(await h.repository.load('alice')).posts;
  const location=postPath+'/'+id;
  const result=await h.api(location);
  assert.equal(result.status,200);
  assert.equal(result.data.state,'scheduled');
  assert.equal((await h.read(history)).receipts.length,1);
  assert.equal(h.writes.length,0);
  const retry=await h.api(postPath,request);
  assert.equal(retry.status,202);
  assert.equal(retry.data.id,id);
  assert.equal(retry.data.publications[0].id,result.data.publications[0].id);
  await h.tick(now+minute,h.scheduler);
  assert.equal((await h.api(location)).data.state,'published');
  assert.equal((await h.repository.load('alice')).posts.length,1);
  assert.deepEqual(h.writes,[{provider:'threads',text}]);
});

test('API rolls back planner, idempotency key and all channel jobs when one insert fails',async t=>{
  const h=await automation(t,{includeLinkedIn:true});
  await h.link();
  await h.link('linkedin');
  await h.tick(now);
  const sql=h.env.DB.sql;
  sql.exec(`CREATE TRIGGER reject_second_provider BEFORE INSERT ON social_publications
    WHEN NEW.provider='linkedin' BEGIN SELECT RAISE(ABORT,'simulated job write failure'); END`);
  const request={key:'atomic-batch',body:{...scheduledBody,channels:[{id:'threads'},{id:'linkedin'}]}};
  const failed=await h.api(postPath,request);
  assert.ok(failed.status>=400);
  assert.equal((await h.repository.load('alice')).posts.length,0);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM planner_automation_requests').get().n,0);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM social_publications').get().n,0);
  assert.equal(h.writes.length,0);
  sql.exec('DROP TRIGGER reject_second_provider');
  const retry=await h.api(postPath,request);
  assert.equal(retry.status,202);
  assert.equal((await h.read(history)).receipts.length,2);
  assert.equal((await h.repository.load('alice')).posts.length,1);
});

test('API duplicate content under another key does not queue a second public write',async t=>{
  const h=await automation(t);
  await h.link();
  await h.tick(now);
  const approved=await h.api(postPath,{key:'original',body:apiBody});
  const duplicate=await h.api(postPath,{key:'another-key',body:apiBody});
  assert.equal(approved.status,202);
  assert.equal(duplicate.data.state,'blocked');
  await h.tick(now+minute);
  assert.equal((await h.api(approved.headers.get('Location'))).data.state,'published');
  assert.equal((await h.api(duplicate.headers.get('Location'))).data.state,'blocked');
  assert.deepEqual(h.writes,[{provider:'threads',text}]);
});

test('one API request can mix Meta and text channels, with a separate status per target',async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  await h.link();
  await h.link('linkedin');
  await h.tick(now);
  const config={...h.env,TAKT_AUTOMATION_TOKEN_SHA256:fingerprint,
    TAKT_AUTOMATION_OWNER_ID:'alice',TAKT_AUTOMATION_SITE_ORIGIN:origin,
    TAKT_AUTOMATION_PUBLISH_ENABLED:'true',TAKT_SOCIAL_AUTOMATION_ENABLED:'true'};
  const metaJobs=new Map();
  const worker=createAutomationHandler({clock:()=>now,createPublisher:()=>({
    async preflight(){return {enabled:true,runnerReady:true,providers:{facebook:true,instagram:true}};},
    async publish({provider,publicationId,mediaId}){
      assert.ok(provider==='facebook'||provider==='instagram');
      assert.equal(mediaId,provider==='instagram'?'photo':null);
      const result={status:200,body:{state:'scheduled',scheduledAt:scheduledBody.scheduledAt}};
      metaJobs.set(publicationId,result);
      return result;
    },
    async status({publicationId}){
      assert.match(publicationId,/^[a-f0-9]{64}$/);
      return metaJobs.get(publicationId)??{status:404};
    }
  })});
  const headers={Authorization:'Bearer '+apiKey};
  await h.repository.addMedia('alice',{id:'photo',key:'alice/photo',filename:'foto.jpg',mimeType:'image/jpeg',size:1024,altText:'Foto'});
  const request=new Request(apiOrigin+postPath,{method:'POST',
    headers:{...headers,'Content-Type':'application/json','Idempotency-Key':'mixed-four'},
    body:JSON.stringify({...scheduledBody,channels:[{id:'threads'},{id:'facebook'},{id:'instagram',mediaIds:['photo']},{id:'linkedin'}]})});
  const submitted=await worker.fetch(request,config);
  assert.equal(submitted.status,202);
  const queued=await submitted.json();
  assert.equal(queued.state,'scheduled');
  assert.equal(queued.publications.length,4);
  assert.equal(metaJobs.size,2);
  assert.equal(h.writes.length,0);
  const specification=await worker.fetch(new Request(apiOrigin+'/api/v1/openapi.json'),config);
  const schema=(await specification.json()).components.schemas.Publication.properties;
  for(const entry of queued.publications){
    assert.ok(schema.provider.enum.includes(entry.provider));
    assert.match(entry.id,new RegExp(schema.id.pattern));
  }
  await h.tick(due);
  const updated=await worker.fetch(new Request(apiOrigin+submitted.headers.get('Location'),{headers}),config);
  const result=await updated.json();
  assert.equal(result.state,'partial');
  assert.deepEqual(result.publications.map(item=>item.state),['published','scheduled','scheduled','published']);
  assert.equal(metaJobs.size,2);
  assert.equal(h.writes.length,2);
});

for(const mode of ['success','dms','failed upload','foreign host','changed bytes','registration','wrong asset','duplicate'])test('LinkedIn saved image · '+mode,async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  await h.link('linkedin');
  h.env.BUCKET=new R2TestAdapter();
  await h.env.BUCKET.put('saved',png);
  await h.repository.addMedia('alice',{id:'picture',key:'saved',filename:'photo.png',mimeType:'image/png',size:png.length,altText:'Atelier'});
  const source=await h.plan({when:null,provider:'linkedin',mediaIds:['picture']});
  const review=await h.read(linkedin+'preview',source);
  assert.deepEqual(review.image,{id:'picture',type:'image/png',alt:'Atelier'});
  assert.deepEqual(h.images,[]);
  const success=mode==='success'||mode==='dms';
  if(mode==='dms')h.li.uploadUrl='https://www.linkedin.com/dms-uploads/abc/feedshare-uploadedImage/0?sync=1&ticket=2';
  if(mode==='wrong asset')h.li.uploadUrl='https://www.linkedin.com/dms-uploads/xyz/feedshare-uploadedImage/0';
  if(mode==='registration')h.li.registrationFailure=true;
  if(mode==='duplicate')h.li.duplicate=true;
  if(mode==='foreign host')h.li.uploadUrl='https://other.example/mediaUpload/abc/file';
  if(mode==='failed upload')h.li.uploadStatus=403;
  if(mode==='changed bytes'){
    const changed=png.slice();changed[8]=33;
    await h.env.BUCKET.put('saved',changed);
    assert.equal((await h.call(linkedin+'publish',confirm(review.id))).status,409);
    assert.deepEqual(h.images,[]);
    return;
  }
  for(let i=0;i<2;i++){
    const receipt=await h.read(linkedin+'publish',confirm(review.id));
    assert.equal(receipt.state,success?'published':'rejected');
    assert.equal(receipt.failureReason,{'failed upload':'upload403','foreign host':'destination','wrong asset':'destination',
      registration:'registration403',duplicate:'duplicate'}[mode]);
  }
  assert.deepEqual(h.images,success||mode==='duplicate'?['register','upload','post']:mode==='failed upload'?['register','upload']:['register']);
  assert.equal(h.writes.length,success?1:0);
  assert.equal((await h.read(history)).receipts[0].sourceMatches,true);
});

async function linkPage(h){
  const auth=root+'linkedin/oauth/';
  delete h.env.TAKT_LINKEDIN_CONFIGURATION;
  delete h.env.TAKT_LINKEDIN_CLIENT_SECRET;
  Object.assign(h.env,{BUCKET:new R2TestAdapter(),TAKT_LINKEDIN_SETUP_OWNER:'alice',TAKT_LINKEDIN_WRAP_KEY:Buffer.alloc(32,42).toString('base64')});
  const personal={clientId:h.li.clientId,clientSecret:h.li.clientSecret};
  const pageApp={clientId:'company-app',clientSecret:'company-secret-fixture'};
  const setup=root+'linkedin/pages-setup';
  await h.read(root+'linkedin/private-setup',personal);
  await h.link('linkedin');
  const row=h.env.DB.sql.prepare("SELECT * FROM planner_provider_credentials WHERE provider='linkedin'").get();
  assert.equal((await h.call(auth+'pages',{action:'connect'})).status,409);
  assert.equal((await h.call(setup,personal)).status,400);
  assert.equal((await h.call(setup,pageApp,{owner:'bob'})).status,403);
  await h.read(setup,pageApp);
  assert.deepEqual(h.env.DB.sql.prepare("SELECT * FROM planner_provider_credentials WHERE provider='linkedin'").get(),row);
  const start=await h.call(auth+'pages',{action:'connect'});
  assert.equal(start.status,200,JSON.stringify(start.data));
  const params=new URL(start.data.authorizationUrl).searchParams;
  assert.equal(params.get('client_id'),pageApp.clientId);
  assert.equal(params.has('nonce'),false);
  h.li.options.token.id_token=undefined;
  h.li.options.token.scope=params.get('scope');
  assert.equal(params.get('scope'),'r_organization_social_feed rw_organization_admin w_organization_social w_organization_social_feed');
  validateLinkedInAuthorization(start.data,{siteOrigin:origin,now:()=>now,pages:true});
  assert.throws(()=>validateLinkedInAuthorization(start.data,{siteOrigin:origin,now:()=>now,pages:false}));
  const cookie=start.headers.get('Set-Cookie').split(';')[0];
  const callback=await h.call(auth+'callback?state='+params.get('state')+'&code='+code,undefined,{headers:{...landingHeaders,Cookie:cookie}});
  const landing=new URL(callback.headers.get('Location'));
  assert.match(landing.hash,/^#page-review=[a-f0-9]{64}$/);
  const fields=await h.li.requests.at(-1).formData();
  assert.equal(fields.get('client_secret'),pageApp.clientSecret);
  assert.equal(fields.get('client_id'),pageApp.clientId);
  const review=action=>h.read(auth+'pages/profile',{hash:landing.hash.slice(13),action},{headers:{Cookie:cookie}});
  assert.equal((await review('inspect')).name,'ForgeIdeas (123)');
  await review('accept');
  assert.equal((await h.call(setup,pageApp)).status,409);
  assert.deepEqual(await h.read(linkedin+'pages'),{configured:true,connected:true,pages:[{id:'123',name:'ForgeIdeas'}]});
}

test('LinkedIn comments · page inbox, nested replies, no personal fallback or duplicate sends',async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  await linkPage(h);
  const inbox=root+'linkedin/comments',list=inbox+'?provider=linkedin';
  const postId='urn:li:share:7456123901234567890';
  const author='urn:li:organization:123',activity='urn:li:activity:7456123901234567888';
  const commentId='urn:li:comment:('+activity+',7456123901234567891)';
  const params={provider:'linkedin',postId,commentId};
  const data={...params,text:'Danke für die Frage!'};
  const send=inbox+'/reply';
  const submitted=[];
  let mode='ok',reads=0;
  const message='Wie funktioniert das?';
  h.li.comments=async(request,url)=>{
    const path=decodeURIComponent(url.pathname);
    if(request.method==='POST'){
      assert.equal(path,'/rest/socialActions/'+commentId+'/comments');
      const body=await request.json();
      submitted.push(body);
      if(mode==='denied')return fixtureResponse(request.url,{status:403},{status:403});
      if(mode==='lost')return fixtureResponse(request.url,{},{status:502});
      return fixtureResponse(request.url,{...body,id:'7456123901234567892'},{status:201});
    }
    reads++;
    assert.equal(url.searchParams.get('count'),'12');
    if(mode==='denied')return fixtureResponse(request.url,{status:403},{status:403});
    if(path==='/rest/socialActions/'+commentId+'/comments'){
      return fixtureResponse(request.url,{elements:[{parentComment:commentId,actor:author,object:activity,
        id:'7456123901234567892',message:{text:data.text}}]});
    }
    assert.equal(path,'/rest/socialActions/'+postId+'/comments');
    return fixtureResponse(request.url,{elements:mode==='empty'?[]:[
      {actor:'urn:li:person:hidden',object:activity,commentUrn:commentId,id:'7456123901234567891',
       message:{text:message},created:{time:now}}]});
  };
  const personal=await h.read(linkedin+'preview',{text:'Personal'});
  await h.read(linkedin+'publish',confirm(personal.id));
  assert.deepEqual((await h.read(list)).posts,[]);
  assert.equal((await h.call(send,data)).status,404);
  assert.equal(reads,0);
  const review=await h.read(linkedin+'preview',{text:'ForgeCommunity',organizationId:'123'});
  assert.equal((await h.read(linkedin+'publish',confirm(review.id))).state,'published');
  assert.equal((await h.call(list,undefined,{owner:'bob'})).status,403);
  assert.equal((await h.call(send,data,{headers:{Origin:'https://example.net'}})).status,403);
  assert.equal((await h.call(send,{...data,actor:'urn:li:person:thief'})).status,400);
  assert.equal((await h.call(send,{...data,text:'x'.repeat(1251)})).status,400);
  assert.equal((await h.call(send,{...data,postId:'urn:li:share:77'})).status,404);
  assert.equal((await h.call(send,{...data,commentId:commentId.replace('891)','899)')})).status,409);
  const {posts,canPublish}=await h.read(list);
  assert.equal(canPublish,true);
  assert.equal(posts.length,1);
  assert.equal(posts[0].page,'ForgeIdeas');
  assert.deepEqual(posts[0].comments,[{id:commentId,text:message,author:'LinkedIn-Mitglied',time:new Date(now).toISOString(),canReply:true}]);
  assert.ok(normalizeAIInput({kind:'reply',channels:['linkedin'],prompt:'Antworte kurz.',source:message}));
  mode='empty';
  assert.deepEqual((await h.read(list)).posts[0].comments,[]);
  assert.equal((await h.call(send,data)).status,409);
  mode='denied';
  assert.equal((await h.call(list)).status,403);
  mode='ok';
  h.li.role='ANALYST';
  assert.equal((await h.call(send,data)).status,409);
  h.li.role='CONTENT_ADMIN';
  assert.equal(submitted.length,0);
  assert.equal((await h.read(send,data)).state,'published');
  assert.equal((await h.read(send,data)).state,'published');
  assert.deepEqual(submitted,[{actor:author,parentComment:commentId,object:postId,message:{text:data.text}}]);
  const thread=await h.read(inbox+'/thread?'+new URLSearchParams(params));
  assert.equal(thread.comments[0].author,'ForgeIdeas');
  assert.equal(thread.comments[0].text,data.text);
  mode='lost';
  for(let i=0;i<2;i++)assert.equal((await h.call(send,{...data,text:'Ein anderer Text'})).status,202);
  assert.equal(submitted.length,2);
  await h.read(root+'linkedin/oauth/pages',{action:'disconnect'});
  assert.equal((await h.call(list)).status,409);
  assert.equal((await h.call(send,data)).status,409);
  assert.equal((await h.read(linkedin+'readiness')).ready,true);
});

for(const variant of ['legacy','sp/v2','wrong id','foreign host','wrong path'])
test('LinkedIn page · separate consent, role checks and organization-owned image · '+variant,async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  await linkPage(h);
  const signed='https://www.linkedin.com/dms-uploads/sp/v2/abc/uploaded-image/part_1-A/0?ticket=test&sync=0';
  h.li.pageUrl={
    'sp/v2':signed,
    'wrong id':signed.replace('/abc/','/abcd/'),
    'foreign host':signed.replace('www.linkedin.com','www.linkedin.com.example.org'),
    'wrong path':signed.replace('/uploaded-image/','/other/')
  }[variant];
  for(const organizationId of ['999',null,'',123])assert.ok((await h.call(linkedin+'preview',{text,organizationId})).status>=400);
  await h.env.BUCKET.put('saved',png);
  await h.repository.addMedia('alice',{id:'picture',key:'saved',filename:'photo.png',mimeType:'image/png',size:png.length,altText:'Atelier'});
  const source=await h.plan({when:null,provider:'linkedin',mediaIds:['picture']});
  const review=await h.read(linkedin+'preview',{...source,organizationId:'123'});
  assert.equal(review.organizationId,'123');
  assert.equal(review.targetLabel,'Unternehmensseite · ForgeIdeas');
  h.li.role='ANALYST';
  assert.equal((await h.call(linkedin+'publish',confirm(review.id))).data.error.code,'LINKEDIN_PAGE_UNAVAILABLE');
  assert.deepEqual(h.writes,[]);
  h.li.role='CONTENT_ADMIN';
  const result=await h.read(linkedin+'publish',confirm(review.id));
  if(!['legacy','sp/v2'].includes(variant)){
    assert.equal(result.state,'rejected');
    assert.equal(result.failureReason,'destination');
    assert.deepEqual(h.images,[]);
    assert.deepEqual(h.writes,[]);
    return;
  }
  assert.equal(result.state,'published',JSON.stringify(result));
  assert.equal(h.writes.length,1);
  assert.equal(h.writes[0].author,'urn:li:organization:123');
  assert.deepEqual(h.writes[0].content.media,{id:'urn:li:image:abc',altText:'Atelier'});
  await h.read(root+'linkedin/oauth/pages',{action:'disconnect'});
  assert.equal((await h.read(linkedin+'readiness')).ready,true);
  assert.equal((await h.read(linkedin+'pages')).connected,false);
});

for(const active of [true,false])test('LinkedIn page · scheduled post, page grant active='+active,async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  await linkPage(h);
  await h.tick(now);
  const source=await h.plan({provider:'linkedin',body:'ForgeIdeas (Test)'});
  const review=await h.read(linkedin+'preview',{...source,organizationId:'123'});
  assert.equal((await h.read(linkedin+'schedule',confirm(review.id))).state,'scheduled');
  if(!active)await h.read(root+'linkedin/oauth/pages',{action:'disconnect'});
  await h.tick(due);
  assert.equal(h.writes.length,active?1:0);
  if(active){
    assert.equal(h.writes[0].author,'urn:li:organization:123');
    assert.equal(h.writes[0].commentary,'ForgeIdeas \\(Test\\)');
  }
});

for(const cancel of [true,false])test('Sites wake-up · organization video only once, cancelled='+cancel,async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  await linkPage(h);
  const mp4=Buffer.from('00000018667479706d703432000000006d703432','hex');
  await h.env.BUCKET.put('saved',mp4);
  const mediaId='clip',scheduledAt=new Date(due).toISOString();
  await h.repository.addMedia('alice',{id:mediaId,key:'saved',filename:'clip.mp4',mimeType:'video/mp4',size:mp4.length,altText:'Clip'});
  const source=await h.plan({provider:'linkedin',mediaIds:[mediaId]});
  const postId=source.source.postId;
  const input={...source,organizationId:'123'};
  const review=await h.read(linkedin+'preview',input);
  assert.equal(review.canSchedule,false);
  h.env.TAKT_SITE_WAKEUPS=JSON.stringify([{postId,mediaId,scheduledAt}]);
  const ready=await h.read(linkedin+'preview',input);
  assert.equal(ready.canSchedule,true,JSON.stringify(ready));
  const run=async(when=scheduledAt)=>(await h.read('/mcp',{jsonrpc:'2.0',method:'tools/call',id:1,
    params:{name:'run_due_post',arguments:{postId,scheduledAt:when,channel:'linkedin'}}})).result.structuredContent;
  assert.equal((await run()).state,'not_approved');
  assert.equal((await h.read(linkedin+'schedule',confirm(ready.id))).state,'scheduled');
  assert.equal((await run()).state,'scheduled');
  if(cancel)await h.read(linkedin+'cancel',confirm(ready.id));
  h.setTime(due);
  assert.equal((await run(new Date(due+minute).toISOString())).state,'unavailable');
  assert.equal(h.writes.length,0);
  assert.equal((await run()).state,cancel?'cancelled':'published');
  await run();
  assert.equal(h.writes.length,cancel?0:1);
  if(!cancel)assert.equal(h.writes[0].author,'urn:li:organization:123');
});

test('weekly Page reviews bind the organization through the hosted hourly queue, never the member profile',async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  await linkPage(h);
  h.env.TAKT_CLOUD_QUEUE_MINUTES='60';
  const tick=()=>h.read('/mcp',{jsonrpc:'2.0',method:'tools/call',id:1,
    params:{name:'run_due_queue',arguments:{}}});
  await tick();
  const body='ForgeIdeas · Werkstattbericht';
  const {source}=await h.plan({provider:'linkedin',body});
  const item={provider:'linkedin',...source,scheduledAt:new Date(due).toISOString(),timezone,text:body,media:null};
  const paths=[];
  const options={now:()=>now,fetcher:async(path,init)=>{
    paths.push(path);
    const result=await h.call(path,init.body?JSON.parse(init.body):undefined);
    return Response.json(result.data,{status:result.status});
  }};
  const {pages}=await readLinkedInPages(options);
  assert.throws(()=>previewLinkedInPageSlot(item,{...pages[0]},options));
  const proof=await previewLinkedInPageSlot(item,pages[0],options);
  assert.equal(proof.targetLabel,'Unternehmensseite · ForgeIdeas');
  assert.equal(proof.hourly,true);
  assert.equal(proof.issue,undefined);
  assert.deepEqual(await approveSocialSlot(item,proof,options),{state:'scheduled'});
  assert.deepEqual(paths,['pages','preview','schedule'].map(action=>linkedin+action));
  assert.equal(h.writes.length,0);
  h.setTime(due+45*minute);
  await tick();
  await tick();
  assert.equal(h.writes.length,1);
  assert.equal(h.writes[0].author,'urn:li:organization:123');
});

for(const cancel of [true,false])test('cloud queue · approved company posts without per-post registration, cancel='+cancel,async t=>{
  const h=await harness(t,{includeLinkedIn:true});
  await linkPage(h);
  h.env.TAKT_CLOUD_QUEUE_MINUTES='60';
  const tick=(args={},owner='alice')=>h.read('/mcp',{jsonrpc:'2.0',method:'tools/call',id:1,
    params:{name:'run_due_queue',arguments:args}},{owner});
  assert.equal((await tick({},'bob')).error.code,-32602);
  assert.equal((await tick({now:due})).result.isError,true);
  assert.equal((await tick()).result.structuredContent.examined.linkedin,0);
  h.setTime(now+6*minute);
  const input=await h.plan({provider:'linkedin',body:'ForgeIdeas (Test)'});
  const personal=await h.read(linkedin+'preview',input);
  assert.equal(personal.canSchedule,false);
  const review=await h.read(linkedin+'preview',{...input,organizationId:'123'});
  assert.equal(review.hourly,true);
  assert.equal(review.canSchedule,true);
  assert.equal((await h.read(linkedin+'schedule',confirm(review.id))).state,'scheduled');
  if(cancel)await h.read(linkedin+'cancel',confirm(review.id));
  await tick();
  assert.equal(h.writes.length,0);
  h.setTime(due);
  assert.equal((await tick()).result.structuredContent.examined.linkedin,cancel?0:1);
  assert.equal((await tick()).result.structuredContent.examined.linkedin,0);
  assert.equal(h.writes.length,cancel?0:1);
  if(!cancel)assert.equal(h.writes[0].author,'urn:li:organization:123');
});
