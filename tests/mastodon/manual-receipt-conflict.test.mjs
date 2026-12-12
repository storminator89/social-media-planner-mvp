import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {D1TestAdapter} from '../data/support.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {MANUAL_PUBLICATION_PATH} from '../../modules/data/manual-publication.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {createMastodonCipher} from '../../modules/mastodon/cipher.mjs';
import {attemptKeys,receiptReservation} from '../../modules/mastodon/planner-receipts.mjs';
import {requireMastodonSource} from '../../modules/mastodon/planner-source.mjs';
import {MastodonPublishingLedger} from '../../modules/mastodon/publishing-ledger.mjs';

const origin='https://planner.example',owner='alice',siteId='fixture',channelId='mastodon',postId='day';
const config={siteOrigin:origin,siteId,instance:'https://kanoa.de'};
const context={siteId,ownerId:owner};
const draftText='Kanalversion 🪴';
const manual={postId,channelId,expectedPlannerRevision:1,url:null};
const reviewId='a'.repeat(64);
const clock=()=>1796000000000;
const cipher=await createMastodonCipher(JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,5).toString('base64')}}));
const initial=()=>({schemaVersion:3,revision:0,settings:{timezone:'UTC'},
  channels:['mastodon','x'].map(id=>({id,platform:id,name:id,postingSchedule:null})),
  posts:[postId,'another'].map(id=>({id,stage:'draft',scheduleBinding:null,body:'Gemeinsamer Text',
    variants:[{id:id+'-mastodon',channelId,body:draftText,inheritsBody:false},{id:id+'-x',channelId:'x',inheritsBody:true}]}))});

async function fixture(t) {
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const name of ['0009_mastodon_oauth','0010_mastodon_publishing','0015_manual_publications','0033_mastodon_planner_receipts']) {
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+name+'.sql',import.meta.url),'utf8'));
  }
  const repository=new PlannerRepository(DB);
  for (const id of [owner,'bob']) await repository.save(id,initial());
  DB.sql.prepare("INSERT INTO mastodon_oauth_attempts VALUES (?,?,1,'profile')").run(siteId,owner);
  DB.sql.prepare("INSERT INTO mastodon_publishing_grants VALUES (?,?,2,'grant')").run(siteId,owner);
  const source=await requireMastodonSource(DB,owner,{postId,channelId,revision:1},draftText);
  const keys=await attemptKeys(context,source,reviewId);
  const ledger=new MastodonPublishingLedger(DB,context,await receiptReservation(cipher,context,keys,{
    source,acct:'studio',audience:'private',grantVersion:2,profileVersion:1,recordedAtMs:clock()
  }));
  const reserve=()=>ledger.reserve({ownerId:owner,reviewId,state:'outcome_unknown'});
  const finish=()=>ledger.finish({ownerId:owner,reviewId,state:'published',providerId:'1234'});
  const env={DB,TAKT_MASTODON_OWNER_ID:owner,TAKT_MASTODON_CONFIGURATION:JSON.stringify(config)};
  const handler=createSitesHandler({clock,oauthTransport:()=>assert.fail('Only local ledger queries are permitted')});
  async function confirm(body=manual,{user=owner,runtime=env}={}) {
    const request=new Request(origin+MANUAL_PUBLICATION_PATH,{method:'POST',headers:{
      'oai-authenticated-user-id':user,Origin:origin,'X-Planner-Request':'1','Content-Type':'application/json'
    },body:JSON.stringify(body)});
    const response=await handler.fetch(request,runtime);
    return {status:response.status,body:await response.json()};
  }
  async function edit(apply) {
    const state=await repository.load(owner);
    const post=state.posts.find(item=>item.id===postId);
    apply(post,post.variants.find(item=>item.channelId===channelId));
    const {revision}=await repository.save(owner,state);
    return {...manual,expectedPlannerRevision:revision};
  }
  return {DB,env,confirm,reserve,finish,edit};
}

function conflict({status,body},code='MASTODON_RECEIPT_CONFLICT') {
  assert.equal(status,409);
  assert.equal(body.error.code,code);
  assert.doesNotMatch(JSON.stringify(body),/Kanalversion|studio|1234|[a-f0-9]{64}/);
}

