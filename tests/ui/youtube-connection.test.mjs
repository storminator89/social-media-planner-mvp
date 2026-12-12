import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeYouTubeReadiness,createYouTubeConnectionClient,createYouTubeConnectionController,renderYouTubeConnection} from '../../public/youtube-connection.js';
import {readiness,snapshot,NOW,ORIGIN,flush,deferred,response} from './youtube-fixtures.mjs';
const harness=(options={})=>{let calls=0;const controller=createYouTubeConnectionController({now:()=>NOW,siteOrigin:ORIGIN,client:{load:async()=>readiness(options.stage||'linked',options.upload??true),start:async()=>{calls++;throw Error('SECRET')},disconnect:async()=>{},...options.client},onChange:()=>{},...options});return{controller,calls:()=>calls};};
test('YouTube readiness preserves strict scopes and the exact small private-upload policy',()=>{for(const stage of ['not_configured','ready','linked','expired','disconnected','error'])assert.deepEqual(normalizeYouTubeReadiness(readiness(stage)),readiness(stage));});
test('YouTube rejects expanded data, secrets, altered upload limits and incoherent capabilities',()=>{for(const mutate of [v=>v.accessToken='SECRET',v=>v.uploadPolicy.maxBytes++,v=>v.uploadPolicy.maxFiles=200,v=>v.uploadPolicy.privacy='public',v=>v.uploadPolicy.background=true,v=>v.uploadPolicy.refresh=true,v=>v.uploadPolicy.notifySubscribers=true,v=>v.uploadPolicy.mimeTypes=['video/mp4','image/png'],v=>v.capabilities.publishing=true,v=>v.connection.channelId='UC'+'B'.repeat(22),v=>v.expectedChannelId=null,v=>v.requiredScopes.push('email'),v=>v.blockerCodes.push('RAW_SECRET'),v=>v.connection.token='secret']){const v=readiness();mutate(v);assert.throws(()=>normalizeYouTubeReadiness(v));}const v=readiness('ready');v.capabilities.privateUpload=true;assert.throws(()=>normalizeYouTubeReadiness(v));});
test('linked alone never enables media ingestion or private upload',()=>{const html=renderYouTubeConnection(snapshot('linked',false));assert.match(html,/Uploads sind noch nicht freigegeben/);assert.match(html,/data-youtube-history>/);assert.doesNotMatch(html,/data-youtube-upload|type="password"|access_token|refresh_token/);});
test('a storage blocker is explicit, never grants write access and keeps account management and receipts available',()=>{
 const state=snapshot('linked',false);
 state.readiness.mediaUnavailable=true;
 assert.deepEqual(normalizeYouTubeReadiness(state.readiness),state.readiness);
 const html=renderYouTubeConnection(state);
 assert.match(html,/Kanal verbunden · Medienspeicher fehlt/);
 assert.match(html,/data-youtube-disconnect/);
 assert.match(html,/data-account-plan="youtube"/);
 assert.match(html,/data-youtube-history/);
 assert.doesNotMatch(html,/data-youtube-upload/);
 const login=snapshot('ready',false);
 login.readiness.mediaUnavailable=true;
 assert.match(renderYouTubeConnection(login),/data-youtube-start/);
 for(const data of [readiness('linked',true),readiness('not_configured'),readiness('error')]){
   assert.throws(()=>normalizeYouTubeReadiness({...data,mediaUnavailable:true}));
 }
 for(const flag of [false,null,1,'true'])assert.throws(()=>normalizeYouTubeReadiness({...state.readiness,mediaUnavailable:flag}));
});

