import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {D1TestAdapter} from '../data/support.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {blueskyHandoffReference,readBlueskyHandoff} from '../../public/bluesky-handoff.js';

const origin = 'https://planner.example';
const pds = 'https://shimeji.us-east.host.bsky.network';
const did = 'did:plc:abcdefghijklmnopqrstuvwx';
const collection = 'app.bsky.feed.post';
const accessJwt = 'session.proof.signature';
const hostTime = 1796000000000;
const caption = 'Kanaltext, 👩‍💻 mit Formatierung';
const source = {postId:'draft1',channelId:'channel1',revision:4};

function makeFixture(t) {
  const DB = new D1TestAdapter();
  t.after(() => DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../drizzle/0022_bluesky_publications.sql',import.meta.url),'utf8'));
  DB.sql.prepare('INSERT INTO planner_profiles (owner_id,revision,updated_at) VALUES (?,?,?)').run('alice',4,'2026-11-29T10:00:00Z');
  DB.sql.prepare('INSERT INTO planner_channels (owner_id,id,platform,name) VALUES (?,?,?,?)').run('alice','channel1','bluesky','Bluesky');
  DB.sql.prepare(`INSERT INTO planner_posts (owner_id,id,title,body,stage,timezone,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run('alice','draft1','Titel','Basis','draft','UTC','2026-11-29T10:00:00Z','2026-11-29T10:00:00Z');
  DB.sql.prepare(`INSERT INTO planner_variants (owner_id,id,post_id,channel_id,body,status,timezone,inherits_body)
    VALUES (?,?,?,?,?,?,?,?)`).run('alice','variant1','draft1','channel1',caption,'draft','UTC',0);

  const calls = [];
  let time = hostTime;
  let sent;
  const controls = {wrongAccount:false,loseReceipt:false,afterLogin:null};
  async function transport(request) {
    const url = new URL(request.url);
    assert.equal(url.origin,pds);
    assert.equal(request.redirect,'manual');
    const action = url.pathname.slice('/xrpc/'.length);
    calls.push(action);
    let response;
    if (action === 'com.atproto.server.createSession') {
      assert.equal(request.method,'POST');
      assert.equal(request.headers.get('authorization'),null);
      assert.deepEqual(await request.json(),{identifier:did,password:'test-demo-here-only'});
      await controls.afterLogin?.();
      response = Response.json({did:controls.wrongAccount?'did:plc:zzzzzzzzzzzzzzzzzzzzzzzz':did,
        handle:'forgeideas.bsky.social',accessJwt,refreshJwt:'session.refresh.signature', active:true});
    } else if (action === 'com.atproto.repo.createRecord') {
      assert.equal(request.method,'POST');
      assert.equal(request.headers.get('authorization'),'Bearer '+accessJwt);
      sent = await request.json();
      assert.equal(sent.repo,did);
      assert.equal(sent.collection,collection);
      assert.match(sent.rkey,/^[234567a-z]{13}$/);
      assert.equal(sent.validate,true);
      assert.equal(sent.record.$type,collection);
      assert.equal(sent.record.createdAt,new Date(time).toISOString());
      if (controls.loseReceipt) throw new Error('connection lost after accepted write');
      response = Response.json({uri:`at://${did}/${collection}/${sent.rkey}`,cid:'bafyreib3kfkibixq4ltu6t77az4mcnkkt7y5lvqtb65ektrz7jgakdr6ey',validationStatus:'valid'});
    } else if (action === 'com.atproto.repo.getRecord') {
      assert.equal(request.method,'GET');
      assert.equal(request.headers.get('authorization'),null);
      assert.deepEqual(Object.fromEntries(url.searchParams),{repo:did,collection,rkey:sent.rkey});
      response = Response.json({uri:`at://${did}/${collection}/${sent.rkey}`,value:sent.record});
    } else assert.fail(action);
    Object.defineProperty(response,'url',{value:request.url});
    return response;
  }

  const handler = createSitesHandler({oauthTransport:transport,clock:()=>time});
  const env = {DB,TAKT_BLUESKY_ENABLED:'true',TAKT_BLUESKY_SITE_ORIGIN:origin,TAKT_BLUESKY_OWNER_ID:'alice',
    TAKT_BLUESKY_DID:did,TAKT_BLUESKY_PDS_ORIGIN:pds,TAKT_BLUESKY_HANDLE:'forgeideas.bsky.social',
    TAKT_BLUESKY_APP_PASSWORD:'test-demo-here-only'};
  async function send(action,body,{owner='alice',badOrigin,site=origin,headers}={}) {
    const input = new Request(site+'/api/providers/bluesky/publishing/'+action,{
      method:body?'POST':'GET',headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),
        ...(body?{Origin:badOrigin??site,'Content-Type':'application/json','X-Planner-Request':'1'}:{}),...headers},
      body:body?JSON.stringify(body):undefined
    });
    const response = await handler.fetch(input,env);
    return {status:response.status, data:await response.json()};
  }
  return {DB,env,send,calls,controls,move:amount=>{time+=amount;},sent:()=>sent};
}

