import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createSitesHandler} from '../../worker/handler.mjs';
import {getRedditPublishingGrant,redditPublishingReady,getTikTokPublishingGrant,tiktokPublishingReady,renewablePublisher} from '../../modules/oauth/social-http.mjs';
import {D1TestAdapter} from '../data/support.mjs';
import {followLanding,landingAssets,landingHeaders} from '../worker/oauth-landing-support.mjs';

const origin='https://planner.example';
const readiness='/api/providers/social/readiness';
const path=(provider,action)=>`/api/providers/${provider}/oauth/${action}`;
const secret='fixture-social-app-secret';
const code='fixture-social-code';
const token='fixture-user-credential';
const refreshToken='fixture-refresh-credential';
const newToken='rotated-access-credential';
const newRefreshToken='rotated-refresh-credential';
const redditScope='identity read submit flair';
const tiktokScope='user.info.basic,video.upload';
const uploadConfig={TAKT_TIKTOK_UPLOAD_ENABLED:'true',TAKT_TIKTOK_MEDIA_ORIGIN:'https://videos.example',BUCKET:{get(){throw Error('OAuth must not read media');}}};
const key=Buffer.alloc(32,27).toString('base64');
const providers={
  threads:{login:'https://threads.com/oauth/authorize',label:'@studio',scope:'threads_basic'},
  tiktok:{login:'https://www.tiktok.com/v2/auth/authorize/',label:'Studio',scope:'user.info.basic'},
  pinterest:{login:'https://www.pinterest.com/oauth/',label:'@studio',scope:'user_accounts:read'},
  reddit:{login:'https://www.reddit.com/api/v1/authorize',label:'u/studio',scope:'identity'}
};
const replies={
  'POST https://graph.threads.com/oauth/access_token':{access_token:'fixture-short-token',user_id:1234,token_type:'bearer'},
  'GET https://graph.threads.com/access_token':{access_token:token,expires_in:5183944,token_type:'bearer'},
  'GET https://graph.threads.com/v1.0/me':{id:'1234',username:'studio'},
  'POST https://open.tiktokapis.com/v2/oauth/token/':{access_token:token,expires_in:7200,token_type:'Bearer',
    refresh_token:refreshToken,refresh_expires_in:15552000,scope:'user.info.basic',open_id:'user-1'},
  'GET https://open.tiktokapis.com/v2/user/info/':{data:{user:{open_id:'user-1',display_name:'Studio'}},error:{code:'ok'}},
  'POST https://api.pinterest.com/v5/oauth/token':{access_token:token,token_type:'bearer',expires_in:2592000,
    refresh_token:refreshToken,refresh_token_expires_in:5184000,scope:'user_accounts:read'},
  'GET https://api.pinterest.com/v5/user_account':{id:'123',username:'studio'},
  'POST https://www.reddit.com/api/v1/access_token':{access_token:token,token_type:'bearer',expires_in:3600,scope:'identity'},
  'GET https://oauth.reddit.com/api/v1/me':{id:'abc123',name:'studio'}
};

function noSecrets(value,extra=[]) {
  const serialized=JSON.stringify(value);
  for(const item of [secret,code,token,refreshToken,newToken,newRefreshToken,'fixture-short-token',key,...extra])assert.ok(!serialized.includes(item),'private OAuth material disclosed');
}

