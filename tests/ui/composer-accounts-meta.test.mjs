import test from 'node:test';
import assert from 'node:assert/strict';
import {readComposerMeta} from '../../public/composer-accounts-meta.js';

const fb='/api/providers/meta/oauth/readiness',ig='/api/providers/instagram/oauth/readiness';
const targets='/api/providers/meta/oauth/targets';
const now=1796000000000, expiresAtMs=now+60000;
const page={pageId:'1234',pageName:'Studio & Garten',instagramAccountId:'567',instagramUsername:'garten'};
const grant={id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:2,expiresAtMs};
const ready={schemaVersion:1,provider:'meta',stage:'ready',canStart:true,canDisconnect:false,
  publishingEnabled:true,instagramPublishingEnabled:false,connection:null};
const linked={...ready,stage:'linked',canStart:false,canDisconnect:true,instagramPublishingEnabled:true,
  connection:{...grant,...page,accessToken:'private'}};
const instagram={provider:'instagram',stage:'linked',publishingEnabled:true,
  connection:{...grant,label:'@studio.direct',subject:'12345678901234567',secret:'private'}};
const facebookReady={state:'ready',label:page.pageName,expiresAtMs};
const viaPage={state:'ready',label:'@garten',expiresAtMs};
const directReady={state:'ready',label:'@studio.direct',expiresAtMs};
const unknown={state:'unknown'},login={state:'login'},setup={state:'setup'},choose={state:'choose'},renew={state:'renew'};
const offline=()=>new Response('private failure',{status:503});

function harness(meta=linked,direct=instagram) {
  const calls=[],controller=new AbortController();
  const replies={[fb]:meta,[ig]:direct,[targets]:{targets:[],expiresAtMs:null}};
  const read=(time=now)=>readComposerMeta({now:()=>time,signal:controller.signal,fetcher:async(path,options)=>{
    calls.push({path,...options});
    return typeof replies[path]==='function'?replies[path]():Response.json(replies[path]);
  }});
  return {calls,controller,replies,read};
}

test('only public Page and profile labels survive a paired login and a change of login mode',async()=>{
  const h=harness();
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:viaPage});
  h.replies[fb]={...linked,directInstagram:true};
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:directReady});
  h.replies[ig]=offline;
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:unknown});
  h.replies[fb]={...linked,instagramPublishingEnabled:false,connection:{...grant,...page,instagramAccountId:null,instagramUsername:null}};
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:setup});
  assert.deepEqual(h.calls.map(c=>c.path),[fb,fb,ig,fb,ig,fb]);
});

test('a Page picker alone does not grant Instagram discovery, media storage gates only Instagram',async()=>{
  const h=harness({...ready,accountSelection:true});
  assert.deepEqual(await h.read(),{facebook:login,instagram:setup});
  const storage={state:'storage'};
  h.replies[fb]={...linked,instagramPublishingEnabled:false,instagramMediaUnavailable:true};
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:storage});
  h.replies[fb]={...linked,directInstagram:true};
  h.replies[ig]={...instagram,publishingEnabled:false,mediaUnavailable:true};
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:storage});
  h.replies[ig]={...instagram,mediaUnavailable:true};
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:unknown});
  h.replies[fb]={...linked,instagramMediaUnavailable:true};
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:unknown});
  h.replies[fb]=linked;
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:viaPage});
});

test('profile-only access is distinct from publishing and all expired labels are removed',async()=>{
  const h=harness({...linked,publishingEnabled:false,instagramPublishingEnabled:false});
  assert.deepEqual(await h.read(),{facebook:{...facebookReady,state:'profile'},instagram:{...viaPage,state:'profile'}});
  h.replies[fb]={...linked,instagramPublishingEnabled:false};
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:{...viaPage,state:'profile'}});
  h.replies[fb]={...linked,directInstagram:true};
  h.replies[ig]={...instagram,publishingEnabled:false};
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:{...directReady,state:'profile'}});
  assert.deepEqual(await h.read(expiresAtMs),{facebook:renew,instagram:renew});
  h.replies[fb]={...linked,stage:'expired',canStart:true};
  assert.deepEqual(await h.read(),{facebook:renew,instagram:renew});
});

