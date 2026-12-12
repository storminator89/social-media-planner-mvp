import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {D1TestAdapter} from '../data/support.mjs';
import {createMastodonCipher} from '../../modules/mastodon/cipher.mjs';
import {MastodonPublishingLedger} from '../../modules/mastodon/publishing-ledger.mjs';
import {createPublicationCandidate,preparePublication} from '../../modules/mastodon/publishing-preparation.mjs';

const directory = new URL('../../drizzle/',import.meta.url);
const {entries} = JSON.parse(readFileSync(new URL('meta/_journal.json',directory),'utf8'));
const migration = '0033_mastodon_planner_receipts';
const context = {siteId:'takt',ownerId:'owner'};
const versions = {revision:3,profileVersion:7,grantVersion:11};
const id = char => char.repeat(64);
const args = (reviewId,ownerId=context.ownerId) => ({ownerId,reviewId,state:'outcome_unknown'});
const finish = (ledger,reviewId) => ledger.finish({...args(reviewId),state:'published',providerId:'1234'});
const cipher = await createMastodonCipher(JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}));
const source = {postId:'private-planner-post',channelId:'mastodon',label:'Private profile'};
const ref = {...versions,envelope:await cipher.seal(context,1,source),recordedAtMs:1796000000000,
  sourceHash:id('a'),postKey:id('b'),postId:source.postId};

function apply(db,tag) {
  const sql = readFileSync(new URL(tag+'.sql',directory),'utf8');
  for (const statement of sql.split('--> statement-breakpoint')) db.sql.prepare(statement).run();
}

function seed(db,{siteId,ownerId}) {
  db.sql.prepare("INSERT OR IGNORE INTO planner_profiles(owner_id,revision,updated_at) VALUES (?,?,'2026-01-02')")
    .run(ownerId,versions.revision);
  db.sql.prepare("INSERT INTO mastodon_oauth_attempts VALUES (?,?,?,'fixture-profile')").run(siteId,ownerId,versions.profileVersion);
  db.sql.prepare("INSERT INTO mastodon_publishing_grants VALUES (?,?,?,'fixture-grant')").run(siteId,ownerId,versions.grantVersion);
}

function fixture(t,{migrate=true}={}) {
  const db=new D1TestAdapter({through:1});
  t.after(()=>db.sql.close());
  const index=entries.findIndex(entry=>entry.tag===migration);
  assert.equal(index,32);
  assert.equal(entries[index].idx,index);
  assert.ok(entries[index].when>entries[index-1].when);
  for (const {tag} of entries.slice(1,index)) apply(db,tag);
  if(migrate) apply(db,migration);
  seed(db,context);
  return db;
}

test('hosted migration keeps legacy attempts and standalone fences, with indexed scoped receipt lookups',async t=>{
  const db=fixture(t,{migrate:false});
  const ledger=new MastodonPublishingLedger(db,context);
  assert.equal(await ledger.reserve(args(id('1'))),true);
  await finish(ledger,id('1'));
  assert.equal(await ledger.reserve(args(id('2'))),true);
  const before=db.sql.prepare('SELECT * FROM mastodon_publications ORDER BY review_id').all();
  apply(db,migration);
  const after=db.sql.prepare('SELECT * FROM mastodon_publications ORDER BY review_id').all();
  assert.deepEqual(after.map(row=>({...row})),before.map(row=>({...row,planner_source:null,planner_recorded_at:null,
    planner_variant:null,planner_key:null})));
  assert.equal(await ledger.reserve(args(id('2'))),false);
  await finish(ledger,id('2'));
  assert.equal(await ledger.reserve(args(id('3'))),true);
  assert.equal((await ledger.read(args(id('1')))).provider_id,'1234');
  assert.deepEqual(await ledger.listReceipts(),[]);
  assert.equal(await ledger.getReceipt(id('3')),null);
  assert.deepEqual(db.sql.prepare('PRAGMA foreign_key_check').all(),[]);
  const indexes=db.sql.prepare('PRAGMA index_list(mastodon_publications)').all();
  for (const [suffix,unique,columns] of [
    ['receipts',0,[['planner_recorded_at',1],['review_id',0]]],
    ['variant',1,[['planner_variant',0]]],
    ['pending',0,[['planner_key',0]]],
  ]) {
    const name='mastodon_publications_planner_'+suffix;
    const index=indexes.find(x=>x.name===name);
    assert.equal(index.partial,1);
    assert.equal(index.unique,unique);
    const keys=db.sql.prepare('PRAGMA index_xinfo('+name+')').all().filter(x=>x.key);
    assert.deepEqual(keys.map(x=>[x.name,x.desc]),[['site_id',0],['owner_id',0],...columns]);
  }
});

