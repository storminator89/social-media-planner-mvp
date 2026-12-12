import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {D1TestAdapter} from '../data/support.mjs';
import {handleHostedMastodon} from '../../modules/mastodon/hosted.mjs';
import {normalizeMastodonStatus} from '../../public/mastodon-status.js';
import {canStartMastodonProfile,renderHostedMastodon,startMastodonProfile} from '../../public/mastodon-account.js';

const siteOrigin = 'https://planner.example', instance = 'https://kanoa.de';
const path = '/api/providers/mastodon/oauth/', callback = siteOrigin+path+'callback';
const now = () => 1794052800000;
const snapshot = phase => ({phase:'ready',state:{phase}});

test('one visible Mastodon profile action discloses registration, storage and scope only when ready',() => {
  for (const phase of ['not_connected','revoked','recovered']) {
    const mastodon = snapshot(phase);
    const card = renderHostedMastodon({mastodon});
    assert.equal(canStartMastodonProfile(mastodon),true);
    assert.match(card,/data-mastodon-start aria-describedby="mastodon-profile-consent"/);
    assert.match(card,/Profil verbinden/);
    assert.match(card,/id="mastodon-profile-consent">Takt registriert einmalig eine App bei kanoa.de/);
    assert.match(card,/„profile“.*bis zum Widerruf verschlüsselt auf dem Server/);
    assert.doesNotMatch(card,/mastodon-publish|<dialog/);
    assert.match(renderHostedMastodon({mastodon,busy:true}),/data-mastodon-start[^>]+disabled/);
    const error = renderHostedMastodon({mastodon,error:'Server secret'});
    assert.doesNotMatch(error,/Server secret|data-mastodon-start/);
    assert.match(error,/role="alert"/);
  }
  for (const mastodon of [undefined,{phase:'loading'},{phase:'error',state:{phase:'not_connected'}},
    ...['not_configured','pending','declined','verification_pending','registration_outcome_unknown','recovery_pending'].map(snapshot)]) {
    assert.equal(canStartMastodonProfile(mastodon),false);
    assert.doesNotMatch(renderHostedMastodon({mastodon}),/data-mastodon-start|mastodon-publish/);
  }
});

test('hosted account button reaches the real registration endpoint, then opens separate publishing access after callback',async t => {
  const DB = new D1TestAdapter();
  t.after(() => DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../server/0012_mastodon_oauth.sql',import.meta.url),'utf8'));
  const env = {
    DB,TAKT_MASTODON_ENABLED:'true',TAKT_MASTODON_OWNER_ID:'owner',
    TAKT_MASTODON_CONFIGURATION:JSON.stringify({siteId:'test',siteOrigin,instance}),
    TAKT_MASTODON_KEYRING_JSON:JSON.stringify({activeKeyId:'k',keys:{k:Buffer.alloc(32,7).toString('base64')}})
  };
  const calls = [];
  const simulated = {
    '/.well-known/oauth-authorization-server':{issuer:instance,authorization_endpoint:instance+'/oauth/authorize',
      token_endpoint:instance+'/oauth/token',app_registration_endpoint:instance+'/api/v1/apps',
      scopes_supported:['profile'],code_challenge_methods_supported:['S256']},
    '/api/v1/apps':{client_id:'app-id',client_secret:'fixture-secret',client_secret_expires_at:0,scopes:['profile'],redirect_uris:[callback]},
    '/oauth/token':{access_token:'fixture-token',token_type:'Bearer',scope:'profile'},
    '/api/v1/accounts/verify_credentials':{id:'333',acct:'profile_test'}
  };
  const fetchImpl = async req => {
    const url = new URL(req.url);
    calls.push(url.pathname);
    assert.equal(url.origin,instance);
    assert.ok(Object.hasOwn(simulated,url.pathname));
    const response = Response.json(simulated[url.pathname]);
    Object.defineProperty(response,'url',{value:req.url});
    return response;
  };
  const handle = (url,options={}) => handleHostedMastodon(new Request(url,{...options,
    headers:{...options.headers,'oai-authenticated-user-id':'owner'}}),env,{clock:now,fetchImpl});
  const status = async () => ({phase:'ready',state:normalizeMastodonStatus(await (await handle(siteOrigin+path+'readiness')).json())});
  assert.equal(canStartMastodonProfile(await status()),true);
  assert.deepEqual(calls,[]);
  let cookie;
  const fetcher = async (target,options) => {
    assert.equal(target,path+'start');
    assert.equal(options.method,'POST');
    assert.deepEqual(JSON.parse(options.body),{consent:'kanoa-profile-v1'});
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'same-origin');
    const res = await handle(siteOrigin+target,{...options,headers:{...options.headers,Origin:siteOrigin}});
    cookie = res.headers.get('Set-Cookie').split(';')[0];
    return res;
  };
  const url = new URL(await startMastodonProfile({fetcher,siteOrigin,now}));
  assert.equal(url.origin+url.pathname,instance+'/oauth/authorize');
  assert.equal(url.searchParams.get('scope'),'profile');
  assert.deepEqual(calls,['/.well-known/oauth-authorization-server','/api/v1/apps']);
  const result = await handle(callback+'?state='+url.searchParams.get('state')+'&code=test-code',{headers:{Cookie:cookie}});
  assert.equal(result.headers.get('Location'),siteOrigin+'/mastodon.html?outcome=linked');
  assert.deepEqual(calls.slice(2),['/oauth/token','/api/v1/accounts/verify_credentials']);
  const card = renderHostedMastodon({mastodon:await status(),expanded:true});
  assert.match(card,/Profil verbunden/);
  assert.match(card,/data-account-plan="mastodon"/);
  for(const state of [{busy:true},{error:true}]) {
    assert.doesNotMatch(renderHostedMastodon({mastodon:snapshot('linked'),...state}),/data-account-plan/);
  }
  assert.match(card,/href="\/mastodon-publish.html".*Versand öffnen/);
  assert.match(card,/href="\/mastodon.html".*Profilzugriff verwalten/);
  assert.match(card,/eigene Freigabe/);
  assert.doesNotMatch(card,/fixture-token|fixture-secret|data-mastodon-start|Versand verbunden/);
});

