import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {createAutomationHandler} from '../../modules/automation/http.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {blueskyClientMetadata} from '../../modules/bluesky/client-metadata.mjs';
import {handleBlueskyOAuth} from '../../modules/bluesky/oauth-http.mjs';
import {handleBlueskyPublishing} from '../../modules/bluesky/publishing-http.mjs';

const site='https://planner.example', issuer='https://bsky.social';
const root='/api/providers/bluesky/oauth/', callback=site+root+'callback';
const pds='https://shimeji.us-east.host.bsky.network', did='did:plc:abcdefghijklmnopqrstuvwx', handle='takt-testing.bsky.social';
const access='access-secret',refresh='refresh-secret';
const statusUrl=outcome=>site+'/?bluesky='+outcome+'#connections';
const hash=value=>createHash('sha256').update(value).digest('base64url');
const decode=part=>JSON.parse(Buffer.from(part,'base64url').toString('utf8'));
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGMoj1wBRAwQCgAoagXh54gxYgAAAABJRU5ErkJggg==','base64');

function fixture(t,{publish=true,change=()=>{},routed=false}={}){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const name of ['0022_bluesky_publications','0023_bluesky_images','0026_bluesky_oauth']){
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+name+'.sql',import.meta.url),'utf8'));
  }
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_BLUESKY_SITE_ORIGIN:site,TAKT_BLUESKY_OAUTH_ENABLED:'true',
    TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED:String(publish),
    TAKT_BLUESKY_KEYRING_JSON:JSON.stringify({activeKeyId:'main',keys:{main:Buffer.alloc(32,12).toString('base64')}})};
  let time=1796000000000;
  const clock=()=>time;
  const calls=[],jti=new Set(),protocolErrors=[];
  let state,challenge,publicKey,token=access,records=0,refreshes=0;
  t.after(()=>assert.deepEqual(protocolErrors,[]));
  async function dpop(request){
    const jwt=request.headers.get('DPoP');
    const [header,payload,signature]=jwt.split('.');
    const {typ,alg,jwk}=decode(header);
    assert.equal(typ,'dpop+jwt');
    assert.equal(alg,'ES256');
    assert.deepEqual(Object.keys(jwk).sort(),['crv','kty','x','y']);
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,Buffer.from(signature,'base64url'),Buffer.from(header+'.'+payload)),true);
    const claims=decode(payload);
    assert.equal(claims.htu,request.url);
    assert.equal(claims.htm,request.method);
    assert.equal(claims.iat,Math.floor(time/1000));
    assert.ok(!jti.has(claims.jti));
    jti.add(claims.jti);
    if(request.url===issuer+'/oauth/par'&&!claims.nonce)publicKey=jwk;
    assert.deepEqual(jwk,publicKey);
    if(request.url.startsWith(pds+'/')){
      assert.equal(claims.ath,hash(token));
      assert.equal(request.headers.get('Authorization'),'DPoP '+token);
    }else{
      assert.equal(claims.ath,undefined);
      assert.equal(request.headers.get('Authorization'),null);
    }
    return claims;
  }
  async function serve(req){
    const url=new URL(req.url);
    calls.push(url.href);
    const path=url.pathname;
    assert.equal(req.redirect,'manual');
    assert.equal(req.credentials,'omit');
    const client=blueskyClientMetadata(env);
    const res={body:{},status:200,headers:{}};
    if(req.method==='GET'){
      assert.equal(req.headers.get('Authorization'),null);
      assert.equal(req.headers.get('DPoP'),null);
      if(req.url===issuer+'/.well-known/oauth-authorization-server'){
        res.body={issuer,authorization_endpoint:issuer+'/oauth/authorize',token_endpoint:issuer+'/oauth/token',
          pushed_authorization_request_endpoint:issuer+'/oauth/par',scopes_supported:['atproto'],code_challenge_methods_supported:['S256'],
          dpop_signing_alg_values_supported:['ES256'],token_endpoint_auth_methods_supported:['none'],
          authorization_response_iss_parameter_supported:true,require_pushed_authorization_requests:true};
      }else if(req.url==='https://plc.directory/'+did){
        res.headers['Content-Type']='application/did+ld+json; charset=utf-8';
        res.body={id:did,alsoKnownAs:['at://'+handle],service:[{type:'AtprotoPersonalDataServer',id:'#atproto_pds',serviceEndpoint:pds}]};
      }else if(req.url===pds+'/.well-known/oauth-protected-resource')res.body={resource:pds,authorization_servers:[issuer]};
      else if(url.origin==='https://public.api.bsky.app'&&path==='/xrpc/app.bsky.actor.getProfile'){
        assert.equal(url.searchParams.get('actor'),did);
        res.body={did,handle};
      }else if(req.url===issuer+'/xrpc/com.atproto.identity.resolveHandle?handle='+handle)res.body={did};
      else assert.fail('Unexpected GET '+url.href);
    }else{
      const claims=await dpop(req);
      assert.equal(req.method,'POST');
      if(url.origin===issuer){
        res.headers['DPoP-Nonce']='issuer-nonce';
        const params=new URLSearchParams(await req.text());
        assert.equal(params.get('client_id'),client.client_id);
        if(!claims.nonce){
          assert.equal(path,'/oauth/par');
          res.status=400;
          res.body={error:'use_dpop_nonce'};
        }else if(path==='/oauth/par'){
          assert.equal(claims.nonce,'issuer-nonce');
          assert.equal(params.get('scope'),client.scope);
          assert.equal(params.get('redirect_uri'),callback);
          assert.equal(params.get('code_challenge_method'),'S256');
          state=params.get('state');
          challenge=params.get('code_challenge');
          res.status=201;
          res.body={request_uri:'urn:ietf:params:oauth:request_uri:req-123abc',expires_in:300};
        }else{
          assert.equal(path,'/oauth/token');
          assert.equal(claims.nonce,'issuer-nonce');
          const rotate=params.get('grant_type')==='refresh_token';
          if(rotate){
            assert.equal(params.get('refresh_token'),refresh);
            token='rotated-secret';
            refreshes++;
          }else{
            assert.equal(params.get('grant_type'),'authorization_code');
            assert.equal(params.get('code'),'approved');
            assert.equal(params.get('redirect_uri'),callback);
            assert.equal(hash(params.get('code_verifier')),challenge);
          }
          res.body={access_token:token,scope:client.scope,sub:did,token_type:'DPoP',expires_in:120,
            ...(publish?{refresh_token:rotate?'second-refresh':refresh}:{})};
        }
      }else{
        assert.equal(url.origin,pds);
        res.headers['DPoP-Nonce']='resource-nonce';
        if(!claims.nonce){
          res.status=401;
          res.body={error:'InvalidToken'};
          res.headers['WWW-Authenticate']='DPoP error="use_dpop_nonce"';
        }else if(path==='/xrpc/com.atproto.repo.uploadBlob'){
          assert.equal(claims.nonce,'resource-nonce');
          assert.equal(req.headers.get('Content-Type'),'image/png');
          assert.deepEqual(Buffer.from(await req.arrayBuffer()),image);
          res.body={blob:{$type:'blob',mimeType:'image/png',size:image.length,ref:{$link:'bafkreidtqltfu3e44brw2vbv5v3m74km47gyjqy7bxjpawiijolw4sornm'}}};
        }else{
          assert.equal(path,'/xrpc/com.atproto.repo.createRecord');
          assert.equal(claims.nonce,'resource-nonce');
          const body=await req.json();
          assert.equal(body.repo,did);
          assert.equal(body.collection,'app.bsky.feed.post');
          assert.equal(body.record.text,'Stadtgarten');
          if(body.record.embed)assert.equal(body.record.embed.images[0].alt,'Garten');
          records++;
          res.body={uri:'at://'+did+'/app.bsky.feed.post/'+body.rkey,cid:'bafyreib3kfkibixq4ltu6t77az4mcnkkt7y5lvqtb65ektrz7jgakdr6ey'};
        }
      }
    }
    await change(path,res);
    const response=Response.json(res.body,{status:res.status,headers:res.headers});
    Object.defineProperty(response,'url',{value:req.url});
    return response;
  }
  const transport=async req=>{try{return await serve(req);}catch(error){protocolErrors.push(error);throw error;}};
  const worker=createSitesHandler({oauthTransport:transport,clock,assets:{'/index.html':{body:'Takt',type:'text/html'}}});
  async function send(path,body,{owner='alice',headers={},override=env}={}){
    const req=new Request(site+path,{method:body?'POST':'GET',headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),
      ...(body?{Origin:site,'Content-Type':'application/json','X-Planner-Request':'1'}:{}),...headers},body:body?JSON.stringify(body):undefined});
    if(routed)return worker.fetch(req,override);
    return await handleBlueskyOAuth(req,override,{transport,clock})??handleBlueskyPublishing(req,override,{transport,clock});
  }
  const start=async()=>{
    const result=await send(root+'start',{});
    assert.equal(result.status,200);
    const cookie=result.headers.get('Set-Cookie');
    assert.match(cookie,/^__Host-takt-bluesky-[a-f0-9]{64}=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=300$/);
    const payload=await result.json(),auth=new URL(payload.authorizationUrl);
    assert.equal(auth.origin+auth.pathname,issuer+'/oauth/authorize');
    assert.deepEqual(Object.fromEntries(auth.searchParams),{client_id:site+'/bluesky-client-metadata.json',request_uri:'urn:ietf:params:oauth:request_uri:req-123abc'});
    assert.equal(payload.expiresAtMs,clock()+300000);
    return {cookie:cookie.split(';')[0],state};
  };
  const finish=({cookie,state},{extra='code=approved',owner,iss=issuer}={})=>send(root+'callback?'+new URLSearchParams({state,iss})+'&'+extra,null,
    {owner,headers:{Cookie:cookie,'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'}});
  const ready=async options=>(await send(root+'readiness',null,options)).json();
  const publication=(action,body)=>send('/api/providers/bluesky/publishing/'+action,body);
  const connect=async()=>assert.equal((await finish(await start())).headers.get('Location'),statusUrl('linked'));
  return {env,DB,send,start,finish,ready,publish:publication,connect,calls,move:ms=>time+=ms,records:()=>records,refreshes:()=>refreshes};
}

