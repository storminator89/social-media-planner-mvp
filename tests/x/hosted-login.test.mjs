import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter} from '../data/support.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {createXConnectionController,createXConnectionClient,normalizeXReadiness,renderXConnection,validateXAuthorization} from '../../public/x-connection.js';
import {input,NOW,OWNER,callback,grantBody,response} from './support.mjs';

const path='/api/providers/x/';
const {siteId,siteOrigin,clientId,appConfigVersion}=input;
const policy={ownerId:OWNER,siteId,clientId,appConfigVersion,profileAccess:true,storeCredentials:true,apiCostsApproved:true,offlineAccess:false};

function setup(t,{offlineAccess=false,replyAccess=false,onRequest=()=>{}}={}){
  const DB=new D1TestAdapter();
  DB.sql.exec(readFileSync(new URL('../../drizzle/0027_x_oauth.sql',import.meta.url),'utf8'));
  t.after(()=>DB.sql.close());
  const env={DB,TAKT_X_ENABLED:'true',TAKT_X_CONFIGURATION:JSON.stringify({...input,offlineAccess}),
    TAKT_X_ACCESS_POLICY:JSON.stringify({...policy,offlineAccess}),TAKT_X_CLIENT_SECRET:'fixture-secret',
    TAKT_X_KEYRING_JSON:JSON.stringify({activeKeyId:'k',keys:{k:Buffer.alloc(32,7).toString('base64')}})};
  let time=NOW;
  const calls=[];
  if(replyAccess){
    env.TAKT_X_ACCESS_POLICY=JSON.stringify({...policy,offlineAccess,replyAccess:true});
    env.TAKT_X_REPLIES_ENABLED='true';
  }
  const authorizeScope=(replyAccess?'tweet.read tweet.write users.read':'tweet.read users.read')+(offlineAccess?' offline.access':'');
  const app=createSitesHandler({clock:()=>time,oauthTransport:async req=>{
    calls.push(req.url);
    onRequest(env);
    const grant=grantBody({scope:authorizeScope});
    if(!offlineAccess)delete grant.refresh_token;
    if(req.url==='https://api.x.com/2/oauth2/token')return response(req.url,grant);
    assert.equal(req.url,'https://api.x.com/2/users/me');
    return response(req.url,{data:{id:'7654',username:'studio_nord'}});
  }});
  const fetcher=(endpoint,options={},owner=OWNER)=>app.fetch(new Request(siteOrigin+endpoint,{...options,
    headers:{'oai-authenticated-user-id':owner,Origin:siteOrigin,'X-Planner-Request':'1','Content-Type':'application/json',...options.headers}
  }),env);
  const post=(endpoint,body={})=>fetcher(path+endpoint,{method:'POST',body:JSON.stringify(body)});
  const ready=async(owner=OWNER)=>normalizeXReadiness(await (await fetcher(path+'oauth/readiness',{},owner)).json());
  async function begin(){
    const res=await post('oauth/start');
    assert.equal(res.status,200);
    const dto=await res.json();
    validateXAuthorization(dto,{now:()=>time,siteOrigin,profileOnly:true,offlineAccess,replyAccess});
    const url=new URL(dto.authorizationUrl);
    assert.equal(url.searchParams.get('scope'),authorizeScope);
    const cookie=res.headers.get('Set-Cookie').split(';')[0];
    const complete=(owner=OWNER,headers={})=>app.fetch(new Request(callback(url.href),{headers:{
      'oai-authenticated-user-id':owner,'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document',Cookie:cookie,...headers
    }}),env);
    return {complete,dto};
  }
  return {env,fetcher,post,calls,ready,begin,clock:()=>time,advance:ms=>time+=ms};
}
const ref=({connection:c})=>({connectionId:c.id,expectedRevision:c.revision});

test('hosted X login requires the exact operator policy before storage or transport',async t=>{
  const h=setup(t);
  for(const patch of [{ownerId:'another'},{siteId:'another'},{clientId:'another'},{appConfigVersion:'2'},{profileAccess:false},
      {storeCredentials:false},{apiCostsApproved:'true'},{apiCostsApproved:false},{offlineAccess:true},{extra:true}]){
    h.env.TAKT_X_ACCESS_POLICY=JSON.stringify({...policy,...patch});
    assert.equal((await h.ready()).canStart,false);
    assert.equal((await h.post('oauth/start')).status,503);
  }
  h.env.TAKT_X_ACCESS_POLICY=JSON.stringify(policy);
  assert.equal((await h.ready('wrong-owner')).stage,'not_configured');
  assert.equal((await h.post('oauth/start',{apiCostsApproved:true})).status,400);
  assert.equal(h.env.DB.sql.prepare('SELECT count(*) AS total FROM x_oauth_aggregates').get().total,0);
  assert.equal(h.calls.length,0);
});