test('only complete sealed receipts with valid opaque keys and millisecond timestamps can be written',async t=>{
  const db=fixture(t);
  const save=db.sql.prepare(`INSERT INTO mastodon_publications
    (site_id,owner_id,review_id,state,planner_source,planner_recorded_at,planner_variant,planner_key)
    VALUES ('takt','owner',?,'outcome_unknown',?,?,?,?)`);
  const insert=(values={})=>{
    const {envelope,recordedAtMs,sourceHash,postKey}={...ref,...values};
    save.run(id('1'),envelope,recordedAtMs,sourceHash,postKey);
  };
  const sealed=JSON.parse(ref.envelope);
  for(const envelope of [null,'','{',JSON.stringify(source),Buffer.from(ref.envelope),ref.envelope+'\0tail',
    '{"k":"other",'+ref.envelope.slice(1),JSON.stringify({...sealed,extra:source.postId}),
    ...[{v:'1'},{k:''},{iv:'bad'},{data:null},{data:'?'.repeat(24)}].map(patch=>JSON.stringify({...sealed,...patch}))]) {
    assert.throws(()=>insert({envelope}),/CHECK constraint/);
  }
  for(const recordedAtMs of [null,-1,1.5,'NaN',8640000000000001]) assert.throws(()=>insert({recordedAtMs}),/CHECK constraint/);
  for(const key of ['sourceHash','postKey']) {
    for(const invalid of [null,'',id('Z'),id('g'),id('a')+'0',id('1')+'\0tail']) assert.throws(()=>insert({[key]:invalid}),/CHECK constraint/);
  }
  insert();
  const ledger=new MastodonPublishingLedger(db,context);
  const row=await ledger.getReceipt(id('1'));
  assert.deepEqual(await cipher.open(context,1,row.planner_source),source);
  assert.doesNotMatch(JSON.stringify(row),/private-planner-post|Private profile/);
  for(const invalid of [{revision:-1},{grantVersion:0},{profileVersion:0},{recordedAtMs:1.5},{sourceHash:null},{postKey:'test'},{postId:''}]) {
    assert.throws(()=>new MastodonPublishingLedger(db,context,{...ref,...invalid}),/LEDGER_RECEIPT_INVALID/);
  }
  await assert.rejects(ledger.listReceipts(-1),/LEDGER_LIMIT_INVALID/);
  await assert.rejects(ledger.getReceipt('invalid'),/LEDGER_OWNER_OR_REVIEW_INVALID/);
  await assert.rejects(ledger.findAttempt({...ref,reviewId:id('1'),sourceHash:'bad'}),/LEDGER_RECEIPT_INVALID/);
});

test('reservation fences all three versions even when they change after authorization, before provider calls',async t=>{
  const db=fixture(t);
  seed(db,{...context,siteId:'another'});
  seed(db,{...context,ownerId:'another'});
  const plan=await preparePublication({ownerId:context.ownerId,subject:'42',text:'Beitrag',visibility:'private',sensitive:false});
  const grant={ownerId:context.ownerId,subject:plan.subject,instance:plan.instance,phase:'linked',scopes:['write:statuses']};
  let sends=0;
  for (const [table,column] of [['planner_profiles','revision'],['mastodon_oauth_attempts','version'],['mastodon_publishing_grants','version']]) {
    const ledger=new MastodonPublishingLedger(db,context,ref);
    const modify=db.sql.prepare(`UPDATE ${table} SET ${column}=${column}+? WHERE owner_id='owner'`+
      (table==='planner_profiles'?'':" AND site_id='takt'"));
    const candidate=createPublicationCandidate({ledger,authorize:async()=>{modify.run(1);return true;},
      provider:{publish:async()=>{sends++;return {id:'123'};}}});
    await assert.rejects(candidate.execute({identity:context,grant,plan,confirmedReviewId:plan.reviewId,explicitAction:'publish_now'}),
      /ATTEMPT_ALREADY_EXISTS/);
    modify.run(-1);
    assert.equal(await ledger.read(args(plan.reviewId)),null);
  }
  assert.equal(sends,0);
});