test('Bluesky public metadata contains no credentials, supports a separate public origin and is off by default',async t=>{
  const h=fixture(t);
  const path='/bluesky-client-metadata.json';
  assert.equal((await h.send(path,null,{owner:null,override:{}})).status,404);
  const response=await h.send(path,null,{owner:null});
  const metadata=await response.json();
  assert.equal(metadata.client_id,site+path);
  assert.deepEqual(metadata.redirect_uris,[callback]);
  assert.equal(metadata.scope,'atproto repo:app.bsky.feed.post?action=create blob:image/*');
  assert.equal(metadata.dpop_bound_access_tokens,true);
  assert.doesNotMatch(JSON.stringify(metadata),/activeKeyId|password|secret|owner_id/i);
  h.env.TAKT_BLUESKY_CLIENT_ORIGIN='https://api.example';
  assert.equal((await h.send(path,null,{owner:null})).status,404);
  const api=await handleBlueskyOAuth(new Request('https://api.example'+path),h.env);
  assert.equal((await api.json()).client_id,'https://api.example'+path);
  assert.equal(h.calls.length,0);
});

test('Bluesky OAuth verifies state, browser, issuer, owner, DPoP, PKCE and a single-use callback before linking',async t=>{
  const h=fixture(t);
  assert.equal((await h.send(root+'readiness',null,{owner:null})).status,401);
  assert.equal((await h.send(root+'start',{},{headers:{Origin:'https://other.example'}})).status,403);
  assert.equal((await h.send(root+'start',{},{headers:{'X-Planner-Request':'0'}})).status,403);
  assert.equal((await h.send(root+'start',{handle:'other'})).status,400);
  assert.equal((await h.ready()).stage,'ready');
  assert.equal(h.calls.length,0);
  const login=await h.start(),before=h.calls.length;
  for(const r of [await h.finish(login,{owner:'bob'}),await h.finish(login,{iss:'https://other.example'}),
    await h.finish({...login,cookie:''}),await h.finish({...login,cookie:login.cookie+'; '+login.cookie}),await h.finish(login,{extra:'code=a&code=b'})]){
    assert.equal(r.headers.get('Location'),statusUrl('failed'));
  }
  assert.equal(h.calls.length,before);
  const result=await Promise.all([h.finish(login),h.finish(login)]);
  assert.deepEqual(result.map(r=>r.headers.get('Location')).sort(),[statusUrl('failed'),statusUrl('linked')]);
  const ready=await h.ready();
  assert.equal(ready.connection.label,'@'+handle);
  assert.equal(ready.stage,'linked');
  assert.equal((await h.ready({owner:'bob'})).connection,null);
  assert.doesNotMatch(JSON.stringify(ready),/secret|nonce|access_token/);
  const row=h.DB.sql.prepare('SELECT * FROM bluesky_oauth_credentials').get();
  assert.doesNotMatch(JSON.stringify(row),/secret|testing\.bsky|access_token/);
  assert.equal((await h.send(root+'start',{})).status,409);
  h.DB.sql.exec("UPDATE bluesky_oauth_credentials SET connection_id='11111111-2222-4333-a444-555555555555'");
  assert.equal((await h.send(root+'readiness')).status,503);
});

