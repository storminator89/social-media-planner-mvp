import assert from 'node:assert/strict';
import {hash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createSitesHandler} from '../../worker/handler.mjs';
import {D1TestAdapter} from '../data/support.mjs';
import {fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from './oauth-landing-support.mjs';

const origin='https://planner.example',instance='https://kanoa.de',base='/api/providers/mastodon/';
const profile={name:'profile',app:'Takt – Profil',scope:'profile',cookie:'mastodon',
  oauth:base+'oauth/',readiness:base+'oauth/readiness',landing:'/mastodon.html'};
const publishing={name:'publishing',app:'Takt – Beiträge',scope:'profile write:statuses',cookie:'publishing',
  oauth:base+'publishing/oauth/',readiness:base+'publishing/readiness',landing:'/mastodon-publish.html'};
const grants=[profile,publishing];
const journal=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url),'utf8'));
const initial=Date.parse('2030-05-04T08:30:00Z'),ttl=300000;
// Verify the protocol's S256 challenge and the state-bound cookie name.
const digest=(value,format)=>hash('sha256',Buffer.from(value,'ascii'),format);
const random=/^[A-Za-z0-9_-]{43}$/;
const consent=grant=>({consent:'kanoa-'+grant.name+'-v1'});

function setup(t,{mismatch=false,bundled=false}={}){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of journal.entries.slice(8)) DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const env={DB,TAKT_MASTODON_ENABLED:'true',TAKT_MASTODON_PUBLISHING_ENABLED:'true',TAKT_MASTODON_OWNER_ID:'alice',
    TAKT_MASTODON_CONFIGURATION:JSON.stringify({siteId:'test-site',siteOrigin:origin,instance}),
    TAKT_MASTODON_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}})};
  let now=initial;
  const clock=()=>now;
  if(bundled)t.mock.method(Date,'now',clock);
  let worker=bundled?null:createSitesHandler({clock});
  const calls=[],errors=[],attempts=new Map();
  t.after(()=>assert.deepEqual(errors,[]));
  // All provider I/O goes through the real Sites transport into this in-memory allowlist.
  t.mock.method(globalThis,'fetch',async request=>{
    try{
      const url=new URL(request.url);
      assert.equal(url.origin,instance);
      assert.equal(url.search,'');
      assert.equal(request.headers.get('Cookie'),null);
      assert.equal(request.headers.get('oai-authenticated-user-id'),null);
      const reply=body=>fixtureResponse(url.href,body);
      switch(request.method+' '+url.pathname){
        case 'GET /.well-known/oauth-authorization-server':
          calls.push('metadata');
          return reply({issuer:instance,authorization_endpoint:instance+'/oauth/authorize',token_endpoint:instance+'/oauth/token',
            app_registration_endpoint:instance+'/api/v1/apps',scopes_supported:['profile','write:statuses'],code_challenge_methods_supported:['S256']});
        case 'POST /api/v1/apps':{
          const body=await request.formData();
          const grant=grants.find(item=>body.get('scopes')===item.scope);
          assert.ok(grant);
          assert.equal(body.get('client_name'),grant.app);
          assert.equal(body.get('redirect_uris'),origin+grant.oauth+'callback');
          assert.equal(body.get('website'),origin);
          calls.push('register '+grant.name);
          return reply({client_id:'client-'+grant.name,client_secret:'private-'+grant.name,client_secret_expires_at:0,
            scopes:grant.scope.split(' '),redirect_uris:[origin+grant.oauth+'callback']});
        }
        case 'POST /oauth/token':{
          const form=await request.formData();
          const {grant,challenge}=attempts.get(form.get('code'));
          assert.equal(form.get('grant_type'),'authorization_code');
          assert.equal(form.get('client_id'),'client-'+grant.name);
          assert.equal(form.get('client_secret'),'private-'+grant.name);
          assert.equal(form.get('redirect_uri'),origin+grant.oauth+'callback');
          assert.equal(digest(form.get('code_verifier'),'base64url'),challenge);
          calls.push('exchange '+grant.name);
          return reply({token_type:'bearer',access_token:'token-'+grant.name,scope:grant.scope});
        }
        case 'GET /api/v1/accounts/verify_credentials':{
          const grant=grants.find(item=>request.headers.get('Authorization')==='Bearer token-'+item.name);
          assert.ok(grant);
          calls.push('verify '+grant.name);
          return reply(mismatch&&grant===publishing?{id:'99874',acct:'other'}:{id:'47890123456789012',acct:'studio'});
        }
        case 'POST /oauth/revoke':{
          const form=await request.formData();
          assert.equal(form.get('client_id'),'client-profile');
          assert.equal(form.get('client_secret'),'private-profile');
          assert.equal(form.get('token'),'token-profile');
          calls.push('revoke profile');
          return reply({});
        }
        default:assert.fail('Unexpected Mastodon request '+url.pathname);
      }
    }catch(error){errors.push(error.message);throw error;}
  });

  async function send(path,{body,owner='alice',cookie,headers={}}={}){
    worker??=(await import('../../dist/server/index.js?mastodon-retry')).default;
    const response=await worker.fetch(new Request(origin+path,{
      method:body?'POST':'GET',headers:{'oai-authenticated-user-id':owner,
        ...(cookie?{Cookie:cookie,...landingHeaders}:{Origin:origin,'X-Planner-Request':'1'}),
        ...(body&&{'Content-Type':'application/json'}),...headers},body:body?JSON.stringify(body):undefined}),env);
    const raw=await response.text();
    assert.doesNotMatch(raw+JSON.stringify([...response.headers]),/(?:private|token)-(?:profile|publishing)|client_secret|code_verifier/);
    return {status:response.status,headers:response.headers,data:raw?JSON.parse(raw):null};
  }
  async function readiness(grant){
    const result=await send(grant.readiness);
    assert.equal(result.status,200);
    return result.data;
  }
  const start=(grant,options={})=>send(grant.oauth+'start',{body:consent(grant),...options});
  function authorization(grant,result){
    assert.equal(result.status,200,JSON.stringify(result.data));
    const {authorizationUrl,expiresAtMs}=result.data;
    const url=new URL(authorizationUrl);
    const state=url.searchParams.get('state'),challenge=url.searchParams.get('code_challenge');
    assert.equal(url.origin+url.pathname,instance+'/oauth/authorize');
    assert.match(state,random);
    assert.match(challenge,random);
    assert.deepEqual(Object.fromEntries(url.searchParams),{response_type:'code',client_id:'client-'+grant.name,
      redirect_uri:origin+grant.oauth+'callback',scope:grant.scope,state,code_challenge:challenge,
      code_challenge_method:'S256',...(grant===profile&&{force_login:'true'})});
    const header=result.headers.get('Set-Cookie');
    const [pair]=header.split(';'),[name,binding]=pair.split('=');
    assert.equal(name,'__Host-takt-'+grant.cookie+'-'+digest(state,'hex'));
    assert.match(binding,random);
    for(const attribute of ['Path=/','Secure','HttpOnly','SameSite=Lax','Max-Age='+Math.ceil((expiresAtMs-now)/1000)])
      assert.ok(header.split('; ').includes(attribute),attribute);
    const code='code-'+grant.name+'-'+attempts.size;
    const attempt={grant,code,state,challenge,name,binding,expiresAtMs};
    attempts.set(code,attempt);
    return attempt;
  }
  const begin=async grant=>authorization(grant,await start(grant));
  async function callback(attempt,outcome,{owner='alice',binding=attempt.binding,error}={}){
    const {grant,code,state,name}=attempt;
    const query=new URLSearchParams({state,...(error?{error}:{code})});
    const response=await send(grant.oauth+'callback?'+query,{owner,cookie:name+'='+binding});
    if(owner!=='alice'){
      assert.equal(response.status,403);
      assert.equal(response.headers.get('Location'),null);
      return;
    }
    assert.equal(response.status,303);
    assert.equal(response.headers.get('Location'),origin+grant.landing+'?outcome='+outcome);
    assert.ok(response.headers.get('Set-Cookie').startsWith(name+'=;'));
    assert.match(response.headers.get('Set-Cookie'),/Max-Age=0/);
  }
  const decline=attempt=>callback(attempt,'cancelled',{error:'access_denied'});
  async function denied(grant){
    if(grant===publishing)await callback(await begin(profile),'linked');
    const first=await begin(grant);
    assert.equal(first.expiresAtMs,initial+ttl);
    assert.equal((await readiness(grant)).canStart,false);
    await decline(first);
    return first;
  }
  return {env,calls,send,readiness,start,authorization,begin,callback,decline,denied,setTime:value=>{now=value;}};
}

