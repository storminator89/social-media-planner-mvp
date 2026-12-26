import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {origin,weeklyFixture} from '../ai/weekly-fixture.mjs';

test('signed Meta events invalidate only matching active inboxes and never store a comment or signature',async t=>{
  const now=Date.now();
  const f=await weeklyFixture({clock:()=>now});
  t.after(f.close);
  const {env}=f;
  const url=origin+'/api/providers/meta/inbox-webhook';
  const ping=user=>f.fetch(new Request(origin+'/api/providers/meta/inbox-signals',{headers:{
    'X-Planner-Request':'1',...(user?{'oai-authenticated-user-id':user}:{})
  }}));
  assert.equal((await f.fetch(new Request(url))).status,404);
  const verify='x'.repeat(40);
  Object.assign(env,{TAKT_META_ENABLED:'true',TAKT_META_APP_SECRET:'test-app-secret',TAKT_META_WEBHOOK_VERIFY_TOKEN:verify});
  const challenge=token=>f.fetch(new Request(url+'?hub.mode=subscribe&hub.challenge=12345&hub.verify_token='+token));
  assert.equal((await challenge('bad')).status,403);
  assert.equal(await (await challenge(verify)).text(),'12345');
  const sql=env.DB.sql;
  sql.prepare('INSERT INTO planner_meta_credentials VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('demo','alice','f'.repeat(64),'conn',1,'user','123','Test','456','atelier',now+50000,'tok','tok',now);
  const post=(body,sig)=>f.fetch(new Request(url,{method:'POST',body,headers:{'X-Hub-Signature-256':'sha256='+sig}}));
  const body=JSON.stringify({object:'page',entry:[{id:'123',changes:[{field:'feed',value:{item:'comment',message:'private-message'}}]}]});
  const sig=raw=>createHmac('sha256',env.TAKT_META_APP_SECRET).update(raw).digest('hex');
  assert.equal((await post(body,sig(body+'x'))).status,403);
  assert.equal((await ping()).status,401);
  assert.deepEqual(await (await ping('alice')).json(),{});
  assert.equal((await post(body,sig(body))).status,200);
  const first=await (await ping('alice')).json();
  assert.match(first.facebook,/^[a-f0-9]{64}$/);
  assert.notEqual(first.facebook,sig(body));
  assert.deepEqual(await (await ping('bob')).json(),{});
  await post(body,sig(body));
  assert.deepEqual(await (await ping('alice')).json(),first);
  const ig=JSON.stringify({object:'instagram',entry:[{id:'456',changes:[{field:'comments'}]}]});
  await post(ig,sig(ig));
  assert.ok((await (await ping('alice')).json()).instagram);
  const stored=sql.prepare('SELECT * FROM inbox_signals').all();
  assert.equal(stored.length,2);
  assert.doesNotMatch(JSON.stringify(stored),/private-message|test-app-secret/);
  sql.exec("UPDATE planner_meta_credentials SET connection_id='other'");
  assert.deepEqual(await (await ping('alice')).json(),{});
});