test('linked YouTube planning and separately authorized video uploads share one card',()=>{
 for(const permitted of [true,false]){
   const state=snapshot('linked',permitted);
   const html=renderYouTubeConnection(state);
   assert.equal((html.match(/data-account-plan="youtube"/g)||[]).length,1);
   assert.equal((html.match(/data-youtube-history/g)||[]).length,1);
   assert.equal(html.includes('data-youtube-upload'),permitted);
   for(const operation of ['starting','disconnecting','confirmDisconnect','navigating']){
     const busy=renderYouTubeConnection({...state,operation});
     assert.doesNotMatch(busy,/data-account-plan|data-youtube-history>/);
   }
 }
 for(const stage of ['ready','expired','disconnected','not_configured','error']){
   assert.doesNotMatch(renderYouTubeConnection(snapshot(stage)),/data-account-plan/);
 }
});
test('YouTube UI discloses expiry limits before authorization and offers no premature upload',()=>{const html=renderYouTubeConnection(snapshot('ready'));assert.match(html,/läuft ab und wird nicht automatisch erneuert/);assert.match(html,/Nach Ablauf bei Google erneut verbinden/);assert.match(html,/keinen Upload/);assert.match(html,/data-youtube-start >/);assert.doesNotMatch(html,/data-youtube-upload/);});
test('YouTube setup separates immediate visibility approval from scheduling in YouTube Studio',()=>{
 const restricted=snapshot(),enabled=snapshot();
 enabled.readiness.capabilities.publishing=true;
 enabled.readiness.blockerCodes=enabled.readiness.blockerCodes.filter(code=>code!=='PUBLISHING_DISABLED');
 const html=renderYouTubeConnection({...enabled,readiness:normalizeYouTubeReadiness(enabled.readiness)});
 assert.match(html,/Bestätige die Sichtbarkeit vor jedem Upload/);
 assert.match(html,/Öffentliche und nicht gelistete Uploads benötigen zusätzlich eine Serverfreigabe/);
 assert.match(html,/Veröffentlichungstermine legst du in YouTube Studio fest/);
 assert.doesNotMatch(html,/Die Serverfreigabe für öffentliche und nicht gelistete Uploads fehlt/);
 assert.match(renderYouTubeConnection(restricted),/Die Serverfreigabe für öffentliche und nicht gelistete Uploads fehlt/);
});
test('YouTube client uses exact own routes and channel-only start body',async()=>{const calls=[];const client=createYouTubeConnectionClient({fetcher:async(path,options)=>{calls.push({path,options});if(path.endsWith('readiness'))return response(readiness());return response({});}});await client.load();await assert.rejects(client.start());assert.equal(calls[0].path,'/api/providers/youtube/oauth/readiness');assert.equal(calls[1].path,'/api/providers/youtube/oauth/start');assert.deepEqual(JSON.parse(calls[1].options.body),{accountType:'channel'});for(const {options} of calls){assert.equal(options.credentials,'same-origin');assert.equal(options.redirect,'error');assert.equal(options.headers['X-Planner-Request'],'1');}});
test('show only reads; blocked stages and expiry never start OAuth',async()=>{for(const stage of ['not_configured','linked','expired','disconnected','error']){const h=harness({stage});h.controller.show();await flush();await h.controller.start();assert.equal(h.calls(),0);h.controller.destroy();}});
test('expired and stale YouTube connection evidence is removed instead of kept alive',async()=>{const v=readiness();v.connection.expiresAtMs=NOW;const h=harness({client:{load:async()=>v}});h.controller.show();await flush();assert.equal(h.controller.snapshot.phase,'error');h.controller.destroy();const d=deferred(),next=harness({client:{load:()=>d.promise}});next.controller.show();next.controller.hide();d.resolve(readiness());await flush();assert.equal(next.controller.snapshot.readiness,null);next.controller.destroy();});
test('YouTube disconnect requires explicit confirmation and performs one readback',async()=>{let calls=0;const h=harness({client:{load:async()=>readiness(calls?'disconnected':'linked'),disconnect:async()=>{calls++;}}});h.controller.show();await flush();await h.controller.confirmDisconnect();assert.equal(calls,0);h.controller.askDisconnect();h.controller.cancelDisconnect();await h.controller.confirmDisconnect();assert.equal(calls,0);h.controller.askDisconnect();await h.controller.confirmDisconnect();assert.equal(calls,1);assert.equal(h.controller.snapshot.readiness.stage,'disconnected');h.controller.destroy();});

test('YouTube relink is opt-in, user initiated and carries the current disconnected or expired revision',async()=>{
  for(const stage of ['disconnected','expired']){
    const value=readiness(stage);
    value.uploadPolicy.reconnect=true;
    const calls=[];
    const client=createYouTubeConnectionClient({siteOrigin:ORIGIN,fetcher:async(path,options)=>{
      if(path.endsWith('/readiness'))return response(value);
      calls.push([path,JSON.parse(options.body)]);
      return response({authorizationUrl:'https://other.invalid/',expiresAtMs:NOW+1000});
    }});
    const h=harness({client});
    h.controller.show();
    await flush();
    assert.equal(calls.length,0);
    const html=renderYouTubeConnection(h.controller.snapshot);
    assert.match(html,/data-youtube-start [^>]*>.*Erneut verbinden/);
    assert.doesNotMatch(html,/data-youtube-upload/);
    await h.controller.start();
    assert.deepEqual(calls,[['/api/providers/youtube/oauth/start',{accountType:'channel',connectionId:'conn_1',expectedRevision:1}]]);
    assert.equal(h.controller.snapshot.phase,'error');
    h.controller.destroy();
    for(const patch of [v=>v.capabilities.initiation=false,v=>v.targetConfirmed=false,v=>v.blockerCodes.push('RECONNECT_UNAVAILABLE')]){
      const bad=structuredClone(value);patch(bad);assert.throws(()=>normalizeYouTubeReadiness(bad));
    }
  }
});
