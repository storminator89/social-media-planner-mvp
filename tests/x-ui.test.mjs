import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeXReadiness,validateXAuthorization,createXConnectionClient,createXConnectionController,renderXConnection,consumeXReturn} from '../public/x-connection.js';
import {renderConnections} from '../public/connections.js';
const now=100000,origin='https://planner.example.com';
const status=(stage='not_configured')=>({schemaVersion:1,provider:'x',stage,connected:stage==='linked',canPublish:false,canStart:stage==='not_connected',canRefresh:['linked','expired'].includes(stage),canDisconnect:['linked','expired','outcome_unknown'].includes(stage),connection:['linked','expired','disconnected','outcome_unknown'].includes(stage)?{id:'connection_1',revision:1,expiresAtMs:stage==='disconnected'?null:now+50000}:null,blockerCodes:['PUBLISHING_DISABLED']});
const authorization=()=>({authorizationUrl:'https://x.com/i/oauth2/authorize?'+new URLSearchParams({response_type:'code',client_id:'client_id_123',redirect_uri:origin+'/api/providers/x/oauth/callback',scope:'tweet.read tweet.write users.read',state:'s'.repeat(43),code_challenge:'c'.repeat(43),code_challenge_method:'S256'}),expiresAtMs:now+10000});
const tick=()=>new Promise(r=>setImmediate(r));
test('X planning remains available alongside login and renewal, independent of API access',()=>{
  for(const [stage,offlineAccess,action] of [
    ['not_connected',false,'start'],['disconnected',true,'start'],['expired',false,'start'],['expired',true,'renew']
  ]) {
    const readiness=normalizeXReadiness({...status(stage),profileOnly:true,offlineAccess,
      canStart:action==='start',canRefresh:action==='renew'});
    const snapshot={phase:'ready',readiness};
    const html=renderXConnection(snapshot);
    const row=html.split('class="account-row-body"')[0];
    assert.ok(row.includes('class="button primary" data-x-action="'+action+'"'));
    assert.equal(html.split('data-x-action="'+action+'"').length-1,1);
    assert.equal(html.split('data-account-plan="x"').length-1,1);
    assert.match(row,/class="icon-button account-plan" data-account-plan="x" aria-label="Beitrag planen · X"/);
    assert.match(html,/ohne X-API-Kosten.*Zum Versand.*Text in X öffnen/);
    assert.doesNotMatch(html,/data-publish|x\.com\/intent/);
    for (const operation of ['confirmstart','confirmrenew','confirmdisconnect','starting','navigating','renewing','disconnecting']) {
      assert.doesNotMatch(renderXConnection({...snapshot,operation}),/data-account-plan/);
    }
  }
  for(const stage of ['not_configured','expired','disconnected']){
    const readiness=normalizeXReadiness({...status(stage),canRefresh:false});
    const html=renderXConnection({phase:'ready',readiness});
    assert.match(html,/class="button subtle account-plan" data-account-plan="x".*Beitrag planen/);
    assert.doesNotMatch(html,/data-x-action="renew"/);
    assert.equal(html.split('ohne X-API-Kosten').length-1,1);
  }
  for(const phase of ['idle','loading','error','ready']){
    const readiness=status(phase==='ready'?'outcome_unknown':'not_connected');
    assert.doesNotMatch(renderXConnection({phase,readiness}),/data-account-plan/);
  }
});
test('X strict readiness accepts only coherent public server states',()=>{for(const stage of ['not_configured','not_connected','linked','expired','disconnected','outcome_unknown'])assert.deepEqual(normalizeXReadiness(status(stage)),status(stage));for(const patch of [{canPublish:true},{stage:'ready'},{connected:true},{canStart:true},{secret:'no'},{canRefresh:true},{blockerCodes:['unknown']}])assert.throws(()=>normalizeXReadiness({...status(),...patch}));assert.throws(()=>normalizeXReadiness({...status('linked'),connection:null}));});
test('X validates exact provider URL, PKCE, own callback, scopes and expiry',()=>{assert.deepEqual(validateXAuthorization(authorization(),{now:()=>now,siteOrigin:origin}),authorization());for(const transform of [s=>s.replace('https://x.com/','https://evil.example/'),s=>s.replace('S256','plain'),s=>s+'&state=duplicate',s=>s.replace('users.read','other.scope'),s=>s.replace('planner.example.com','evil.example'),s=>s+'#fragment'])assert.throws(()=>validateXAuthorization({...authorization(),authorizationUrl:transform(authorization().authorizationUrl)},{now:()=>now,siteOrigin:origin}));assert.throws(()=>validateXAuthorization({...authorization(),expiresAtMs:now},{now:()=>now,siteOrigin:origin}));});
test('X client uses same-origin no-store transport and correct API contracts',async()=>{const requests=[];const client=createXConnectionClient({now:()=>now,siteOrigin:origin,fetcher:async(path,options)=>{requests.push({path,options});return new Response(JSON.stringify(path.endsWith('/readiness')?status():path.endsWith('/start')?authorization():{state:'ok'}),{headers:{'Content-Type':'application/json'}});}});await client.load();await client.start();await client.renew({connectionId:'connection_1',expectedRevision:1});await client.disconnect({connectionId:'connection_1',expectedRevision:1});assert.deepEqual(requests.map(r=>r.path),['/api/providers/x/oauth/readiness','/api/providers/x/oauth/start','/api/providers/x/refresh','/api/providers/x/disconnect']);assert.equal(requests[1].options.body,'{}');for(const r of requests){assert.equal(r.options.credentials,'same-origin');assert.equal(r.options.redirect,'error');assert.equal(r.options.cache,'no-store');}});
test('X never starts from closed status or before explicit confirmation',async()=>{let starts=0;let stage='not_configured';const c=createXConnectionController({now:()=>now,siteOrigin:origin,client:{load:async()=>status(stage),start:async()=>{starts++;return authorization();}},navigate:()=>{}});c.show();await tick();c.ask('start');await c.confirm('start');assert.equal(starts,0);stage='not_connected';await c.refresh();c.ask('start');assert.equal(starts,0);c.cancelAction();await c.confirm('start');assert.equal(starts,0);c.ask('start');await Promise.all([c.confirm('start'),c.confirm('start')]);assert.equal(starts,1);c.destroy();});
test('X stale start response cannot navigate after leaving',async()=>{let resolve,navigations=0;const c=createXConnectionController({now:()=>now,siteOrigin:origin,client:{load:async()=>status('not_connected'),start:()=>new Promise(r=>resolve=r)},navigate:()=>navigations++});c.show();await tick();c.ask('start');const p=c.confirm('start');c.hide();resolve(authorization());await p;assert.equal(navigations,0);c.destroy();});
test('X failed refresh is not retried and unknown server state remains unconnected',async()=>{let renewals=0,reads=0;const c=createXConnectionController({now:()=>now,client:{load:async()=>status(++reads===1?'linked':'outcome_unknown'),renew:async()=>{renewals++;throw Error();}}});c.show();await tick();assert.equal(renewals,0);c.ask('renew');await Promise.all([c.confirm('renew'),c.confirm('renew')]);assert.equal(renewals,1);assert.equal(reads,2);assert.equal(c.snapshot.readiness.connected,false);assert.match(c.snapshot.message,/unklar/);c.destroy();});
test('X disconnect needs confirmation, readback, preserves local-only explanation',async()=>{let count=0;const c=createXConnectionController({now:()=>now,client:{load:async()=>status(count?'disconnected':'linked'),disconnect:async()=>count++}});c.show();await tick();c.ask('disconnect');assert.match(renderXConnection(c.snapshot),/X-Freigabe wird nicht widerrufen/);c.cancelAction();await c.confirm('disconnect');assert.equal(count,0);c.ask('disconnect');await c.confirm('disconnect');assert.equal(count,1);assert.equal(c.snapshot.readiness.stage,'disconnected');c.destroy();});
test('X expiry invalidates linked evidence without automatic renewal',async()=>{let time=now;const c=createXConnectionController({now:()=>time,client:{load:async()=>status('linked')}});c.show();await tick();time=now+50000;assert.equal(c.checkExpiry(),true);assert.equal(c.snapshot.phase,'error');c.destroy();});
test('X callback query is only a message, stripped without claiming connection',async()=>{const w={location:{href:origin+'/?x=linked#connections'},history:{state:{a:1},replaceState(state,title,url){this.url=url;}}};assert.equal(consumeXReturn(w),'linked');assert.equal(w.history.url,'/#connections');const c=createXConnectionController({returnOutcome:'linked',client:{load:async()=>status()}});c.show();await tick();assert.equal(c.snapshot.readiness.connected,false);assert.match(c.snapshot.message,/Erst/);c.destroy();});
test('X UI uses dedicated readiness and hides actions on unknown or missing configuration',()=>{for(const snapshot of [{},{phase:'error'},{phase:'ready',readiness:status()}])assert.doesNotMatch(renderXConnection(snapshot),/data-x-action=/);const html=renderConnections({x:{phase:'ready',readiness:status('linked')}});assert.match(html,/Verbunden · Versand gesperrt/);assert.match(html,/data-x-action="renew"/);assert.doesNotMatch(html,/data-x-action="start"/);assert.match(renderXConnection({message:'<script>bad</script>'}),/&lt;script&gt;/);});
