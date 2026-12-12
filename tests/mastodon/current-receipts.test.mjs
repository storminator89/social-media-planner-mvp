import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter} from '../data/support.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {MastodonPublishingLedger} from '../../modules/mastodon/publishing-ledger.mjs';
import {createMastodonCipher} from '../../modules/mastodon/cipher.mjs';
import {requireMastodonSource} from '../../modules/mastodon/planner-source.mjs';
import {attemptKeys,receiptReservation} from '../../modules/mastodon/planner-receipts.mjs';
import {currentMastodonReceipts} from '../../modules/mastodon/current-receipts.mjs';

const context={siteId:'studio',ownerId:'alice'};
const channelId='mastodon',owner=context.ownerId;
const cipher=await createMastodonCipher(JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,8).toString('base64')}}));
const hex=n=>n.toString(16).padStart(64,'0');
const initial=ids=>({schemaVersion:3,revision:0,settings:{timezone:'UTC'},
  channels:[channelId,'facebook'].map(id=>({id,platform:id,name:id,postingSchedule:null})),
  posts:ids.map(id=>({id,body:'Basis',stage:'draft',scheduleBinding:null,variants:[
    {id:id+'-m',channelId,inheritsBody:true},{id:id+'-f',channelId:'facebook',inheritsBody:true}]}))});

