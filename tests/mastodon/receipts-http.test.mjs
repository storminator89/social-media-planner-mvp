import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter} from '../data/support.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {createMastodonCipher} from '../../modules/mastodon/cipher.mjs';
import {MastodonStore} from '../../modules/mastodon/store.mjs';
import {MastodonPublishingGrantStore} from '../../modules/mastodon/publishing-grant-store.mjs';
import {handleHostedPublishing} from '../../modules/mastodon/publishing-hosted.mjs';

const origin='https://planner.example',instance='https://kanoa.de',owner='alice',siteId='fixture';
const prefix='/api/providers/mastodon/publishing/';
const migrations=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const account='studio',subject='42',accessToken='fixture-mastodon-write-token',clientSecret='fixture-client-secret';
const text='Kanalversion 🌱 Am Samstag pflanzen wir im Innenhof.',base='Gemeinsamer Text für alle Kanäle.';
const fields={text,visibility:'public',sensitive:false,spoilerText:''};
const first='innenhof-termin',second='garten-termin';
const source=(postId=first,revision=1)=>({postId,channelId:'mastodon',revision});
const approval=plan=>({confirmedReviewId:plan.reviewId,explicitAction:'publish_now'});
const empty={receipts:[],hasMore:false};
const start=Date.parse('2030-07-14T09:30:01.123Z');

function post(id,body) {
  return {id,stage:'draft',body:base,scheduleBinding:null,variants:[
    {id:id+'-mastodon',channelId:'mastodon',inheritsBody:false,body},
    {id:id+'-x',channelId:'x',inheritsBody:true}
  ]};
}

async function fixture(t) {
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repository=new PlannerRepository(DB);
  await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},
    channels:['mastodon','x'].map(id=>({id,platform:id,name:id,postingSchedule:null})),
    posts:[post(first,text),post(second,text)]});
  const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,7).toString('base64')}});
  const cipher=await createMastodonCipher(keyring);
  const context={provider:'mastodon',siteId,ownerId:owner,instance};
  const profile=new MastodonStore(DB,cipher,{...context,callback:origin+'/api/providers/mastodon/oauth/callback',scope:'profile'});
  const scope='profile write:statuses';
  const grants=new MastodonPublishingGrantStore(DB,cipher,{...context,callback:origin+prefix+'oauth/callback',scope,purpose:'publishing'});
  await profile.write(null,{phase:'linked',subject,acct:account});
  await grants.write(null,{phase:'linked',subject,scope,purpose:'publishing',accessToken,clientId:'fixture-client',clientSecret});
  const env={DB,TAKT_MASTODON_ENABLED:'true',TAKT_MASTODON_OWNER_ID:owner,TAKT_MASTODON_PUBLISHING_ENABLED:'true',
    TAKT_MASTODON_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,instance}),TAKT_MASTODON_KEYRING_JSON:keyring};
  const calls=[],writes=[],errors=[];
  const controls={unknown:false,afterVerify:null,afterWrite:null,now:start};
  t.after(()=>assert.deepEqual(errors,[]));
  const fetchImpl=async request=>{
    const url=new URL(request.url);
    const reply=body=>{
      const response=Response.json(body);
      Object.defineProperty(response,'url',{value:request.url});
      return response;
    };
    calls.push(url.pathname);
    try {
      assert.equal(url.origin,instance);
      assert.equal(request.headers.get('oai-authenticated-user-id'),null);
      assert.equal(request.headers.get('cookie'),null);
      if(url.pathname==='/oauth/revoke') {
        assert.equal(request.method,'POST');
        assert.equal(new URLSearchParams(await request.text()).get('token'),accessToken);
        return reply({});
      }
      assert.equal(request.headers.get('authorization'),'Bearer '+accessToken);
      if(url.pathname==='/api/v1/accounts/verify_credentials') {
        assert.equal(request.method,'GET');
        await controls.afterVerify?.();
        return reply({id:subject,acct:account});
      }
      assert.equal(url.pathname,'/api/v1/statuses');
      assert.equal(request.method,'POST');
      const body=Object.fromEntries(new URLSearchParams(await request.text()));
      assert.deepEqual(Object.keys(body).sort(),['sensitive','spoiler_text','status','visibility']);
      writes.push(body);
      await controls.afterWrite?.();
    } catch(error) { errors.push(error.message); throw error; }
    if(controls.unknown) throw Error('Response lost after the status was sent');
    return reply({id:String(3000+writes.length),account:{id:subject},visibility:writes.at(-1).visibility,
      url:'https://untrusted.example/status',content:'Provider response must not appear in the receipt'});
  };
  async function call(path,body,status=200,headers={}) {
    const request=new Request(origin+prefix+path,{method:body?'POST':'GET',headers:{
      'oai-authenticated-user-id':owner,Origin:origin,'X-Planner-Request':'1','Content-Type':'application/json',...headers},
      body:body?JSON.stringify(body):undefined});
    const response=await handleHostedPublishing(request,env,{fetchImpl,clock:()=>controls.now});
    const value=await response.json();
    assert.equal(response.status,status,path+' '+JSON.stringify(value));
    assert.match(response.headers.get('cache-control'),/no-store/);
    const data=JSON.stringify(value);
    assert.ok(!data.includes(accessToken)&&!data.includes(clientSecret));
    return value;
  }
  async function preview(ref=source(),changes={}) {
    const input={...fields,...changes,source:ref};
    const plan=await call('preview',input);
    assert.deepEqual(plan.source,ref);
    assert.equal(plan.account,account);
    assert.equal(plan.text,input.text);
    assert.equal(plan.visibility,input.visibility);
    assert.match(plan.reviewId,/^[a-f0-9]{64}$/);
    return plan;
  }
  async function edit(id,body) {
    const saved=await repository.load(owner);
    saved.posts.find(item=>item.id===id).variants.find(v=>v.channelId==='mastodon').body=body;
    return repository.save(owner,saved);
  }
  return {DB,repository,env,calls,writes,controls,call,preview,edit,profile,grants};
}