test('a late manual confirmation blocks only the matching owner, post and Mastodon channel',async t=>{
  const db=fixture(t);
  seed(db,{...context,ownerId:'another'});
  const ledger=new MastodonPublishingLedger(db,context,ref);
  const save=db.sql.prepare(`INSERT INTO planner_manual_publications
    (owner_id,id,post_id,variant_id,channel_id,confirmed_at) VALUES (?,?,?,'variant',?,'2026-01-02')`);
  save.run('another','foreign',ref.postId,'mastodon');
  save.run('owner','other-post','different','mastodon');
  save.run('owner','other-channel',ref.postId,'facebook');
  save.run('owner','current',ref.postId,'mastodon');
  assert.equal(await ledger.reserve(args(id('1'))),false);
  assert.deepEqual(await ledger.listReceipts(),[]);
  db.sql.exec("DELETE FROM planner_manual_publications WHERE id='current'");
  assert.equal(await ledger.reserve(args(id('1'))),true);
  assert.ok(!JSON.stringify(await ledger.listReceipts()).includes(ref.postId));
});

test('concurrent attempts cannot bypass the variant or pending post fence with a different visibility or text',async t=>{
  const db=fixture(t);
  const first=new MastodonPublishingLedger(db,context,ref);
  const second=new MastodonPublishingLedger(db,context,ref);
  const changed=new MastodonPublishingLedger(db,context,{...ref,sourceHash:id('c')});
  const [a,b,c]=await Promise.all([first.reserve(args(id('1'))),second.reserve(args(id('2'))),changed.reserve(args(id('3')))]);
  assert.deepEqual([a,b,c],[true,false,false]);
  assert.equal((await changed.findAttempt({reviewId:id('3'),sourceHash:id('c'),postKey:ref.postKey})).review_id,id('1'));
  await finish(first,id('1'));
  assert.equal(await second.reserve(args(id('2'))),false);
  assert.equal(await changed.reserve(args(id('3'))),true);
  assert.equal(await changed.reserve(args(id('3'))),false);
  assert.equal((await first.listReceipts()).length,2);
});

test('attempt lookup prefers unresolved posts, then identical variants, then legacy reviews, always scoped to site and owner',async t=>{
  const db=fixture(t);
  const ledger=new MastodonPublishingLedger(db,context);
  const attempt={reviewId:id('1'),sourceHash:ref.sourceHash,postKey:ref.postKey};
  assert.equal(await ledger.findAttempt(attempt),null);
  await ledger.reserve(args(attempt.reviewId));
  assert.equal((await ledger.findAttempt(attempt)).review_id,attempt.reviewId);
  const linked=new MastodonPublishingLedger(db,context,ref);
  assert.equal(await linked.reserve(args(id('2'))),true);
  await finish(linked,id('2'));
  assert.equal((await ledger.findAttempt(attempt)).review_id,id('2'));
  const next=new MastodonPublishingLedger(db,context,{...ref,sourceHash:id('c'),recordedAtMs:ref.recordedAtMs+1});
  assert.equal(await next.reserve(args(id('3'))),true);
  assert.deepEqual({...await ledger.findAttempt(attempt)},{site_id:'takt',owner_id:'owner',review_id:id('3'),
    provider_id:null,state:'outcome_unknown',planner_source:ref.envelope,planner_recorded_at:ref.recordedAtMs+1,
    planner_variant:id('c'),planner_key:ref.postKey});
  for(const other of [{...context,siteId:'another'},{...context,ownerId:'another'}]){
    seed(db,other);
    const isolated=new MastodonPublishingLedger(db,other,ref);
    assert.deepEqual(await isolated.listReceipts(),[]);
    assert.equal(await isolated.getReceipt(id('2')),null);
    assert.equal(await isolated.findAttempt(attempt),null);
    assert.equal(await isolated.reserve(args(id('2'),other.ownerId)),true);
  }
  const receipts=await ledger.listReceipts();
  assert.deepEqual(receipts.map(r=>r.review_id),[id('3'),id('2')]);
  assert.equal(receipts[1].provider_id,'1234');
  assert.deepEqual(await ledger.listReceipts(1),[await ledger.getReceipt(id('3'))]);
});
