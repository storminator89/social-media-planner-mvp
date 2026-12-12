import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {confirmManualPublication} from '../../modules/data/manual-publication.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {armScheduleJob, assessSchedule, cancelScheduleJob, finishScheduleJob, hasConfirmedScheduleReceipt, hasManualScheduleReceipt, listDueScheduleJobs, listScheduleJobs,
  markScheduleHeartbeat, readScheduleJob, reserveSchedulePoll, scheduleAvailability, scheduleCandidate, scheduleClaimGuard} from '../../modules/meta/schedule-store.mjs';
import {D1TestAdapter, fixture} from '../data/support.mjs';

const now = Date.parse('2026-12-01T10:00:00.000Z');
const minute = 60 * 1000;
const day = 24 * 60 * minute;
const siteOrigin = 'https://planner.example';
const owner = 'alice';
const target = '123';
const connection = {siteId: 'site', siteOrigin, connectionId: 'connection', revision: 1};
const iso = value => new Date(value).toISOString();
const migrations = ['0013_meta_oauth', '0014_meta_publications', '0015_manual_publications', '0016_meta_publication_history', '0017_meta_scheduled_publications'];

function database(t) {
  const db = new D1TestAdapter();
  t.after(() => db.sql.close());
  for (const migration of migrations) {
    db.sql.exec(readFileSync(new URL(`../../drizzle/${migration}.sql`,import.meta.url), 'utf8'));
  }
  db.sql.prepare('INSERT INTO planner_meta_credentials VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(connection.siteId,owner,'f'.repeat(64),connection.connectionId,connection.revision,'13',target,'Takt Test',
      '456','takt_test',now + 31 * day,'user-sealed','page-sealed',now);
  return db;
}

async function seed(db, offsets = [5 * minute]) {
  const data = fixture();
  const initialPost = data.posts[0];
  const initialVariant = initialPost.variants[0];
  data.channels[0].platform = 'facebook';
  data.posts = offsets.map((offset,index) => ({...initialPost,id:`post-${index}`,scheduledAt:iso(now+offset),
    variants:[{...initialVariant,id:`variant-${index}`,inheritsBody:true}]}));
  const repository = new PlannerRepository(db);
  await repository.save(owner,data);
  return repository;
}

function review(db, index, prefix = '', extra = {}) {
  const id = (prefix + String(index)).padStart(64,'a');
  const row = {id,owner_id:owner,site_origin:siteOrigin,provider:'facebook',connection_id:connection.connectionId,
    connection_revision:1,target_id:target,target_label:'Takt Test',post_text:'Hallo Welt',media_id:null,media_name:null,
    media_hash:null,fingerprint:'e'.repeat(64),expires_at_ms:now+5*minute,status:'review',source_post_id:`post-${index}`,
    source_variant_id:`variant-${index}`,source_channel_id:'instagram',source_revision:1,...extra};
  const fields = Object.keys(row);
  db.sql.prepare(`INSERT INTO meta_publications (${fields.join(',')}) VALUES (${fields.map(() => '?').join(',')})`)
    .run(...Object.values(row));
  return row;
}

const arm = (db,row) => armScheduleJob(db,{row,connection,now});

function claim(db, job, time, from = 'review', to = 'sending') {
  const {sql,values} = scheduleClaimGuard(job,time);
  return db.sql.prepare(`UPDATE meta_publications SET status=?,recorded_at_ms=? WHERE id=? AND status=?${sql}`)
    .run(to,time,job.id,from,...values).changes;
}

test('heartbeat identifies the exact site and uses an inclusive five-minute freshness window', async t => {
  const db = database(t);
  assert.equal(await scheduleAvailability(db,siteOrigin,now),false);
  await markScheduleHeartbeat(db,siteOrigin,now);
  await markScheduleHeartbeat(db,siteOrigin,now-30000);
  assert.equal(await scheduleAvailability(db,siteOrigin,now-1),false);
  assert.equal(await scheduleAvailability(db,siteOrigin,now),true);
  assert.equal(await scheduleAvailability(db,siteOrigin,now+5*minute),true);
  assert.equal(await scheduleAvailability(db,siteOrigin,now+5*minute+1),false);
  assert.equal(await scheduleAvailability(db,'https://foreign.example',now),false);
});

