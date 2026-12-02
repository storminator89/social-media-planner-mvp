import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {D1TestAdapter} from '../data/support.mjs';
import {handleMetaOAuth} from '../../modules/meta/oauth-http.mjs';
import {getMetaConnection} from '../../modules/meta/oauth-store.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';

const origin='https://planner.example';
const prefix='/api/providers/meta/oauth';
const callback=prefix+'/callback';
const config={siteId:'same-site',siteOrigin:origin,appId:'213456',loginConfigId:'765432',appConfigVersion:'1',apiVersion:'v25.0',redirectUri:origin+callback,pageId:'1234',instagramAccountId:'47890123456789012'};
const today=1796000000000;
const appSecret='simulated_app_secret_only';
const shortToken='simulated-short-access-token';
const userToken='simulated-long-user-token';
const pageToken='simulated-long-page-token';
const scopes=['pages_show_list','pages_read_engagement','pages_manage_posts','instagram_basic','instagram_content_publish'];

function request(path,{method='GET',owner='alice',body,headers={},siteOrigin=origin}={}){
  return new Request(siteOrigin+path,{method,headers:{
    ...(owner?{'oai-authenticated-user-id':owner}:{}),
    ...(method==='POST'?{Origin:siteOrigin,'X-Planner-Request':'1','Content-Type':'application/json'}:{}),...headers
  },body:body===undefined?undefined:JSON.stringify(body)});
}

function harness(t,{targets=config,graphResponse,routed=false}={}){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../drizzle/0013_meta_oauth.sql',import.meta.url),'utf8'));
  const env={DB,TAKT_META_ENABLED:'true',TAKT_META_CONFIGURATION:JSON.stringify(targets),TAKT_META_APP_SECRET:appSecret,
    TAKT_META_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}})};
  let time=today;
  const clock=()=>time;
  const calls=[];
  let waitForProvider=async()=>{};
  async function transport(request){
    const url=new URL(request.url);
    calls.push(url);
    await waitForProvider();
    assert.equal(url.origin,'https://graph.facebook.com');
    assert.equal(request.method,'GET');
    assert.equal(request.redirect,'error');
    assert.equal(request.credentials,'omit');
    assert.equal(request.referrerPolicy,'no-referrer');
    assert.equal(request.headers.get('Cache-Control'),'no-store');
    const auth=request.headers.get('Authorization');
    const path=url.pathname.slice(targets.apiVersion.length+1);
    const query=url.searchParams;
    let response;
    if(path==='/oauth/access_token'){
      assert.equal(query.get('client_secret'),appSecret);
      assert.equal(query.get('client_id'),targets.appId);
      if(query.has('code')){
        assert.equal(query.get('code'),'simulated-auth-code');
        assert.equal(query.get('redirect_uri'),targets.redirectUri);
        response={token_type:'bearer',access_token:shortToken,expires_in:3600};
      }else{
        assert.equal(query.get('grant_type'),'fb_exchange_token');
        assert.equal(query.get('fb_exchange_token'),shortToken);
        response={token_type:'bearer',access_token:userToken,expires_in:3600};
      }
    }else if(path==='/debug_token'){
      assert.equal(auth,`Bearer ${targets.appId}|${appSecret}`);
      response=query.get('input_token')===userToken
        ?{data:{app_id:targets.appId,type:'USER',is_valid:true,user_id:'8765',expires_at:clock()/1000+3600,scopes,
          granular_scopes:[{scope:'pages_manage_posts',target_ids:[targets.pageId]}]}}
        :{data:{app_id:targets.appId,type:'PAGE',is_valid:true,profile_id:targets.pageId,expires_at:0}};
    }else{
      assert.match(query.get('appsecret_proof'),/^[0-9a-f]{64}$/);
      assert.equal(query.has('access_token'),false);
      if(path==='/me/accounts'){
        assert.equal(auth,`Bearer ${userToken}`);
        assert.equal(query.get('fields'),'id,tasks');
        response={data:[{id:'9999',tasks:['CREATE_CONTENT']},{id:targets.pageId,tasks:['CREATE_CONTENT']}]};
      }else if(path===`/${targets.pageId}`){
        assert.equal(auth,`Bearer ${userToken}`);
        response={id:targets.pageId,name:'Stadtgarten',access_token:pageToken,instagram_business_account:{id:config.instagramAccountId,username:'stadtgarten'}};
      }else if(path==='/me'){
        assert.equal(auth,`Bearer ${pageToken}`);
        response={id:targets.pageId};
      }
    }
    assert.ok(response,`Unexpected Graph path ${path}`);
    const result=Response.json(graphResponse?graphResponse(path,response):response);
    Object.defineProperty(result,'url',{value:url.href});
    return result;
  }
  const handle=(path,options={},runtime=env,fetcher=transport)=>{
    const incoming=request(path,options);
    if(!routed)return handleMetaOAuth(incoming,runtime,{transport:fetcher,clock});
    const assets={'/meta.html':{body:'<h1>Meta</h1>',type:'text/html; charset=utf-8'}};
    return createSitesHandler({assets,oauthTransport:fetcher,clock}).fetch(incoming,runtime);
  };
  const ready=async options=>(await handle(prefix+'/readiness',options)).json();
  const post=path=>handle(prefix+path,{method:'POST',body:{}});
  const start=async()=>{
    const response=await post('/start');
    assert.equal(response.status,200);
    const {authorizationUrl,expiresAtMs}=await response.json();
    const url=new URL(authorizationUrl),cookie=response.headers.get('Set-Cookie');
    assert.equal(url.origin,'https://www.facebook.com');
    assert.equal(url.pathname,`/${targets.apiVersion}/dialog/oauth`);
    assert.equal(url.searchParams.get('redirect_uri'),origin+callback);
    assert.equal(url.searchParams.get('client_id'),targets.appId);
    assert.equal(url.searchParams.get('config_id'),targets.loginConfigId);
    assert.equal(url.searchParams.get('response_type'),'code');
    assert.equal(url.searchParams.size,5);
    assert.equal(expiresAtMs,clock()+300000);
    assert.match(cookie,/^__Host-takt-meta-[a-f0-9]{64}=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=300$/);
    return {state:url.searchParams.get('state'),cookie:cookie.split(';')[0]};
  };
  const complete=(attempt,{owner='alice',headers={},query='code=simulated-auth-code'}={})=>handle(`${callback}?state=${attempt.state}&${query}`,{
    owner,headers:{Cookie:attempt.cookie,'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document',...headers}
  });
  return {env,clock,calls,handle,ready,post,start,complete,waitOn:fn=>waitForProvider=fn,advance:ms=>time+=ms};
}

