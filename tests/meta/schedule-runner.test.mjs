import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { runScheduledMetaPublications } from '../../modules/meta/schedule-runner.mjs';
import { createSitesHandler } from '../../worker/handler.mjs';
import { D1TestAdapter } from '../data/support.mjs';

const origin = 'https://planner.example';
const now = 1796000000000;
const grace = 2 * 60 * 60 * 1000;
const migrations = ['0014_meta_publications','0016_meta_publication_history','0017_meta_scheduled_publications'];

function fixture(t) {
  const DB = new D1TestAdapter();
  t.after(() => DB.sql.close());
  for (const tag of migrations) {
    const sql = readFileSync(new URL(`../../drizzle/${tag}.sql`,import.meta.url),'utf8');
    for (const statement of sql.split('--> statement-breakpoint')) DB.sql.prepare(statement).run();
  }
  const env = {
    DB,TAKT_META_ENABLED:'true',TAKT_META_PUBLISHING_ENABLED:'true',TAKT_META_SCHEDULING_ENABLED:'true',
    TAKT_META_APP_SECRET:'test-app-secret-only',
    TAKT_META_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
    TAKT_META_CONFIGURATION:JSON.stringify({siteId:'test-site',siteOrigin:origin,appId:'213456',loginConfigId:'765432',
      appConfigVersion:'1',apiVersion:'v25.0',redirectUri:origin+'/api/providers/meta/oauth/callback',pageId:'1234',instagramAccountId:null})
  };
  function add(number, at, {site = origin, status = 'review'} = {}) {
    const id = number.toString(16).padStart(64,'0'), created = at - 2*60*1000;
    DB.sql.prepare(`INSERT INTO meta_publications
      (id,owner_id,site_origin,provider,connection_id,connection_revision,target_id,target_label,post_text,fingerprint,expires_at_ms,status)
      VALUES (?,'alice',?,'facebook','fixture',1,'1234','Page','Example','hash',?,?)`).run(id,site,created+300000,status);
    DB.sql.prepare(`INSERT INTO meta_scheduled_publications
      (id,site_origin,owner_id,scheduled_at,scheduled_at_ms,deadline_at_ms,timezone,state,created_at_ms,updated_at_ms)
      VALUES (?,?,'alice',?,?,?,'Europe/Berlin','active',?,?)`).run(id,site,new Date(at).toISOString(),at,at+grace,created,created);
    return id;
  }
  const heartbeats = () => DB.sql.prepare('SELECT site_origin,last_seen_at_ms FROM meta_schedule_heartbeats').all().map(row => ({...row}));
  return {DB,env,add,heartbeats};
}

test('a native tick establishes liveness only with a valid, fully enabled runtime', async t => {
  const {env,heartbeats} = fixture(t);
  const clock = () => now;
  const runAttempt = () => assert.fail('No jobs are due');
  for (const runtime of [{...env,TAKT_META_SCHEDULING_ENABLED:'false'},
    {...env,TAKT_META_PUBLISHING_ENABLED:'false'},{...env,TAKT_META_ENABLED:'false'},
    {...env,TAKT_META_CONFIGURATION:'invalid'},{...env,TAKT_META_KEYRING_JSON:'invalid'}]) {
    await runScheduledMetaPublications(runtime,{clock,runAttempt});
    assert.deepEqual(heartbeats(),[]);
  }
  await runScheduledMetaPublications(env,{clock,runAttempt});
  assert.deepEqual(heartbeats(),[{site_origin:origin,last_seen_at_ms:now}]);
});

test('native ticks limit a batch and never attempt overdue, future, foreign or already claimed rows', async t => {
  const {DB,env,add} = fixture(t);
  const expired = add(1,now-grace);
  const eligible = Array.from({length:6},(_,index) => add(2+index,now-30000+index));
  add(8,now+60000);
  add(9,now-80000,{site:'https://other.example'});
  add(10,now-90000,{status:'preparing'});
  add(11,now-85000,{status:'sending'});
  add(12,now-95000,{status:'unconfirmed'});
  const attempted = [];
  const runAttempt = (_env,job) => {
    attempted.push(job.id);
    DB.sql.prepare("UPDATE meta_publications SET status='sending' WHERE id=?").run(job.id);
  };
  await runScheduledMetaPublications(env,{clock:() => now,runAttempt});
  assert.deepEqual(attempted,eligible.slice(0,4));
  const expiredRow = DB.sql.prepare('SELECT state,reason FROM meta_scheduled_publications WHERE id=?').get(expired);
  assert.deepEqual({...expiredRow},{state:'expired',reason:'META_SCHEDULE_MISSED'});
  await runScheduledMetaPublications(env,{clock:() => now,runAttempt});
  assert.deepEqual(attempted,eligible);
});