function harness(t,{rejectProfile=false,switchSubject=false,tiktokTokenScope}={}) {
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../drizzle/0025_social_oauth.sql',import.meta.url),'utf8'));
  const env={DB,TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin,TAKT_REDDIT_USER_AGENT:'web:takt.test:v1.0 (by /u/tester)',
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:key}})};
  for(const id of Object.keys(providers)){
    env['TAKT_'+id.toUpperCase()+'_CLIENT_ID']='92817365';
    env['TAKT_'+id.toUpperCase()+'_CLIENT_SECRET']=secret;
  }
  let now=1796000000000;
  const calls=[];
  let nextCall;
  async function transport(request) {
    const url=new URL(request.url);
    const endpoint=request.method+' '+url.origin+url.pathname;
    calls.push(endpoint);
    if(nextCall){
      const onRequest=nextCall;
      nextCall=null;
      await onRequest();
    }
    assert.ok(Object.hasOwn(replies,endpoint),'unexpected provider request');
    let body=replies[endpoint];
    const reddit=endpoint==='POST https://www.reddit.com/api/v1/access_token';
    if(reddit&&env.TAKT_REDDIT_PUBLISHING_ENABLED==='true'){
      body={...body,scope:'flair submit read identity',refresh_token:refreshToken};
    }
    if(endpoint==='POST https://open.tiktokapis.com/v2/oauth/token/'&&tiktokTokenScope){
      body={...body,scope:tiktokTokenScope()};
    }
    if(request.method==='POST'&&body.refresh_token){
      const params=new URLSearchParams(await request.text());
      if(params.get('grant_type')==='refresh_token'){
        assert.equal(params.get('refresh_token'),refreshToken);
        body={...body,access_token:newToken,refresh_token:reddit?undefined:newRefreshToken};
        if(switchSubject&&body.open_id)body.open_id='user-2';
      }
    }
    if(switchSubject&&request.headers.get('Authorization')==='Bearer '+newToken)body=url.hostname==='open.tiktokapis.com'?
      {data:{user:{open_id:'user-2',display_name:'other'}},error:{code:'ok'}}:{id:'999',username:'foreign',name:'foreign'};
    const invalid=rejectProfile&&url.pathname.endsWith('/me');
    const result=invalid?Response.json({error:secret},{status:403}):Response.json(body);
    Object.defineProperty(result,'url',{value:request.url});
    return result;
  }
  const worker=createSitesHandler({assets:{...landingAssets,'/index.html':{body:'<html><head></head><body>Static planner</body></html>',type:'text/html'}},oauthTransport:transport,clock:()=>now});
  const send=req=>worker.fetch(req,env);
  function request(route,{method='GET',owner='alice',body,headers={}}={}) {
    return send(new Request(origin+route,{method,headers:{
      ...(owner?{'oai-authenticated-user-id':owner}:{}),
      ...(method==='POST'?{Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'}:{}),
      ...headers
    },body:body===undefined?undefined:JSON.stringify(body)}));
  }
  const post=(route,body={},options={})=>request(route,{method:'POST',body,...options});
  async function status(provider,owner='alice') {
    const response=await request(readiness,{owner});
    assert.equal(response.status,200);
    assert.match(response.headers.get('Cache-Control'),/no-store/);
    const data=await response.json();
    noSecrets(data);
    assert.deepEqual(data.providers.map(entry=>entry.provider).sort(),Object.keys(providers).sort());
    return data.providers.find(entry=>entry.provider===provider);
  }
  async function begin(provider='reddit',scope=providers[provider].scope) {
    const response=await post(path(provider,'start'));
    assert.equal(response.status,200);
    const data=await response.json();
    noSecrets(data);
    const url=new URL(data.authorizationUrl);
    const state=url.searchParams.get('state');
    assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
    assert.equal(url.origin+url.pathname,providers[provider].login);
    assert.equal(url.searchParams.get('scope'),scope);
    if(provider==='reddit')assert.equal(url.searchParams.get('duration'),scope===redditScope?'permanent':'temporary');
    assert.equal(url.searchParams.get('redirect_uri'),origin+path(provider,'callback'));
    assert.ok(data.expiresAtMs>now);
    const header=response.headers.get('Set-Cookie');
    assert.match(header,/^__Host-/);
    for(const part of ['Path=/','Secure','HttpOnly','SameSite=Lax'])assert.ok(header.includes(part));
    return {provider,state,cookie:header.split(';')[0],expiresAtMs:data.expiresAtMs};
  }
  function callback(attempt,{provider=attempt.provider,owner='alice',query='code='+code,cookie=attempt.cookie,headers={}}={}) {
    const route=path(provider,'callback')+'?state='+attempt.state+'&'+query;
    return request(route,{owner,headers:{...landingHeaders,Cookie:cookie,...headers}});
  }
  const stored=provider=>DB.sql.prepare('SELECT * FROM planner_social_credentials WHERE provider=? AND owner_id=?').get(provider,'alice');
  return {request,post,begin,callback,status,send,calls,stored,env,transport,clock:()=>now,setTime:time=>now=time,onNextCall:fn=>nextCall=fn};
}

async function outcome(response,provider='reddit') {
  if(provider==='pinterest'){
    assert.equal(response.status,200);
    assert.equal(response.headers.get('Location'),null);
    assert.match(response.headers.get('Content-Type'),/^text\/html/);
    const page=await response.text();
    noSecrets(page);
    assert.match(page,/Static planner/);
    return /<script src="\/pinterest-return.js" data-outcome="(linked|failed|cancelled)">/.exec(page)?.[1];
  }
  assert.equal(response.status,303);
  const location=response.headers.get('Location');
  noSecrets(Object.fromEntries(response.headers));
  const result=new URL(location).searchParams.get(provider);
  assert.equal(location,origin+'/?'+provider+'='+result+'#connections');
  return result;
}

for(const [provider,{label}] of Object.entries(providers)){
  test(provider+' OAuth links a verified account, returns to the planner and disconnects only the current revision',async t=>{
    const h=harness(t);
    assert.equal((await h.status(provider)).stage,'ready');
    const attempt=await h.begin(provider);
    const confidential=[attempt.state,attempt.cookie.split('=')[1]];
    noSecrets(h.env.DB.sql.prepare('SELECT * FROM planner_social_oauth_states').all(),confidential);
    assert.deepEqual(h.calls,[]);
    const query='code='+code+(provider==='tiktok'?'&scopes=user.info.basic':'');
    const linked=await h.callback(attempt,{query});
    assert.equal(await outcome(linked,provider),'linked');
    assert.match(linked.headers.get('Set-Cookie'),/Max-Age=0/);
    assert.equal(linked.headers.get('Referrer-Policy'),'no-referrer');
    if(provider!=='pinterest')await followLanding(linked,h.send,{provider});
    const {stage,connection}=await h.status(provider);
    assert.equal(stage,'linked');
    assert.equal(connection.label,label);
    const stored=h.stored(provider);
    noSecrets(stored,confidential);
    assert.equal(JSON.parse(stored.access_envelope).algorithm,'A256GCM');
    if(['tiktok','pinterest'].includes(provider)){
      assert.equal(JSON.parse(stored.refresh_envelope).algorithm,'A256GCM');
      assert.notEqual(stored.refresh_envelope,stored.access_envelope);
    }else assert.equal(stored.refresh_envelope,null);
    assert.ok(connection.expiresAtMs>attempt.expiresAtMs);
    assert.deepEqual(Object.keys(connection).sort(),['expiresAtMs','id','label','revision']);
    assert.equal((await h.status(provider,'bob')).connection,null);
    assert.equal(await outcome(await h.callback(attempt,{query}),provider),'failed');
    const route=path(provider,'disconnect');
    const body={connectionId:connection.id,revision:connection.revision};
    assert.equal((await h.post(route,body,{owner:'bob'})).ok,false);
    assert.equal((await h.post(route,{...body,revision:body.revision+1})).ok,false);
    assert.equal((await h.status(provider)).stage,'linked');
    assert.equal((await h.post(route,body)).status,204);
    assert.deepEqual(await h.status(provider),{provider,stage:'ready',connection:null});
    const removed=h.stored(provider);
    for(const field of ['subject','label','access_envelope','refresh_envelope'])assert.equal(removed[field],null);
    assert.equal(h.calls.length,provider==='threads'?3:2);
  });
}

test('TikTok requires separate upload consent tied to one owner and verified media origin',async t=>{
  let scope='user.info.basic';
  const h=harness(t,{tiktokTokenScope:()=>scope});
  const grant=(owner='alice')=>getTikTokPublishingGrant(h.env,{owner,siteOrigin:origin,clock:h.clock});
  const query='code='+code+'&scopes=video.upload%2Cuser.info.basic';
  const profile=await h.begin('tiktok');
  assert.equal(await outcome(await h.callback(profile,{query}),'tiktok'),'failed');
  assert.deepEqual(h.calls,[]);
  assert.equal(await outcome(await h.callback(profile),'tiktok'),'linked');
  const first=h.stored('tiktok');
  assert.equal(await grant(),null);
  for(const patch of [{TAKT_TIKTOK_UPLOAD_ENABLED:'false'},{TAKT_TIKTOK_MEDIA_ORIGIN:'http://videos.example'},
    {TAKT_TIKTOK_MEDIA_ORIGIN:undefined}]) {
    Object.assign(h.env,uploadConfig,patch);
    assert.equal(await tiktokPublishingReady(h.env,origin),false);
    assert.equal((await h.status('tiktok')).stage,'linked');
    assert.equal(await grant(),null);
  }
  // Selecting upload permissions must never reuse the former profile-only grant,
  // even when a missing media store makes the upload temporarily unavailable.
  Object.assign(h.env,uploadConfig,{BUCKET:null});
  assert.equal(await tiktokPublishingReady(h.env,origin),false);
  assert.deepEqual(await h.status('tiktok'),{provider:'tiktok',stage:'ready',connection:null,
    publishingEnabled:false,mediaUnavailable:true});
  assert.equal(await grant(),null);
  Object.assign(h.env,uploadConfig);
  assert.equal(await tiktokPublishingReady(h.env,origin),true);
  assert.deepEqual(await h.status('tiktok'),{provider:'tiktok',stage:'ready',connection:null,publishingEnabled:true});
  assert.equal(await grant(),null);
  const attempt=await h.begin('tiktok',tiktokScope);
  h.env.TAKT_TIKTOK_MEDIA_ORIGIN='https://other.example';
  assert.equal(await outcome(await h.callback(attempt,{query}),'tiktok'),'failed');
  h.env.TAKT_TIKTOK_MEDIA_ORIGIN=uploadConfig.TAKT_TIKTOK_MEDIA_ORIGIN;
  for (const extra of ['','&scopes=user.info.basic','&scopes=video.upload','&scopes='+tiktokScope+',video.publish',
    '&scopes='+tiktokScope+'&scopes='+tiktokScope,'&scopes=video.upload,video.upload','&scope='+tiktokScope]) {
    assert.equal(await outcome(await h.callback(attempt,{query:'code='+code+extra}),'tiktok'),'failed');
  }
  assert.equal(h.calls.length,2);
  assert.equal(await outcome(await h.callback(attempt,{query}),'tiktok'),'failed');
  assert.equal(h.calls.length,3);
  assert.equal(await grant(),null);
  assert.deepEqual(h.stored('tiktok'),first);
  scope=tiktokScope;
  assert.equal(await outcome(await h.callback(await h.begin('tiktok',tiktokScope),{query}),'tiktok'),'linked');
  const current=await grant();
  assert.equal(current.subject,'user-1');
  assert.equal(current.label,'Studio');
  assert.equal(current.revision,first.revision+1);
  assert.notEqual(current.connectionId,first.connection_id);
  assert.equal(await current.readAccess(),token);
  assert.equal(await grant('bob'),null);
  assert.equal(await getTikTokPublishingGrant(h.env,{owner:'alice',siteOrigin:'https://other.example',clock:h.clock}),null);
  noSecrets(current);
  noSecrets(h.stored('tiktok'));
  for (const patch of [{TAKT_TIKTOK_MEDIA_ORIGIN:'https://other.example'},{BUCKET:null},{TAKT_TIKTOK_UPLOAD_ENABLED:'false'}]) {
    Object.assign(h.env,uploadConfig,patch);
    assert.equal(await current.readAccess(),null);
    assert.equal(await grant(),null);
  }
  Object.assign(h.env,uploadConfig);
  assert.equal((await h.post(path('tiktok','disconnect'),{connectionId:current.connectionId,revision:current.revision})).status,204);
  assert.equal(await current.readAccess(),null);
  assert.equal(h.stored('tiktok').refresh_envelope,null);
});

for (const mode of ['rotate','revoke','switch']) test('TikTok inbox renewal checks one rotation and the same account and rights: '+mode,async t=>{
  let scope='video.upload,user.info.basic';
  const h=harness(t,{tiktokTokenScope:()=>scope,switchSubject:mode==='switch'});
  const options={owner:'alice',siteOrigin:origin,clock:h.clock,transport:h.transport};
  Object.assign(h.env,uploadConfig);
  const query='code='+code+'&scopes='+tiktokScope;
  assert.equal(await outcome(await h.callback(await h.begin('tiktok',tiktokScope),{query}),'tiktok'),'linked');
  const current=await getTikTokPublishingGrant(h.env,options);
  const {connectionId,revision}=current;
  assert.equal(await renewablePublisher('tiktok',h.env,options),null);
  h.setTime(current.expiresAtMs);
  assert.equal(await current.readAccess(),null);
  assert.equal(await getTikTokPublishingGrant(h.env,options),null);
  assert.deepEqual(await renewablePublisher('tiktok',h.env,options),{provider:'tiktok',connectionId,revision});
  assert.equal(await renewablePublisher('tiktok',h.env,{...options,owner:'bob'}),null);
  assert.equal(await renewablePublisher('tiktok',{...h.env,BUCKET:null},options),null);
  assert.equal(h.calls.length,2);
  if(mode==='revoke')scope='user.info.basic';
  const renew=()=>h.post(path('tiktok','refresh'),{connectionId,revision});
  const results=await Promise.all([renew(),renew()]);
  assert.equal(results.filter(result=>result.status===204).length,mode==='rotate'?1:0);
  assert.equal(h.calls.length,mode==='revoke'?3:4);
  assert.equal(await renewablePublisher('tiktok',h.env,options),null);
  const next=await getTikTokPublishingGrant(h.env,options);
  if(mode==='rotate') {
    assert.equal(next.connectionId,connectionId);
    assert.equal(next.revision,revision+1);
    assert.equal(await next.readAccess(),newToken);
  } else {
    assert.equal(next,null);
    assert.equal(h.stored('tiktok').refresh_envelope,null);
  }
  noSecrets(h.stored('tiktok'));
});

test('Reddit publishing requires fresh consent, owner-bound encrypted credentials and a live readAccess guard',async t=>{
  const h=harness(t);
  const grant=(owner='alice')=>getRedditPublishingGrant(h.env,{owner,siteOrigin:origin,clock:h.clock});
  const profile=await h.begin();
  h.env.TAKT_REDDIT_PUBLISHING_ENABLED='true';
  assert.equal(await outcome(await h.callback(profile)),'failed');
  assert.deepEqual(h.calls,[]);
  h.env.TAKT_REDDIT_PUBLISHING_ENABLED='false';
  assert.equal(await outcome(await h.callback(profile)),'linked');
  const old=h.stored('reddit');
  const body={connectionId:old.connection_id,revision:old.revision};
  assert.equal((await h.post(path('reddit','refresh'),body)).status,400);
  assert.equal(await grant(),null);
  h.env.TAKT_REDDIT_PUBLISHING_ENABLED='true';
  assert.equal(await redditPublishingReady(h.env,origin),true);
  assert.deepEqual(await h.status('reddit'),{provider:'reddit',publishingEnabled:true,stage:'ready',connection:null});
  assert.equal(await grant(),null);
  assert.equal(await outcome(await h.callback(await h.begin('reddit',redditScope))),'linked');
  const current=h.stored('reddit');
  assert.notEqual(current.config_fingerprint,old.config_fingerprint);
  assert.notEqual(current.connection_id,old.connection_id);
  assert.equal(JSON.parse(current.refresh_envelope).algorithm,'A256GCM');
  assert.equal(JSON.parse(current.access_envelope).algorithm,'A256GCM');
  noSecrets(current);
  assert.equal(await grant('bob'),null);
  const live=await grant();
  noSecrets(live);
  assert.equal(live.subject,'abc123');
  assert.equal(live.label,'u/studio');
  assert.equal(await live.readAccess(),token);
  h.env.TAKT_REDDIT_PUBLISHING_ENABLED='false';
  assert.equal(await live.readAccess(),null);
  assert.equal(await grant(),null);
  assert.deepEqual(await h.status('reddit'),{provider:'reddit',stage:'ready',connection:null});
  h.env.TAKT_REDDIT_PUBLISHING_ENABLED='true';
  const disconnect=path('reddit','disconnect');
  assert.equal((await h.post(disconnect,body)).status,409);
  assert.equal((await h.post(disconnect,{connectionId:live.connectionId,revision:live.revision})).status,204);
  assert.equal(await live.readAccess(),null);
  assert.equal(h.stored('reddit').refresh_envelope,null);
});

test('Reddit keeps an unrotated permanent refresh token encrypted over repeated renewals and rejects account changes',async t=>{
  for(const switchSubject of [false,true]){
    const h=harness(t,{switchSubject});
    h.env.TAKT_REDDIT_PUBLISHING_ENABLED='true';
    assert.equal(await outcome(await h.callback(await h.begin('reddit',redditScope))),'linked');
    const grant=()=>getRedditPublishingGrant(h.env,{owner:'alice',siteOrigin:origin,clock:h.clock});
    const original=await grant();
    const route=path('reddit','refresh');
    for(let i=0;i<2;i++){
      const live=await grant();
      const body={connectionId:live.connectionId,revision:live.revision};
      const previous=h.stored('reddit').refresh_envelope;
      h.setTime(live.expiresAtMs+400*86400000);
      assert.equal(await live.readAccess(),null);
      assert.equal((await h.status('reddit')).connection.canRefresh,true);
      assert.equal((await h.post(route,body,{owner:'bob'})).status,409);
      const responses=await Promise.all([h.post(route,body),h.post(route,body)]);
      assert.deepEqual(responses.map(r=>r.status).sort(),switchSubject?[409,409]:[204,409]);
      assert.equal(h.calls.length,4+i*2);
      if(switchSubject){
        assert.equal(await grant(),null);
        assert.equal((await h.status('reddit')).connection.canRefresh,undefined);
        break;
      }
      const renewed=await grant();
      assert.equal(renewed.connectionId,original.connectionId);
      assert.equal(renewed.revision,live.revision+1);
      assert.equal(await renewed.readAccess(),newToken);
      assert.notEqual(h.stored('reddit').refresh_envelope,previous);
      noSecrets(h.stored('reddit'));
    }
  }
});

test('social routes require a trusted owner and same-origin JSON mutations, with no arbitrary login parameters',async t=>{
  const h=harness(t);
  const route=path('reddit','start');
  assert.equal((await h.request(readiness,{owner:null})).status,401);
  assert.equal((await h.request(readiness,{headers:landingHeaders})).status,403);
  assert.equal((await h.request(route)).status,405);
  assert.equal((await h.post(route,{},{owner:null})).status,401);
  for(const headers of [{Origin:'https://other.example'},{'X-Planner-Request':'0'},{'Sec-Fetch-Site':'cross-site'},{'Content-Type':'text/plain'}]){
    assert.equal((await h.post(route,{},{headers})).ok,false);
  }
  assert.equal((await h.post(route,{redirectUri:origin})).status,400);
  assert.equal((await h.post(path('unknown','start'))).status,404);
  assert.deepEqual(h.calls,[]);
});

test('missing credentials disable only that provider, while an invalid keyring disables all logins',async t=>{
  const h=harness(t);
  delete h.env.TAKT_TIKTOK_CLIENT_SECRET;
  assert.equal((await h.status('tiktok')).stage,'not_configured');
  assert.equal((await h.post(path('tiktok','start'))).ok,false);
  assert.equal((await h.status('reddit')).stage,'ready');
  h.env.TAKT_SOCIAL_KEYRING_JSON='invalid';
  assert.equal((await h.status('reddit')).stage,'not_configured');
  assert.equal((await h.post(path('reddit','start'))).ok,false);
  assert.deepEqual(h.calls,[]);
});

test('each login is bound to the initiating browser, owner, provider and app',async t=>{
  const h=harness(t);
  const attempt=await h.begin();
  for(const override of [{owner:'bob'},{provider:'threads'},{cookie:''},{cookie:attempt.cookie+'; '+attempt.cookie},
    {query:'code=a&code=b'},{query:'error=access_denied&code=a'}]){
    assert.equal((await h.callback(attempt,override)).headers.get('Location'),origin+'/?'+(override.provider||'reddit')+'=failed#connections');
  }
  h.env.TAKT_REDDIT_CLIENT_ID='11223344';
  assert.equal(await outcome(await h.callback(attempt)),'failed');
  assert.deepEqual(h.calls,[]);
  h.env.TAKT_REDDIT_CLIENT_ID='92817365';
  assert.equal(await outcome(await h.callback(attempt)),'linked');
});

test('declining and expiring the consent prevent token exchange or a later replay',async t=>{
  const h=harness(t);
  const declined=await h.begin();
  const response=await h.callback(declined,{query:'error=access_denied&error_description='+secret});
  assert.equal(await outcome(response),'cancelled');
  await followLanding(response,h.send,{provider:'reddit'});
  assert.equal(await outcome(await h.callback(declined)),'failed');
  const late=await h.begin();
  h.setTime(late.expiresAtMs);
  assert.equal(await outcome(await h.callback(late)),'failed');
  assert.equal((await h.status('reddit')).connection,null);
  assert.deepEqual(h.calls,[]);
});

test('concurrent callbacks perform just one exchange and expire the stored grant',async t=>{
  const h=harness(t);
  const attempt=await h.begin();
  const results=await Promise.all([h.callback(attempt),h.callback(attempt)]);
  assert.deepEqual((await Promise.all(results.map(response=>outcome(response)))).sort(),['failed','linked']);
  assert.equal(h.calls.length,2);
  const {connection}=await h.status('reddit');
  h.setTime(connection.expiresAtMs);
  assert.equal((await h.status('reddit')).stage,'expired');
});

test('provider rejection cannot expose an error body or leave credentials installed',async t=>{
  const h=harness(t,{rejectProfile:true});
  const attempt=await h.begin();
  assert.equal(await outcome(await h.callback(attempt)),'failed');
  assert.equal(h.calls.length,2);
  assert.equal((await h.status('reddit')).stage,'ready');
  assert.equal(await outcome(await h.callback(attempt)),'failed');
  assert.equal(h.calls.length,2);
});

for(const provider of ['tiktok','pinterest']){
  test(provider+' only renews a matching expired grant and invalidates the previous revision',async t=>{
    const h=harness(t);
    const attempt=await h.begin(provider);
    assert.equal(await outcome(await h.callback(attempt),provider),'linked');
    const initial=(await h.status(provider)).connection;
    const route=path(provider,'refresh');
    const body={connectionId:initial.id,revision:initial.revision};
    h.setTime(initial.expiresAtMs);
    const expired=await h.status(provider);
    assert.equal(expired.stage,'expired');
    assert.equal(expired.connection.canRefresh,true);
    assert.equal((await h.post(route,body,{owner:'bob'})).ok,false);
    assert.equal((await h.post(route,{...body,revision:body.revision+1})).ok,false);
    assert.equal(h.calls.length,2);
    const renewal=await Promise.all([h.post(route,body),h.post(route,body)]);
    assert.deepEqual(renewal.map(response=>response.status).sort(),[204,409]);
    noSecrets(h.stored(provider));
    const {stage,connection}=await h.status(provider);
    assert.equal(stage,'linked');
    assert.equal(connection.label,initial.label);
    assert.ok(connection.expiresAtMs>initial.expiresAtMs);
    assert.ok(connection.revision>initial.revision);
    assert.equal((await h.post(route,body)).ok,false);
    assert.equal((await h.post(path(provider,'disconnect'),body)).ok,false);
    assert.equal(h.calls.length,4);
  });
}

test('renewal cannot switch the connected account',async t=>{
  const h=harness(t,{switchSubject:true});
  assert.equal(await outcome(await h.callback(await h.begin('pinterest')),'pinterest'),'linked');
  const {connection}=await h.status('pinterest');
  h.setTime(connection.expiresAtMs);
  const result=await h.post(path('pinterest','refresh'),{connectionId:connection.id,revision:connection.revision});
  assert.equal(result.ok,false);
  assert.notEqual((await h.status('pinterest')).stage,'linked');
  assert.equal(h.calls.length,4);
});

test('an altered access credential is unavailable without breaking other linked providers',async t=>{
  const h=harness(t);
  for(const provider of ['threads','reddit'])assert.equal(await outcome(await h.callback(await h.begin(provider)),provider),'linked');
  h.env.DB.sql.prepare("UPDATE planner_social_credentials SET access_envelope=? WHERE provider='reddit'").run(h.stored('threads').access_envelope);
  assert.deepEqual(await h.status('reddit'),{provider:'reddit',stage:'unavailable',connection:null});
  assert.equal((await h.status('threads')).connection.label,'@studio');
  assert.equal(h.calls.length,5);
});

test('tampering with an expired refresh grant prevents any external renewal attempt',async t=>{
  const h=harness(t);
  assert.equal(await outcome(await h.callback(await h.begin('tiktok')),'tiktok'),'linked');
  const {connection}=await h.status('tiktok');
  h.setTime(connection.expiresAtMs);
  h.env.DB.sql.exec("UPDATE planner_social_credentials SET refresh_envelope=access_envelope WHERE provider='tiktok'");
  assert.deepEqual(await h.status('tiktok'),{provider:'tiktok',stage:'unavailable',connection:null});
  assert.equal((await h.status('pinterest')).stage,'ready');
  const response=await h.post(path('tiktok','refresh'),{connectionId:connection.id,revision:connection.revision});
  assert.equal(response.ok,false);
  noSecrets(await response.json());
  assert.equal(h.calls.length,2);
});

test('disconnecting an expired account while a fresh login is in flight prevents late reinstallation',async t=>{
  const h=harness(t);
  assert.equal(await outcome(await h.callback(await h.begin())),'linked');
  const {connection}=await h.status('reddit');
  h.setTime(connection.expiresAtMs);
  const retry=await h.begin();
  let disconnected;
  h.onNextCall(async()=>{
    disconnected=await h.post(path('reddit','disconnect'),{connectionId:connection.id,revision:connection.revision});
  });
  assert.equal(await outcome(await h.callback(retry)),'failed');
  assert.equal(disconnected.status,204);
  assert.equal((await h.status('reddit')).stage,'ready');
  assert.equal(h.stored('reddit').access_envelope,null);
});