test('Bluesky cancellation and expiry never exchange a code',async t=>{
  const h=fixture(t);
  assert.equal((await h.finish(await h.start(),{extra:'error=access_denied'})).headers.get('Location'),statusUrl('cancelled'));
  const login=await h.start();
  h.move(300001);
  assert.equal((await h.finish(login)).headers.get('Location'),statusUrl('failed'));
  assert.ok(!h.calls.includes(issuer+'/oauth/token'));
});

for(const [name,path,change] of [
  ['foreign personal server','/'+did,res=>res.body.service[0].serviceEndpoint='https://example.net'],
  ['wrong protected-resource issuer','/.well-known/oauth-protected-resource',res=>res.body.authorization_servers=['https://other.example']],
  ['wrong handle binding','/xrpc/com.atproto.identity.resolveHandle',res=>res.body.did='did:plc:zzzzzzzzzzzzzzzzzzzzzzzz'],
  ['partial scope','/oauth/token',res=>res.body.scope='atproto'],
  ['missing proof nonce','/oauth/token',res=>delete res.headers['DPoP-Nonce']],
  ['bearer instead of bound token','/oauth/token',res=>res.body.token_type='Bearer']
]){
  test('Bluesky rejects '+name,async t=>{
    const h=fixture(t,{change:(where,res)=>{if(where===path)change(res);}});
    assert.equal((await h.finish(await h.start())).headers.get('Location'),statusUrl('failed'));
    assert.equal((await h.ready()).connection,null);
  });
}