test('a tick rechecks deadlines after earlier jobs and leaves uncertain claims fenced', async t => {
  const {DB,env,add} = fixture(t);
  const due = add(1,now-grace+10);
  const nearDeadline = add(2,now-grace+100);
  const unaffected = add(3,now-1000);
  let time = now;
  const attempted = [];
  const runAttempt = (_env,job) => {
    attempted.push(job.id);
    DB.sql.prepare("UPDATE meta_publications SET status='sending' WHERE id=?").run(job.id);
    if (job.id === due) {
      time += 100;
      throw Error('mock interruption after claim');
    }
  };
  await assert.rejects(runScheduledMetaPublications(env,{clock:() => time,runAttempt}),/could not be completed/);
  assert.deepEqual(attempted,[due,unaffected]);
  assert.equal(DB.sql.prepare('SELECT state FROM meta_scheduled_publications WHERE id=?').get(nearDeadline).state,'expired');
  assert.equal(DB.sql.prepare('SELECT status FROM meta_publications WHERE id=?').get(due).status,'sending');
  await runScheduledMetaPublications(env,{clock:() => time,runAttempt});
  assert.deepEqual(attempted,[due,unaffected]);
});

test('the Sites Worker forwards native scheduled invocations with its configured dependencies', async () => {
  const env = {}, clock = () => now, transport = () => assert.fail('Mock transport is only injected');
  const runs = [];
  const pushTransport = () => assert.fail('No push when notifications are disabled');
  const worker = createSitesHandler({clock,oauthTransport:transport,pushTransport,runMetaSchedule:(...params) => runs.push(params)});
  await worker.scheduled({scheduledTime:now-600000},env);
  assert.deepEqual(runs,[[env,{clock,transport}]]);
});

test('the standalone generated scheduler exports only a native event, with no browser routes or assets', async t => {
  const output = mkdtempSync(join(tmpdir(),'takt-cron-build-'));
  t.after(() => rmSync(output,{recursive:true,force:true}));
  const script = new URL('../../scripts/build-worker.mjs',import.meta.url);
  const run = spawnSync(process.execPath,[script.pathname,'--scheduler-output-directory',output],{encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);
  const file = join(output,'index.js');
  assert.doesNotMatch(readFileSync(file,'utf8'),/const assets=|function createSitesHandler/);
  const worker = (await import(pathToFileURL(file))).default;
  assert.deepEqual(Object.keys(worker),['scheduled']);
  await worker.scheduled({scheduledTime:now},{});
});

test('after an outage expired work cannot fill a batch at the expense of timely posts',async t=>{
  const {DB,env,add}=fixture(t);
  const old=Array.from({length:10},(_,i)=>add(200+i,now-grace-90000+i));
  const live=Array.from({length:5},(_,i)=>add(300+i,now-59000+i));
  const attempted=[];
  const runAttempt=(_env,row)=>{
    attempted.push(row.id);
    DB.sql.prepare("UPDATE meta_publications SET status='sending' WHERE id=?").run(row.id);
  };
  const tick=()=>runScheduledMetaPublications(env,{clock:()=>now,runAttempt,owner:'alice',origin});
  assert.equal(await tick(),5);
  assert.deepEqual(attempted,live.slice(0,4));
  const expired=()=>DB.sql.prepare("SELECT count(*) n FROM meta_scheduled_publications WHERE state='expired'").get().n;
  assert.equal(expired(),1);
  assert.equal(await tick(),5);
  assert.equal(expired(),5);
  assert.equal(await tick(),5);
  assert.equal(expired(),old.length);
  assert.equal(await tick(),0);
  assert.deepEqual(attempted,live);
});