function receipt(id,overrides={}) {
  assert.match(id,/^[a-f0-9]{64}$/);
  return {id,provider:'mastodon',postId:first,channelId:'mastodon',account,state:'published',
    recordedAt:new Date(start).toISOString(),sourceMatches:true,visibility:'public',
    remoteUrl:instance+'/@studio/3001',...overrides};
}

test('a planner publication stores its encrypted source and returns a minimal durable receipt',async t=>{
  const f=await fixture(t);
  const plan=await f.preview();
  assert.deepEqual(await f.call('history'),empty);
  assert.deepEqual(f.calls,[]);
  const result=await f.call('submit',approval(plan));
  const row=receipt(result.receiptId);
  assert.notEqual(plan.reviewId,row.id);
  assert.deepEqual(result,{state:'published',providerId:'3001',receiptId:row.id});
  assert.deepEqual(f.writes,[{status:text,visibility:'public',sensitive:'false',spoiler_text:''}]);
  const stored=f.DB.sql.prepare('SELECT planner_source, planner_recorded_at FROM mastodon_publications').get();
  assert.equal(stored.planner_recorded_at,start);
  assert.deepEqual(Object.keys(JSON.parse(stored.planner_source)).sort(),['data','iv','k','v']);
  for(const value of [first,text,account,accessToken,clientSecret]) assert.ok(!stored.planner_source.includes(JSON.stringify(value)));
  assert.deepEqual(await f.call('history'),{receipts:[row],hasMore:false});
  assert.deepEqual(await f.call('receipt/'+row.id),row);
  await f.edit(second,'Termin für eine andere Gruppe.');
  assert.deepEqual(await f.call('receipt/'+row.id),row);
  await f.edit(first,'Korrektur des ursprünglichen Beitrags.');
  assert.deepEqual(await f.call('history'),{receipts:[{...row,sourceMatches:false}],hasMore:false});
  assert.deepEqual(f.calls,['/api/v1/accounts/verify_credentials','/api/v1/statuses']);
});

test('a planned post keeps its inherited text receipt across rescheduling but not variant replacement',async t=>{
  const f=await fixture(t);
  const state=await f.repository.load(owner);
  const selected=state.posts.find(item=>item.id===first);
  const variant=selected.variants.find(item=>item.channelId==='mastodon');
  variant.inheritsBody=true;
  selected.stage='planned';
  async function save(scheduledAt) {
    selected.scheduledAt=scheduledAt;
    for(const entry of selected.variants) Object.assign(entry,{status:'planned',scheduledAt});
    state.revision=(await f.repository.save(owner,state)).revision;
  }
  await save('2031-02-14T08:30:00.000Z');
  const plan=await f.preview(source(first,state.revision),{text:base,visibility:'direct'});
  const {receiptId}=await f.call('submit',approval(plan));
  const row=receipt(receiptId,{visibility:'direct'});
  assert.equal(f.writes[0].status,base);
  selected.title='Neuer Veranstaltungstermin';
  await save('2031-03-14T08:30:00.000Z');
  assert.deepEqual(await f.call('receipt/'+receiptId),row);
  variant.id='replacement-mastodon';
  await save(selected.scheduledAt);
  assert.deepEqual(await f.call('receipt/'+receiptId),{...row,sourceMatches:false});
});

