import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createAutomationPost} from '../../modules/automation/post-service.mjs';
import {createSocialAutomation,isSocialProvider,isTextProvider} from '../../modules/automation/social-publish.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {handleSocialOAuth} from '../../modules/oauth/social-http.mjs';
import {reviewTTL} from '../../modules/social/publication-store.mjs';
import {D1TestAdapter,R2TestAdapter,png} from '../data/support.mjs';
import {fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';

const owner='alice',siteOrigin='https://planner.example',siteId='pin-site';
const now=Date.parse('2029-01-03T08:13:00Z'),clock=()=>now;
const boardId='12345678901234567890123456789012',boardName='Sommer 🌞';
const account={id:'123456789',username:'studio'};
const board={id:boardId,name:boardName,privacy:'PUBLIC',owner:account};
const boardsURL='https://api.pinterest.com/v5/boards';
const title='  Ein Titel 🌳  ',altText='  Wiese am See  ',description='  Sommer\n#Auszeit  ';
const input={mode:'schedule',scheduledAt:new Date(now+600000).toISOString(),timezone:'Europe/Berlin',
  title,text:'Haupttext',channels:[{id:'pinterest',boardId,mediaIds:['bild'],text:description}]};
const config={owner,siteOrigin,publishEnabled:true};
const unavailable={status:409,code:'SOCIAL_TARGET_UNAVAILABLE'};

async function setup(t) {
  const DB=new D1TestAdapter(),BUCKET=new R2TestAdapter(),sql=DB.sql;
  t.after(()=>sql.close());
  for (const tag of ['0018_automation_requests','0025_social_oauth','0029_pinterest_publications']) {
    sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  }
  const env={DB,BUCKET,TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:siteOrigin,
    TAKT_PINTEREST_CLIENT_ID:'1777',TAKT_PINTEREST_CLIENT_SECRET:'fixture-secret',
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,23).toString('base64')}}),
    TAKT_PINTEREST_PUBLISHING_ENABLED:'true',TAKT_SOCIAL_SCHEDULING_ENABLED:'true',
    TAKT_SOCIAL_AUTOMATION_ENABLED:'true',TAKT_PINTEREST_AUTOMATION_ENABLED:'true'};
  // Synthetic OAuth handshake. Use the real encrypted grant without a live provider.
  const oauth=siteOrigin+'/api/providers/pinterest/oauth/';
  const authOptions={clock,transport:async request=>fixtureResponse(request.url,request.method==='GET'?account:{
    token_type:'bearer',access_token:'fixture-access',expires_in:3600,refresh_token:'fixture-refresh',refresh_token_expires_in:5184000,
    scope:'user_accounts:read,boards:read,boards:write,pins:read,pins:write'})};
  const headers={'oai-authenticated-user-id':owner};
  const start=await handleSocialOAuth(new Request(oauth+'start',{method:'POST',
    headers:{...headers,Origin:siteOrigin,'Content-Type':'application/json','X-Planner-Request':'1'},body:'{}'}),env,authOptions);
  const state=new URL((await start.json()).authorizationUrl).searchParams.get('state');
  const callback=await handleSocialOAuth(new Request(oauth+'callback?state='+state+'&code=test',{
    headers:{...headers,Cookie:start.headers.get('Set-Cookie').split(';')[0]}}),env,authOptions);
  assert.equal(new URL(callback.headers.get('Location')).searchParams.get('pinterest'),'linked');
  sql.prepare("INSERT INTO pinterest_schedule_heartbeats VALUES (?,?,'pinterest',?)").run(siteOrigin,siteId,now);
  async function add(id,bytes=png) {
    const key=owner+'/'+id;
    await BUCKET.put(key,bytes);
    await new PlannerRepository(DB).addMedia(owner,{id,key,filename:'foto.png',mimeType:'image/png',size:bytes.length,altText});
  }
  await add('bild');
  const calls=[];
  const transport=async request=>{
    calls.push(request.method+' '+request.url);
    return fixtureResponse(request.url,{...board,id:new URL(request.url).pathname.split('/').at(-1)});
  };
  const social=createSocialAutomation(env,config,clock,transport);
  const create=(key,body=input,api=social,afterPrepare=()=>{})=>createAutomationPost(env,{owner,clock,input:body,
    idempotencyKey:key,beforeCreate:async({post,input,media})=>{
      const jobs=await api.prepare(post,input,media);
      afterPrepare();
      return jobs;
    }});
  const status=operation=>social.status(operation,operation.targets[0]);
  const rows=()=>sql.prepare('SELECT * FROM pinterest_publications').all();
  return {env,sql,add,transport,social,create,status,rows,calls};
}

test('only an explicitly enabled, connected Pinterest account with media storage and live cron is available locally',async t=>{
  const h=await setup(t);
  assert.equal(isSocialProvider('pinterest'),true);
  assert.equal(isTextProvider('pinterest'),false);
  assert.equal(isSocialProvider('reddit'),false);
  assert.equal(isSocialProvider('threads') && isTextProvider('linkedin'),true);
  assert.deepEqual(await h.social.channels(),{linkedin:false,threads:false,pinterest:true});
  const inactive=[{TAKT_PINTEREST_AUTOMATION_ENABLED:true},{TAKT_PINTEREST_AUTOMATION_ENABLED:undefined},
    {TAKT_SOCIAL_AUTOMATION_ENABLED:'false'},{TAKT_SOCIAL_SCHEDULING_ENABLED:undefined},
    {TAKT_PINTEREST_PUBLISHING_ENABLED:'false'},{BUCKET:{get:true}},{TAKT_SITE_ID:'another-site'}];
  for (const api of [...inactive.map(change=>createSocialAutomation({...h.env,...change},config,clock,h.transport)),
      createSocialAutomation(h.env,{...config,publishEnabled:false},clock,h.transport),
      createSocialAutomation(h.env,{...config,owner:'someone'},clock,h.transport),
      createSocialAutomation(h.env,config,()=>now+reviewTTL+1,h.transport)]) {
    assert.equal((await api.channels()).pinterest,false);
    await assert.rejects(api.boards(null),unavailable);
    await assert.rejects(h.create('not-ready',input,api),unavailable);
  }
  await assert.rejects(h.create('expires',{...input,scheduledAt:new Date(now+3600000).toISOString()}),unavailable);
  assert.deepEqual(h.calls,[]);
  assert.deepEqual(h.rows(),[]);
});