test('generated Sites Worker keeps separate retry windows for the profile and publishing apps',async t=>{
  const h=setup(t,{bundled:true});
  assert.equal((await h.readiness(publishing)).profileRequired,true);
  const login=await h.denied(profile);
  h.setTime(initial+60000);
  const again=await h.begin(profile);
  assert.equal(again.expiresAtMs,login.expiresAtMs);
  await h.callback(again,'linked');
  const write=await h.begin(publishing);
  assert.equal(write.expiresAtMs,login.expiresAtMs+60000);
  await h.decline(write);
  h.setTime(login.expiresAtMs);
  assert.equal((await h.readiness(publishing)).canStart,true);
  const retry=await h.begin(publishing);
  assert.equal(retry.expiresAtMs,write.expiresAtMs);
  await h.callback(retry,'linked');
  assert.equal((await h.readiness(publishing)).canPublish,true);
  assert.deepEqual(h.calls,['metadata','register profile','metadata','exchange profile','verify profile',
    'metadata','register publishing','metadata','exchange publishing','verify publishing']);
});

for(const grant of grants){
  test(grant.name+' retry reuses only the original app and exchanges only the new browser-bound approval',async t=>{
    const h=setup(t);
    const first=await h.denied(grant);
    const before=[...h.calls];
    const current=await h.readiness(grant);
    assert.equal(current.phase,'declined');
    assert.equal(current.canStart,true);
    assert.equal(current.canPublish,false);
    const profileBefore=await h.readiness(profile);
    if(grant===publishing){
      assert.equal(current.account,'studio');
      assert.equal(current.canRecover,true);
      assert.equal(profileBefore.phase,'linked');
    }else{
      const access=await h.readiness(publishing);
      assert.equal(access.profileRequired,true);
      assert.equal(access.canStart,false);
      assert.equal((await h.start(publishing)).status,409);
    }
    assert.equal((await h.start(grant,{owner:'bob'})).status,403);
    assert.equal((await h.start(grant,{body:consent(grant===profile?publishing:profile)})).status,400);
    assert.equal((await h.start(grant,{headers:{Origin:'https://other.example'}})).status,403);
    const flag=grant===profile?'TAKT_MASTODON_ENABLED':'TAKT_MASTODON_PUBLISHING_ENABLED';
    h.env[flag]='false';
    assert.equal((await h.readiness(grant)).canStart,false);
    assert.ok((await h.start(grant)).status>=400);
    h.env[flag]='true';
    await h.callback(first,'unconfirmed');
    assert.deepEqual(await h.readiness(grant),current);
    assert.deepEqual(h.calls,before,'no implicit exchange or retry after a denial');

    h.setTime(initial+91005);
    const second=await h.begin(grant);
    assert.equal(second.expiresAtMs,first.expiresAtMs);
    assert.notEqual(second.state,first.state);
    assert.notEqual(second.challenge,first.challenge);
    assert.notEqual(second.binding,first.binding);
    assert.deepEqual(h.calls,[...before,'metadata']);
    await h.callback(first,'unconfirmed');
    await h.callback(second,'unconfirmed',{binding:first.binding});
    await h.callback(second,null,{owner:'bob'});
    assert.equal((await h.readiness(grant)).phase,'pending');
    assert.deepEqual(h.calls,[...before,'metadata']);

    await h.callback(second,'linked');
    await h.callback(second,'unconfirmed');
    const linked=await h.readiness(grant);
    assert.equal(linked.phase,'linked');
    assert.equal(linked.account,'studio');
    assert.equal(linked.canStart,false);
    assert.equal(linked.canPublish,grant===publishing);
    if(grant===publishing)assert.deepEqual(await h.readiness(profile),profileBefore);
    else {
      const access=await h.readiness(publishing);
      assert.equal(access.profileRequired,undefined);
      assert.equal(access.canStart,true);
      assert.equal(access.canPublish,false);
    }
    assert.deepEqual(h.calls,[...before,'metadata','exchange '+grant.name,'verify '+grant.name]);
    assert.equal(h.calls.filter(call=>call==='register '+grant.name).length,1);
  });

  test(grant.name+' repeated declines cannot extend the original retry window',async t=>{
    const h=setup(t);
    const first=await h.denied(grant);
    h.setTime(first.expiresAtMs-1500);
    const last=await h.begin(grant);
    assert.equal(last.expiresAtMs,first.expiresAtMs);
    await h.decline(last);
    assert.equal((await h.readiness(grant)).canStart,true);
    h.setTime(first.expiresAtMs);
    const before=[...h.calls];
    const expired=await h.readiness(grant);
    assert.equal(expired.phase,'declined');
    assert.equal(expired.canStart,false);
    if(grant===publishing)assert.equal(expired.canRecover,true);
    else assert.equal((await h.readiness(publishing)).profileRequired,undefined);
    const response=await h.start(grant);
    assert.ok(response.status>=400);
    assert.equal(response.headers.get('Set-Cookie'),null);
    assert.deepEqual(h.calls,before);
  });

  test(grant.name+' concurrent retry grants one attempt and rejects a callback at the original deadline',async t=>{
    const h=setup(t);
    const first=await h.denied(grant);
    h.setTime(initial+60000);
    const results=await Promise.all([h.start(grant),h.start(grant)]);
    const winners=results.filter(item=>item.status===200);
    assert.equal(winners.length,1);
    const current=h.authorization(grant,winners[0]);
    assert.equal(current.expiresAtMs,first.expiresAtMs);
    assert.equal(h.calls.filter(call=>call==='register '+grant.name).length,1);
    const before=[...h.calls];
    h.setTime(first.expiresAtMs);
    await h.callback(current,'unconfirmed');
    assert.equal((await h.readiness(grant)).canStart,false);
    assert.deepEqual(h.calls,before);
  });
}

