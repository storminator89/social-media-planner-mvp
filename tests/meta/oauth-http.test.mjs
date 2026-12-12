import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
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

function harness(t,{targets=config,graphResponse,routed=false,discover=false}={}){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../drizzle/0013_meta_oauth.sql',import.meta.url),'utf8'));
  if(discover)DB.sql.exec(readFileSync(new URL('../../drizzle/0024_meta_oauth_targets.sql',import.meta.url),'utf8'));
  const {pageId,instagramAccountId,...appConfig}=targets;
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_META_ENABLED:'true',TAKT_META_CONFIGURATION:JSON.stringify(discover?appConfig:targets),TAKT_META_APP_SECRET:appSecret,
    TAKT_META_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}})};
  let time=today;
  const clock=()=>time;
  const calls=[];
  const tokens={userToken,pageToken};
  let waitForProvider=async()=>{};
  async function transport(request){
    const {userToken,pageToken}=tokens;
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
        if(!discover)assert.equal(query.get('fields'),'id,tasks');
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
    const result=Response.json(graphResponse?graphResponse(path,response,query):response);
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
  const post=(path,body={})=>handle(prefix+path,{method:'POST',body});
  const start=async body=>{
    const response=await post('/start',body);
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
  return {env,clock,tokens,calls,handle,ready,post,start,complete,waitOn:fn=>waitForProvider=fn,advance:ms=>time+=ms};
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

const page={id:config.pageId,name:'Stadtgarten',tasks:['CREATE_CONTENT'],instagram_business_account:{id:config.instagramAccountId,username:'stadtgarten'}};
const otherPage={id:'9999',name:'Stadtgarten Süd',tasks:['CREATE_CONTENT']};
const noChoices={targets:[],expiresAtMs:null};
const returnHeaders={'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'};

function discovery(t,{pages=[otherPage,page],granted=scopes,transform=(_path,response)=>response}={}){
  const h=harness(t,{routed:true,discover:true,graphResponse(path,response,query){
    if(path==='/debug_token'&&response.data.type==='USER'){
      response.data.scopes=granted;
      response.data.granular_scopes=[{scope:'pages_manage_posts',target_ids:[Number(otherPage.id),config.pageId]}];
    }
    if(path==='/me/accounts')response={data:pages};
    return transform(path,response,query);
  }});
  h.env.TAKT_META_PUBLISHING_ENABLED='true';
  h.env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED='true';
  const choices=(cookie,{headers,owner}={})=>h.handle(prefix+'/targets',{owner,headers:{Cookie:cookie,...headers}});
  const choose=(cookie,body={pageId:config.pageId},{headers,owner}={})=>h.handle(prefix+'/targets',{method:'POST',owner,body,headers:{Cookie:cookie,...headers}});
  async function beginChoice(body){
    const attempt=await h.start(body);
    const response=await h.complete(attempt);
    assert.equal(response.status,303);
    assert.equal(location(response),origin+'/meta.html?meta=choose');
    const cookies=response.headers.getSetCookie();
    assert.ok(cookies.some(entry=>entry.startsWith(attempt.cookie.split('=')[0]+'=;')&&entry.endsWith('Max-Age=0')));
    const selection=cookies.find(entry=>entry.startsWith('__Host-takt-meta-select='));
    assert.match(selection,/^__Host-takt-meta-select=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=300$/);
    return selection.split(';')[0];
  }
  return {...h,choices,choose,beginChoice};
}

async function assertMetaConflict(response,code='META_SELECTION_EXPIRED'){
  assert.equal(response.status,409);
  assert.deepEqual(await response.json(),{error:{code}});
}

const instagram={target:'instagram'};
test('Meta accepts only the explicit Instagram target and respects pinned and direct login settings',async t=>{
  const h=discovery(t);
  for(const body of [{target:'facebook'},{target:null},{target:['instagram']},{...instagram,pageId:page.id},{...instagram,extra:false}]){
    assert.equal((await h.post('/start',body)).status,400);
  }
  h.env.TAKT_SITE_ORIGIN=origin;
  h.env.TAKT_INSTAGRAM_LOGIN_ENABLED='true';
  const pageOnly=harness(t,{targets:{...config,instagramAccountId:null}});
  for(const service of [h,pageOnly]){
    await assertMetaConflict(await service.post('/start',instagram),'META_INSTAGRAM_UNAVAILABLE');
    assert.equal(service.env.DB.sql.prepare('SELECT count(*) AS n FROM planner_meta_oauth_states').get().n,0);
    await service.start();
    assert.equal(service.calls.length,0);
  }
  const pinned=harness(t);
  assert.equal(location(await pinned.complete(await pinned.start(instagram))),origin+'/meta.html?meta=linked');
  assert.equal((await pinned.ready()).connection.instagramAccountId,config.instagramAccountId);
});

test('Instagram intent stays bound to its own browser and can never fall back to a Facebook-only grant',async t=>{
  const h=discovery(t,{pages:[{...page,instagram_business_account:null}]});
  const regular=await h.start(),targeted=await h.start(instagram);
  const swapped=targeted.cookie.split('=')[0]+'='+regular.cookie.split('=')[1];
  for(const options of [{owner:'bob'},{headers:{Cookie:swapped}},{query:'code=simulated-auth-code&target=facebook'}]){
    assert.equal(location(await h.complete(targeted,options)),origin+'/meta.html?meta=failed');
  }
  assert.equal(h.calls.length,0);
  const landing='/meta.html?meta=no_instagram';
  assert.equal(location(await h.complete(targeted)),origin+landing);
  assert.equal((await h.handle(landing,{headers:returnHeaders})).status,200);
  assert.equal((await h.handle(landing,{headers:returnHeaders,owner:null})).status,401);
  assert.equal((await h.handle(landing+'&pageId=1234',{headers:returnHeaders})).status,403);
  assert.equal(location(await h.complete(targeted)),origin+'/meta.html?meta=failed');
  assert.equal((await h.ready()).canStart,true);
  // An ordinary login issued before the targeted attempt keeps its original semantics.
  assert.equal(location(await h.complete(regular)),origin+'/meta.html?meta=linked');
  assert.equal((await h.ready()).connection.instagramAccountId,null);
});

test('missing Instagram targets or permissions leave the account available for another login',async t=>{
  for(const options of [
    {pages:[]},{pages:[otherPage]},{pages:[{...page,instagram_business_account:{id:'3',username:''}}]},
    {granted:scopes.filter(scope=>scope!=='instagram_content_publish')},
    {transform(path,response){
      if(path==='/debug_token'&&response.data.type==='USER'){
        response.data.granular_scopes.push({scope:'instagram_content_publish',target_ids:['77777']});
      }
      return response;
    }}
  ]){
    const h=discovery(t,options);
    const response=await h.complete(await h.start(instagram));
    assert.equal(location(response),origin+'/meta.html?meta=no_instagram');
    assert.ok(response.headers.get('Set-Cookie').endsWith('Max-Age=0'));
    assert.equal((await h.ready()).connection,null);
    assert.equal(h.env.DB.sql.prepare('SELECT count(*) AS n FROM planner_meta_oauth_targets').get().n,0);
    assert.equal(h.calls.some(u=>u.searchParams.get('fields')?.includes('access_token')),false);
    await h.start(instagram);
  }
});

test('a retry with one eligible Instagram account skips unrelated Pages and the picker',async t=>{
  const pages=[otherPage],h=discovery(t,{pages});
  assert.equal(location(await h.complete(await h.start(instagram))),origin+'/meta.html?meta=no_instagram');
  pages.push(page);
  assert.equal(location(await h.complete(await h.start(instagram))),origin+'/meta.html?meta=linked');
  const {connection}=await h.ready();
  assert.equal(connection.pageId,page.id);
  assert.equal(connection.instagramAccountId,config.instagramAccountId);
  assert.equal(connection.revision,1);
});

test('Instagram Page choices contain only authorized pairs and reject a Page-only submission',async t=>{
  const plain={...otherPage,id:'9876'};
  const paired={...otherPage,instagram_business_account:{id:'2222',username:'sued'}};
  const h=discovery(t,{pages:[plain,paired,page],transform(path,response){
    if(path==='/debug_token'&&response.data.type==='USER')response.data.granular_scopes[0].target_ids.push(plain.id);
    return response;
  }});
  const cookie=await h.beginChoice(instagram);
  const {targets}=await (await h.choices(cookie)).json();
  assert.deepEqual(targets.map(target=>target.instagramUsername),['sued','stadtgarten']);
  const calls=h.calls.length;
  await assertMetaConflict(await h.choose(cookie,{pageId:plain.id}));
  assert.equal(h.calls.length,calls);
  assert.equal((await h.choose(cookie)).status,204);
  assert.equal((await h.ready()).connection.instagramAccountId,config.instagramAccountId);
});

test('Instagram discovery for the Queue requires both publishing switches and Facebook-based login',async t=>{
  const h=discovery(t,{pages:[page]});
  for(const key of ['TAKT_META_PUBLISHING_ENABLED','TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED']){
    h.env[key]='false';
    assert.equal((await h.ready()).instagramDiscoveryEnabled,undefined);
    delete h.env.BUCKET;
    assert.equal((await h.ready()).instagramMediaUnavailable,undefined);
    h.env.BUCKET=new R2TestAdapter();
    h.env[key]='true';
  }
  h.env.TAKT_SITE_ORIGIN=origin;
  h.env.TAKT_INSTAGRAM_LOGIN_ENABLED='true';
  const ready=await h.ready();
  assert.equal(ready.directInstagram,true);
  assert.equal(ready.instagramDiscoveryEnabled,undefined);
  delete h.env.BUCKET;
  assert.equal((await h.ready()).instagramMediaUnavailable,undefined);
  assert.equal(h.calls.length,0);
});

test('Meta flags missing media storage independently of login, verified targets and disconnect',async t=>{
  for(const h of [harness(t),discovery(t,{pages:[page]})]){
    h.env.TAKT_META_PUBLISHING_ENABLED='true';
    h.env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED='true';
    const bucket=h.env.BUCKET;
    delete h.env.BUCKET;
    const ready=await h.ready();
    assert.equal(ready.canStart,true);
    assert.equal(ready.publishingEnabled,true);
    assert.equal(ready.instagramPublishingEnabled,false);
    assert.equal(ready.instagramDiscoveryEnabled,undefined);
    assert.equal(ready.instagramMediaUnavailable,true);
    assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
    h.env.BUCKET={get:true};
    const linked=await h.ready();
    assert.equal(linked.stage,'linked');
    assert.equal(linked.publishingEnabled,true);
    assert.equal(linked.connection.instagramAccountId,config.instagramAccountId);
    assert.equal(linked.instagramPublishingEnabled,false);
    assert.equal(linked.instagramMediaUnavailable,true);
    h.env.BUCKET=bucket;
    const restored=await h.ready();
    assert.equal(restored.instagramPublishingEnabled,true);
    assert.equal(restored.instagramMediaUnavailable,undefined);
    assert.deepEqual(restored.connection,linked.connection);
    delete h.env.BUCKET;
    assert.equal((await h.post('/disconnect',{connectionId:linked.connection.id,revision:linked.connection.revision})).status,204);
    assert.equal((await h.ready()).connection,null);
  }
});

test('discovery installs the only eligible Page and Instagram pair without operator-supplied IDs',async t=>{
  const h=discovery(t,{pages:[
    {...otherPage,tasks:['ANALYZE']},
    {...otherPage,id:'5000'}, // no asset-level grant
    page
  ]});
  const ready=await h.ready();
  assert.equal(ready.accountSelection,true);
  assert.equal(ready.instagramDiscoveryEnabled,true);
  assert.equal(ready.instagramPublishingEnabled,false);
  const response=await h.complete(await h.start());
  assert.equal(location(response),origin+'/meta.html?meta=linked');
  assert.equal(response.headers.getSetCookie().some(c=>c.startsWith('__Host-takt-meta-select=')&&!c.endsWith('Max-Age=0')),false);
  const linked=await h.ready();
  assert.equal(linked.stage,'linked');
  assert.equal(linked.instagramDiscoveryEnabled,undefined);
  assert.equal(linked.instagramPublishingEnabled,true);
  assert.equal(linked.connection.pageName,page.name);
  assert.equal(linked.connection.instagramAccountId,config.instagramAccountId);
  assert.equal(linked.connection.instagramUsername,'stadtgarten');
  assert.equal(h.env.DB.sql.prepare('SELECT count(*) AS total FROM planner_meta_oauth_targets').get().total,0);
  h.env.DB.sql.exec("UPDATE planner_meta_credentials SET instagram_account_id='66666'");
  assert.equal((await h.handle(prefix+'/readiness')).status,503);
  await assert.rejects(getMetaConnection(h.env,{owner:'alice',siteOrigin:origin,clock:h.clock}),{code:'TOKEN_DECRYPTION_FAILED'});
});

test('discovery connects a Page without requesting Instagram data when the user grants Facebook only',async t=>{
  const h=discovery(t,{pages:[page],granted:scopes.filter(scope=>scope.startsWith('pages_'))});
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  const status=await h.ready();
  assert.equal(status.instagramPublishingEnabled,false);
  assert.equal(status.connection.instagramAccountId,null);
  assert.equal(status.connection.instagramUsername,null);
  assert.equal(h.calls.find(u=>u.pathname.endsWith('/me/accounts')).searchParams.get('fields'),'id,name,tasks');
  for(const url of h.calls)assert.doesNotMatch(url.searchParams.get('fields')??'',/instagram/);
});

test('discovery has distinct, protected return pages for missing permissions and no eligible Page',async t=>{
  for(const [options,result] of [[{granted:['pages_show_list']},'permissions'],[{pages:[]},'no_targets']]){
    const h=discovery(t,options);
    const landing='/meta.html?meta='+result;
    assert.equal(location(await h.complete(await h.start())),origin+landing);
    assert.equal((await h.handle(landing,{headers:returnHeaders})).status,200);
    assert.equal((await h.handle(landing,{headers:returnHeaders,owner:null})).status,401);
    assert.equal((await h.handle(landing+'&pageId=1234',{headers:returnHeaders})).status,403);
    assert.equal((await h.ready()).connection,null);
    assert.equal(h.calls.some(u=>u.searchParams.get('fields')?.includes('access_token')),false);
  }
});

test('multiple authorized Pages expose a browser-bound list, then reverify and install only the chosen pair once',async t=>{
  const h=discovery(t,{transform(path,response,query){
    if(path!=='/me/accounts'||query.get('fields')==='id,tasks')return response;
    if(query.has('after'))return {data:[page]};
    return {data:[otherPage],paging:{next:'https://other.example/forbidden',cursors:{after:'next_cursor'}}};
  }});
  const cookie=await h.beginChoice();
  assert.equal((await h.handle('/meta.html?meta=choose',{headers:returnHeaders})).status,200);
  assert.equal((await h.ready()).connection,null);
  assert.equal(h.calls.some(u=>u.searchParams.get('fields')?.includes('access_token')),false);
  const next=h.calls.find(u=>u.searchParams.has('after'));
  assert.equal(next.origin+next.pathname,'https://graph.facebook.com/v25.0/me/accounts');
  assert.equal(next.searchParams.get('after'),'next_cursor');
  const sql=h.env.DB.sql;
  const staged=sql.prepare('SELECT * FROM planner_meta_oauth_targets').get();
  for(const secret of [appSecret,shortToken,userToken,pageToken,cookie.split('=')[1]])assert.equal(JSON.stringify(staged).includes(secret),false);
  assert.equal(JSON.parse(staged.user_envelope).algorithm,'A256GCM');
  const expected={targets:[
    {pageId:otherPage.id,pageName:otherPage.name,instagramAccountId:null,instagramUsername:null},
    {pageId:page.id,pageName:page.name,instagramAccountId:config.instagramAccountId,instagramUsername:'stadtgarten'}
  ],expiresAtMs:today+300000};
  for(let n=0;n<2;n++){
    const response=await h.choices(cookie);
    assert.equal(response.headers.get('Cache-Control'),'private, no-store');
    assert.deepEqual(await response.json(),expected);
  }
  const results=await Promise.all([h.choose(cookie),h.choose(cookie)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[204,409]);
  assert.match(results.find(r=>r.status===204).headers.get('Set-Cookie'),/^__Host-takt-meta-select=; .*Max-Age=0$/);
  await assertMetaConflict(await h.choose(cookie));
  assert.deepEqual(await (await h.choices(cookie)).json(),noChoices);
  assert.equal(sql.prepare('SELECT count(*) AS total FROM planner_meta_oauth_targets').get().total,0);
  const credentials=await getMetaConnection(h.env,{owner:'alice',siteOrigin:origin,clock:h.clock});
  assert.equal(credentials.pageId,page.id);
  assert.equal(credentials.instagramAccountId,config.instagramAccountId);
  assert.equal(credentials.pageAccessToken,pageToken);
  assert.equal(credentials.userAccessToken,userToken);
  assert.equal(credentials.revision,1);
  assert.equal(h.calls.filter(u=>u.searchParams.get('input_token')===userToken).length,2);
  assert.deepEqual(h.calls.filter(u=>u.searchParams.get('fields')?.includes('access_token')).map(u=>u.pathname),['/v25.0/'+page.id]);
});

test('selection rejects foreign, duplicate, missing, expired or unlisted choices without requesting Page tokens',async t=>{
  const h=discovery(t);
  const cookie=await h.beginChoice(),calls=h.calls.length;
  assert.equal((await h.choices(cookie,{owner:null})).status,401);
  assert.equal((await h.choices(cookie,{headers:returnHeaders})).status,403);
  assert.equal((await h.choose(cookie,undefined,{headers:{Origin:'https://other.example'}})).status,403);
  assert.equal((await h.choose(cookie,undefined,{headers:{'X-Planner-Request':'0'}})).status,403);
  assert.equal((await h.choose(cookie,{pageId:page.id,cancel:true})).status,400);
  assert.equal((await h.choose(cookie,{pageId:page.id,instagramAccountId:config.instagramAccountId})).status,400);
  for(const [binding,options] of [['',{}],[cookie+'; '+cookie,{}],[cookie,{owner:'bob'}]]){
    assert.deepEqual(await (await h.choices(binding,options)).json(),noChoices);
    await assertMetaConflict(await h.choose(binding,undefined,options));
  }
  await assertMetaConflict(await h.choose(cookie,{pageId:'123456789'}));
  assert.equal(h.calls.length,calls);
  assert.equal((await h.ready()).connection,null);
  const retry=await h.beginChoice(),retryCalls=h.calls.length;
  h.advance(300000);
  assert.deepEqual(await (await h.choices(retry)).json(),noChoices);
  await assertMetaConflict(await h.choose(retry));
  assert.equal(h.calls.length,retryCalls);
  await h.start();
  assert.equal(h.env.DB.sql.prepare('SELECT count(*) AS total FROM planner_meta_oauth_targets').get().total,0);
});

test('cancelling account selection destroys the pending grant and leaves no connection',async t=>{
  const h=discovery(t);
  const cookie=await h.beginChoice(),calls=h.calls.length;
  const response=await h.choose(cookie,{cancel:true});
  assert.equal(response.status,204);
  assert.match(response.headers.get('Set-Cookie'),/^__Host-takt-meta-select=; .*Max-Age=0$/);
  assert.equal(h.env.DB.sql.prepare('SELECT count(*) AS total FROM planner_meta_oauth_targets').get().total,0);
  await assertMetaConflict(await h.choose(cookie));
  assert.equal((await h.ready()).connection,null);
  assert.equal(h.calls.length,calls);
});

test('selection metadata is authenticated before display or installation',async t=>{
  const h=discovery(t);
  const cookie=await h.beginChoice(),calls=h.calls.length;
  h.env.DB.sql.exec("UPDATE planner_meta_oauth_targets SET targets_json=json_set(targets_json,'$[1].pageName','Tampered')");
  const response=await h.choices(cookie);
  assert.doesNotMatch(await response.text(),/Tampered|Stadtgarten/);
  assert.ok((await h.choose(cookie)).status>=400);
  assert.equal((await h.ready()).connection,null);
  assert.equal(h.calls.length,calls);
});

test('an Instagram account replaced after the picker is shown requires fresh authorization',async t=>{
  const h=discovery(t,{transform(path,response){
    if(path==='/'+page.id)response.instagram_business_account={id:'5555',username:'another'};
    return response;
  }});
  const cookie=await h.beginChoice();
  await assertMetaConflict(await h.choose(cookie),'META_TARGET_MISMATCH');
  await assertMetaConflict(await h.choose(cookie));
  assert.equal((await h.ready()).connection,null);
});

test('discovery never broadens a partially specified pinned configuration',async t=>{
  const h=discovery(t);
  const automatic=JSON.parse(h.env.TAKT_META_CONFIGURATION);
  for(const partial of [{pageId:page.id},{instagramAccountId:config.instagramAccountId},{pageId:null,instagramAccountId:config.instagramAccountId}]){
    h.env.TAKT_META_CONFIGURATION=JSON.stringify({...automatic,...partial});
    assert.equal((await h.ready()).stage,'not_configured');
    assert.equal((await h.post('/start')).status,503);
  }
  assert.equal(h.calls.length,0);
});

test('selection respects granular Instagram permissions and rechecks the Facebook role after choosing',async t=>{
  const h=discovery(t,{transform(path,response,query){
    if(path==='/debug_token'&&response.data.type==='USER'){
      response.data.granular_scopes.push({scope:'instagram_content_publish',target_ids:['77777']});
    }
    if(path==='/me/accounts'&&query.get('fields')==='id,tasks')return {data:[{...page,tasks:['ANALYZE']}]};
    return response;
  }});
  const cookie=await h.beginChoice();
  const {targets}=await (await h.choices(cookie)).json();
  assert.deepEqual(targets.find(target=>target.pageId===page.id),{pageId:page.id,pageName:page.name,instagramAccountId:null,instagramUsername:null});
  await assertMetaConflict(await h.choose(cookie),'META_TARGET_MISMATCH');
  assert.equal(h.calls.some(u=>u.searchParams.get('fields')?.includes('access_token')),false);
  assert.equal((await h.ready()).connection,null);
});

test('earlier selections cannot overwrite credentials installed through a second browser',async t=>{
  const h=discovery(t);
  const first=await h.beginChoice(),second=await h.beginChoice();
  assert.notEqual(first,second);
  assert.equal((await h.choose(second)).status,204);
  const calls=h.calls.length;
  assert.deepEqual(await (await h.choices(first)).json(),noChoices);
  await assertMetaConflict(await h.choose(first));
  assert.equal(h.calls.length,calls);
  assert.equal((await h.ready()).connection.revision,1);
});

test('discovery never follows Graph-supplied URLs and rejects malformed or looping cursors without linking a partial list',async t=>{
  for(const cursor of [undefined,'https://other.example/collect','a&access_token=other','a'.repeat(513),'repeated']){
    const h=discovery(t,{transform(path,response){
      if(path!=='/me/accounts')return response;
      return {data:[page],paging:{next:'https://other.example/collect',cursors:{after:cursor}}};
    }});
    assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=failed');
    assert.equal((await h.ready()).connection,null);
    assert.ok(h.calls.every(url=>url.origin==='https://graph.facebook.com'));
    const reads=h.calls.filter(url=>url.pathname.endsWith('/me/accounts'));
    assert.equal(reads.length,cursor==='repeated'?2:1);
    assert.equal(h.calls.some(url=>url.searchParams.get('fields')?.includes('access_token')),false);
  }
});

const pageWithoutInstagram={...page,instagram_business_account:null};
const anotherPair={...otherPage,instagram_business_account:{id:'2222',username:'sued'}};

async function facebookOnly(t,{pages=[page],direct=false,pinned=false,migrated=true,transform=(_path,response)=>response}={}){
  // First login grants only Facebook. The second offers a different pair of tokens.
  const granted=scopes.filter(scope=>scope.startsWith('pages_'));
  let upgrading=false;
  const h=pinned?harness(t,{targets:{...config,instagramAccountId:null}}):discovery(t,{granted,pages,transform(path,response,query){
    if(upgrading)return transform(path,response,query);
    return path==='/me/accounts'?{data:[pageWithoutInstagram]}:response;
  }});
  const {sql}=h.env.DB;
  if(migrated)for(const tag of ['0014_meta_publications','0017_meta_scheduled_publications','0019_meta_immediate_jobs']){
    sql.exec(readFileSync(new URL(`../../drizzle/${tag}.sql`,import.meta.url),'utf8'));
  }
  h.env.TAKT_META_PUBLISHING_ENABLED='true';
  h.env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED='true';
  if(direct){
    h.env.TAKT_SITE_ORIGIN=origin;
    h.env.TAKT_INSTAGRAM_LOGIN_ENABLED='true';
  }
  assert.equal((await h.ready()).instagramUpgradeEnabled,undefined);
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  const before=await h.ready();
  assert.equal(before.stage,'linked');
  assert.equal(before.connection.instagramAccountId,null);
  const binding={connectionId:before.connection.id,revision:before.connection.revision};
  const credentials=()=>getMetaConnection(h.env,{owner:'alice',siteOrigin:origin,clock:h.clock});
  const row=()=>sql.prepare('SELECT * FROM planner_meta_credentials WHERE owner_id=?').get('alice');
  const previous=row();
  async function unchanged(){
    assert.deepEqual(row(),previous);
    assert.deepEqual((await h.ready()).connection,before.connection);
    const grant=await credentials();
    assert.equal(grant.userAccessToken,userToken);
    assert.equal(grant.pageAccessToken,pageToken);
  }
  upgrading=true;
  granted.push(...scopes.filter(scope=>scope.startsWith('instagram_')));
  h.tokens.userToken='simulated-upgrade-user-token';
  h.tokens.pageToken='simulated-upgrade-page-token';
  h.calls.length=0;
  return {...h,before,binding,upgrade:{...instagram,...binding},credentials,row,unchanged};
}

test('Instagram upgrade pins the existing Facebook user and Page even among multiple eligible pairs',async t=>{
  const h=await facebookOnly(t,{pages:[anotherPair,page]});
  assert.equal(h.before.accountSelection,true);
  assert.equal(h.before.canStart,false);
  assert.equal(h.before.publishingEnabled,true);
  assert.equal(h.before.instagramUpgradeEnabled,true);
  assert.equal(h.before.instagramPublishingEnabled,false);
  assert.equal(h.before.instagramDiscoveryEnabled,undefined);
  const attempt=await h.start(h.upgrade);
  await h.unchanged();
  assert.equal(h.calls.length,0);
  const response=await h.complete(attempt);
  assert.equal(location(response),origin+'/meta.html?meta=linked');
  assert.equal(response.headers.getSetCookie().some(c=>c.startsWith('__Host-takt-meta-select=')&&!c.endsWith('Max-Age=0')),false);
  assert.equal(h.env.DB.sql.prepare('SELECT count(*) AS n FROM planner_meta_oauth_targets').get().n,0);
  assert.deepEqual(h.calls.filter(url=>url.searchParams.get('fields')?.includes('access_token')).map(url=>url.pathname),
    ['/'+config.apiVersion+'/'+page.id]);
  const after=await h.ready();
  assert.equal(after.instagramUpgradeEnabled,undefined);
  assert.equal(after.instagramPublishingEnabled,true);
  assert.equal(after.canStart,false);
  assert.equal(after.connection.pageId,h.before.connection.pageId);
  assert.equal(after.connection.instagramAccountId,config.instagramAccountId);
  assert.equal(after.connection.instagramUsername,page.instagram_business_account.username);
  assert.equal(after.connection.revision,h.binding.revision+1);
  assert.notEqual(after.connection.id,h.binding.connectionId);
  const grant=await h.credentials();
  assert.equal(grant.pageAccessToken,h.tokens.pageToken);
  assert.equal(grant.userAccessToken,h.tokens.userToken);
  for(const token of Object.values(h.tokens))assert.equal(JSON.stringify([after,h.row()]).includes(token),false);
  await assertMetaConflict(await h.post('/start',h.upgrade),'META_CONNECTION_CHANGED');
  await assertMetaConflict(await h.post('/start',{...instagram,connectionId:after.connection.id,revision:after.connection.revision}),'META_CONNECTION_CHANGED');
  await assertMetaConflict(await h.post('/disconnect',h.binding),'META_CONNECTION_CHANGED');
});

test('Instagram upgrade rejects unrelated, malformed and stale requests before creating another OAuth state',async t=>{
  const h=await facebookOnly(t);
  const {connectionId,revision}=h.binding;
  for(const body of [h.binding,{...instagram,connectionId},{...instagram,revision},{...h.upgrade,target:'facebook'},
    {...h.upgrade,pageId:page.id},{...h.upgrade,connectionId:'bad'},{...h.upgrade,revision:0},{...h.upgrade,revision:String(revision)}]){
    assert.equal((await h.post('/start',body)).status,400);
  }
  for(const body of [{},instagram])await assertMetaConflict(await h.post('/start',body),'META_ALREADY_LINKED');
  for(const body of [{...h.upgrade,connectionId:crypto.randomUUID()},{...h.upgrade,revision:revision+1}]){
    await assertMetaConflict(await h.post('/start',body),'META_CONNECTION_CHANGED');
  }
  await assertMetaConflict(await h.handle(prefix+'/start',{method:'POST',owner:'bob',body:h.upgrade}),'META_CONNECTION_CHANGED');
  assert.equal(h.env.DB.sql.prepare('SELECT count(*) AS n FROM planner_meta_oauth_states WHERE consumed_at_ms IS NULL').get().n,0);
  await h.unchanged();
  h.advance(h.before.connection.expiresAtMs-h.clock());
  assert.equal((await h.ready()).instagramUpgradeEnabled,undefined);
  await assertMetaConflict(await h.post('/start',h.upgrade),'META_CONNECTION_CHANGED');
  assert.equal(h.calls.length,0);
});

test('Instagram upgrade excludes pinned Pages, direct login, missing publication tables or disabled publishing',async t=>{
  for(const options of [{pinned:true},{direct:true},{migrated:false}]){
    const h=await facebookOnly(t,options);
    assert.equal(h.before.instagramUpgradeEnabled,undefined);
    const response=await h.post('/start',h.upgrade);
    if(options.migrated===false)assert.equal(response.status,503);
    else await assertMetaConflict(response,'META_INSTAGRAM_UNAVAILABLE');
    await h.unchanged();
    assert.equal(h.calls.length,0);
  }
  const h=await facebookOnly(t);
  for(const key of ['TAKT_META_PUBLISHING_ENABLED','TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED']){
    const attempt=await h.start(h.upgrade);
    h.env[key]='false';
    assert.equal((await h.ready()).instagramUpgradeEnabled,undefined);
    await assertMetaConflict(await h.post('/start',h.upgrade),'META_INSTAGRAM_UNAVAILABLE');
    assert.equal(location(await h.complete(attempt)),origin+'/meta.html?meta=failed');
    h.env[key]='true';
  }
  assert.equal(h.calls.length,0);
  await h.unchanged();
});

test('missing media storage excludes Instagram upgrades but preserves the Facebook grant',async t=>{
  const h=await facebookOnly(t);
  const attempt=await h.start(h.upgrade);
  h.env.BUCKET={get:'invalid'};
  const status=await h.ready();
  assert.equal(status.instagramUpgradeEnabled,undefined);
  assert.equal(status.instagramUpgradePending,undefined);
  assert.equal(status.instagramMediaUnavailable,true);
  await assertMetaConflict(await h.post('/start',h.upgrade),'META_INSTAGRAM_UNAVAILABLE');
  assert.equal(location(await h.complete(attempt)),origin+'/meta.html?meta=failed');
  await h.unchanged();
  assert.equal(h.calls.length,0);
  const pinned=await facebookOnly(t,{pinned:true});
  delete pinned.env.BUCKET;
  assert.equal((await pinned.ready()).instagramMediaUnavailable,undefined);
});

test('Instagram upgrade stays bound to its owner and browser, cancellation and timeout keep the Page usable',async t=>{
  const h=await facebookOnly(t);
  const attempt=await h.start(h.upgrade);
  const other=await h.start(h.upgrade);
  const swapped=attempt.cookie.split('=')[0]+'='+other.cookie.split('=')[1];
  for(const options of [{owner:'bob'},{headers:{Cookie:swapped}},{headers:{Cookie:''}},{query:'code=simulated-auth-code&target=instagram'}]){
    assert.equal(location(await h.complete(attempt,options)),origin+'/meta.html?meta=failed');
  }
  assert.equal(location(await h.complete(attempt,{query:'error=access_denied'})),origin+'/meta.html?meta=cancelled');
  assert.equal(location(await h.complete(attempt)),origin+'/meta.html?meta=failed');
  h.advance(300000);
  assert.equal(location(await h.complete(other)),origin+'/meta.html?meta=failed');
  assert.equal(h.calls.length,0);
  await h.unchanged();
  assert.equal(location(await h.complete(await h.start(h.upgrade))),origin+'/meta.html?meta=linked');
});

test('Instagram upgrade refuses a different Facebook user, Page, missing Instagram rights or a changed pair',async t=>{
  for(const [reason,options,outcome='no_instagram'] of [
    ['Page only',{pages:[pageWithoutInstagram]}],
    ['other Page',{pages:[anotherPair]}],
    ['only another Page has Instagram',{pages:[pageWithoutInstagram,anotherPair]}],
    ['missing Page role',{pages:[{...page,tasks:['ANALYZE']}]}],
    ['missing write permission',{transform(path,response){
      if(path==='/debug_token'&&response.data.type==='USER'){
        response.data.scopes=scopes.filter(scope=>scope!=='instagram_content_publish');
      }
      return response;
    }}],
    ['grant only covers another Instagram account',{transform(path,response){
      if(path==='/debug_token'&&response.data.type==='USER'){
        response.data.granular_scopes.push({scope:'instagram_content_publish',target_ids:['77777']});
      }
      return response;
    }}],
    ['pair changed during verification',{transform(path,response){
      if(path==='/'+page.id)response.instagram_business_account=anotherPair.instagram_business_account;
      return response;
    }}],
    ['different Facebook user',{transform(path,response){
      if(path==='/debug_token'&&response.data.type==='USER')response.data.user_id='54123';
      return response;
    }},'failed']
  ]){
    const h=await facebookOnly(t,options);
    const attempt=await h.start(h.upgrade);
    assert.equal(location(await h.complete(attempt)),origin+'/meta.html?meta='+outcome,reason);
    assert.equal(h.env.DB.sql.prepare('SELECT count(*) AS n FROM planner_meta_oauth_targets').get().n,0,reason);
    assert.equal(h.calls.some(url=>url.pathname.endsWith('/'+anotherPair.id)),false,reason);
    if(outcome==='failed')assert.equal(h.calls.some(url=>url.pathname.endsWith('/me/accounts')),false,reason);
    const count=h.calls.length;
    assert.equal(location(await h.complete(attempt)),origin+'/meta.html?meta=failed');
    assert.equal(h.calls.length,count);
    await h.unchanged();
  }
});

for(const competing of ['upgrade','disconnect'])test('a concurrent '+competing+' invalidates an Instagram upgrade already exchanging its code',async t=>{
  const h=await facebookOnly(t);
  const attempt=await h.start(h.upgrade);
  const entered=Promise.withResolvers(),release=Promise.withResolvers();
  h.waitOn(()=>{entered.resolve();return release.promise;});
  const pending=h.complete(attempt);
  let winner;
  try{
    assert.equal(await Promise.race([entered.promise,pending]),undefined);
    await h.unchanged();
    h.waitOn(async()=>{});
    if(competing==='upgrade'){
      const second=await h.start(h.upgrade);
      assert.equal(location(await h.complete(second)),origin+'/meta.html?meta=linked');
    }else{
      assert.equal((await h.post('/disconnect',h.binding)).status,204);
    }
    winner=h.row();
  }finally{release.resolve();}
  assert.equal(location(await pending),origin+'/meta.html?meta=failed');
  assert.deepEqual(h.row(),winner);
  const grant=await h.credentials();
  if(competing==='upgrade'){
    assert.equal(grant.instagramAccountId,config.instagramAccountId);
    assert.equal(grant.revision,h.binding.revision+1);
  }else assert.equal(grant,null);
});

test('Facebook reconnect after disconnect accepts independently verified expiry when exchange omits expires_in',async t=>{
  let repeat=false;
  const h=harness(t,{targets:{...config,instagramAccountId:null},graphResponse(path,response,query){
    if(repeat&&path==='/oauth/access_token'&&query.has('grant_type'))delete response.expires_in;
    return response;
  }});
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  const {connection}=await h.ready();
  assert.equal((await h.post('/disconnect',{connectionId:connection.id,revision:1})).status,204);
  repeat=true;
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  const next=(await h.ready()).connection;
  assert.equal(next.revision,3);
  assert.equal(next.expiresAtMs,today+3600000);
  assert.notEqual(next.id,connection.id);
});

test('already long-lived login still verifies user, Page, permissions and the earlier expiry',async t=>{
  const h=harness(t,{graphResponse(path,response){
    if(path==='/oauth/access_token')return {token_type:'bearer',access_token:userToken,expires_in:864000};
    return response;
  }});
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  assert.equal(h.calls.filter(url=>url.pathname.endsWith('/oauth/access_token')).length,1);
  assert.equal((await h.ready()).connection.expiresAtMs,today+3600000);
});

test('expired data access fails closed with a short-lived diagnostic and no provider fields',async t=>{
  const h=harness(t,{routed:true,graphResponse(path,response){
    if(path==='/oauth/access_token')delete response.expires_in;
    if(path==='/debug_token'){response.data.expires_at=0;response.data.data_access_expires_at=today/1000-1;}
    return response;
  }});
  const result=await h.complete(await h.start());
  assert.equal(location(result),origin+'/meta.html?meta=failed');
  assert.match(result.headers.get('Set-Cookie'),/__Host-takt-meta-issue=expired; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=90/);
  const read=await h.handle(prefix+'/readiness',{headers:{Cookie:'__Host-takt-meta-issue=expired'}});
  assert.equal(read.headers.get('X-Takt-Login-Issue'),'expired');
  assert.match(read.headers.get('Set-Cookie'),/Max-Age=0/);
  assert.equal((await read.json()).connection,null);
  const fake=await h.handle(prefix+'/readiness',{headers:{Cookie:'__Host-takt-meta-issue=private-message'}});
  assert.equal(fake.headers.has('X-Takt-Login-Issue'),false);
});

for(const expiry of [0,undefined])test('reconnect with receipt comments enabled and verified user without a fixed expiry: '+expiry,async t=>{
  let repeat=false;
  const h=discovery(t,{pages:[{...page,instagram_business_account:null}],granted:scopes.filter(s=>s.startsWith('pages_')),
    transform(path,response){
      if(!repeat)return response;
      if(path==='/oauth/access_token')delete response.expires_in;
      if(path==='/debug_token'&&response.data.type==='USER')response.data.expires_at=expiry;
      return response;
    }});
  h.env.TAKT_META_RECEIPT_COMMENTS_ENABLED='true';
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  const first=(await h.ready()).connection;
  assert.equal((await h.post('/disconnect',{connectionId:first.id,revision:first.revision})).status,204);
  repeat=true;
  assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=linked');
  const result=await h.ready();
  assert.equal(result.connection.pageId,first.pageId);
  assert.equal(result.connection.revision,3);
  assert.equal(result.connection.expiresAtMs,today+30*86400000);
  assert.equal(result.publishingEnabled,true);
  const read=()=>getMetaConnection(h.env,{owner:'alice',siteOrigin:origin,clock:h.clock});
  assert.equal((await read()).pageAccessToken,pageToken);
  h.advance(30*86400000);
  assert.equal(await read(),null);
});

test('the earliest Page or data deadline wins even after a delayed Page choice',async t=>{
  const h=discovery(t,{transform(path,response){
    if(path==='/oauth/access_token')delete response.expires_in;
    if(path==='/debug_token'){
      response.data.expires_at=0;
      response.data.data_access_expires_at=today/1000+(response.data.type==='USER'?7200:1800);
    }
    return response;
  }});
  const cookie=await h.beginChoice();
  h.advance(15000);
  assert.equal((await h.choose(cookie)).status,204);
  assert.equal((await h.ready()).connection.expiresAtMs,today+1800000);
});

test('missing expiry never substitutes for valid user, app, Page and permission checks',async t=>{
  for(const override of [{is_valid:false},{app_id:'77'},{scopes:[]},{expires_at:-1},{expires_at:'0'},{expires_at:today/1000-1}]){
    const h=harness(t,{graphResponse(path,response){
      if(path==='/oauth/access_token')delete response.expires_in;
      if(path==='/debug_token'&&response.data.type==='USER')Object.assign(response.data,{expires_at:0},override);
      return response;
    }});
    assert.equal(location(await h.complete(await h.start())),origin+'/meta.html?meta=failed');
    assert.equal((await h.ready()).connection,null);
  }
});