test('board list is read-only and refuses to expose a stale account after a concurrent disconnect',async t=>{
  const h=await setup(t);
  await assert.rejects(h.social.boards('bad bookmark'),{code:'PIN_BOOKMARK_INVALID'});
  const bookmark='page+2=';
  const listing=request=>{
    h.calls.push(request.method+' '+request.url);
    return fixtureResponse(request.url,{items:[board,{...board,id:'200',privacy:'SECRET'}],bookmark:null});
  };
  assert.deepEqual(await createSocialAutomation(h.env,config,clock,listing).boards(bookmark),{targetLabel:'@studio',boards:[{id:boardId,name:boardName}],bookmark:null});
  assert.deepEqual(h.calls,['GET '+boardsURL+'?privacy=PUBLIC&page_size=20&bookmark=page%2B2%3D']);
  await assert.rejects(createSocialAutomation(h.env,config,clock,request=>{
    h.sql.exec('DELETE FROM planner_social_credentials');
    return listing(request);
  }).boards(null),unavailable);
});

test('Pin job and receipt preserve the exact board, variant, title, alt text and image digest; replay is local',async t=>{
  const h=await setup(t);
  const operation=await h.create('summer');
  const [row]=h.rows();
  assert.match(row.id,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(row.source_revision,operation.revision);
  assert.equal(row.source_variant_id,operation.post.variants[0].id);
  assert.equal(row.board_id,boardId);
  assert.equal(row.pin_link,null);
  assert.equal(row.pin_title,title);
  assert.equal(row.source_title,title);
  assert.equal(row.post_text,description);
  assert.equal(row.pin_alt,altText);
  assert.equal(row.source_alt,altText);
  assert.equal(row.media_digest,createHash('sha256').update(png).digest('hex'));
  assert.deepEqual(await h.status(operation),{id:row.id,provider:'pinterest',channelId:'pinterest',boardName,
    state:'scheduled',scheduledAt:input.scheduledAt});
  h.sql.exec("UPDATE pinterest_publications SET state='sending'");
  assert.equal((await h.status(operation)).state,'unconfirmed');
  h.sql.exec("UPDATE pinterest_publications SET state='published',remote_id='56789'");
  delete h.env.TAKT_PINTEREST_AUTOMATION_ENABLED;
  const replay=await h.create('summer');
  assert.equal(replay.replayed,true);
  assert.equal((await h.status(replay)).remoteId,'56789');
  assert.deepEqual(h.calls,['GET '+boardsURL+'/'+boardId]);
});

test('parallel keys cannot reserve the same board and image under different captions or media IDs',async t=>{
  const h=await setup(t);
  await h.add('copy');
  const change=(id,destination)=>({...input,channels:[{id:'pinterest',mediaIds:[id],boardId:destination}]});
  const results=await Promise.all([h.create('a'),h.create('b',change('copy',boardId))]);
  assert.deepEqual((await Promise.all(results.map(h.status))).map(r=>r.state).sort(),['blocked','scheduled']);
  assert.equal(h.rows().length,2);
  assert.equal((await h.status(await h.create('c',change('bild','777')))).state,'scheduled');
  const bytes=new Uint8Array(png);
  bytes[bytes.length-1]=1;
  await h.add('other',bytes);
  assert.equal((await h.status(await h.create('d',change('other',boardId)))).state,'scheduled');
  for (const state of ['sending','unconfirmed','published']) {
    h.sql.prepare("UPDATE pinterest_publications SET state=?,remote_id=? WHERE board_id=? AND media_id IN ('bild','copy') AND state<>'blocked'")
      .run(state,state==='published'?'8912':null,boardId);
    assert.equal((await h.status(await h.create('dup-'+state))).state,'blocked');
  }
});

test('a changing grant, worker or image cannot turn a verified board into a scheduled job during the batch',async t=>{
  for (const change of ['DELETE FROM planner_social_credentials','DELETE FROM pinterest_schedule_heartbeats',
      "UPDATE planner_media SET alt_text='Anderes Motiv'"]) {
    const h=await setup(t);
    const operation=await h.create('race',input,h.social,()=>h.sql.exec(change));
    assert.equal((await h.status(operation)).state,'blocked');
  }
});

test('failed board or media verification leaves no job, key or post; concurrent retries share one receipt',async t=>{
  const h=await setup(t);
  const api=createSocialAutomation(h.env,config,clock,async request=>fixtureResponse(request.url,{...board,privacy:'SECRET'}));
  await assert.rejects(h.create('retry',input,api),{code:'PIN_BOARD_INVALID',status:409});
  await h.env.BUCKET.delete('alice/bild');
  await assert.rejects(h.create('retry'),{code:'PIN_MEDIA_INVALID',status:409});
  for (const table of ['planner_posts','planner_automation_requests','pinterest_publications']) {
    assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,0);
  }
  await h.env.BUCKET.put('alice/bild',png);
  const [first,second]=await Promise.all([h.create('retry'),h.create('retry')]);
  assert.equal(first.postId,second.postId);
  assert.notEqual(first.replayed,second.replayed);
  assert.equal(h.rows().length,1);
});