test('a configured direct login works without Facebook, even when the Meta endpoint fails',async()=>{
  const disabled={...ready,stage:'not_configured',canStart:false,publishingEnabled:false};
  const h=harness(disabled);
  assert.deepEqual(await h.read(),{facebook:setup,instagram:setup});
  h.replies[fb]={...disabled,directInstagram:true};
  assert.deepEqual(await h.read(),{facebook:setup,instagram:directReady});
  h.replies[fb]=offline;
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:directReady});
  h.replies[ig]={...instagram,stage:'ready',connection:null,publishingEnabled:false};
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:login});
  h.replies[ig]={provider:'instagram',stage:'not_configured',connection:null,canPublish:false};
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:unknown});
});

test('a pending Page choice is shown only when valid and eligible, never exposing the list',async()=>{
  const h=harness({...ready,accountSelection:true,instagramDiscoveryEnabled:true});
  assert.deepEqual(await h.read(),{facebook:login,instagram:login});
  const other={pageId:'78',pageName:'Studio',instagramAccountId:null,instagramUsername:null};
  h.replies[targets]={targets:[page,other],expiresAtMs};
  assert.deepEqual(await h.read(),{facebook:choose,instagram:choose});
  assert.deepEqual(await h.read(expiresAtMs),{facebook:login,instagram:login});
  h.replies[targets]={targets:[other,{...other,pageId:'97'}],expiresAtMs};
  assert.deepEqual(await h.read(),{facebook:choose,instagram:setup});
  h.replies[targets]={targets:[page],expiresAtMs};
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:unknown});
  h.replies[fb]={...ready,accountSelection:true,directInstagram:true};
  h.replies[targets]=offline;
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:directReady});
  for (const call of h.calls) {
    assert.ok([fb,ig,targets].includes(call.path));
    assert.equal(call.method,'GET');
    assert.equal(call.body,undefined);
    assert.equal(call.credentials,'same-origin');
    assert.equal(call.cache,'no-store');
    assert.equal(call.redirect,'error');
    assert.equal(call.headers['X-Planner-Request'],'1');
  }
});

test('untrusted names, malformed evidence, outages and cancelled reads yield no stale connection details',async()=>{
  for(const name of [page.pageId,grant.id,'<img src=x>','https://example.test/?access_token=secret',
    'Studio\u202eabc','Studio\u0000','x'.repeat(181),'Studio\ud800']){
    const h=harness({...linked,connection:{...linked.connection,pageName:name}});
    assert.deepEqual((await h.read()).facebook,unknown);
  }
  const h=harness({...linked,directInstagram:true},{...instagram,connection:{...instagram.connection,label:'@<script>'}});
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:unknown});
  h.replies[fb]={...linked,canStart:true};
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:unknown});
  h.replies[fb]=()=>{throw Error('private');};
  h.replies[ig]=offline;
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:unknown});
  h.replies[fb]=()=>{h.controller.abort();return Response.json(linked);};
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:unknown});
  const count=h.calls.length;
  assert.deepEqual(await h.read(),{facebook:unknown,instagram:unknown});
  assert.equal(h.calls.length,count);
});

test('the editor keeps Facebook usable and never labels an available Instagram login as connected',async()=>{
  const existing={...linked,accountSelection:true,instagramPublishingEnabled:false,
    connection:{...grant,...page,instagramAccountId:null,instagramUsername:null}};
  const h=harness({...existing,instagramUpgradeEnabled:true});
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:login});
  assert.deepEqual(await h.read(expiresAtMs),{facebook:renew,instagram:setup});
  h.replies[fb]={...existing,instagramUpgradePending:true};
  assert.deepEqual(await h.read(),{facebook:facebookReady,instagram:{state:'afterFacebook'}});
  assert.deepEqual(h.calls.map(call=>call.path),[fb,fb,fb]);
});
