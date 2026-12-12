import {checkCallbackLandings} from '../worker/oauth-landing-support.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';
import {randomBytes, webcrypto} from 'node:crypto';
import {D1TestAdapter,R2TestAdapter} from '../data/support.mjs';
import {createProviderFixture,fixtureResponse} from './linkedin-provider-fixture.mjs';

const origin = 'https://planner.example';
const root = '/api/providers/linkedin';
const callback = root + '/oauth/callback';
const source = readFileSync(new URL('../../dist/server/index.js', import.meta.url), 'utf8');

async function setup(t) {
  const DB = new D1TestAdapter();
  t.after(() => DB.sql.close());
  const provider = await createProviderFixture();
  // Exercise the actual built entry and its global fetch composition. The VM has
  // no Node globals, network implementation, credentials or external access.
  const context = createContext({crypto: webcrypto, TextEncoder, TextDecoder,
    Uint8Array, URL, URLSearchParams, Request, Response, Headers, AbortController,
    performance, setTimeout, clearTimeout, atob, btoa, fetch: provider.transport});
  assert.equal((source.match(/export default /g) ?? []).length, 1);
  runInContext(source.replace('export default ', 'globalThis.worker = '), context);
  assert.equal(runInContext('typeof process + ":" + typeof Buffer', context), 'undefined:undefined');
  checkCallbackLandings(context.worker,'linkedin',()=>provider.requests.length);
  const env = {DB, TAKT_LINKEDIN_ENABLED: 'true',
    TAKT_LINKEDIN_CONFIGURATION: JSON.stringify({siteId:'built-fixture', siteOrigin:origin,
      clientId:provider.clientId, redirectUri:origin+callback, accountType:'personal',
      appConfigVersion:'v1', expectedIssuer:provider.issuer, reviewedSiteIdentity:true,
      reviewedNonceContract:true, approvedPersonalAccount:true}),
    TAKT_LINKEDIN_CLIENT_SECRET:provider.clientSecret,
    TAKT_TOKEN_KEYRING_JSON:JSON.stringify({activeKeyId:'fixture',keys:{fixture:randomBytes(32).toString('base64')}})};
  async function request(path, {method='GET', owner='alice', body, headers={}}={}) {
    return context.worker.fetch(new Request(origin+path, {method,
      headers:{'oai-authenticated-user-id':owner,
        ...(method==='POST'?{Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'}:{}),...headers},
      ...(body===undefined?{}:{body:JSON.stringify(body)})}), env);
  }
  async function begin() {
    const response = await request(root+'/oauth/start', {method:'POST',body:{accountType:'personal'}});
    assert.equal(response.status,200);
    assert.match(response.headers.get('Set-Cookie'),/; Secure; HttpOnly; SameSite=Lax;/);
    const url = new URL((await response.json()).authorizationUrl);
    provider.setNonce(url.searchParams.get('nonce'));
    return {challenge:url.searchParams.has('code_challenge')||url.searchParams.has('code_challenge_method'),state:url.searchParams.get('state'),cookie:response.headers.get('Set-Cookie').split(';')[0]};
  }
  const complete=(attempt, query='code=fixture-code', owner='alice')=>request(callback+'?state='+attempt.state+'&'+query,
    {owner,headers:{Cookie:attempt.cookie,'Sec-Fetch-Site':'cross-site'}});
  return {DB,provider,env,request,begin,complete};
}
const outcome=response=>new URL(response.headers.get('Location')).searchParams.get('linkedin');

test('built Worker completes signed LinkedIn linking, rejects replay and removes local credentials',async t=>{
  const c=await setup(t), attempt=await c.begin();
  assert.equal(c.provider.requests.length,0);
  assert.equal(outcome(await c.complete(attempt)),'linked');
  assert.equal(c.provider.requests.length,3);
  const readiness=await (await c.request(root+'/oauth/readiness')).json();
  assert.equal(readiness.stage,'linked');
  assert.equal(readiness.capabilities.publishing,false);
  const stored=JSON.stringify(c.DB.sql.prepare('SELECT * FROM planner_provider_credentials').all());
  for(const secret of [c.provider.accessToken,c.provider.clientSecret,attempt.state])assert.ok(!stored.includes(secret));
  assert.equal(outcome(await c.complete(attempt)),'failed');
  assert.equal(c.provider.requests.length,3);
  const response=await c.request(root+'/disconnect',{method:'POST',body:{connectionId:readiness.connection.id,expectedRevision:readiness.connection.revision}});
  assert.equal(response.status,204);
  const row=c.DB.sql.prepare('SELECT lifecycle,ciphertext,subject FROM planner_provider_credentials').get();
  assert.equal(row.lifecycle,'disconnected');assert.equal(row.ciphertext,null);assert.equal(row.subject,null);
  assert.equal(c.provider.requests.length,3);
});

test('built Worker rejects a valid signature for a wrong nonce without storing a token or calling userinfo',async t=>{
  const c=await setup(t),attempt=await c.begin();
  c.provider.options.claims.nonce=randomBytes(32).toString('base64url');
  assert.equal(outcome(await c.complete(attempt)),'failed');
  assert.equal(c.provider.requests.length,2);
  assert.equal(c.DB.sql.prepare("SELECT COUNT(*) n FROM planner_provider_credentials WHERE lifecycle='active'").get().n,0);
});

test('built Worker protects owner binding and processes consent denial without provider calls',async t=>{
  const c=await setup(t),attempt=await c.begin();
  assert.equal(outcome(await c.complete(attempt,'code=fixture-code','bob')),'failed');
  assert.equal(c.DB.sql.prepare('SELECT consumed_at_ms FROM planner_oauth_states').get().consumed_at_ms,null);
  const denied=await c.complete(attempt,'error=access_denied');
  assert.equal(outcome(denied),'cancelled');
  assert.match(denied.headers.get('Set-Cookie'),/Max-Age=0/);
  assert.equal(c.provider.requests.length,0);
  assert.equal(outcome(await c.complete(attempt)),'failed');
});

test('private LinkedIn setup is owner-only, encrypted and supports signed login without exposing keys',async t=>{
  const c=await setup(t);
  const {env,provider}=c;
  delete env.TAKT_LINKEDIN_CONFIGURATION;
  delete env.TAKT_LINKEDIN_CLIENT_SECRET;
  Object.assign(env,{BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'built-fixture',TAKT_SITE_ORIGIN:origin,
    TAKT_LINKEDIN_SETUP_OWNER:'alice',TAKT_LINKEDIN_WRAP_KEY:randomBytes(32).toString('base64'),TAKT_LINKEDIN_PUBLISHING_ENABLED:'true'});
  const write=options=>c.request(root+'/private-setup',{method:'POST',body:{clientId:provider.clientId,clientSecret:provider.clientSecret},...options});
  assert.equal((await write({owner:'eve'})).status,403);
  assert.equal((await write({headers:{Origin:'https://other.example'}})).status,403);
  assert.equal((await write({body:{clientId:'abc',clientSecret:'123'}})).status,400);
  assert.equal(env.BUCKET.data.size,0);
  const result=await write();
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{saved:true});
  assert.ok(!Buffer.from([...env.BUCKET.data.values()][0].value).includes(provider.clientSecret));
  assert.equal((await c.request(root+'/oauth/readiness',{owner:'eve'})).status,403);
  const attempt=await c.begin();
  assert.equal(outcome(await c.complete(attempt)),'linked');
  assert.equal((await (await c.request(root+'/oauth/readiness')).json()).capabilities.publishing,true);
  assert.equal((await write()).status,409);
});

test('LinkedIn token without type and comma-delimited scopes still requires signed identity and userinfo',async t=>{
  const c=await setup(t);
  c.env.TAKT_LINKEDIN_SETUP_OWNER='alice';
  c.provider.options.token={token_type:undefined,scope:'w_member_social,openid,profile'};
  const attempt=await c.begin();
  assert.equal(outcome(await c.complete(attempt)),'linked');
  assert.equal(c.provider.requests.length,3);
});

test('private callback reports only a fixed failure reason and refuses a mismatched nonce',async t=>{
  const c=await setup(t);
  c.env.TAKT_LINKEDIN_SETUP_OWNER='alice';
  c.provider.options.token={token_type:undefined,scope:'openid, profile, w_member_social'};
  const attempt=await c.begin();
  c.provider.options.claims.nonce=randomBytes(32).toString('base64url');
  const response=await c.complete(attempt);
  const target=response.headers.get('Location');
  assert.equal(target,origin+'/?linkedin=failed&reason=nonce#connections');
  assert.equal(c.provider.requests.length,2);
  assert.equal((await c.request('/?linkedin=failed&reason=nonce',{headers:{'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'}})).status,200);
});

for(const action of ['accept','cancel','mismatch','invalid_client','invalid_request','invalid_grant'])test('private LinkedIn profile review '+action,async t=>{
  const c=await setup(t);
  const {env,provider}=c;
  delete env.TAKT_LINKEDIN_CONFIGURATION;
  delete env.TAKT_LINKEDIN_CLIENT_SECRET;
  Object.assign(env,{BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'built-fixture',TAKT_SITE_ORIGIN:origin,
    TAKT_LINKEDIN_SETUP_OWNER:'alice',TAKT_LINKEDIN_WRAP_KEY:randomBytes(32).toString('base64'),TAKT_LINKEDIN_PUBLISHING_ENABLED:'true'});
  await c.request(root+'/private-setup',{method:'POST',body:{clientId:provider.clientId,clientSecret:provider.clientSecret}});
  const attempt=await c.begin();
  if(action.startsWith('invalid_')){
    const url='https://www.linkedin.com/oauth/v2/accessToken';
    provider.overrides.set(url,()=>fixtureResponse(url,{error:action,error_description:provider.clientSecret},{status:400}));
    const target=new URL((await c.complete(attempt)).headers.get('Location'));
    assert.equal(target.search,'?linkedin=failed&reason='+action.slice(8));
    assert.equal(provider.requests.length,1);
    assert.equal((await (await c.request(root+'/oauth/readiness')).json()).stage,'ready');
    return;
  }
  provider.options.claims.nonce=action==='mismatch'?randomBytes(32).toString('base64url'):undefined;
  provider.options.userinfo.name='Test Profile';
  const landing=new URL((await c.complete(attempt)).headers.get('Location'));
  assert.equal((await (await c.request(root+'/oauth/readiness')).json()).stage,'ready');
  if(action==='mismatch'){
    assert.equal(landing.searchParams.get('reason'),'nonce');
    assert.equal(provider.requests.length,2);
    return;
  }
  assert.equal(landing.pathname,'/linkedin.html');
  assert.equal(attempt.challenge,false);
  const fields=await provider.requests[0].formData();
  assert.deepEqual([...fields.keys()].sort(),['client_id','client_secret','code','grant_type','redirect_uri']);
  assert.ok(fields.get('client_secret')===provider.clientSecret);
  assert.equal(fields.get('redirect_uri'),origin+callback);
  const hash=landing.hash.slice(8);
  const post=(action,cookie=attempt.cookie)=>c.request(root+'/oauth/profile',{method:'POST',body:{hash,action},headers:{Cookie:cookie}});
  assert.equal((await post('accept','')).status,403);
  const profile=await (await post('inspect')).json();
  assert.deepEqual(profile,{name:'Test Profile',subject:provider.subject});
  assert.equal((await post(action)).status,200);
  assert.notEqual((await post('accept')).status,200);
  assert.equal((await (await c.request(root+'/oauth/readiness')).json()).stage,action==='accept'?'linked':'ready');
  assert.equal(provider.requests.length,3);
  if(action==='accept'){
    const pageApp={clientId:'org-client',clientSecret:'org-client-secret'};
    assert.equal((await c.request(root+'/pages-setup',{method:'POST',body:pageApp})).status,200);
    provider.options.token.id_token=undefined;
    for(const [path,data] of [
      ['organizationAcls?q=roleAssignee&state=APPROVED&count=50&start=0',{elements:[{role:'ADMINISTRATOR',roleAssignee:'urn:li:person:Different',state:'APPROVED',organization:'urn:li:organization:17'}]}],
      ['organizations/17',{id:17,localizedName:'Test Company'}]
    ])provider.overrides.set('https://api.linkedin.com/rest/'+path,req=>fixtureResponse(req.url,data));
    const start=await c.request(root+'/oauth/pages',{method:'POST',body:{action:'connect'}});
    const params=new URL((await start.json()).authorizationUrl).searchParams;
    provider.options.token.scope=params.get('scope').replaceAll(' ',',');
    const cookie=start.headers.get('Set-Cookie').split(';')[0];
    const page=new URL((await c.complete({cookie,state:params.get('state')})).headers.get('Location'));
    assert.match(page.hash,/^#page-review=[a-f0-9]{64}$/);
    const accept=path=>c.request(root+path,{method:'POST',body:{hash:page.hash.slice(13),action:'accept'},headers:{Cookie:cookie}});
    assert.notEqual((await accept('/oauth/profile')).status,200);
    assert.equal((await accept('/oauth/pages/profile')).status,200);
    assert.equal(c.DB.sql.prepare("SELECT count(*) AS n FROM planner_provider_credentials WHERE lifecycle='active'").get().n,2);
  }
});