async function fixture(t,ids) {
  const db=new D1TestAdapter();
  t.after(()=>db.sql.close());
  for(const name of ['0010_mastodon_publishing','0015_manual_publications','0033_mastodon_planner_receipts']){
    db.sql.exec(readFileSync(new URL('../../drizzle/'+name+'.sql',import.meta.url),'utf8'));
  }
  const repo=new PlannerRepository(db);
  if(ids)await repo.save(owner,initial(ids));
  const ledger=new MastodonPublishingLedger(db,context);
  const bind=(postId,revision=1,text='Basis')=>requireMastodonSource(db,owner,{postId,channelId,revision},text);
  const read=(revision=1,ctx=context)=>currentMastodonReceipts(db,ctx,revision);
  // Populate historical observations directly, including rows for removed posts.
  async function record(source,n,{pending=false,time=n,scope=context}={}) {
    const keys=await attemptKeys(scope,source,hex(n));
    const {envelope}=await receiptReservation(cipher,scope,keys,{source,acct:'studio',audience:'private',
      grantVersion:1,profileVersion:1,recordedAtMs:time});
    db.sql.prepare(`INSERT INTO mastodon_publications
      (site_id,owner_id,review_id,state,provider_id,planner_source,planner_recorded_at,planner_variant,planner_key)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(scope.siteId,scope.ownerId,keys.reviewId,pending?'outcome_unknown':'published',
        pending?null:String(1000+n),envelope,time,source.sourceHash,keys.postKey);
  }
  return {db,repo,ledger,bind,read,record};
}

test('one receipt per active Mastodon post prioritizes unknown outcomes, exact versions, then newest earlier publications',async t=>{
  const {bind,record,read,ledger}=await fixture(t,['pending','exact','older','absent']);
  const pending=await bind('pending'),exact=await bind('exact'),older=await bind('older');
  await record({...pending,sourceHash:hex(100)},1,{pending:true});
  await record(pending,2);
  await record(exact,3);
  await record({...exact,sourceHash:hex(101)},4);
  await record({...older,sourceHash:hex(102)},5);
  await record({...older,sourceHash:hex(103)},6);
  await record({...older,sourceHash:hex(104)},7,{time:6});
  const rows=await read();
  assert.deepEqual(rows,await Promise.all([6,3,1].map(n=>ledger.getReceipt(hex(n)))));
});

test('moving an appointment keeps the matching receipt, changing the text or adding media keeps an unresolved attempt',async t=>{
  const {repo,bind,record,read}=await fixture(t,['move','edit','attach','archive','removed','other']);
  for (const [i,id] of ['move','edit','attach','archive','removed','other'].entries()){
    await record(await bind(id),i+1,{pending:id==='edit'||id==='attach'});
  }
  await record({...await bind('move'),sourceHash:hex(101)},7);
  const state=await repo.load(owner);
  const find=id=>state.posts.find(post=>post.id===id);
  const scheduledAt='2030-07-01T10:00:00.000Z';
  Object.assign(find('move'),{stage:'planned',scheduledAt});
  for(const v of find('move').variants)Object.assign(v,{status:'planned',scheduledAt});
  find('edit').body='Neue Fassung';
  find('attach').cover='forms';
  find('archive').stage='archived';
  find('other').variants=find('other').variants.filter(v=>v.channelId!==channelId);
  state.posts=state.posts.filter(post=>post.id!=='removed');
  const saved=await repo.save(owner,state);
  await assert.rejects(read(1),/MASTODON_SOURCE_CHANGED/);
  const rows=await read(saved.revision);
  assert.deepEqual(rows.map(row=>row.review_id),[3,2,1].map(hex));
  assert.deepEqual(rows.map(row=>row.state),['outcome_unknown','outcome_unknown','published']);
  saved.channels.find(c=>c.id===channelId).enabled=false;
  const disabled=await repo.save(owner,saved);
  assert.deepEqual(await read(disabled.revision),[]);
});

test('the site and owner scope applies to the winner and to the final encrypted row',async t=>{
  const {db,repo,bind,record,read,ledger}=await fixture(t,['shared']);
  await repo.save('bob',initial(['shared']));
  const source=await bind('shared');
  const scopes=[{...context,siteId:'another'},{...context,ownerId:'bob'}];
  for(const scope of scopes)await record(source,9,{scope,pending:true});
  assert.deepEqual(await read(),[]);
  await record(source,9);
  assert.deepEqual(await read(),[await ledger.getReceipt(hex(9))]);
  for(const scope of scopes){
    assert.deepEqual(await read(1,scope),[await new MastodonPublishingLedger(db,scope).getReceipt(hex(9))]);
  }
  db.sql.exec("UPDATE planner_channels SET platform='other' WHERE id='mastodon' AND owner_id='alice'");
  assert.deepEqual(await read(),[]);
});

test('empty profiles, invalid contexts, stale clients and a concurrent planner change are distinguished',async t=>{
  const {db,repo,read}=await fixture(t);
  assert.deepEqual(await read(0),[]);
  await assert.rejects(read(1),/MASTODON_SOURCE_CHANGED/);
  for(const value of [null,'1',-1,1.5,Number.MAX_SAFE_INTEGER+1])await assert.rejects(read(value));
  for(const ctx of [{},{...context,ownerId:''},{...context,siteId:'bad/site'}])await assert.rejects(read(0,ctx));
  await repo.save(owner,initial([]));
  assert.deepEqual(await read(),[]);
  await assert.rejects(read(0),/MASTODON_SOURCE_CHANGED/);
  await repo.save(owner,{...initial(['active']),revision:1});
  assert.deepEqual(await read(2),[]);
  const prepare=db.prepare.bind(db);
  t.mock.method(db,'prepare',sql=>{
    if(sql.includes('mastodon_publications'))db.sql.exec('UPDATE planner_profiles SET revision=revision+1');
    return prepare(sql);
  });
  await assert.rejects(read(2),/MASTODON_SOURCE_CHANGED/);
});

test('all 100 active receipts survive a full page of newer history with bounded reads and no writes',async t=>{
  const ids=Array.from({length:100},(_,i)=>'item-'+i);
  const {db,bind,record,read,ledger}=await fixture(t,ids);
  for (const [index,id] of ids.entries())await record(await bind(id),index+1);
  for (let n=101;n<=210;n++)await record({postId:'old-'+n,channelId,revision:1,sourceHash:hex(n)},n);
  assert.ok((await ledger.listReceipts(100)).every(row=>row.planner_recorded_at>100));
  const totals=()=>db.sql.prepare('SELECT total_changes() AS n').get().n;
  const before=totals(),calls=t.mock.method(db,'prepare');
  const rows=await read();
  assert.deepEqual(rows.map(row=>row.review_id),ids.map((_,i)=>hex(100-i)));
  assert.ok(calls.mock.callCount()<=3);
  assert.equal(totals(),before);
});