test('candidate uses the exact saved planned UTC variant and enforces both scheduling boundaries', async t => {
  const db = database(t);
  const repo = await seed(db,[minute-1,minute,30*day,30*day+1]);
  const rows = [0,1,2,3].map(index => review(db,index));
  assert.equal(await scheduleCandidate(db,rows[0],now),null);
  assert.deepEqual(await scheduleCandidate(db,rows[1],now),{scheduledAt:iso(now+minute),timezone:'Europe/Berlin'});
  assert.deepEqual(await scheduleCandidate(db,rows[2],now),{scheduledAt:iso(now+30*day),timezone:'Europe/Berlin'});
  assert.equal(await scheduleCandidate(db,rows[3],now),null);
  assert.equal(await scheduleCandidate(db,{...rows[1],owner_id:'bob'},now),null);
  assert.equal(await scheduleCandidate(db,{...rows[1],site_origin:'https://foreign.example'},now),null);
  const incorrect = review(db,1,'b',{post_text:'Anderer Text'});
  assert.equal(await scheduleCandidate(db,incorrect,now),null);
  const wrongMedia = review(db,1,'c',{media_id:'unreviewed-media'});
  assert.equal(await scheduleCandidate(db,wrongMedia,now),null);

  // An unrelated planner revision still invalidates approval while it is a preview.
  const data = await repo.load(owner);
  data.posts[0].title = 'Anderer Titel';
  await repo.save(owner,data);
  assert.equal(await scheduleCandidate(db,rows[1],now),null);
});

test('arm binds a fixed due time, live credential revision and one pending job for the same variant', async t => {
  const db = database(t);
  await seed(db);
  const first = review(db,0,'b');
  const second = review(db,0,'c');
  const due = now + 5*minute;
  db.sql.prepare('UPDATE planner_meta_credentials SET expires_at_ms=?').run(due);
  assert.equal(await arm(db,first),null);
  db.sql.prepare('UPDATE planner_meta_credentials SET expires_at_ms=?,revision=2').run(due+1);
  assert.equal(await arm(db,first),null);
  db.sql.prepare('UPDATE planner_meta_credentials SET revision=1,page_id=?').run('789');
  assert.equal(await arm(db,first),null);
  db.sql.prepare('UPDATE planner_meta_credentials SET page_id=?').run(target);

  const contenders = await Promise.all([arm(db,first),arm(db,second)]);
  assert.equal(contenders.filter(Boolean).length,1);
  const winner = contenders.find(Boolean);
  const loser = contenders[0] ? second : first;
  assert.equal(winner.scheduled_at_ms,due);
  assert.equal(winner.deadline_at_ms,due+2*60*minute);
  assert.equal(winner.state,'active');
  assert.equal((await readScheduleJob(db,siteOrigin,'bob',winner.id)),null);
  assert.equal(await cancelScheduleJob(db,{siteOrigin,owner:'bob',id:winner.id,now}),false);
  assert.equal(await cancelScheduleJob(db,{siteOrigin,owner,id:winner.id,now}),true);
  assert.equal(await cancelScheduleJob(db,{siteOrigin,owner,id:winner.id,now}),false);
  assert.equal(claim(db,winner,due),0);
  assert.equal((await arm(db,loser)).id,loser.id);
  const history = await listScheduleJobs(db,siteOrigin,owner);
  assert.deepEqual(history.jobs.map(job => job.state),['scheduled','cancelled']);
  assert.equal(history.jobs[1].reason,'CANCELLED_BY_USER');
  assert.deepEqual(await listScheduleJobs(db,siteOrigin,'bob'),{jobs:[],hasMore:false});
});

