import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {D1TestAdapter} from '../data/support.mjs';
import {handleMetaComments} from '../../modules/meta/comments-http.mjs';

const origin = 'https://planner.example';
const root = origin + '/api/providers/meta/comments';
const now = Date.parse('2026-12-01T10:00:00Z');
const time = '2026-12-01T08:00:00+0000';
const connection = {siteId:'takt',pageId:'123',instagramAccountId:'456',connectionId:'test',revision:1,
  apiVersion:'v26.0',pageAccessToken:'page-token',userAccessToken:'user-token'};

function fixture(t,graph) {
  const DB = new D1TestAdapter();
  t.after(() => DB.sql.close());
  for (const tag of ['0013_meta_oauth','0014_meta_publications','0016_meta_publication_history','0021_meta_comment_replies']) {
    DB.sql.exec(readFileSync(new URL(`../../drizzle/${tag}.sql`,import.meta.url),'utf8'));
  }
  DB.sql.prepare('INSERT INTO planner_meta_credentials VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('takt','alice','f'.repeat(64),'test',1,'74','123','Takt','456','takt',now+60000,'sealed','sealed',now);
  const env = {DB,TAKT_META_ENABLED:'true',TAKT_META_COMMENTS_ENABLED:'true',TAKT_META_PUBLISHING_ENABLED:'true',
    TAKT_META_APP_SECRET:'test-secret'};
  let id = 0;
  const requests = [];
  return {
    DB,env,requests,
    save(remoteId,{provider='instagram',target=provider==='instagram'?'456':'123',site=origin,owner='alice',status='published'}={}) {
      DB.sql.prepare(`INSERT INTO meta_publications (id,owner_id,site_origin,provider,connection_id,connection_revision,
        target_id,target_label,post_text,fingerprint,expires_at_ms,status,remote_id,recorded_at_ms)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(String(++id),owner,site,provider,'test',1,target,'Konto',
        'Testbeitrag','fingerprint',now,status,remoteId,now-30000);
    },
    request(path,body,{owner='alice',siteOrigin=origin,loadConnection}={}) {
      const request = new Request(root+path,{
        method:body?'POST':'GET',headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),
          ...(body?{Origin:siteOrigin,'Content-Type':'application/json','X-Planner-Request':'1'}:{})},
        body:body?JSON.stringify(body):undefined,
      });
      return handleMetaComments(request,env,{clock:()=>now,loadConnection:loadConnection || (async (_env,scope) =>
        scope.owner==='alice' && scope.siteOrigin===origin ? connection : null),transport:async outbound => {
        const url = new URL(outbound.url), method = outbound.method;
        const form = method==='POST' ? await outbound.formData() : null;
        requests.push({url,method,form,authorization:outbound.headers.get('Authorization')});
        assert.equal(url.origin,'https://graph.facebook.com');
        assert.match((form ?? url.searchParams).get('appsecret_proof'),/^[a-f0-9]{64}$/);
        const result = await graph(url.pathname,method);
        const response = Response.json(result);
        Object.defineProperty(response,'url',{value:outbound.url});
        return response;
      }});
    },
  };
}

test('Instagram inbox scopes comments and thread reads to the active account and its own confirmed posts',async t => {
  const h = fixture(t,path => {
    if (path === '/v26.0/201/comments') return {data:[{id:'75',text:'Mehr davon?',timestamp:time,from:{username:'lesen'}}]};
    if (path === '/v26.0/75/replies') return {data:[{id:'94',text:'Ab morgen.',timestamp:time}]};
    assert.fail(`Unexpected request ${path}`);
  });
  h.save('201');
  h.save('202',{target:'457'});
  h.save('203',{owner:'bob'});
  h.save('204',{site:'https://another.example'});
  h.save('205',{status:'unconfirmed'});
  const list = await h.request('?provider=instagram');
  assert.equal(list.status,200);
  const result = await list.json();
  assert.equal(result.canPublish,true);
  assert.deepEqual(result.posts.map(post => post.id),['201']);
  assert.deepEqual(result.posts[0].comments,[{id:'75',author:'lesen',time:'2026-12-01T08:00:00.000Z',text:'Mehr davon?',canReply:true}]);
  assert.equal((await h.request('/thread?provider=instagram&postId=202&commentId=75')).status,404);
  assert.equal((await h.request('/thread?provider=instagram&postId=201&commentId=99')).status,404);
  const thread = await h.request('/thread?provider=instagram&postId=201&commentId=75');
  assert.equal(thread.status,200);
  assert.equal((await thread.json()).comments[0].text,'Ab morgen.');
  assert.deepEqual(h.requests.map(r => [r.url.pathname,r.authorization]),[
    ['/v26.0/201/comments','Bearer user-token'],['/v26.0/201/comments','Bearer user-token'],
    ['/v26.0/201/comments','Bearer user-token'],['/v26.0/75/replies','Bearer user-token'],
  ]);
});

test('Facebook only replies to an eligible comment and concurrent submissions send once',async t => {
  const h = fixture(t,(path,method) => {
    if (path === '/v26.0/123_201/comments') return {data:[{id:'201_75',message:'Mehr?',can_comment:true},
      {id:'201_76',message:'Geschlossen',can_comment:false}]};
    if (path === '/v26.0/201_75/comments' && method === 'POST') return {id:'201_77'};
    assert.fail(`Unexpected request ${path}`);
  });
  h.save('123_201',{provider:'facebook'});
  const reply = {provider:'facebook',postId:'123_201',commentId:'201_75',text:'Ja, morgen.'};
  assert.equal((await h.request('/reply',reply,{owner:null})).status,401);
  assert.equal((await h.request('/reply',reply,{siteOrigin:'https://unrelated.example'})).status,403);
  assert.equal((await h.request('/reply',{...reply,postId:'999_201'})).status,404);
  assert.equal((await h.request('/reply',{...reply,commentId:'201_76'})).status,409);
  const receipt = await Promise.all([h.request('/reply',reply),h.request('/reply',reply)]);
  assert.ok(receipt.some(result => result.status===200));
  const replay = await h.request('/reply',reply);
  assert.deepEqual(await replay.json(),{state:'published',id:'201_77'});
  const outbound = h.requests.filter(request => request.method==='POST');
  assert.equal(outbound.length,1);
  assert.equal(outbound[0].authorization,'Bearer page-token');
  assert.equal(outbound[0].form.get('message'),reply.text);
});

test('reply remains unconfirmed after a failed provider exchange and cannot be sent again',async t => {
  const h = fixture(t,(path,method) => {
    if (path === '/v26.0/201/comments') return {data:[{id:'75',text:'Mehr?',timestamp:time}]};
    if (path === '/v26.0/75/replies' && method === 'POST') throw new Error('Simulated dropped provider receipt');
    assert.fail(`Unexpected request ${path}`);
  });
  h.save('201');
  const reply = {provider:'instagram',postId:'201',commentId:'75',text:'Ja.'};
  h.env.TAKT_META_COMMENTS_ENABLED = 'false';
  assert.equal((await h.request('/reply',reply)).status,503);
  h.env.TAKT_META_COMMENTS_ENABLED = 'true';
  let loads = 0;
  const revoked = await h.request('/reply',reply,{loadConnection:async () => ++loads===1?connection:null});
  assert.equal(revoked.status,409);
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS count FROM meta_comment_replies').get().count,0);
  for (let attempt=0;attempt<2;attempt++) {
    const response = await h.request('/reply',reply);
    assert.equal(response.status,202);
    assert.deepEqual(await response.json(),{state:'unconfirmed'});
  }
  assert.equal(h.requests.filter(request => request.method==='POST').length,1);
});

test('read-only receipt fetches just the published Page post and leaves inbox and writes off',async t=>{
  const f=fixture(t,path=>{
    assert.equal(path,'/v26.0/123_456/comments');
    return {data:[{id:'456_789',message:'Hallo',from:{name:'Alex'}}]};
  });
  f.env.TAKT_META_COMMENTS_ENABLED='false';
  f.env.TAKT_META_RECEIPT_COMMENTS_ENABLED='true';
  const path='/post?provider=facebook&postId=123_456';
  f.save('123_456',{provider:'facebook',owner:'bob'});
  assert.equal((await f.request(path)).status,404);
  assert.equal((await f.request('?provider=facebook')).status,503);
  assert.equal((await f.request('/reply',{provider:'facebook',postId:'123_456',commentId:'456_789',text:'A'})).status,503);
  assert.equal(f.requests.length,0);
  f.save('123_456',{provider:'facebook'});
  const data=await (await f.request(path)).json();
  assert.equal(data.comments[0].text,'Hallo');
  assert.equal(f.requests.length,1);
});

test('receipt pages use only the Graph cursor and never expose the paging URL',async t=>{
  const h=fixture(t,()=>({data:[],paging:{next:'https://example.test/?access_token=secret',cursors:{after:'abc+1='}}}));
  h.save('123_456',{provider:'facebook'});
  const path='/post?provider=facebook&postId=123_456';
  assert.deepEqual(await (await h.request(path)).json(),{comments:[],hasMore:true,canPublish:true,after:'abc+1='});
  assert.equal((await h.request(path+'&after=https://other.example')).status,400);
  assert.equal((await h.request(path+'&after=abc%2B1%3D')).status,200);
  assert.equal(h.requests[1].url.searchParams.get('after'),'abc+1=');
});

test('Page inbox independently enables a confirmed receipt reply without changing OAuth or Instagram',async t=>{
  const h=fixture(t,(path,method)=>{
    if(method==='POST')return {id:'456_901'};
    return {data:[{id:'456_789',message:'Test',can_comment:true,created_time:time}]};
  });
  h.env.TAKT_META_COMMENTS_ENABLED='false';
  h.env.TAKT_META_PAGE_INBOX_ENABLED='true';
  h.save('123_456',{provider:'facebook'});
  assert.equal((await h.request('?provider=instagram')).status,503);
  assert.equal((await (await h.request('/post?provider=facebook&postId=123_456')).json()).canPublish,true);
  const input={provider:'facebook',postId:'123_456',commentId:'456_789',text:'Antwort',receipt:true,after:'page2'};
  assert.equal((await h.request('/reply',{...input,after:'https://example.test/'})).status,400);
  for(let i=0;i<2;i++)assert.equal((await (await h.request('/reply',input)).json()).state,'published');
  assert.equal(h.requests[1].url.searchParams.get('after'),'page2');
  assert.equal(h.requests.filter(r=>r.method==='POST').length,1);
});

test('preview picture only requests a verified owned post and approved media without sending tokens to the CDN',async t=>{
  const h=fixture(t,()=>({id:'123_456',full_picture:'https://scontent.example.fbcdn.net/photo.jpg'}));
  h.save('123_456',{provider:'facebook'});
  const path='/picture?provider=facebook&postId=123_456';
  assert.equal((await h.request(path,undefined,{owner:'bob'})).status,409);
  assert.equal((await h.request(path+'&url=bad')).status,400);
  assert.equal(h.requests.length,0);
  const {previewPicture}=await import('../../modules/meta/preview-picture.mjs');
  const deadline={run:promise=>promise};
  const image=await previewPicture({deadline,postId:'123_456',readGraph:async()=>({id:'123_456',full_picture:'https://scontent.example.fbcdn.net/photo.jpg'}),
    transport:async req=>{
      assert.equal(req.headers.has('Authorization'),false);
      assert.equal(req.redirect,'manual');
      return new Response('photo',{headers:{'Content-Type':'image/jpeg'}});
    }});
  assert.equal(await image.text(),'photo');
  assert.equal(await previewPicture({deadline,postId:'123_456',readGraph:async()=>({id:'123_456',full_picture:'https://fbcdn.net.invalid/photo.jpg'}),transport:()=>assert.fail()}),null);
});

test('comment alerts skip stale or unavailable posts and include only new activity',async()=>{
  const {changedPosts}=await import('../../public/comment-alerts.js');
  const posts=[{id:'p',comments:[{time}]},{id:'empty',comments:null},{id:'old',comments:[{time:null}]}];
  assert.deepEqual(changedPosts(posts,Date.parse(time)-1),['p']);
  assert.deepEqual(changedPosts(posts,Date.parse(time)),[]);
});