test('one approved planner variant posts through the configured Bluesky PDS and links to the original record',async t => {
  const h = makeFixture(t);
  assert.deepEqual((await h.send('readiness')).data,{ready:true,handle:'forgeideas.bsky.social'});
  const prepared = await h.send('preview',{source});
  assert.equal(prepared.status,200);
  const {id} = prepared.data;
  assert.equal(prepared.data.text,caption);
  assert.equal(h.calls.length,0);
  const approved = {id,confirm:true};
  assert.equal((await h.send('publish',approved,{badOrigin:'https://other.example'})).status,403);
  assert.equal((await h.send('publish',{id,confirm:false})).status,400);
  assert.equal((await h.send('publish',approved,{owner:'bob'})).status,503);
  const [first,second] = await Promise.all([h.send('publish',approved),h.send('publish',approved)]);
  const published = [first,second].find(result => result.data.state === 'published');
  assert.ok(published);
  assert.equal(published.data.remoteUrl,`https://bsky.app/profile/${did}/post/${h.sent().rkey}`);
  assert.equal(published.data.postId,source.postId);
  assert.equal(h.sent().record.text,caption);
  assert.equal(h.calls.filter(call => call === 'com.atproto.repo.createRecord').length,1);
  const previous = await h.send('publish',approved);
  assert.deepEqual(previous,published);
  const sameText = await h.send('preview',{source});
  assert.equal((await h.send('publish',{id:sameText.data.id,confirm:true})).data.error.code,'BLUESKY_DUPLICATE');

  h.env.TAKT_BLUESKY_ENABLED = 'false';
  assert.equal((await h.send('readiness')).data.ready,false);
  assert.equal((await h.send('status?id='+id)).data.state,'published');
  const list = await h.send('history');
  assert.equal(list.status,200);
  assert.equal(list.data.receipts[0].sourceMatches,true);
  h.DB.sql.prepare('UPDATE planner_variants SET body=? WHERE owner_id=?').run('Geänderter Kanaltext','alice');
  assert.equal((await h.send('history')).data.receipts[0].sourceMatches,false);
  assert.deepEqual((await h.send('history',null,{owner:'bob'})).data.receipts,[]);
  assert.deepEqual((await h.send('history',null,{site:'https://other.example'})).data.receipts,[]);
});

test('unconfirmed publication is reconciled with a read and cannot repeat the Bluesky mutation',async t => {
  const h = makeFixture(t);
  h.controls.loseReceipt = true;
  const prepared = await h.send('preview',{text:'Eigenständiger Beitrag'});
  const approved = {id:prepared.data.id,confirm:true};
  assert.equal((await h.send('publish',approved)).data.state,'unconfirmed');
  assert.equal((await h.send('publish',approved)).data.state,'unconfirmed');
  const current = await h.send('status?id='+prepared.data.id);
  assert.equal(current.data.state,'published');
  assert.equal((await h.send('history')).data.receipts[0].sourceMatches,null);
  assert.deepEqual(h.calls,['com.atproto.server.createSession','com.atproto.repo.createRecord','com.atproto.repo.getRecord']);
});

test('scope, expiry, provider identity and a changed plan are checked before any Bluesky publication',async t => {
  const h = makeFixture(t);
  assert.equal((await h.send('readiness',null,{owner:null})).status,401);
  assert.deepEqual((await h.send('readiness',null,{owner:'bob'})).data,{ready:false});
  assert.deepEqual((await h.send('readiness',null,{site:'https://other.example'})).data,{ready:false});
  assert.equal((await h.send('preview',{text:'👩‍💻'.repeat(301)})).status,400);
  assert.equal((await h.send('preview',{text:'👩‍💻'.repeat(272)})).status,200);
  const prepared = await h.send('preview',{source});
  const approved = {id:prepared.data.id,confirm:true};
  h.controls.wrongAccount = true;
  assert.equal((await h.send('publish',approved)).data.error.code,'BLUESKY_LOGIN_FAILED');
  h.controls.wrongAccount = false;
  h.controls.afterLogin = () => h.DB.sql.prepare('UPDATE planner_profiles SET revision=5 WHERE owner_id=?').run('alice');
  assert.equal((await h.send('publish',approved)).data.error.code,'BLUESKY_SOURCE_CHANGED');
  assert.deepEqual(h.calls,['com.atproto.server.createSession','com.atproto.server.createSession']);
  h.controls.afterLogin = null;
  const fresh = await h.send('preview',{text:'Zeitprüfung'});
  h.move(300000);
  assert.equal((await h.send('publish',{id:fresh.data.id,confirm:true})).data.error.code,'BLUESKY_REVIEW_EXPIRED');
  assert.equal(h.calls.includes('com.atproto.repo.createRecord'),false);
  h.DB.sql.prepare('UPDATE planner_variants SET media_ids_json=? WHERE owner_id=?').run('["image1"]','alice');
  assert.equal((await h.send('preview',{source:{...source,revision:5}})).data.error.code,'BLUESKY_SOURCE_CHANGED');
});

test('planner handoffs carry only an exact opaque reference',() => {
  const url = blueskyHandoffReference(source.postId,source.channelId,source.revision);
  assert.equal(url,'/bluesky-publish.html#planner=draft1&channel=channel1&revision=4');
  assert.deepEqual(readBlueskyHandoff(url.slice(url.indexOf('#'))),source);
  assert.equal(readBlueskyHandoff('#planner=draft1&channel=channel1&revision=4&text=hello'),null);
  assert.equal(blueskyHandoffReference('id?secret','channel1',4),null);
});