const location=response=>response.headers.get('Location');

test('Meta comment access requires an expanded grant and the Page moderation task',async t=>{
  let hasScopes = false, canModerate = false;
  const h = harness(t,{graphResponse(path,response) {
    if(path==='/debug_token' && response.data.type==='USER' && hasScopes) {
      response.data.scopes = [...scopes,'pages_read_user_content','pages_manage_engagement','instagram_manage_comments'];
    }
    if(path==='/me/accounts' && canModerate) response.data.find(page=>page.id===config.pageId).tasks.push('MODERATE');
    return response;
  }});
  h.env.TAKT_META_COMMENTS_ENABLED = 'true';
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=failed');
  hasScopes = true;
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=failed');
  canModerate = true;
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  assert.equal((await h.ready()).stage,'linked');
});

test('Meta OAuth routes require trusted identity, exact configuration and protected POST',async t=>{
  const h=harness(t);
  assert.equal(await h.handle('/api/other'),null);
  assert.equal((await h.handle(prefix+'/readiness',{owner:null})).status,401);
  assert.equal((await h.handle(prefix+'/readiness',{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
  assert.equal((await h.handle(prefix+'/readiness',{},{})).status,200);
  assert.equal((await (await h.handle(prefix+'/readiness',{}, {TAKT_META_PUBLISHING_ENABLED:'true'})).json()).publishingEnabled,false);
  assert.equal((await (await h.handle(prefix+'/readiness',{}, {...h.env,TAKT_META_PUBLISHING_ENABLED:'true'})).json()).publishingEnabled,true);
  assert.equal((await (await h.handle(prefix+'/readiness',{siteOrigin:'https://other.example'})).json()).stage,'not_configured');
  assert.equal((await (await h.handle(prefix+'/readiness',{},h.env,null)).json()).stage,'not_configured');
  assert.equal((await (await h.handle(prefix+'/readiness',{}, {...h.env,TAKT_META_KEYRING_JSON:'invalid'})).json()).stage,'not_configured');
  assert.equal((await h.handle(prefix+'/start')).status,405);
  assert.equal((await h.handle(prefix+'/start',{method:'POST',body:{},headers:{Origin:'https://other.example'}})).status,403);
  assert.equal((await h.handle(prefix+'/start',{method:'POST',body:{},headers:{'X-Planner-Request':'0'}})).status,403);
  assert.equal((await h.handle(prefix+'/start',{method:'POST',body:{owner:'bob'}})).status,400);
  assert.equal((await h.handle(prefix+'/start',{method:'POST',owner:null,body:{}})).status,401);
  assert.equal(h.calls.length,0);
});

test('Meta installs the exact Page and linked Instagram only after browser and owner match',async t=>{
  const h=harness(t);
  assert.equal((await h.ready()).stage,'ready');
  const attempt=await h.start();
  const invalid=origin+'/meta.html?meta=failed';
  assert.equal(location(await h.complete(attempt,{owner:'bob'})),invalid);
  assert.equal(location(await h.complete(attempt,{headers:{Cookie:''}})),invalid);
  assert.equal(location(await h.complete(attempt,{headers:{Cookie:`${attempt.cookie}; ${attempt.cookie}`}})),invalid);
  assert.equal(location(await h.complete(attempt,{headers:{'Sec-Fetch-Dest':'iframe'}})),invalid);
  assert.equal(location(await h.complete(attempt,{query:'code=x&code=y'})),invalid);
  assert.equal(h.calls.length,0);
  const response=await h.complete(attempt);
  assert.equal(response.status,303);
  assert.equal(location(response),origin+'/meta.html?meta=linked');
  assert.match(response.headers.get('Set-Cookie'),/SameSite=Lax; Max-Age=0$/);
  assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
  const status=await h.ready();
  assert.equal(status.stage,'linked');
  assert.equal(status.canStart,false);
  assert.equal(status.canDisconnect,true);
  const {connection}=status;
  assert.deepEqual(connection,{id:connection.id,revision:1,pageId:config.pageId,pageName:'Stadtgarten',instagramAccountId:config.instagramAccountId,instagramUsername:'stadtgarten',expiresAtMs:today+3600000});
  assert.equal((await h.ready({owner:'bob'})).connection,null);
  assert.equal((await h.post('/start')).status,409);
  const {DB}=h.env;
  const row=DB.sql.prepare('SELECT * FROM planner_meta_credentials').get();
  assert.equal(JSON.stringify(row).includes(userToken),false);
  assert.equal(JSON.stringify(row).includes(pageToken),false);
  assert.notEqual(row.user_envelope,row.page_envelope);
  const stateRow=DB.sql.prepare('SELECT * FROM planner_meta_oauth_states').get();
  assert.equal(JSON.stringify(stateRow).includes(attempt.state),false);
  assert.equal(JSON.stringify(stateRow).includes(attempt.cookie.split('=')[1]),false);
  const credentials=await getMetaConnection(h.env,{owner:'alice',siteOrigin:origin,clock:h.clock});
  assert.equal(credentials.pageAccessToken,pageToken);
  assert.equal(credentials.userAccessToken,userToken);
  assert.equal(JSON.stringify(credentials).includes(pageToken),false);
  assert.equal(await getMetaConnection(h.env,{owner:'bob',siteOrigin:origin,clock:h.clock}),null);
  assert.equal(location(await h.complete(attempt)),invalid);
  assert.equal(h.calls.length,7);

  const disconnect=body=>h.handle(prefix+'/disconnect',{method:'POST',body});
  assert.equal((await disconnect({connectionId:connection.id,revision:2})).status,409);
  assert.equal((await disconnect({connectionId:connection.id,revision:1})).status,204);
  assert.equal((await h.ready()).stage,'ready');
  assert.equal(DB.sql.prepare('SELECT page_envelope FROM planner_meta_credentials').get().page_envelope,null);
  assert.equal((await disconnect({connectionId:connection.id,revision:1})).status,409);
  assert.equal(h.calls.length,7);
});

test('Meta rejects expired and denied state, bounds repeated starts and never exchanges those callbacks',async t=>{
  const h=harness(t);
  const first=await h.start();
  const denied=await h.complete(first,{query:'error=access_denied&error_reason=user_denied&error_description=private+message'});
  assert.equal(location(denied),origin+'/meta.html?meta=cancelled');
  assert.equal(await denied.text(),'');
  assert.equal(location(await h.complete(first)),origin+'/meta.html?meta=failed');
  const expired=await h.start();
  for(let n=0;n<3;n++)await h.start();
  assert.equal((await h.post('/start')).status,429);
  h.advance(300000);
  assert.equal(location(await h.complete(expired)),origin+'/meta.html?meta=failed');
  await h.start();
  assert.equal(h.calls.length,0);
});

test('Meta fails closed when provider app, tasks, asset grants or returned account do not match',async t=>{
  const mutations=[
    ['/debug_token',response=>({...response,data:{...response.data,app_id:'999999'}})],
    ['/debug_token',response=>({...response,data:{...response.data,scopes:['pages_show_list']}})],
    ['/debug_token',response=>({...response,data:{...response.data,granular_scopes:[{scope:'pages_manage_posts',target_ids:['999999']}]}})],
    ['/me/accounts',()=>({data:[{id:config.pageId,tasks:['ANALYZE']}]})],
    [`/${config.pageId}`,response=>({...response,id:'999999'})],
    [`/${config.pageId}`,response=>({...response,instagram_business_account:{id:'999999',username:'other'}})],
    ['/me',()=>({id:'999999'})]
  ];
  for(const [target,change] of mutations){
    const h=harness(t,{graphResponse:(path,response)=>path===target?change(response):response});
    assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=failed');
    assert.equal((await h.ready()).stage,'ready');
    assert.equal(h.env.DB.sql.prepare('SELECT count(*) AS total FROM planner_meta_credentials').get().total,0);
  }
});

test('Page-only setup connects without disclosing or storing an incidental Instagram account',async t=>{
  const targets={...config,instagramAccountId:null};
  const h=harness(t,{targets});
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  const status=await h.ready();
  assert.equal(status.connection.instagramAccountId,null);
  assert.equal(status.connection.instagramUsername,null);
  assert.equal(h.calls.find(url=>url.pathname.endsWith('/'+config.pageId)).searchParams.get('fields'),'id,name,access_token');
});

test('a concurrent disconnect invalidates a claimed reconnect before token installation',async t=>{
  const h=harness(t);
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  const {connection}=await h.ready();
  h.advance(connection.expiresAtMs-h.clock());
  assert.equal((await h.ready()).stage,'expired');
  assert.equal(await getMetaConnection(h.env,{owner:'alice',siteOrigin:origin,clock:h.clock}),null);
  const retry=await h.start();
  let started;
  let unblock;
  const entered=new Promise(resolve=>started=resolve);
  const blocked=new Promise(resolve=>unblock=resolve);
  h.waitOn(async()=>{started();await blocked;});
  const pending=h.complete(retry);
  await Promise.race([entered,pending]);
  const response=await h.handle(prefix+'/disconnect',{method:'POST',body:{connectionId:connection.id,revision:connection.revision}});
  assert.equal(response.status,204);
  unblock();
  assert.equal(location(await pending),origin+'/meta.html?meta=failed');
  assert.equal((await h.ready()).connection,null);
  assert.equal(h.calls.length,14);
});

test('duplicate callbacks race only once and a swapped token envelope cannot be read',async t=>{
  const h=harness(t);
  const attempt=await h.start();
  const results=await Promise.all([h.complete(attempt),h.complete(attempt)]);
  assert.deepEqual(results.map(location).sort(),[origin+'/meta.html?meta=failed',origin+'/meta.html?meta=linked']);
  assert.equal(h.calls.length,7);
  h.env.DB.sql.exec('UPDATE planner_meta_credentials SET user_envelope=page_envelope');
  assert.equal((await h.handle(prefix+'/readiness')).status,503);
  await assert.rejects(getMetaConnection(h.env,{owner:'alice',siteOrigin:origin,clock:h.clock}),{code:'TOKEN_DECRYPTION_FAILED'});
});

test('hosted Worker accepts an authenticated top-level Meta return and protects its APIs on the same cross-site context',async t=>{
  const h=harness(t,{routed:true});
  const result=await h.complete(await h.start());
  assert.equal(location(result),origin+'/meta.html?meta=linked');
  const headers={'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'};
  const landing='/meta.html?meta=linked';
  const document=await h.handle(landing,{headers});
  assert.equal(document.status,200);
  assert.equal(await document.text(),'<h1>Meta</h1>');
  assert.equal((await h.handle(landing,{owner:null,headers})).status,401);
  assert.equal((await h.handle(landing,{headers:{...headers,'Sec-Fetch-Dest':'iframe'}})).status,403);
  assert.equal((await h.handle(prefix+'/readiness',{headers})).status,403);
  assert.equal((await h.ready()).stage,'linked');
});