test('direct Instagram checks its own grant even when a longer Facebook grant matches the same account', async t => {
  const db = database(t);
  db.sql.exec(readFileSync(new URL('../../drizzle/0025_social_oauth.sql',import.meta.url), 'utf8'));
  await seed(db);
  const due = now + 5*minute;
  const instagram = {...connection, instagramLogin:true, expiresAtMs:due+1};
  db.sql.exec("UPDATE planner_channels SET platform='instagram'");
  db.sql.prepare(`INSERT INTO planner_social_credentials
    (site_id,owner_id,provider,config_fingerprint,revision,connection_id,subject,label,expires_at_ms,access_envelope)
    VALUES (?,?,'instagram',?,?,?,?,?,?,?)`).run(connection.siteId,owner,'f'.repeat(64),1,connection.connectionId,'456','@takt_test',due,'sealed');
  const row = review(db,0,'ig',{provider:'instagram',target_id:'456'});
  const check = () => assessSchedule(db,row,now,{connection:instagram,preview:true});
  assert.deepEqual(await check(),{scheduleIssue:'access_expires'});
  assert.equal(await armScheduleJob(db,{row,connection:instagram,now}),null);
  db.sql.prepare('UPDATE planner_social_credentials SET expires_at_ms=?').run(due+1);
  assert.deepEqual(await check(),{schedule:{scheduledAt:iso(due),timezone:'Europe/Berlin'}});
  assert.equal((await armScheduleJob(db,{row,connection:instagram,now})).scheduled_at_ms,due);
});

test('claim rechecks source time, timezone and body atomically and release cannot interrupt an owned provider write', async t => {
  const db = database(t);
  await seed(db);
  const row = review(db,0);
  const job = await arm(db,row);
  const due = job.scheduled_at_ms;
  assert.equal(claim(db,job,due-1),0);
  assert.equal(claim(db,job,job.deadline_at_ms),0);
  assert.equal(claim(db,{...job,owner_id:'bob'},due),0);
  assert.equal(claim(db,{...job,site_origin:'https://foreign.example'},due),0);

  db.sql.prepare('UPDATE planner_variants SET scheduled_at=?').run(iso(due+1));
  assert.equal(claim(db,job,due),0);
  db.sql.prepare('UPDATE planner_variants SET scheduled_at=?,timezone=?').run(iso(due),'UTC');
  assert.equal(claim(db,job,due),0);
  db.sql.prepare('UPDATE planner_variants SET timezone=?').run(job.timezone);
  db.sql.prepare("UPDATE planner_posts SET body='Geänderter Beitrag'").run();
  assert.equal(claim(db,job,due),0);
  db.sql.prepare('UPDATE planner_posts SET body=?').run(row.post_text);
  db.sql.prepare("UPDATE planner_variants SET status='draft'").run();
  assert.equal(claim(db,job,due),0);
  db.sql.prepare("UPDATE planner_variants SET status='planned'").run();
  db.sql.prepare('UPDATE planner_profiles SET revision=revision+1').run();
  assert.equal(claim(db,job,due),1);
  assert.equal(claim(db,job,due),0);
  assert.equal(await cancelScheduleJob(db,{siteOrigin,owner,id:job.id,now:due}),false);
  assert.equal(await finishScheduleJob(db,job,{state:'blocked',reason:'META_SOURCE_CHANGED',now:due}),false);

  db.sql.prepare("UPDATE meta_publications SET status='published',remote_id=?,warning=?,recorded_at_ms=? WHERE id=?")
    .run('123_123','CAPTION_NOT_ATTACHED',due+1,job.id);
  const {jobs} = await listScheduleJobs(db,siteOrigin,owner);
  assert.deepEqual(jobs,[{id:job.id,provider:'facebook',state:'published',scheduled:true,scheduledAt:iso(due),timezone:'Europe/Berlin',
    postId:'post-0',variantId:'variant-0',channelId:'instagram',targetLabel:'Takt Test',recordedAt:iso(due+1),
    remoteId:'123_123',warning:'CAPTION_NOT_ATTACHED'}]);
});

test('a manual receipt for the exact saved variant blocks approval and later provider claims', async t => {
  const db = database(t);
  const repo = await seed(db,[minute,2*minute]);
  const row = review(db,0);
  const otherRow = review(db,1);
  const currentPlanner = await repo.load(owner);
  await repo.save('bob',{...currentPlanner,revision:0});
  const confirm = (principal, postId) => confirmManualPublication(db,principal,
    {postId,channelId:'instagram',expectedPlannerRevision:1,url:null},() => now);
  await confirm('bob',row.source_post_id);
  assert.equal(await hasManualScheduleReceipt(db,row),false);
  const job = await arm(db,row);
  assert.ok(job);
  await confirm(owner,row.source_post_id);
  assert.equal(await hasManualScheduleReceipt(db,row),true);
  assert.equal(claim(db,job,job.scheduled_at_ms),0);
  await confirm(owner,otherRow.source_post_id);
  assert.equal(await scheduleCandidate(db,otherRow,now),null);
  assert.equal(await arm(db,otherRow),null);
});