test('Bluesky identity-only access never grants publishing and expires without a refresh',async t=>{
  const h=fixture(t,{publish:false});
  await h.connect();
  assert.equal((await h.ready()).publishingEnabled,false);
  assert.deepEqual(await (await h.publish('readiness')).json(),{ready:false});
  h.move(120001);
  assert.equal((await h.ready()).stage,'expired');
});

test('Bluesky OAuth sends approved images with DPoP, rotates an expired token once and retains the receipt',async t=>{
  const h=fixture(t);
  await h.connect();
  assert.deepEqual(await (await h.publish('readiness')).json(),{ready:true,handle,oauth:true});
  await h.env.BUCKET.put('alice/image',image);
  await new PlannerRepository(h.DB).addMedia('alice',{id:'image',key:'alice/image',filename:'garten.png',mimeType:'image/png',size:image.length,altText:'Garten'});
  const preview=await (await h.publish('preview',{text:'Stadtgarten',mediaIds:['image']})).json();
  assert.equal(preview.targetLabel,'@'+handle);
  assert.equal(h.records(),0);
  h.move(120001);
  const result=await (await h.publish('publish',{id:preview.id,confirm:true})).json();
  assert.equal(result.state,'published');
  assert.equal(h.records(),1);
  assert.equal(h.refreshes(),1);
  assert.deepEqual(await (await h.publish('publish',{id:preview.id,confirm:true})).json(),result);
  assert.equal(h.records(),1);
});