function payload() {
  const url = new URL(instance+'/oauth/authorize');
  url.search = new URLSearchParams({response_type:'code',client_id:'app-id',redirect_uri:callback,scope:'profile',
    state:'a'.repeat(43),code_challenge:'b'.repeat(43),code_challenge_method:'S256',force_login:'true'});
  return {authorizationUrl:url.href,expiresAtMs:now()+300000};
}

test('only the exact approved instance, callback, profile scope and S256 request can navigate', async () => {
  for (const mutate of [
    u => u.hostname='kanoa.de.example', u => u.protocol='http:', u => u.username='other',
    u => u.port='4443',u => u.pathname='/other',u => u.hash='fragment',
    u => u.searchParams.append('scope','write'),u => u.searchParams.set('scope','profile write'),
    u => u.searchParams.set('redirect_uri','https://other.example'+path+'callback'),
    u => u.searchParams.set('code_challenge_method','plain'),u => u.searchParams.set('code_challenge','invalid'),
    u => u.searchParams.set('response_type','token'),u => u.searchParams.delete('state'),
    u => u.searchParams.set('force_login','false'),u => u.searchParams.set('access_token','test')
  ]) {
    const value = payload(), url = new URL(value.authorizationUrl);
    mutate(url);
    const fetcher = async () => Response.json({...value,authorizationUrl:url.href});
    await assert.rejects(startMastodonProfile({fetcher,siteOrigin,now}),/Anmeldung unklar/);
  }
  for (const response of [Response.json({...payload(),expiresAtMs:now()}),Response.json(payload(),{status:500}),new Response(JSON.stringify(payload()))]) {
    await assert.rejects(startMastodonProfile({fetcher:async () => response,siteOrigin,now}),/Anmeldung unklar/);
  }
});

test('cancelled, hidden and timed-out requests cannot navigate or repeat registration',async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return Response.json(payload()); };
  await assert.rejects(startMastodonProfile({fetcher,siteOrigin:'http://localhost',now}));
  await assert.rejects(startMastodonProfile({fetcher,siteOrigin,now,signal:AbortSignal.abort()}));
  assert.equal(calls,0);
  const pending = new Promise(() => {});
  const controller = new AbortController();
  const first = startMastodonProfile({fetcher:async () => {calls++;return pending;},siteOrigin,now,signal:controller.signal});
  controller.abort();
  await assert.rejects(first,/Anmeldung unklar/);
  await assert.rejects(startMastodonProfile({siteOrigin,now,timeoutMs:10,fetcher:async () => {
    calls++;
    return {status:200,headers:new Headers({'Content-Type':'application/json'}),json:() => pending};
  }}),/Anmeldung unklar/);
  assert.equal(calls,2);
});