test('wrong version, text, channel or post and a stale approval never publish',async t=>{
  const f=await fixture(t);
  for(const bad of [{text:base},{text:text+' '},{source:source(first,0)},{source:source('missing')},
    {source:{...source(),channelId:'x'},text:base}]) {
    const error=await f.call('preview',{...fields,source:source(),...bad},409);
    assert.equal(error.error,'SOURCE_CHANGED');
  }
  const plan=await f.preview();
  await f.edit(first,'Der Termin wurde verlegt.');
  assert.equal((await f.call('submit',approval(plan),409)).error,'SOURCE_CHANGED');
  assert.deepEqual(f.calls,[]);
  assert.deepEqual(await f.call('history'),empty);
});

test('a concurrent planner edit during account verification stops the status write',async t=>{
  const f=await fixture(t);
  const plan=await f.preview();
  f.controls.afterVerify=()=>f.edit(first,'Änderung während der Kontoprüfung.');
  assert.equal((await f.call('submit',approval(plan),409)).error,'SOURCE_CHANGED');
  assert.deepEqual(f.calls,['/api/v1/accounts/verify_credentials']);
  assert.deepEqual(await f.call('history'),empty);
});

test('old approval cannot switch to an identical variant on a second post or expose its receipt',async t=>{
  const f=await fixture(t);
  const a=await f.preview(),b=await f.preview(source(second));
  assert.notEqual(a.reviewId,b.reviewId);
  assert.equal((await f.call('submit',approval(a),409)).error,'NEW_PREVIEW_REQUIRED');
  assert.deepEqual(f.calls,[]);
  const {receiptId}=await f.call('submit',approval(b));
  const row=receipt(receiptId,{postId:second});
  assert.deepEqual(await f.call('history'),{receipts:[row],hasMore:false});
  const duplicate=await f.call('preview',{...fields,source:source()},409);
  assert.equal(duplicate.error,'ALREADY_ATTEMPTED');
  assert.ok(!Object.hasOwn(duplicate,'receiptId'));
  for(const visibility of ['public','unlisted','private','direct']) {
    const blocked=await f.call('preview',{...fields,visibility,source:source(second)},409);
    assert.equal(blocked.error,'ALREADY_ATTEMPTED');
    assert.equal(blocked.receiptId,receiptId);
  }
  assert.equal(f.writes.length,1);
});

test('uncertain delivery stays fenced after edits and visibility changes, including beyond the provider retry window',async t=>{
  const f=await fixture(t);
  f.controls.unknown=true;
  let pending;
  f.controls.afterWrite=async()=>{
    const history=await f.call('history');
    pending=history.receipts[0];
    assert.deepEqual(pending,receipt(pending.id,{state:'unconfirmed',visibility:'private',remoteUrl:null}));
    const blocked=await f.call('preview',{...fields,source:source()},409);
    assert.deepEqual(blocked,{error:'ALREADY_ATTEMPTED',receiptId:pending.id});
  };
  const plan=await f.preview(source(),{visibility:'private'});
  const failed=await f.call('submit',approval(plan),409);
  assert.equal(failed.error,'PUBLICATION_UNCONFIRMED');
  const row=receipt(failed.receiptId,{state:'unconfirmed',visibility:'private',remoteUrl:null});
  assert.deepEqual(pending,row);
  assert.deepEqual(await f.call('history'),{receipts:[row],hasMore:false});
  assert.deepEqual(await f.call('receipt/'+row.id),row);
  f.controls.now+=3600001;
  await f.call('submit',approval(plan),409);
  const duplicate=await f.call('preview',{...fields,source:source()},409);
  assert.equal(duplicate.error,'ALREADY_ATTEMPTED');
  assert.equal(duplicate.receiptId,row.id);
  const next='Neuer Text, aber weiterhin derselbe Beitrag.';
  const {revision}=await f.edit(first,next);
  const changed=await f.call('preview',{...fields,text:next,source:source(first,revision)},409);
  assert.deepEqual(changed,{error:'ALREADY_ATTEMPTED',receiptId:row.id});
  assert.deepEqual(await f.call('history'),{receipts:[{...row,sourceMatches:false}],hasMore:false});
  assert.equal(f.writes.length,1);
});

