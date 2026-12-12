import {landingAssets,checkCallbackLandings} from './worker/oauth-landing-support.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {D1TestAdapter} from './data/support.mjs';
import {createSitesHandler} from '../worker/handler.mjs';
import {createProviderFixture} from './oauth/linkedin-provider-fixture.mjs';
import {normalizeLinkedInReadiness} from '../public/linkedin-connection.js';
import {LINKEDIN_TOKEN_ENDPOINT} from '../modules/oauth/linkedin-contract.mjs';
const base='https://planner.example',root='/api/providers/linkedin',ready=root+'/oauth/readiness',start=root+'/oauth/start',callback=root+'/oauth/callback';
const configuration=()=>({siteId:'fixture-site',siteOrigin:base,clientId:'fixture-client',redirectUri:base+callback,accountType:'personal',appConfigVersion:'v1',expectedIssuer:'https://www.linkedin.com/oauth',reviewedSiteIdentity:true,reviewedNonceContract:true,approvedPersonalAccount:true});
function request(path,{owner='alice',method='GET',body,headers={}}={}){return new Request(base+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),...(method==='POST'?{Origin:base,'X-Planner-Request':'1','Content-Type':'application/json'}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
async function setup(t){const DB=new D1TestAdapter();t.after(()=>DB.sql.close());let now=1794000000000;const clock=()=>now,provider=await createProviderFixture({clock});const env={DB,TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_CONFIGURATION:JSON.stringify(configuration()),TAKT_LINKEDIN_CLIENT_SECRET:provider.clientSecret,TAKT_TOKEN_KEYRING_JSON:JSON.stringify({activeKeyId:'fixture-v1',keys:{'fixture-v1':randomBytes(32).toString('base64')}})};const handler=createSitesHandler({assets:landingAssets,oauthTransport:provider.transport,clock});checkCallbackLandings(handler,'linkedin',()=>provider.requests.length);return{DB,provider,env,handler,setTime:value=>now=value,clock};}
async function begin(c,owner='alice',connection=null){const response=await c.handler.fetch(request(start,{owner,method:'POST',body:{accountType:'personal',...connection&&{connectionId:connection.id,expectedRevision:connection.revision}}}),c.env);assert.equal(response.status,200);const data=await response.json(),url=new URL(data.authorizationUrl);return{state:url.searchParams.get('state'),nonce:url.searchParams.get('nonce'),cookie:response.headers.get('Set-Cookie').split(';')[0],expiresAtMs:data.expiresAtMs,url};}
async function complete(c,attempt,{owner='alice',cookie=attempt.cookie,extraQuery='',headers={}}={}){c.provider.setNonce(attempt.nonce);return c.handler.fetch(request(callback+'?state='+attempt.state+'&code=fixture-code'+extraQuery,{owner,headers:{Cookie:cookie,'Sec-Fetch-Site':'cross-site',...headers}}),c.env);}
const outcome=response=>new URL(response.headers.get('Location')).searchParams.get('linkedin');
const read=async(c,owner='alice')=>{const r=await c.handler.fetch(request(ready,{owner}),c.env);assert.equal(r.status,200);return normalizeLinkedInReadiness(await r.json());};

test('default generated runtime is closed even if a callback or start is requested, without any state creation',async t=>{const DB=new D1TestAdapter();t.after(()=>DB.sql.close());const worker=(await import('../dist/server/index.js')).default;let response=await worker.fetch(request(ready),{DB});assert.equal(response.status,200);const dto=await response.json();assert.equal(dto.stage,'not_configured');assert.equal(dto.authorizationUrl,null);assert.ok(Object.values(dto.capabilities).every(x=>x===false));for(const path of [start,root+'/disconnect'])assert.equal((await worker.fetch(request(path,{method:'POST',body:{accountType:'personal'}}),{DB})).status,503);assert.equal((await worker.fetch(request(callback+'?code=redacted&state='+'a'.repeat(43),{headers:{'Sec-Fetch-Site':'cross-site'}}),{DB})).status,403);assert.equal(DB.sql.prepare('SELECT COUNT(*) n FROM planner_oauth_states').get().n,0);assert.equal(DB.sql.prepare('SELECT COUNT(*) n FROM planner_provider_credentials').get().n,0);});
test('configured complete HTTP path validates signed identity, encrypts token and returns only cleaned status',async t=>{const c=await setup(t);assert.equal((await read(c)).stage,'ready');const attempt=await begin(c);assert.equal(c.provider.requests.length,0);assert.equal(attempt.url.origin+attempt.url.pathname,'https://www.linkedin.com/oauth/v2/authorization');const response=await complete(c,attempt);assert.equal(response.status,303);assert.equal(outcome(response),'linked');assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');assert.match(response.headers.get('Set-Cookie'),/Max-Age=0/);const meta=await read(c);assert.equal(meta.stage,'linked');assert.equal(meta.connection.status,'linked');assert.equal(meta.capabilities.initiation,false);assert.equal(meta.capabilities.publishing,false);assert.equal(meta.canDisconnect,true);const persisted=JSON.stringify(c.DB.sql.prepare('SELECT * FROM planner_provider_credentials').all());for(const secret of [c.provider.accessToken,c.provider.clientSecret,attempt.state,attempt.nonce])assert.ok(!persisted.includes(secret));assert.equal(c.provider.requests.length,3);assert.ok(!JSON.stringify(meta).includes(c.provider.subject));assert.ok(!JSON.stringify(meta).includes(c.provider.accessToken));});
test('start refuses missing CSRF, wrong origin, extra account/token fields and malformed input before issuing any state',async t=>{const c=await setup(t);for(const options of [{headers:{Origin:'https://evil.example'}},{headers:{'X-Planner-Request':'0'}},{body:{accountType:'personal',accessToken:'fake'}},{body:{accountType:'organization'}}]){const r=await c.handler.fetch(request(start,{method:'POST',body:{accountType:'personal'},...options}),c.env);assert.ok([400,403].includes(r.status));}assert.equal(c.DB.sql.prepare('SELECT COUNT(*) n FROM planner_oauth_states').get().n,0);assert.equal(c.provider.requests.length,0);});
test('missing session and foreign owner do not claim state or exchange and never preserve callback secrets in redirect',async t=>{const c=await setup(t),attempt=await begin(c);for(const owner of [null,'bob']){const response=await complete(c,attempt,{owner});assert.equal(response.status,303);assert.equal(outcome(response),'failed');assert.ok(!response.headers.get('Location').includes(attempt.state));assert.equal(c.provider.requests.length,0);assert.equal(c.DB.sql.prepare('SELECT consumed_at_ms FROM planner_oauth_states').get().consumed_at_ms,null);}assert.equal(outcome(await complete(c,attempt)),'linked');});
test('per-attempt cookies cannot be swapped or duplicated, with legitimate attempt still usable',async t=>{const c=await setup(t),a=await begin(c),b=await begin(c);for(const cookie of [b.cookie,a.cookie+'; '+a.cookie]){assert.equal(outcome(await complete(c,a,{cookie})),'failed');assert.equal(c.provider.requests.length,0);}assert.equal(outcome(await complete(c,a,{cookie:a.cookie+'; '+b.cookie})),'linked');});
test('same-owner B token cannot be installed through A callback, while correctly bound B remains usable',async t=>{const c=await setup(t),a=await begin(c),b=await begin(c);c.provider.options.claims.nonce=b.nonce;assert.equal(outcome(await complete(c,a)),'failed');assert.equal(c.DB.sql.prepare("SELECT COUNT(*) n FROM planner_provider_credentials WHERE lifecycle='active'").get().n,0);delete c.provider.options.claims.nonce;assert.equal(outcome(await complete(c,b)),'linked');const active=c.DB.sql.prepare('SELECT lifecycle,subject FROM planner_provider_credentials').get();assert.equal(active.lifecycle,'active');assert.equal(active.subject,c.provider.subject);});
test('two pending same-owner attempts are first-writer-wins and second callback cannot repeat provider exchange',async t=>{const c=await setup(t),a=await begin(c),b=await begin(c);assert.equal(outcome(await complete(c,a)),'linked');const before=c.provider.requests.length;assert.equal(outcome(await complete(c,b)),'unconfirmed');assert.equal(c.provider.requests.length,before);assert.equal(c.DB.sql.prepare('SELECT COUNT(*) n FROM planner_provider_credentials').get().n,1);assert.equal((await c.handler.fetch(request(start,{method:'POST',body:{accountType:'personal'}}),c.env)).status,409);});
test('disconnect removes ciphertext and fences a delayed callback without claiming provider-side revocation',async t=>{const c=await setup(t),a=await begin(c),b=await begin(c);assert.equal(outcome(await complete(c,a)),'linked');const meta=await read(c);const r=await c.handler.fetch(request(root+'/disconnect',{method:'POST',body:{connectionId:meta.connection.id,expectedRevision:meta.connection.revision}}),c.env);assert.equal(r.status,204);assert.equal(c.provider.requests.length,3);const row=c.DB.sql.prepare('SELECT lifecycle,ciphertext,subject,auth_epoch FROM planner_provider_credentials').get();assert.equal(row.lifecycle,'disconnected');assert.equal(row.ciphertext,null);assert.equal(row.subject,null);assert.equal(row.auth_epoch,2);assert.equal(outcome(await complete(c,b)),'unconfirmed');assert.equal(c.provider.requests.length,3);const after=await read(c);assert.equal(after.stage,'disconnected');assert.equal(after.capabilities.initiation,true);assert.equal(after.canDisconnect,false);});
test('lost install response returns unconfirmed, does not repeat exchange, and status is determined by actual readback',async t=>{const c=await setup(t),attempt=await begin(c),prepare=c.DB.prepare.bind(c.DB),batch=c.DB.batch.bind(c.DB);c.DB.prepare=sql=>Object.assign(prepare(sql),{_query:sql});let losses=0;c.DB.batch=async statements=>{const result=await batch(statements);if(statements.some(s=>s._query?.startsWith("UPDATE planner_provider_credentials SET lifecycle='active'"))){losses++;throw new Error('private post-commit loss');}return result;};const response=await complete(c,attempt);assert.equal(outcome(response),'unconfirmed');assert.equal(losses,1);assert.equal(c.provider.requests.length,3);assert.equal((await read(c)).stage,'linked');assert.equal(outcome(await complete(c,attempt)),'failed');assert.equal(c.provider.requests.length,3);});
test('unknown code-exchange outcome consumes attempt and never auto-retries or installs credentials',async t=>{const c=await setup(t),attempt=await begin(c);c.provider.overrides.set(LINKEDIN_TOKEN_ENDPOINT,()=>{throw new Error('private provider error')});const response=await complete(c,attempt);assert.equal(outcome(response),'unconfirmed');assert.equal(c.provider.requests.length,1);assert.equal(c.DB.sql.prepare("SELECT COUNT(*) n FROM planner_provider_credentials WHERE lifecycle='active'").get().n,0);assert.equal(outcome(await complete(c,attempt)),'failed');assert.equal(c.provider.requests.length,1);});
test('missing key or damaged ciphertext never reports a usable linked account',async t=>{const c=await setup(t),attempt=await begin(c);assert.equal(outcome(await complete(c,attempt)),'linked');const good=c.env.TAKT_TOKEN_KEYRING_JSON;c.env.TAKT_TOKEN_KEYRING_JSON=JSON.stringify({activeKeyId:'other',keys:{other:randomBytes(32).toString('base64')}});assert.equal((await c.handler.fetch(request(ready),c.env)).status,503);c.env.TAKT_TOKEN_KEYRING_JSON=good;c.DB.sql.prepare("UPDATE planner_provider_credentials SET ciphertext='broken'").run();assert.equal((await c.handler.fetch(request(ready),c.env)).status,503);});
test('unknown query fields never get past parser into state claim or transport',async t=>{const c=await setup(t),attempt=await begin(c);assert.equal(outcome(await complete(c,attempt,{extraQuery:'&owner=bob'})),'failed');assert.equal(c.provider.requests.length,0);assert.equal(c.DB.sql.prepare('SELECT consumed_at_ms FROM planner_oauth_states').get().consumed_at_ms,null);});
test('callback exception cannot bypass protection on planner or ordinary provider writes',async t=>{const c=await setup(t);for(const path of ['/api/planner/state','/api/providers/status',start,root+'/disconnect']){const response=await c.handler.fetch(request(path,{method:'POST',body:{},headers:{Origin:'https://evil.example','Sec-Fetch-Site':'cross-site'}}),c.env);assert.equal(response.status,403);}const reserved=await c.handler.fetch(request('/callback?state=fixture&code=fixture',{headers:{'Sec-Fetch-Site':'cross-site'}}),c.env);assert.equal(reserved.status,404);assert.equal(c.provider.requests.length,0);});
const remove=async(c,connection)=>c.handler.fetch(request(root+'/disconnect',{method:'POST',
  body:{connectionId:connection.id,expectedRevision:connection.revision}}),c.env);

for(const stage of ['expired','disconnected']){
  test('explicit personal re-login after '+stage+' needs a fresh grant and the displayed revision',async t=>{
    const c=await setup(t);
    assert.equal(outcome(await complete(c,await begin(c))),'linked');
    const active=(await read(c)).connection;
    const retry=body=>c.handler.fetch(request(start,{method:'POST',body:{accountType:'personal',
      connectionId:active.id,expectedRevision:active.revision,...body}}),c.env);
    assert.equal((await retry()).status,409);
    if(stage==='expired')c.setTime(active.expiresAtMs);
    else assert.equal((await remove(c,active)).status,204);
    const previous=await read(c);
    assert.equal(previous.stage,stage);
    assert.equal(previous.canDisconnect,stage==='expired');
    assert.equal(previous.capabilities.initiation,true);
    assert.equal(previous.capabilities.publishing,false);
    assert.equal((await c.handler.fetch(request(start,{method:'POST',body:{accountType:'personal'}}),c.env)).status,409);
    assert.equal((await retry({expectedRevision:previous.connection.revision+1})).status,409);
    assert.equal((await retry({connectionId:'foreign'})).status,409);
    const attempt=await begin(c,'alice',previous.connection);
    const other=await begin(c,'alice',previous.connection);
    assert.deepEqual(await read(c),previous);
    assert.equal(outcome(await complete(c,attempt)),'linked');
    const current=await read(c);
    assert.equal(current.stage,'linked');
    assert.notEqual(current.connection.id,active.id);
    assert.equal(current.connection.revision,previous.connection.revision+1);
    assert.equal(current.capabilities.publishing,false);
    const calls=c.provider.requests.length;
    assert.equal(outcome(await complete(c,other)),'unconfirmed');
    assert.equal(outcome(await complete(c,attempt)),'failed');
    assert.equal(c.provider.requests.length,calls);
    assert.equal((await remove(c,active)).status,409);
    assert.deepEqual(await read(c),current);
  });
}

test('re-login denial retains the expired credential and a disconnect invalidates a delayed login',async t=>{
  const c=await setup(t);
  assert.equal(outcome(await complete(c,await begin(c))),'linked');
  c.setTime((await read(c)).connection.expiresAtMs);
  const old=await read(c);
  const attempt=await begin(c,'alice',old.connection);
  const response=await c.handler.fetch(request(callback+'?state='+attempt.state+'&error=access_denied',
    {headers:{Cookie:attempt.cookie,'Sec-Fetch-Site':'cross-site'}}),c.env);
  assert.equal(outcome(response),'cancelled');
  assert.deepEqual(await read(c),old);
  const delayed=await begin(c,'alice',old.connection);
  assert.equal((await remove(c,old.connection)).status,204);
  const calls=c.provider.requests.length;
  assert.equal(outcome(await complete(c,delayed)),'unconfirmed');
  assert.equal(c.provider.requests.length,calls);
  assert.equal((await read(c)).stage,'disconnected');
});

test('app changes cannot consume or replace a pending reconnect',async t=>{
  const c=await setup(t);
  assert.equal(outcome(await complete(c,await begin(c))),'linked');
  assert.equal((await remove(c,(await read(c)).connection)).status,204);
  const before=await read(c),attempt=await begin(c,'alice',before.connection);
  c.env.TAKT_LINKEDIN_CONFIGURATION=JSON.stringify({...configuration(),clientId:'other-app'});
  assert.equal(outcome(await complete(c,attempt)),'failed');
  assert.equal(c.provider.requests.length,3);
  c.env.TAKT_LINKEDIN_CONFIGURATION=JSON.stringify(configuration());
  assert.deepEqual(await read(c),before);
});

test('planner save stays separate from the provider publication controls',async()=>{
 const {readFile}=await import('node:fs/promises');
 const [boot,planner,meta]=await Promise.all(['../worker/bootstrap.mjs','../public/index.html','../public/meta.html'].map(name=>readFile(new URL(name,import.meta.url),'utf8')));
 for(const source of [boot,planner])assert.doesNotMatch(source,/Es ist kein Social-Media-Konto verbunden/);
 assert.match(boot,/scheduleButtonLabel:'In Planung speichern'/);
 assert.match(planner,/id="schedule-post"[^>]*>.*Lokal einplanen/);
 assert.match(meta,/id="meta-schedule"/);
});

test('LinkedIn posting is opt-in and follows only the verified owner’s active grant',async t=>{
  const c=await setup(t);
  c.env.TAKT_LINKEDIN_PUBLISHING_ENABLED='true';
  assert.equal((await read(c)).capabilities.publishing,false);
  assert.equal(outcome(await complete(c,await begin(c))),'linked');
  const calls=c.provider.requests.length;
  const profile=await read(c);
  assert.equal(profile.capabilities.publishing,true);
  assert.deepEqual(profile.blockerCodes,[]);
  assert.equal((await read(c,'bob')).capabilities.publishing,false);
  for(const setting of [undefined,true,'1','false']){
    c.env.TAKT_LINKEDIN_PUBLISHING_ENABLED=setting;
    const restricted=await read(c);
    assert.equal(restricted.capabilities.publishing,false);
    assert.deepEqual(restricted.blockerCodes,['PUBLISHING_DISABLED']);
  }
  c.env.TAKT_LINKEDIN_PUBLISHING_ENABLED='true';
  c.setTime(profile.connection.expiresAtMs);
  const expired=await read(c);
  assert.equal(expired.stage,'expired');
  assert.equal(expired.capabilities.publishing,false);
  assert.equal((await remove(c,profile.connection)).status,204);
  const disconnected=await read(c);
  assert.equal(disconnected.stage,'disconnected');
  assert.equal(disconnected.capabilities.publishing,false);
  assert.equal(c.provider.requests.length,calls);
});