test('a published variant blocks confirmation after unrelated edits but not after a channel text change',async t=>{
  const h=await fixture(t);
  assert.equal(await h.reserve(),true);
  await h.finish();
  conflict(await h.confirm());
  const changedBase=await h.edit(post=>{post.body='Anderer Basistext';post.title='Neue Überschrift';});
  conflict(await h.confirm(), 'REVISION_CONFLICT');
  conflict(await h.confirm(changedBase));
  const newText=await h.edit((_post,variant)=>{variant.body='Neue Fassung';});
  const created=await h.confirm(newText);
  assert.equal(created.status,201);
  assert.deepEqual(await h.confirm(newText),{status:200,body:created.body});
});

test('a replaced variant can be confirmed while a pending native attempt blocks all edits',async t=>{
  const h=await fixture(t);
  assert.equal(await h.reserve(),true);
  conflict(await h.confirm());
  const replacement=await h.edit((_post,variant)=>{variant.id='replacement';});
  conflict(await h.confirm(replacement));
  await h.finish();
  assert.equal((await h.confirm(replacement)).status,201);
});

test('manual confirmation and native reservation are mutually exclusive in both write orders',async t=>{
  for (const nativeFirst of [true,false]) {
    const h=await fixture(t);
    if(nativeFirst) {
      const batch=h.DB.batch.bind(h.DB);
      h.DB.batch=async statements=>{
        h.DB.batch=batch;
        // Simulate a native claim between the source hash read and manual INSERT.
        assert.equal(await h.reserve(),true);
        return batch(statements);
      };
      conflict(await h.confirm());
    }else{
      assert.equal((await h.confirm()).status,201);
      assert.equal(await h.reserve(),false);
    }
    const count=table=>h.DB.sql.prepare('SELECT count(*) AS n FROM '+table).get().n;
    assert.equal(count('mastodon_publications'),Number(nativeFirst));
    assert.equal(count('planner_manual_publications'),Number(!nativeFirst));
  }
});

test('a planner save between reading the variant and committing a receipt cannot reuse the old text hash',async t=>{
  const h=await fixture(t);
  const batch=h.DB.batch.bind(h.DB);
  let edited;
  h.DB.batch=async statements=>{
    h.DB.batch=batch;
    edited=await h.edit((_post,variant)=>{variant.body='Nach der Freigabe bearbeitet';});
    return batch(statements);
  };
  conflict(await h.confirm(),'REVISION_CONFLICT');
  assert.equal(h.DB.sql.prepare('SELECT count(*) AS n FROM planner_manual_publications').get().n,0);
  assert.equal((await h.confirm(edited)).status,201);
});

test('an existing manual receipt remains replay-safe even if a native attempt was also recorded earlier',async t=>{
  const h=await fixture(t);
  await h.reserve();
  const prior=await h.confirm(manual,{runtime:{DB:h.DB}});
  assert.equal(prior.status,201);
  assert.deepEqual(await h.confirm(),{status:200,body:prior.body});
  conflict(await h.confirm({...manual,url:'https://example.com/changed'}),'MANUAL_RECEIPT_CONFLICT');
});

test('native checks apply only to the configured site, authenticated owner, post and channel',async t=>{
  const h=await fixture(t);
  await h.reserve();
  assert.equal((await h.confirm({...manual,channelId:'x'})).status,201);
  assert.equal((await h.confirm({...manual,postId:'another'})).status,201);
  assert.equal((await h.confirm(manual,{user:'bob'})).status,201);
  conflict(await h.confirm());
  for(const runtime of [
    {...h.env,TAKT_MASTODON_OWNER_ID:'bob'},
    {...h.env,TAKT_MASTODON_CONFIGURATION:'not-json'},
    ...[{siteOrigin:'https://other.example'},{instance:'https://other.example'},{siteId:'different'},{siteId:'bad/id'}]
      .map(change=>({...h.env,TAKT_MASTODON_CONFIGURATION:JSON.stringify({...config,...change})})),
  ]) {
    assert.equal((await h.confirm(manual,{runtime})).status,201);
    h.DB.sql.prepare('DELETE FROM planner_manual_publications WHERE owner_id=? AND post_id=? AND channel_id=?')
      .run(owner,postId,channelId);
  }
  conflict(await h.confirm());
});