test('stock X profile login uses PKCE, a bound callback, encrypted readback, disconnect and fresh reconnect',async t=>{
  const h=setup(t);
  const readiness=await h.ready();
  assert.equal(readiness.canStart,true);
  assert.equal(readiness.profileOnly,true);
  const attempt=await h.begin();
  assert.equal((await attempt.complete('other')).status,503);
  assert.match((await attempt.complete(OWNER,{'Sec-Fetch-Dest':'iframe'})).headers.get('Location'),/x=failed/);
  assert.equal(h.calls.length,0);
  assert.match((await attempt.complete()).headers.get('Location'),/x=linked/);
  assert.match((await attempt.complete()).headers.get('Location'),/x=unconfirmed/);
  const linked=await h.ready();
  assert.equal(linked.connected,true);
  assert.equal(linked.canPublish,false);
  assert.equal(linked.canRefresh,false);
  assert.equal(linked.connection.username,'studio_nord');
  assert.match(renderXConnection({phase:'ready',readiness:linked}),/@studio_nord/);
  assert.doesNotMatch(JSON.stringify(linked),/fixture-access-token|fixture-secret|fixture-refresh-token/);
  const row=h.env.DB.sql.prepare('SELECT envelope FROM x_oauth_aggregates').get();
  assert.doesNotMatch(row.envelope,/studio_nord|fixture-access-token/);
  assert.equal((await h.post('oauth/start')).status,503);
  assert.equal((await h.post('refresh',ref(linked))).status,503);
  assert.equal((await h.post('disconnect',ref(linked))).status,200);
  assert.equal(h.calls.length,2);
  assert.equal((await h.ready()).canStart,true);
  const reconnect=await h.begin();
  assert.notEqual(attempt.dto.authorizationUrl,reconnect.dto.authorizationUrl);
  assert.match((await reconnect.complete()).headers.get('Location'),/x=linked/);
  assert.notEqual((await h.ready()).connection.id,linked.connection.id);
  assert.equal((await h.post('disconnect',ref(linked))).status,503);
  assert.equal((await h.ready()).connected,true);
  h.advance(7200000);
  assert.equal((await h.ready()).canStart,true);
  assert.match((await (await h.begin()).complete()).headers.get('Location'),/x=linked/);
});

test('optional offline X access renews only on a separate user action',async t=>{
  const h=setup(t,{offlineAccess:true});
  assert.match((await (await h.begin()).complete()).headers.get('Location'),/x=linked/);
  h.advance(7200000);
  const expired=await h.ready();
  assert.equal(expired.canRefresh,true);
  assert.equal(expired.canStart,false);
  assert.equal(h.calls.length,2);
  assert.equal((await h.post('refresh',ref(expired))).status,200);
  assert.equal((await h.ready()).connection.revision,2);
  assert.equal(h.calls.length,4);
});

test('expiry rechecks local status, then offers one confirmed renewal or free planning',async t=>{
  const h=setup(t,{offlineAccess:true});
  assert.match((await (await h.begin()).complete()).headers.get('Location'),/x=linked/);
  const requests=[];
  const client=createXConnectionClient({siteOrigin,now:h.clock,fetcher:(...args)=>{
    requests.push(args[0]);
    return h.fetcher(...args);
  }});
  let loaded,expire;
  const ready=()=>new Promise(resolve=>loaded=resolve);
  const ui=createXConnectionController({client,siteOrigin,now:h.clock,setTimer:fn=>{expire=fn;},
    onChange:s=>{if(s.phase==='ready'||s.phase==='error')loaded();}});
  t.after(()=>ui.destroy());
  const linked=ready();
  ui.show();
  await linked;
  assert.equal(ui.snapshot.readiness.stage,'linked');
  const expired=ready();
  h.advance(7200000);
  expire();
  assert.doesNotMatch(renderXConnection(ui.snapshot),/data-account-plan/);
  await expired;
  assert.equal(ui.snapshot.readiness.stage,'expired');
  assert.match(renderXConnection(ui.snapshot),/class="button primary" data-x-action="renew"/);
  ui.ask('renew');
  assert.match(renderXConnection(ui.snapshot),/Kostenlimit.*[\s\S]*data-x-confirm="renew"/);
  assert.doesNotMatch(renderXConnection(ui.snapshot),/data-account-plan/);
  ui.cancelAction();
  assert.match(renderXConnection(ui.snapshot),/Beitrag planen · X/);
  assert.deepEqual(requests,[path+'oauth/readiness',path+'oauth/readiness']);
  assert.equal(h.calls.length,2);
  ui.ask('renew');
  await Promise.all([ui.confirm('renew'),ui.confirm('renew')]);
  assert.deepEqual(requests.slice(2),[path+'refresh',path+'oauth/readiness']);
  assert.equal(h.calls.length,4);
  assert.equal(ui.snapshot.readiness.stage,'linked');
});