test('profile changes while consent is pending cannot publish with another account',async t=>{
  const f=await fixture(t);
  const plan=await f.preview();
  await f.profile.write(await f.profile.read(),{phase:'linked',subject:'77',acct:'other'});
  assert.equal((await f.call('submit',approval(plan),409)).error,'SEPARATE_PUBLISHING_GRANT_REQUIRED');
  assert.deepEqual(await f.call('history'),empty);
  assert.deepEqual(f.calls,[]);
});

test('receipt reads remain owner-bound after separate write grant revocation and never require a provider call',async t=>{
  const f=await fixture(t);
  const approved=await f.preview();
  const result=await f.call('submit',approval(approved));
  const row=receipt(result.receiptId);
  const path='receipt/'+row.id;
  for(const route of ['history',path]) {
    await f.call(route,{},405);
    for(const headers of [{'oai-authenticated-user-id':'another'},{Origin:'https://other.example'},
      {'Sec-Fetch-Site':'cross-site'},{'X-Planner-Request':'0'}]) {
      const denied=await f.call(route,null,403,headers);
      assert.ok(!JSON.stringify(denied).includes(row.id));
    }
  }
  await f.call('receipt/'+'a'.repeat(64),null,404);
  const profile=await f.profile.read();
  await f.call('revoke',{consent:'revoke-kanoa-publishing-v1'});
  assert.equal((await f.grants.read()).value.phase,'revoked');
  assert.deepEqual(await f.profile.read(),profile);
  assert.equal((await f.call('preview',{...fields,source:source()},409)).error,'SEPARATE_PUBLISHING_GRANT_REQUIRED');
  assert.deepEqual(await f.call(path),row);
  delete f.env.TAKT_MASTODON_PUBLISHING_ENABLED;
  assert.deepEqual(await f.call('history'),{receipts:[row],hasMore:false});
  assert.deepEqual(f.calls,['/api/v1/accounts/verify_credentials','/api/v1/statuses','/oauth/revoke']);
});

test('an unreadable pending receipt is never reported as an empty history',async t=>{
  const f=await fixture(t);
  f.controls.unknown=true;
  const plan=await f.preview();
  const {receiptId}=await f.call('submit',approval(plan),409);
  f.env.TAKT_MASTODON_KEYRING_JSON=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,9).toString('base64')}});
  for(const path of ['history','receipt/'+receiptId]) {
    assert.deepEqual(await f.call(path,null,503),{error:'RECEIPTS_UNAVAILABLE'});
  }
  assert.equal(f.writes.length,1);
});

test('a standalone status has no planner association even if its text equals a saved variant',async t=>{
  const f=await fixture(t);
  const plan=await f.call('preview',fields);
  assert.ok(!Object.hasOwn(plan,'source'));
  assert.deepEqual(await f.call('submit',approval(plan)),{state:'published',providerId:'3001'});
  assert.deepEqual(await f.call('history'),empty);
  await f.call('receipt/'+plan.reviewId,null,404);
  const duplicate=await f.call('preview',{...fields,source:source()},409);
  assert.equal(duplicate.error,'ALREADY_ATTEMPTED');
  assert.ok(!Object.hasOwn(duplicate,'receiptId'));
  assert.equal(f.writes.length,1);
});