test('a confirmed Meta receipt blocks the same variant, target and content without a recent-time limit', async t => {
  const db = database(t);
  await seed(db,[minute,2*minute,3*minute]);
  const old = {status:'published',remote_id:'123_456',recorded_at_ms:now-day,expires_at_ms:now-day};
  const first = review(db,0);
  review(db,0,'b',{...old,owner_id:'bob'});
  review(db,0,'c',{...old,target_id:'456'});
  review(db,0,'d',{...old,fingerprint:'b'.repeat(64)});
  assert.equal(await hasConfirmedScheduleReceipt(db,first),false);
  const job = await arm(db,first);
  assert.ok(job);
  review(db,0,'f',old);
  assert.equal(await hasConfirmedScheduleReceipt(db,first),true);
  assert.equal(claim(db,job,job.scheduled_at_ms),0);

  const second = review(db,1);
  review(db,1,'b',old);
  assert.equal(await scheduleCandidate(db,second,now),null);
  assert.equal(await arm(db,second),null);
  const independent = review(db,2);
  assert.equal(await hasConfirmedScheduleReceipt(db,independent),false);
  assert.ok(await arm(db,independent));
});

test('due reads are bounded and ordered, poll processing after one minute and keep expired work visible', async t => {
  const db = database(t);
  await seed(db,[1,2,3,4,5,6,7].map(value=>value*minute));
  const jobs = [];
  for (const index of [6,5,4,3,2,1,0]) jobs[index] = await arm(db,review(db,index));
  assert.deepEqual(await listDueScheduleJobs(db,siteOrigin,now+minute-1),[]);
  assert.deepEqual((await listDueScheduleJobs(db,siteOrigin,now+7*minute)).map(job=>job.id),jobs.slice(0,5).map(job=>job.id));
  assert.deepEqual(await listDueScheduleJobs(db,'https://foreign.example',now+7*minute),[]);

  const first = jobs[0];
  const recent = now+7*minute;
  db.sql.prepare("UPDATE meta_publications SET status='processing',recorded_at_ms=? WHERE id=?").run(recent,first.id);
  assert.deepEqual((await listDueScheduleJobs(db,siteOrigin,recent+minute-1)).map(job=>job.id),jobs.slice(1,6).map(job=>job.id));
  assert.deepEqual((await listDueScheduleJobs(db,siteOrigin,recent+minute)).map(job=>job.id),jobs.slice(0,5).map(job=>job.id));
  assert.equal(await reserveSchedulePoll(db,first,recent+minute-1),false);
  assert.deepEqual((await Promise.all([reserveSchedulePoll(db,first,recent+minute),reserveSchedulePoll(db,first,recent+minute)])).sort(),[false,true]);
  assert.deepEqual((await listDueScheduleJobs(db,siteOrigin,recent+2*minute)).map(job=>job.id),jobs.slice(1,6).map(job=>job.id));
  db.sql.prepare('UPDATE meta_publications SET recorded_at_ms=? WHERE id=?').run(first.deadline_at_ms-1,first.id);
  assert.equal((await listDueScheduleJobs(db,siteOrigin,first.deadline_at_ms))[0].id,first.id);
  assert.equal(await reserveSchedulePoll(db,first,first.deadline_at_ms),false);
  assert.equal(await finishScheduleJob(db,first,{state:'expired',reason:'DEADLINE_EXPIRED',now:first.deadline_at_ms-1}),false);
  assert.equal(await finishScheduleJob(db,first,{state:'expired',reason:'DEADLINE_EXPIRED',now:first.deadline_at_ms}),true);
  assert.equal(await finishScheduleJob(db,first,{state:'expired',reason:'DEADLINE_EXPIRED',now:first.deadline_at_ms}),false);
  assert.equal((await readScheduleJob(db,siteOrigin,owner,first.id)).state,'expired');
});
