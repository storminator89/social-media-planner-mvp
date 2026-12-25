import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {blueskyRecordKey} from '../../modules/bluesky/publishing-provider.mjs';
import {blueskyHandoffReference,readBlueskyHandoff} from '../../public/bluesky-handoff.js';

const origin = 'https://planner.example';
const pds = 'https://shimeji.us-east.host.bsky.network';
const did = 'did:plc:abcdefghijklmnopqrstuvwx';
const collection = 'app.bsky.feed.post';
const accessJwt = 'session.proof.signature';
const hostTime = 1796000000000;
const caption = 'Kanaltext, 👩‍💻 mit Formatierung';
const source = {postId:'draft1',channelId:'channel1',revision:4};
const photos = [
  {id:'violet',alt:'Violettes Muster',cid:'bafkreidtqltfu3e44brw2vbv5v3m74km47gyjqy7bxjpawiijolw4sornm',
    bytes:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGMoj1wBRAwQCgAoagXh54gxYgAAAABJRU5ErkJggg==','base64')},
  {id:'green',alt:'Grünes Muster',cid:'bafkreihkcfxluakjppgwqos3xp4cbb3xhcz557e75y5hsjwogscbrwqct4',
    bytes:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGPw6sgAIgYIBQAh7gTptbzDpgAAAABJRU5ErkJggg==','base64')},
];
const imagesMigration = readFileSync(new URL('../../drizzle/0023_bluesky_images.sql',import.meta.url),'utf8');
const imageBlob = photo => ({$type:'blob',ref:{$link:photo.cid},mimeType:'image/png',size:photo.bytes.length});

test('Bluesky module can start without Intl.Segmenter and still enforces the post limit',async t=>{
  const saved=Intl.Segmenter;
  t.after(()=>{Intl.Segmenter=saved;});
  Intl.Segmenter=undefined;
  const {validBlueskyPost:valid}=await import('../../modules/bluesky/publishing-provider.mjs?fallback');
  assert.equal(valid('🌟'.repeat(300)),true);
  assert.equal(valid('a'.repeat(301)),false);
  assert.equal(valid('\udc00'),false);
  assert.equal(valid(''),false);
  assert.equal(valid('',true),true);
  assert.equal(valid('e\u0301'.repeat(200)),false);
  Intl.Segmenter=saved;
  assert.equal(valid('e\u0301'.repeat(200)),true);
  assert.equal(valid('e'+'\u0301'.repeat(1500)),false);
});

function makeFixture(t,{migrateImages = true} = {}) {
  const DB = new D1TestAdapter();
  t.after(() => DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../drizzle/0022_bluesky_publications.sql',import.meta.url),'utf8'));
  if (migrateImages) DB.sql.exec(imagesMigration);
  DB.sql.prepare('INSERT INTO planner_profiles (owner_id,revision,updated_at) VALUES (?,?,?)').run('alice',4,'2026-11-29T10:00:00Z');
  DB.sql.prepare('INSERT INTO planner_channels (owner_id,id,platform,name) VALUES (?,?,?,?)').run('alice','channel1','bluesky','Bluesky');
  DB.sql.prepare(`INSERT INTO planner_posts (owner_id,id,title,body,stage,timezone,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run('alice','draft1','Titel','Basis','draft','UTC','2026-11-29T10:00:00Z','2026-11-29T10:00:00Z');
  DB.sql.prepare(`INSERT INTO planner_variants (owner_id,id,post_id,channel_id,body,status,timezone,inherits_body)
    VALUES (?,?,?,?,?,?,?,?)`).run('alice','variant1','draft1','channel1',caption,'draft','UTC',0);

  const calls = [];
  let time = hostTime;
  let sent;
  const uploaded = [];
  const controls = {wrongAccount:false,loseReceipt:false,afterLogin:null,wrongBlob:false,wrongRecord:false,afterUpload:null};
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
    } else if (action === 'com.atproto.repo.uploadBlob') {
      assert.equal(request.method,'POST');
      assert.equal(request.headers.get('authorization'),'Bearer '+accessJwt);
      assert.equal(request.headers.get('content-type'),'image/png');
      const bytes = Buffer.from(await request.arrayBuffer());
      const photo = photos.find(image => image.bytes.equals(bytes));
      assert.ok(photo,'Provider receives an exact approved image');
      uploaded.push(photo.id);
      await controls.afterUpload?.();
      response = Response.json({blob:controls.wrongBlob ? imageBlob(photos.find(item => item!==photo)) : imageBlob(photo)});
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
      const record = structuredClone(sent.record);
      if (controls.wrongRecord) record.embed.images[0].alt = 'Anderer Alternativtext';
      response = Response.json({uri:`at://${did}/${collection}/${sent.rkey}`,value:record});
    } else assert.fail(action);
    Object.defineProperty(response,'url',{value:request.url});
    return response;
  }

  const handler = createSitesHandler({oauthTransport:transport,clock:()=>time});
  const env = {DB,BUCKET:new R2TestAdapter(),TAKT_BLUESKY_ENABLED:'true',TAKT_BLUESKY_SITE_ORIGIN:origin,TAKT_BLUESKY_OWNER_ID:'alice',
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
  async function savePhoto(photo,{owner='alice',id=photo.id,alt=photo.alt,bytes=photo.bytes}={}) {
    const key = owner + '/' + id;
    await env.BUCKET.put(key,bytes);
    await new PlannerRepository(DB).addMedia(owner,{id,key,filename:id+'.png',mimeType:'image/png',size:bytes.length,altText:alt});
  }
  function setVariantPhotos(ids) {
    DB.sql.prepare('UPDATE planner_variants SET media_ids_json=? WHERE owner_id=?').run(JSON.stringify(ids),'alice');
  }
  return {DB,env,send,calls,controls,uploaded,savePhoto,setVariantPhotos,move:amount=>{time+=amount;},sent:()=>sent};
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
  assert.equal((await h.send('preview',{source:{...source,revision:5}})).data.error.code,'BLUESKY_MEDIA_UNAVAILABLE');
});

test('reviewed photos reach Bluesky in order with their alt text, then the receipt follows the saved variant',async t => {
  const h = makeFixture(t);
  for (const photo of photos) await h.savePhoto(photo);
  h.setVariantPhotos(['green','violet']);
  const text = '👩‍💻 Einblick https://example.com/ideen.';
  h.DB.sql.prepare('UPDATE planner_variants SET body=? WHERE owner_id=?').run(text,'alice');
  const review = await h.send('preview',{source});
  assert.equal(review.status,200);
  assert.deepEqual(review.data.images,[photos[1],photos[0]].map(photo => ({id:photo.id,name:photo.id+'.png',alt:photo.alt,type:'image/png',size:photo.bytes.length})));
  assert.deepEqual(h.calls,[]);
  const approved = {id:review.data.id,confirm:true};
  const receipts = await Promise.all([h.send('publish',approved),h.send('publish',approved)]);
  assert.ok(receipts.some(result => result.data.state === 'published'));
  assert.equal(h.calls.filter(action => action === 'com.atproto.repo.createRecord').length,1);
  assert.deepEqual(new Set(h.uploaded),new Set(['green','violet']));
  assert.deepEqual(h.sent().record.embed,{$type:'app.bsky.embed.images',images:[photos[1],photos[0]].map(photo => ({alt:photo.alt,image:imageBlob(photo)}))});
  const byteStart = Buffer.byteLength('👩‍💻 Einblick ');
  const uri = 'https://example.com/ideen';
  assert.deepEqual(h.sent().record.facets,[{index:{byteStart,byteEnd:byteStart+Buffer.byteLength(uri)},features:[{$type:'app.bsky.richtext.facet#link',uri}]}]);
  assert.equal((await h.send('history')).data.receipts[0].sourceMatches,true);
  h.setVariantPhotos(['violet','green']);
  assert.equal((await h.send('history')).data.receipts[0].sourceMatches,false);
});

test('owned image validation blocks unavailable, oversized and changed content before provider access',async t => {
  const h = makeFixture(t);
  await h.savePhoto(photos[0]);
  await h.savePhoto(photos[0],{owner:'bob',id:'foreign'});
  await h.savePhoto(photos[0],{id:'large',bytes:new Uint8Array(2_000_001)});
  await h.savePhoto(photos[0],{id:'missing-alt',alt:''});
  for (const id of ['foreign','large','missing-alt']) {
    assert.equal((await h.send('preview',{text:'',mediaIds:[id]})).data.error.code,'BLUESKY_MEDIA_UNAVAILABLE');
  }
  assert.equal((await h.send('preview',{text:'',mediaIds:['violet','violet']})).data.error.code,'BLUESKY_MEDIA_INVALID');
  const review = await h.send('preview',{text:'',mediaIds:['violet']});
  assert.equal(review.status,200);
  await h.env.BUCKET.put('alice/violet',photos[1].bytes);
  assert.equal((await h.send('publish',{id:review.data.id,confirm:true})).data.error.code,'BLUESKY_MEDIA_UNAVAILABLE');
  assert.deepEqual(h.calls,[]);
});

test('a failed blob upload is retryable and an unknown image post requires a matching embed to reconcile',async t => {
  const h = makeFixture(t);
  await h.savePhoto(photos[0]);
  const review = await h.send('preview',{text:'',mediaIds:['violet']});
  const approved = {id:review.data.id,confirm:true};
  h.controls.wrongBlob = true;
  assert.equal((await h.send('publish',approved)).data.error.code,'BLUESKY_UPLOAD_FAILED');
  assert.equal((await h.send('status?id='+review.data.id)).data.state,'review');
  assert.equal(h.sent(),undefined);
  h.controls.wrongBlob = false;
  h.controls.loseReceipt = true;
  assert.equal((await h.send('publish',approved)).data.state,'unconfirmed');
  h.controls.wrongRecord = true;
  assert.equal((await h.send('status?id='+review.data.id)).data.state,'unconfirmed');
  h.controls.wrongRecord = false;
  assert.equal((await h.send('status?id='+review.data.id)).data.state,'published');
  assert.equal(h.calls.filter(action => action === 'com.atproto.repo.createRecord').length,1);
});

test('image migration preserves existing text receipts and rechecks the planner after staging a blob',async t => {
  const h = makeFixture(t,{migrateImages:false});
  h.DB.sql.prepare(`INSERT INTO bluesky_publications (id,site_origin,owner_id,target_did,target_handle,pds_origin,record_key,
      post_text,source_post_id,source_channel_id,source_revision,status,reviewed_at_ms,expires_at_ms,sent_at_ms)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,'published',?,?,?)`).run('a'.repeat(43),origin,'alice',did,'forgeideas.bsky.social',pds,
      'b'.repeat(13),caption,source.postId,source.channelId,source.revision,hostTime,hostTime+300000,hostTime);
  h.DB.sql.exec(imagesMigration);
  assert.equal((await h.send('history')).data.receipts[0].sourceMatches,true);
  assert.equal((await h.send('status?id='+'a'.repeat(43))).data.state,'published');
  await h.savePhoto(photos[0]);
  h.setVariantPhotos(['violet']);
  const review = await h.send('preview',{source});
  h.controls.afterUpload = () => h.DB.sql.prepare('UPDATE planner_profiles SET revision=5 WHERE owner_id=?').run('alice');
  assert.equal((await h.send('publish',{id:review.data.id,confirm:true})).data.error.code,'BLUESKY_SOURCE_CHANGED');
  assert.equal(h.sent(),undefined);
});

test('planner handoffs carry only an exact opaque reference',() => {
  const url = blueskyHandoffReference(source.postId,source.channelId,source.revision);
  assert.equal(url,'/bluesky-publish.html#planner=draft1&channel=channel1&revision=4');
  assert.deepEqual(readBlueskyHandoff(url.slice(url.indexOf('#'))),source);
  assert.equal(readBlueskyHandoff('#planner=draft1&channel=channel1&revision=4&text=hello'),null);
  assert.equal(blueskyHandoffReference('id?secret','channel1',4),null);
});

test('record keys resample out-of-range microseconds without changing the clock ID',t=>{
  const draws=[[37,1023],[1000],[999]];
  t.mock.method(crypto,'getRandomValues',array=>{
    const values=draws.shift();
    assert.equal(array.length,values.length);
    array.set(values);
    return array;
  });
  const key=blueskyRecordKey(hostTime);
  assert.match(key,/^[234567a-z]{13}$/);
  const alphabet='234567abcdefghijklmnopqrstuvwxyz';
  let raw=0n;
  for(const char of key)raw=raw*32n+BigInt(alphabet.indexOf(char));
  assert.equal(raw & 1023n,37n);
  assert.equal(raw>>10n,BigInt(hostTime)*1000n+999n);
  assert.equal(draws.length,0);
});