test('withdrawing the X cost policy during exchange stops the identity request and persistence',async t=>{
  const h=setup(t,{onRequest:env=>env.TAKT_X_ACCESS_POLICY=JSON.stringify({...policy,apiCostsApproved:false})});
  assert.match((await (await h.begin()).complete()).headers.get('Location'),/x=unconfirmed/);
  assert.equal(h.calls.length,1);
  h.env.TAKT_X_ACCESS_POLICY=JSON.stringify(policy);
  assert.equal((await h.ready()).connected,false);
});

test('single explicit X profile click navigates once without redundant modal or write scope',async t=>{
  const h=setup(t);
  const nav=[],requests=[];
  const client=createXConnectionClient({siteOrigin,now:()=>NOW,fetcher:(...args)=>{requests.push(args[0]);return h.fetcher(...args);}});
  let loaded;
  const ready=new Promise(resolve=>loaded=resolve);
  const ui=createXConnectionController({client,siteOrigin,now:()=>NOW,navigate:url=>nav.push(url),onChange:s=>{if(s.phase==='ready')loaded();}});
  t.after(()=>ui.destroy());
  ui.show();await ready;
  assert.match(renderXConnection(ui.snapshot),/Mit X verbinden/);
  assert.match(renderXConnection(ui.snapshot),/X kann die Kontoprüfung berechnen/);
  assert.equal(nav.length,0);
  await Promise.all([ui.ask('start'),ui.ask('start')]);
  assert.equal(nav.length,1);
  assert.deepEqual(requests,[path+'oauth/readiness',path+'oauth/start']);
  const auth=new URL(nav[0]);
  assert.equal(auth.origin,'https://x.com');
  assert.equal(auth.searchParams.get('scope'),'tweet.read users.read');
  for(const extra of ['tweet.write','offline.access']){
    auth.searchParams.set('scope','tweet.read users.read '+extra);
    assert.throws(()=>validateXAuthorization({authorizationUrl:auth.href,expiresAtMs:NOW+5000},{now:()=>NOW,siteOrigin,profileOnly:true}));
  }
});

test('X timeline requires both a separate operator opt-in and an explicit read request',async t=>{
  const h=setup(t);
  assert.match((await (await h.begin()).complete()).headers.get('Location'),/x=linked/);
  const calls=[];
  const handler=createSitesHandler({clock:h.clock,oauthTransport:async req=>{
    calls.push(req);
    return response(req.url,{data:[{id:'333',author_id:'7654',created_at:new Date(NOW-86400000).toISOString(),
      text:'Ein Test',public_metrics:{reply_count:3,like_count:1,retweet_count:2}}]});
  }});
  const read=(confirm=true)=>handler.fetch(new Request(siteOrigin+'/api/providers/performance?provider=x&days=30',{
    headers:{'oai-authenticated-user-id':OWNER,'X-Planner-Request':'1',...(confirm?{'X-Takt-X-Read':'1'}:{})}}),h.env);
  assert.equal((await read()).status,409);
  h.env.TAKT_X_ANALYTICS_ENABLED='true';
  assert.equal((await read(false)).status,403);
  assert.equal(calls.length,0);
  const data=await (await read()).json();
  assert.equal(data.posts?.[0].metrics.comments,3);
  assert.equal(new URL(calls[0].url).pathname,'/2/users/7654/tweets');
  assert.equal(calls[0].method,'GET');
  h.env.TAKT_X_ACCESS_POLICY=JSON.stringify({...policy,apiCostsApproved:false});
  assert.equal((await read()).status,409);
  assert.equal(calls.length,1);
});

test('X reply permission requires both cost approval and the explicit reply policy',async t=>{
  const h=setup(t,{replyAccess:true});
  assert.equal((await h.ready()).replyAccess,true);
  const a=await h.begin();
  assert.throws(()=>validateXAuthorization(a.dto,{siteOrigin,profileOnly:true,now:h.clock}));
  assert.match((await a.complete()).headers.get('Location'),/x=linked/);
  const {activeAccount}=await import('../../modules/performance/accounts.mjs');
  const scope={provider:'x',owner:OWNER,siteOrigin,clock:h.clock,community:true};
  assert.equal((await activeAccount(h.env,scope)).canReply,true);
  h.env.TAKT_X_ACCESS_POLICY=JSON.stringify(policy);
  assert.equal(await activeAccount(h.env,scope),null);
  h.env.TAKT_X_ACCESS_POLICY=JSON.stringify({...policy,replyAccess:true,apiCostsApproved:false});
  assert.equal(await activeAccount(h.env,scope),null);
});
