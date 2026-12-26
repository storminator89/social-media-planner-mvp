import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter,request} from './support.mjs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {deliverySummary,deliveryMarkup} from '../../public/delivery-health.js';

const origin='https://planner.example',now=Date.parse('2026-12-27T15:00:00Z');
function setup(t){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8))
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const env={DB,TAKT_SITE_ID:'demo',TAKT_SITE_ORIGIN:origin,TAKT_SOCIAL_SCHEDULING_ENABLED:'true',
    TAKT_META_SCHEDULING_ENABLED:'true',TAKT_META_PUBLISHING_ENABLED:'true',TAKT_META_ENABLED:'true'};
  const get=(options,path='/delivery-health')=>handlePlannerRequest(request(path,options),env,{clock:()=>now});
  const read=async()=>{const res=await get();assert.equal(res.status,200);return res.json()};
  function add(i,{owner='alice',site='demo',provider='threads',due=now+60000,state='scheduled',target='org'}={}){
    DB.sql.prepare(`INSERT INTO social_publications(id,provider,site_origin,site_id,owner_id,connection_id,
      connection_revision,target_subject,target_label,post_text,source_post_id,source_variant_id,source_channel_id,source_revision,state,
      review_until_ms,recorded_at_ms,scheduled_at,due_at_ms,timezone) VALUES (?,?,?,?,?,'hidden-id',1,?,'hidden-label','private-text',
      'post','variant',?,3,?,?,?,?,?,'UTC')`).run(String(i).padStart(43,'0'),provider,origin,site,owner,target,provider,state,
      now+1000,now,new Date(due).toISOString(),due);
  }
  return {env,get,read,add,sql:DB.sql};
}

test('delivery health is owner/site bound, read only and exposes zero post or account details',async t=>{
  const {get,read,add,sql}=setup(t);
  add(1,{owner:'bob'});add(2,{site:'second'});add(3,{state:'sending'});add(4,{state:'unconfirmed'});add(5,{state:'cancelled'});
  assert.deepEqual(await read(),{checkedAt:now,incomplete:false,channels:[]});
  add(6);
  const start=sql.prepare('SELECT total_changes() n').get().n;
  const data=await read();
  assert.deepEqual(data.channels,[{provider:'threads',pending:1,offline:1,disabled:0,late:0,next:now+60000,seen:null}]);
  assert.doesNotMatch(JSON.stringify(data),/hidden|private-text|variant|alice|bob/);
  assert.equal((await get({owner:null})).status,401);
  assert.equal((await get({method:'POST'})).status,405);
  assert.equal((await get({headers:{Origin:'https://other.example'}})).status,403);
  assert.equal((await get({},'/delivery-health?owner=bob')).status,400);
  assert.equal(sql.prepare('SELECT total_changes() n').get().n,start);
});

test('heartbeat age follows actual cadence, separates late and disabled work, partial reads remain visible',async t=>{
  const {env,sql,add,read}=setup(t);
  add(1,{due:now-180000});add(2);
  sql.prepare("INSERT INTO social_schedule_heartbeats VALUES (?,'demo','threads',?)").run(origin,now-300000);
  let value=await read();
  assert.equal(value.incomplete,false);
  assert.equal(value.channels[0].late,1);
  const html=deliveryMarkup(deliverySummary(value,'Europe/Berlin'),false,true);
  assert.match(html,/Bestätigung überfällig/);
  assert.match(html,/1 Versand prüfen/);
  sql.exec('UPDATE social_schedule_heartbeats SET last_seen_at_ms=last_seen_at_ms-1');
  assert.equal((await read()).channels[0].offline,2);
  env.TAKT_CLOUD_QUEUE_MINUTES='5';env.TAKT_LINKEDIN_SETUP_OWNER='alice';
  const cloud=(await read()).channels[0];
  assert.equal(cloud.late+cloud.offline,0);
  add(3,{provider:'linkedin',target:'urn:li:person:123'});
  assert.equal((await read()).channels.find(c=>c.provider==='linkedin').disabled,1);
  env.TAKT_SOCIAL_SCHEDULING_ENABLED='false';
  sql.exec('DROP TABLE pinterest_schedule_heartbeats');
  value=await read();
  assert.ok(value.incomplete);
  assert.equal(value.channels.find(c=>c.provider==='threads').disabled,2);
  assert.throws(()=>deliverySummary({...value,channels:[{...cloud,provider:'<img>'}]},'UTC'));
});
