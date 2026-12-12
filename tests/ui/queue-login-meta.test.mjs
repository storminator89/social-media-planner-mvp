import test from 'node:test';
import assert from 'node:assert/strict';
import {readQueueMetaLogins,startQueueMetaLogin} from '../../public/queue-login-meta.js';
import {readMetaReadiness} from '../../public/meta-auth.js';

const siteOrigin = 'https://planner.example', now = 1796000000000;
const fb = '/api/providers/meta/oauth/', ig = '/api/providers/instagram/oauth/';
const both = ['facebook','instagram'];
const ready = {schemaVersion:1,provider:'meta',stage:'ready',canStart:true,canDisconnect:false,
  publishingEnabled:true,instagramPublishingEnabled:false,connection:null};
const discover = {...ready,accountSelection:true,instagramDiscoveryEnabled:true};
const direct = {provider:'instagram',stage:'ready',publishingEnabled:true,connection:null};
const page = {pageId:'1234',pageName:'Stadtgarten',instagramAccountId:'567',instagramUsername:'stadtgarten'};
const grant = {id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:2,expiresAtMs:now+60000};
const linked = {...ready,canStart:false,canDisconnect:true,stage:'linked',
  instagramPublishingEnabled:true,connection:{...grant,...page}};
const igLinked = {...direct,stage:'linked',connection:{...grant,label:'@stadtgarten',subject:'1234'}};
const auth = path => ({
  expiresAtMs:now+300000,
  authorizationUrl:(path === fb ? 'https://www.facebook.com/v27.0/dialog/oauth?' : 'https://www.instagram.com/oauth/authorize?') +
    new URLSearchParams({client_id:'12',redirect_uri:siteOrigin+path+'callback',state:'a'.repeat(43),response_type:'code',
      ...path===fb ? {config_id:'34'} : {scope:'instagram_business_basic,instagram_business_content_publish',enable_fb_login:'false'}})
});

function harness(meta=discover,instagram=direct) {
  const responses = {
    [fb+'readiness']:meta,[ig+'readiness']:instagram,[fb+'targets']:{targets:[],expiresAtMs:null},
    [fb+'start']:auth(fb),[ig+'start']:auth(ig)
  };
  const calls = [], controller = new AbortController();
  const options = {siteOrigin,signal:controller.signal,now:()=>now,fetcher:async(path,init)=>{
    calls.push({path,...init});
    const data = responses[path];
    if (typeof data === 'function') return data();
    return data instanceof Response ? data : Response.json(data);
  }};
  return {options,calls,responses,controller,paths:()=>calls.map(c=>c.path),
    read:(providers=both)=>readQueueMetaLogins(options,providers),
    start:(provider,route='start')=>startQueueMetaLogin(provider,options,route)};
}

test('one shared Page discovery read, followed by a fresh check and a single explicit Facebook login',async()=>{
  const h = harness();
  assert.deepEqual(await h.read(),{facebook:'start',instagram:'start'});
  assert.deepEqual(h.paths(),[fb+'readiness',fb+'targets']);
  assert.equal(await h.start('instagram'),auth(fb).authorizationUrl);
  assert.deepEqual(h.paths(),[fb+'readiness',fb+'targets',fb+'readiness',fb+'targets',fb+'start']);
  for (const [index,call] of h.calls.entries()) {
    assert.equal(call.method,index===4?'POST':'GET');
    assert.equal(call.body,index===4?'{"target":"instagram"}':undefined);
    assert.equal(call.credentials,'same-origin');
    assert.equal(call.redirect,'error');
    assert.equal(call.cache,'no-store');
    assert.equal(call.headers['X-Planner-Request'],'1');
  }
});

test('discovery never implies a confirmed grant and requires explicitly enabled Instagram media',async()=>{
  assert.deepEqual(await harness({...ready,accountSelection:true}).read(),{facebook:'start'});
  assert.deepEqual(await harness({...ready,instagramPublishingEnabled:true}).read(),{facebook:'start',instagram:'start'});
  assert.deepEqual(await harness({...ready,publishingEnabled:false}).read(),{});
  for (const patch of [{accountSelection:false},{directInstagram:true},{instagramDiscoveryEnabled:1},
    {publishingEnabled:false},linked]) {
    assert.throws(()=>readMetaReadiness({...discover,...patch}));
  }
  const h = harness(linked);
  assert.deepEqual(await h.read(),{facebook:'linked',instagram:'linked'});
  h.responses[fb+'readiness'] = {...linked,instagramPublishingEnabled:false,
    connection:{...linked.connection,instagramAccountId:null,instagramUsername:null}};
  assert.deepEqual(await h.read(),{facebook:'linked'});
  await assert.rejects(h.start('instagram'));
  assert.ok(h.calls.every(c=>c.method==='GET'));
});

test('a pending Page choice or unreliable target status blocks a second Facebook start',async()=>{
  for (const targets of [{targets:[page,{...page,pageId:'2'}],expiresAtMs:now+60000},
    {targets:[page],expiresAtMs:now+60000},new Response('',{status:503})]) {
    const h = harness();
    assert.deepEqual(await h.read(),{facebook:'start',instagram:'start'});
    h.responses[fb+'targets'] = targets;
    await assert.rejects(h.start('facebook'));
    assert.deepEqual(await h.read(),{});
    assert.ok(h.calls.every(c=>c.method==='GET'));
  }
});

