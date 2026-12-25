import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter} from '../data/support.mjs';
import {createMastodonCipher} from '../../modules/mastodon/cipher.mjs';
import {MastodonStore} from '../../modules/mastodon/store.mjs';
import {handleHostedPublishing} from '../../modules/mastodon/publishing-hosted.mjs';
import {normalizeMastodonStatus} from '../../public/mastodon-status.js';
import {
  canStartMastodonPublishing as allowed, readMastodonPublishing as read,
  renderHostedMastodon as render, startMastodonPublishing as start
} from '../../public/mastodon-account.js';

const siteOrigin='https://planner.example',instance='https://kanoa.de',account='atelier_nord';
const base='/api/providers/mastodon/publishing/',scope='profile write:statuses';
const profile={provider:'mastodon',scope:'profile',instance,phase:'linked',canStart:false,canPublish:false,account,verifiedAtMs:10};
const mastodon={phase:'ready',state:normalizeMastodonStatus(profile)};
const available={phase:'not_connected',account,canStart:true,canPublish:false};
const publishing={phase:'available',account},options={siteOrigin,mastodon,publishing};
const linked={phase:'linked',account,canStart:false,canPublish:true,canRevoke:true,canRecover:true};
const button=/data-mastodon-publishing-start/;

test('only a linked profile with a validated local account can trigger the publishing read',async()=>{
  assert.deepEqual(normalizeMastodonStatus({...profile,token:'private'}),{phase:'linked',account,verifiedAtMs:10});
  const requests=[];
  const fetcher=async path=>{requests.push(path);return Response.json(available);};
  const broken=[undefined,null,'','@name','name@other.example','name\n','<private>','a'.repeat(101)];
  const states=broken.map(account=>normalizeMastodonStatus({...profile,account}));
  states.push(normalizeMastodonStatus({...profile,phase:'not_connected',canStart:true}));
  for (const state of states) assert.equal(state.account,undefined);
  for (const current of [undefined,{...mastodon,phase:'loading'},{...mastodon,phase:'error'},
                         ...states.map(state=>({phase:'ready',state}))]) {
    assert.equal(await read(current,{siteOrigin,fetcher}),undefined);
    assert.equal(allowed(current,publishing),false);
    assert.doesNotMatch(render({mastodon:current,publishing}),button);
    await assert.rejects(start({...options,mastodon:current,fetcher}));
  }
  await assert.rejects(start({...options,siteOrigin:'http://localhost',fetcher}));
  await assert.rejects(start({...options,signal:AbortSignal.abort(),fetcher}));
  assert.deepEqual(requests,[]);
});

test('explicit grant control discloses registration, storage and scope only for a matching profile',async()=>{
  for (const phase of ['not_connected','revoked','recovered']) {
    const status=await read(mastodon,{siteOrigin,fetcher:async()=>Response.json({...available,phase})});
    assert.deepEqual(status,publishing);
    assert.equal(allowed(mastodon,status),true);
  }
  const card=render(options);
  assert.match(card,/Profil verbunden · @atelier_nord/);
  assert.match(card,/data-mastodon-publishing-start aria-describedby="mastodon-publishing-consent"/);
  assert.match(card,/Schreibzugriff einrichten/);
  assert.match(card,/id="mastodon-publishing-consent">Takt registriert eine separate App bei kanoa.de/);
  assert.match(card,/verschlüsselt auf dem Server.*profile write:statuses.*Erstellen, Ändern und Löschen.*bis zum Widerruf/);
  assert.match(card,/data-account-plan="mastodon"/);
  assert.doesNotMatch(card,/data-mastodon-start/);
  assert.match(render({...options,busy:true}),/data-mastodon-publishing-start[^>]+disabled/);
  const error=render({...options,error:'private error'});
  assert.match(error,/role="alert"/);
  assert.match(error,/href="\/mastodon-publish.html".*Versand prüfen/);
  assert.doesNotMatch(error,/private error|data-mastodon-publishing-start|data-account-plan/);
  const status=await read(mastodon,{siteOrigin,fetcher:async()=>Response.json(linked)});
  assert.deepEqual(status,{phase:'linked',account});
  const connected=render({mastodon,publishing:status});
  assert.match(connected,/Schreibzugriff · @atelier_nord/);
  assert.match(connected,/Versand öffnen/);
  assert.doesNotMatch(connected,button);
});

test('stale, unavailable, contradictory or changed status never registers an app',async()=>{
  for (const payload of [null,{},linked,{...available,account:'other'},{...available,account:'<script>'},
      {...available,phase:'pending'},{...available,phase:'not_configured'},{...available,canPublish:true},
      {...available,profileRequired:true},{...available,canRecover:true},{...available,accountMismatch:true},
      {...available,expired:true},{...available,recoveryPending:true},{...available,expired:'false'}]) {
    const calls=[];
    const fetcher=async(path,{method})=>{calls.push([method,path]);return Response.json(payload);};
    const status=await read(mastodon,{siteOrigin,fetcher});
    assert.equal(allowed(mastodon,status),false);
    const card=render({mastodon,publishing:status});
    assert.doesNotMatch(card,/data-mastodon-publishing-start|@other|<script\b/i);
    assert.match(card,/href="\/mastodon-publish.html"/);
    await assert.rejects(start({...options,fetcher}));
    assert.deepEqual(calls,Array(2).fill(['GET',base+'readiness']));
  }
});