test('Bluesky disconnect fences an earlier preview and a configured legacy account takes precedence',async t=>{
  const h=fixture(t);
  await h.connect();
  const {id:connectionId,revision}= (await h.ready()).connection;
  const preview=await (await h.publish('preview',{text:'Stadtgarten'})).json();
  assert.equal((await h.send(root+'disconnect',{connectionId,revision:2})).status,409);
  assert.equal((await h.send(root+'disconnect',{connectionId,revision})).status,204);
  assert.equal((await h.ready()).stage,'ready');
  await h.connect();
  assert.equal((await h.publish('publish',{id:preview.id,confirm:true})).status,409);
  assert.equal(h.records(),0);
  Object.assign(h.env,{TAKT_BLUESKY_ENABLED:'true',TAKT_BLUESKY_OWNER_ID:'alice',TAKT_BLUESKY_DID:did,
    TAKT_BLUESKY_PDS_ORIGIN:pds,TAKT_BLUESKY_HANDLE:'legacy.bsky.social',TAKT_BLUESKY_APP_PASSWORD:'test-demo-here-only'});
  assert.equal((await h.ready()).stage,'not_configured');
  assert.deepEqual(await (await h.publish('readiness')).json(),{ready:true,handle:'legacy.bsky.social'});
});

test('Hosted Worker accepts only the signed-in Bluesky return, public API serves exclusively the metadata',async t=>{
  const h=fixture(t,{routed:true});
  assert.equal((await h.send('/bluesky-client-metadata.json',null,{owner:null})).status,200);
  assert.equal((await h.send(root+'readiness',null,{owner:null})).status,401);
  const login=await h.start();
  assert.equal((await h.finish(login,{owner:null})).status,401);
  assert.equal((await h.finish(login)).headers.get('Location'),statusUrl('linked'));
  const cross={headers:{'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'}};
  assert.equal((await h.send('/?bluesky=linked',null,cross)).status,200);
  assert.equal((await h.send(root+'readiness',null,cross)).status,403);
  assert.equal((await h.ready()).stage,'linked');
  const app=createAutomationHandler();
  const api='https://public.example';
  const env={TAKT_BLUESKY_CLIENT_ORIGIN:api,TAKT_BLUESKY_SITE_ORIGIN:site,TAKT_BLUESKY_OAUTH_ENABLED:'true',TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED:'true'};
  const doc=await app.fetch(new Request(api+'/bluesky-client-metadata.json'),env);
  assert.equal(doc.status,200);
  assert.deepEqual((await doc.json()).redirect_uris,[callback]);
  for(const path of ['readiness','callback','start','disconnect']){
    assert.equal((await app.fetch(new Request(api+root+path),env)).status,404);
  }
});

test('Bluesky single-use refresh token cannot be replayed after an invalid response',async t=>{
  let tokens=0;
  const h=fixture(t,{change:(path,response)=>{
    if(path==='/oauth/token'&&++tokens===2)response.body.sub='did:plc:zzzzzzzzzzzzzzzzzzzzzzzz';
  }});
  await h.connect();
  const preview=await (await h.publish('preview',{text:'Stadtgarten'})).json();
  h.move(120001);
  for(let i=0;i<2;i++)assert.equal((await h.publish('publish',{id:preview.id,confirm:true})).status,502);
  assert.equal(h.refreshes(),1);
  assert.equal(h.records(),0);
  h.move(30001);
  assert.equal((await h.ready()).stage,'expired');
  await h.connect();
  assert.equal((await h.ready()).stage,'linked');
});

test('Bluesky rejects modified attempt lifetime and cannot store a grant after a stale callback',async t=>{
  const h=fixture(t);
  const login=await h.start();
  h.DB.sql.exec('UPDATE bluesky_oauth_states SET expires_at_ms=expires_at_ms+1');
  assert.equal((await h.finish(login)).headers.get('Location'),statusUrl('failed'));
  assert.ok(!h.calls.includes(issuer+'/oauth/token'));
  const older=await h.start(),latest=await h.start();
  assert.equal((await h.finish(latest)).headers.get('Location'),statusUrl('linked'));
  const before=h.calls.length;
  assert.equal((await h.finish(older)).headers.get('Location'),statusUrl('failed'));
  assert.equal(h.calls.length,before);
});