test('history limits the newest results to 100 and keeps older receipts addressable after planner deletion',async t=>{
  const f=await fixture(t);
  const ids=[];
  const state=await f.repository.load(owner);
  for(let i=0;i<101;i++) {
    // Keep the first draft active as the later attempts push its receipt
    // beyond the most recent page. Delete all other drafts as we go.
    const id='reihe-'+i,body='Wochenbericht '+i;
    state.posts=i===0?[post(id,body)]:[state.posts[0],post(id,body)];
    const {revision,posts}=await f.repository.save(owner,state);
    // Keep the original creation instant, just as a reloaded planner does.
    if (i===0) state.posts[0]=posts.find(item=>item.id===id);
    state.revision=revision;
    f.controls.now+=1000;
    const plan=await f.preview(source(id,revision),{text:body,visibility:'unlisted'});
    const {receiptId}=await f.call('submit',approval(plan));
    ids.unshift(receiptId);
    if(i===99) assert.equal((await f.call('history')).hasMore,false);
  }
  const history=await f.call('history');
  assert.equal(history.hasMore,true);
  assert.deepEqual(history.receipts.map(row=>row.id),ids.slice(0,100));
  assert.equal(history.receipts[0].sourceMatches,true);
  assert.ok(history.receipts.slice(1).every(row=>!row.sourceMatches));
  const firstReceipt=receipt(ids.at(-1),{postId:'reihe-0',visibility:'unlisted',recordedAt:new Date(start+1000).toISOString(),sourceMatches:true});
  assert.deepEqual(await f.call('receipt/'+ids.at(-1)),firstReceipt);
  assert.deepEqual(await f.call('receipt/'+ids.at(-2)),
    receipt(ids.at(-2),{postId:'reihe-1',visibility:'unlisted',remoteUrl:instance+'/@studio/3002',recordedAt:new Date(start+2000).toISOString(),sourceMatches:false}));
  const active=await f.call('current/'+state.revision);
  assert.equal(active.hasMore,false);
  assert.equal(active.receipts.length,2);
  assert.deepEqual(active.receipts.find(row=>row.postId==='reihe-0'),firstReceipt);
  assert.deepEqual(active.receipts.find(row=>row.postId==='reihe-100'),history.receipts[0]);
  await f.call('current/'+(state.revision-1),null,409);
  for(const key of ['0.1','+1','01','-1','9007199254740992',''])await f.call('current/'+key,null,400);
  await f.call('current/'+state.revision,null,403,{'oai-authenticated-user-id':'another'});
  await f.call('current/'+state.revision,{},405);
  assert.equal(f.writes.length,101);
});

test('Inbox uses the separate Mastodon write grant only for its linked profile and public replies',async t=>{
  const {env,grants}=await fixture(t);
  const {handleCommunityInbox}=await import('../../modules/social/community-inbox.mjs');
  const path=origin+'/api/providers/community/comments';
  const headers={'oai-authenticated-user-id':owner,'X-Planner-Request':'1',Origin:origin,'Content-Type':'application/json'};
  const calls=[];
  const transport=async req=>{
    const url=new URL(req.url);
    const reply=data=>{const res=Response.json(data);Object.defineProperty(res,'url',{value:req.url});return res};
    calls.push({path:url.pathname,token:req.headers.get('authorization'),body:await req.text()});
    const created_at=new Date(start-60000).toISOString();
    if(url.pathname.endsWith('/verify_credentials'))return reply({id:subject});
    if(url.pathname.endsWith('/context'))return reply({descendants:[{id:'12',visibility:'public',in_reply_to_id:'11',created_at,content:'Hallo'}]});
    if(req.method==='GET')return reply([{id:'11',visibility:'public',account:{id:subject},replies_count:1,content:'Post',created_at}]);
    return reply({account:{id:subject},id:'13',in_reply_to_id:'12',visibility:'public'});
  };
  const options={clock:()=>start,transport};
  const read=async()=>await (await handleCommunityInbox(new Request(path+'?provider=mastodon',{headers}),env,options)).json();
  const data=await read();
  assert.equal(data.canPublish,true);
  const body={provider:'mastodon',postId:'11',commentId:'12',text:'Antwort',replyTag:data.posts[0].comments[0].replyTag};
  const send=()=>handleCommunityInbox(new Request(path+'/reply',{method:'POST',headers,body:JSON.stringify(body)}),env,options);
  assert.deepEqual(await (await send()).json(),{state:'published'});
  assert.equal(calls.length,6);
  assert.ok(calls.slice(0,4).every(c=>!c.token));
  assert.ok(calls.slice(4).every(c=>c.token==='Bearer '+accessToken));
  assert.equal(new URLSearchParams(calls.at(-1).body).get('in_reply_to_id'),'12');
  const prior=await grants.read();
  await grants.write(prior,{...prior.value,subject:'999'});
  assert.equal((await read()).canPublish,false);
  assert.equal((await send()).status,403);
});