test('ambiguous errors never become a retryable denial and cannot unlock publishing',async t=>{
  const h=setup(t);
  const first=await h.begin(profile);
  const before=[...h.calls];
  await h.callback(first,'unconfirmed',{error:'temporarily_unavailable'});
  assert.equal((await h.readiness(profile)).phase,'pending');
  assert.equal((await h.readiness(profile)).canStart,false);
  assert.equal((await h.readiness(publishing)).profileRequired,undefined);
  assert.ok((await h.start(profile)).status>=400);
  assert.equal((await h.start(publishing)).status,409);
  assert.deepEqual(h.calls,before);
});

test('revoking and reconnecting the same profile invalidates a prior publishing retry',async t=>{
  const h=setup(t);
  await h.denied(publishing);
  assert.equal((await h.readiness(publishing)).canStart,true);
  const revoked=await h.send(profile.oauth+'revoke',{body:{consent:'revoke-kanoa-profile-v1'}});
  assert.equal(revoked.status,200);
  assert.equal(h.calls.at(-1),'revoke profile');
  const before=[...h.calls];
  const access=await h.readiness(publishing);
  assert.equal(access.phase,'declined');
  assert.equal(access.canStart,false);
  assert.equal(access.canPublish,false);
  assert.equal(access.profileRequired,undefined,'The previous write grant now needs recovery');
  assert.equal(access.canRecover,true);
  const result=await h.start(publishing);
  assert.equal(result.status,409);
  assert.equal(result.data.error,'PROFILE_CONNECTION_REQUIRED');
  assert.deepEqual(h.calls,before);
  await h.callback(await h.begin(profile),'linked');
  const reconnected=await h.readiness(publishing);
  assert.equal(reconnected.account,'studio');
  assert.equal(reconnected.canStart,false);
  assert.equal(reconnected.canRecover,true);
  const count=h.calls.length;
  assert.ok((await h.start(publishing)).status>=400);
  assert.equal(h.calls.length,count);
});

test('retrying as another Mastodon account never authorizes writing on behalf of the linked profile',async t=>{
  const h=setup(t,{mismatch:true});
  await h.denied(publishing);
  await h.callback(await h.begin(publishing),'linked');
  const current=await h.readiness(publishing);
  assert.equal(current.accountMismatch,true);
  assert.equal(current.canPublish,false);
  assert.equal(current.canRecover,true);
  const before=[...h.calls];
  const preview=await h.send(base+'publishing/preview',{body:{text:'Entwurf',visibility:'private',sensitive:false,spoilerText:''}});
  assert.equal(preview.status,409);
  assert.equal(preview.data.error,'SEPARATE_PUBLISHING_GRANT_REQUIRED');
  assert.equal((await h.readiness(profile)).account,'studio');
  assert.deepEqual(h.calls,before);
});