test('a deliberate click rechecks the profile, then registers one separate publishing app on the hosted handler',async t=>{
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const name of ['0012_mastodon_oauth','0013_mastodon_publishing']){
    DB.sql.exec(readFileSync(new URL('../../server/'+name+'.sql',import.meta.url),'utf8'));
  }
  const siteId='site',ownerId='owner',now=()=>1794052800000;
  const keyring=JSON.stringify({activeKeyId:'k',keys:{k:Buffer.alloc(32,7).toString('base64')}});
  const store=new MastodonStore(DB,await createMastodonCipher(keyring),{
    provider:'mastodon',siteId,ownerId,instance,callback:siteOrigin+'/api/providers/mastodon/oauth/callback',scope:'profile'
  });
  await store.write(null,{phase:'linked',subject:'123',acct:account});
  const env={DB,TAKT_MASTODON_ENABLED:'true',TAKT_MASTODON_PUBLISHING_ENABLED:'true',TAKT_MASTODON_OWNER_ID:ownerId,
    TAKT_MASTODON_CONFIGURATION:JSON.stringify({siteId,siteOrigin,instance}),TAKT_MASTODON_KEYRING_JSON:keyring};
  const requests=[],remote=[];
  const fetchImpl=async request=>{
    const url=new URL(request.url);
    assert.equal(url.origin,instance);
    remote.push(url.pathname);
    const response=Response.json(url.pathname==='/.well-known/oauth-authorization-server'
      ? {issuer:instance,authorization_endpoint:instance+'/oauth/authorize',token_endpoint:instance+'/oauth/token',
         app_registration_endpoint:instance+'/api/v1/apps',scopes_supported:scope.split(' '),code_challenge_methods_supported:['S256']}
      : {client_id:'app-id',client_secret:'private',client_secret_expires_at:0,scopes:scope.split(' '),
         redirect_uris:[siteOrigin+base+'oauth/callback']});
    Object.defineProperty(response,'url',{value:request.url});
    return response;
  };
  const fetcher=async(path,init)=>{
    requests.push([init.method,path,init.body&&JSON.parse(init.body)]);
    assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'same-origin');
    assert.equal(init.cache,'no-store');
    assert.equal(init.headers['X-Planner-Request'],'1');
    return handleHostedPublishing(new Request(siteOrigin+path,{...init,headers:{...init.headers,
      Origin:siteOrigin,'oai-authenticated-user-id':ownerId}}),env,{clock:now,fetchImpl});
  };
  assert.deepEqual(await read(mastodon,{siteOrigin,fetcher}),publishing);
  assert.deepEqual(remote,[]);
  const url=new URL(await start({...options,fetcher,now}));
  assert.equal(url.origin+url.pathname,instance+'/oauth/authorize');
  assert.equal(url.searchParams.get('scope'),scope);
  assert.equal(url.searchParams.get('redirect_uri'),siteOrigin+base+'oauth/callback');
  assert.equal(url.searchParams.has('force_login'),false);
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.doesNotMatch(url.href,/private/);
  // A stale control from another tab must see the pending grant and stop.
  await assert.rejects(start({...options,fetcher,now}));
  const status=['GET',base+'readiness',undefined];
  assert.deepEqual(requests,[status,status,['POST',base+'oauth/start',{consent:'kanoa-publishing-v1'}],status]);
  assert.deepEqual(remote,['/.well-known/oauth-authorization-server','/api/v1/apps']);
});

test('failed and timed out requests never trigger a retry or return an authorization URL',async()=>{
  for (const stall of ['read','start','invalid','lost']) {
    const calls=[];
    const fetcher=async(path,{method})=>{
      calls.push(method);
      if(method==='GET' && stall!=='read')return Response.json(available);
      if(stall==='invalid')return Response.json({authorizationUrl:'https://other.example/',expiresAtMs:Date.now()+10000});
      if(stall==='lost')throw Error('private');
      return {status:200,headers:new Headers({'Content-Type':'application/json'}),json:()=>new Promise(()=>{})};
    };
    await assert.rejects(start({...options,fetcher,timeoutMs:8}),/Anmeldung unklar/);
    assert.deepEqual(calls,stall==='read'?['GET']:['GET','POST']);
  }
  const controller=new AbortController(),calls=[];
  const fetcher=async(path,{method})=>{calls.push(method);controller.abort();return Response.json(available);};
  await assert.rejects(start({...options,fetcher,signal:controller.signal}));
  assert.deepEqual(calls,['GET']);
});
