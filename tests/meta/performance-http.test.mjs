import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {D1TestAdapter} from '../data/support.mjs';
import {handleMetaPerformance} from '../../modules/meta/performance-http.mjs';

const origin = 'https://planner.example';
const now = Date.parse('2026-12-01T10:00:00Z');
const day = 86_400_000;
const connection = {pageId:'123',instagramAccountId:'456',connectionId:'test',revision:1,apiVersion:'v26.0',pageAccessToken:'test-token'};

function fixture(t) {
  const DB = new D1TestAdapter();
  t.after(() => DB.sql.close());
  for (const tag of ['0014_meta_publications','0016_meta_publication_history']) {
    DB.sql.exec(readFileSync(new URL(`../../drizzle/${tag}.sql`,import.meta.url),'utf8'));
  }
  const env = {DB,TAKT_META_ENABLED:'true',TAKT_META_APP_SECRET:'test-secret'};
  let id = 0;
  const requests = [];
  return {
    requests,
    save(remoteId,{provider='instagram',target=provider==='instagram'?'456':'123',site=origin,owner='alice',age=1,status='published'}={}) {
      DB.sql.prepare(`INSERT INTO meta_publications (id,owner_id,site_origin,provider,connection_id,connection_revision,
        target_id,target_label,post_text,fingerprint,expires_at_ms,status,remote_id,recorded_at_ms)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(String(++id),owner,site,provider,'test',1,target,'Konto',
        'Testbeitrag\nmit Text','fingerprint',now,status,remoteId,now-age*day);
    },
    read(query,graph,{method='GET',owner='alice',expectedOrigin,loadConnection}={}) {
      const request = new Request(`${origin}/api/providers/meta/performance?${query}`,{method,headers:{
        ...(owner ? {'oai-authenticated-user-id':owner} : {}),...(expectedOrigin ? {Origin:expectedOrigin} : {}),
      }});
      return handleMetaPerformance(request,env,{clock:()=>now,loadConnection:loadConnection || (async (_env,scope) => {
        assert.equal(scope.siteOrigin,origin);
        return scope.owner === 'alice' ? connection : null;
      }),transport:async outbound => {
        requests.push(outbound);
        assert.equal(outbound.method,'GET');
        assert.equal(outbound.headers.get('Authorization'),'Bearer test-token');
        const url = new URL(outbound.url);
        assert.equal(url.origin,'https://graph.facebook.com');
        assert.match(url.searchParams.get('appsecret_proof'),/^[a-f0-9]{64}$/);
        const values = graph(url);
        const response = Response.json(values.body || values,{status:values.status || 200});
        Object.defineProperty(response,'url',{value:outbound.url});
        return response;
      }});
    },
  };
}

test('Instagram performance reads only recent confirmed posts for the active account and preserves unknown counts',async t => {
  const h = fixture(t);
  h.save('201');
  h.save('202',{age:2});
  h.save('203',{age:3});
  h.save('210',{age:8});
  h.save('211',{target:'457'});
  h.save('212',{owner:'bob'});
  h.save('213',{site:'https://another.example'});
  h.save('214',{status:'unconfirmed'});
  h.save('215',{age:-1});
  const response = await h.read('provider=instagram&days=7',url => {
    assert.equal(url.searchParams.get('fields'),'id,like_count,comments_count,permalink');
    switch (url.pathname) {
      case '/v26.0/201': return {id:'201',like_count:19,comments_count:0,permalink:'https://www.instagram.com/reel/demo/?tracking=1'};
      case '/v26.0/202': return {id:'202',like_count:'12',comments_count:4,permalink:'https://unrelated.example/p/demo/'};
      case '/v26.0/203': return {status:429,body:{error:{message:'Only for provider logs'}}};
      default: assert.fail(`Unexpected request to ${url.pathname}`);
    }
  });
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  const data = await response.json();
  assert.deepEqual(data.posts.map(post => post.id),['201','202','203']);
  assert.equal(data.posts[0].title,'Testbeitrag mit Text');
  assert.deepEqual(data.posts.map(post => post.metrics),[
    {reactions:19,comments:0},{reactions:null,comments:4},{reactions:null,comments:null},
  ]);
  assert.deepEqual(data.posts.map(post => post.link),['https://www.instagram.com/reel/demo/',null,null]);
  assert.equal(h.requests.length,3);
  assert.equal(data.hasMore,false);
});

test('Facebook performance reads only Page composite IDs and applies its result limit',async t => {
  const h = fixture(t);
  for (let index=1;index<=23;index++) h.save(`123_${index}`,{provider:'facebook',age:index});
  h.save('999_20',{provider:'facebook',age:21});
  const response = await h.read('provider=facebook&days=90',url => {
    assert.match(url.searchParams.get('fields'),/reactions\.limit\(0\)\.summary\(true\)/);
    return {id:url.pathname.split('/').pop(),reactions:{summary:{total_count:3}},comments:{summary:{total_count:2}},shares:{count:1}};
  });
  assert.equal(response.status,200);
  const result = await response.json();
  assert.equal(h.requests.length,20);
  assert.equal(result.posts.length,20);
  assert.equal(result.hasMore,true);
  assert.equal(result.posts[0].link,'https://www.facebook.com/123/posts/1');
  assert.deepEqual(result.posts[0].metrics,{reactions:3,comments:2,shares:1});
});

test('rejected requests and disconnected accounts receive no performance data',async t => {
  const h = fixture(t);
  h.save('201');
  const noGraph = () => assert.fail('Unexpected provider request');
  const query = 'provider=instagram&days=30';
  assert.equal((await h.read(query,noGraph,{owner:null})).status,401);
  assert.equal((await h.read(query,noGraph,{owner:'bob'})).status,409);
  assert.equal((await h.read(query,noGraph,{method:'POST'})).status,405);
  assert.equal((await h.read(query,noGraph,{expectedOrigin:'https://external.example'})).status,403);
  assert.equal((await h.read(query+'&post=201',noGraph)).status,400);
  assert.equal((await h.read('provider=instagram&days=365',noGraph)).status,400);
  let loads = 0;
  const response = await h.read(query,() => ({id:'201',like_count:21}),{
    loadConnection:async () => ++loads === 1 ? connection : null,
  });
  assert.equal(response.status,409);
  assert.deepEqual(await response.json(),{error:{code:'META_CONNECTION_REQUIRED'}});
  assert.equal(h.requests.length,1);
});