test('direct Instagram does not need a Facebook Page, avoids the picker and requests only its own login',async()=>{
  const h = harness({...ready,accountSelection:true,directInstagram:true});
  assert.deepEqual(await h.read(['facebook']),{facebook:'start'});
  assert.deepEqual(h.paths(),[fb+'readiness',fb+'targets']);
  h.calls.length = 0;
  assert.deepEqual(await h.read(['instagram']),{instagram:'instagram'});
  assert.equal(await h.start('instagram','instagram'),auth(ig).authorizationUrl);
  assert.deepEqual(h.paths(),[fb+'readiness',ig+'readiness',fb+'readiness',ig+'readiness',ig+'start']);
  h.responses[fb+'readiness'] = {...ready,stage:'not_configured',canStart:false,publishingEnabled:false,directInstagram:true};
  h.responses[ig+'readiness'] = igLinked;
  assert.deepEqual(await h.read(),{instagram:'linked'});
  await assert.rejects(h.start('instagram','instagram'));
  h.responses[ig+'readiness'] = {...igLinked,publishingEnabled:false};
  assert.deepEqual(await h.read(),{});
});

test('expiry and connection changes require a fresh matching server confirmation',async()=>{
  const h = harness({...linked,directInstagram:true},igLinked);
  assert.deepEqual(await h.read(),{facebook:'linked',instagram:'linked'});
  h.options.now = ()=>grant.expiresAtMs;
  assert.deepEqual(await h.read(),{});
  h.responses[fb+'readiness'] = {...linked,directInstagram:true,canStart:true,stage:'expired'};
  h.responses[ig+'readiness'] = {...igLinked,stage:'expired'};
  assert.deepEqual(await h.read(),{facebook:'start',instagram:'instagram'});
  await assert.rejects(h.start('instagram','start'));
  h.responses[fb+'readiness'] = discover;
  await assert.rejects(h.start('instagram','instagram'));
  h.responses[fb+'readiness'] = linked;
  await assert.rejects(h.start('facebook'));
  assert.ok(h.calls.every(c=>c.method==='GET'));
});

test('failures are isolated between Facebook and direct Instagram',async()=>{
  const failure = ()=>new Response('',{status:503});
  assert.deepEqual(await harness(failure,igLinked).read(),{instagram:'linked'});
  const h = harness({...ready,directInstagram:true,accountSelection:true});
  h.responses[fb+'targets'] = failure;
  assert.deepEqual(await h.read(),{instagram:'instagram'});
  h.responses[fb+'targets'] = {targets:[],expiresAtMs:null};
  h.responses[ig+'readiness'] = failure;
  assert.deepEqual(await h.read(),{facebook:'start'});
});

test('untrusted sites, unrequested providers and impossible routes do not trigger requests',async()=>{
  const h = harness();
  assert.deepEqual(await h.read(['youtube','threads']),{});
  await assert.rejects(h.start('threads'));
  await assert.rejects(h.start('facebook','instagram'));
  await assert.rejects(h.start('instagram','linked'));
  for (const site of ['http://planner.example','https://example.local','https://planner.example/path']) {
    h.options.siteOrigin = site;
    await assert.rejects(h.start('facebook'));
  }
  assert.deepEqual(h.calls,[]);
});

test('only an exact unexpired authorization redirect for the chosen flow may be returned',async()=>{
  for (const [provider,path,route] of [['facebook',fb,'start'],['instagram',ig,'instagram']]) {
    const h = harness({...ready,directInstagram:true});
    const payload = auth(path), url = payload.authorizationUrl;
    for (const patch of [{expiresAtMs:now},{authorizationUrl:url.replace('www.','login.')},
      {authorizationUrl:url.replace('planner.example','other.example')},{authorizationUrl:url+'&state=other'},
      {authorizationUrl:auth(path===fb?ig:fb).authorizationUrl}]) {
      h.responses[path+'start'] = {...payload,...patch};
      await assert.rejects(h.start(provider,route));
    }
    h.responses[path+'start'] = ()=>{ h.controller.abort(); return Response.json(payload); };
    await assert.rejects(h.start(provider,route));
    assert.ok(h.calls.at(-1).signal.aborted);
  }
});

test('adding Instagram is bound to the existing Page connection and never substitutes an ordinary login',async()=>{
  const existing={...linked,accountSelection:true,instagramPublishingEnabled:false,instagramUpgradeEnabled:true,
    connection:{...linked.connection,instagramAccountId:null,instagramUsername:null}};
  const h=harness(existing);
  const body={target:'instagram',connectionId:grant.id,revision:grant.revision};
  const route={...body,expiresAtMs:grant.expiresAtMs};
  assert.deepEqual(await h.read(),{facebook:'linked',instagram:route});
  assert.deepEqual(await h.read(['facebook']),{facebook:'linked'});
  assert.equal(await h.start('instagram',route),auth(fb).authorizationUrl);
  const posts=h.calls.filter(call=>call.method==='POST');
  assert.equal(posts.length,1);
  assert.equal(posts[0].path,fb+'start');
  assert.deepEqual(JSON.parse(posts[0].body),body);
  let time=now;
  const late=harness(existing);
  late.options.now=()=>time;
  late.responses[fb+'start']=()=>{time=grant.expiresAtMs;return Response.json(auth(fb));};
  await assert.rejects(late.start('instagram',route));
  assert.equal(late.calls.filter(call=>call.method==='POST').length,1);
  h.calls.length=0;
  await assert.rejects(h.start('instagram','start'));
  await assert.rejects(h.start('facebook',route));
  await assert.rejects(h.start('instagram',{...route,revision:grant.revision+1}));
  await assert.rejects(h.start('instagram',{...route,connectionId:'different'}));
  for (const meta of [linked,discover,{...existing,instagramUpgradeEnabled:false},
    {...existing,connection:{...existing.connection,expiresAtMs:now}},
    {...existing,connection:{...existing.connection,revision:grant.revision+1}}]){
    h.responses[fb+'readiness']=meta;
    await assert.rejects(h.start('instagram',route));
  }
  assert.ok(h.calls.every(call=>call.method==='GET'));
});
