import test from 'node:test';
import assert from 'node:assert/strict';
import {createHostedAccounts,renderMetaAccount,renderBlueskyAccount} from '../../public/hosted-accounts.js';
import {instagramUpgradeBody,readMetaReadiness} from '../../public/meta-auth.js';

const siteOrigin='https://planner.example', base='/api/providers/meta/oauth/';
const ready={schemaVersion:1,provider:'meta',stage:'ready',canStart:true,canDisconnect:false,
  publishingEnabled:true,instagramPublishingEnabled:false,accountSelection:true,connection:null};
const deadline=1796000300000;
const page={pageId:'1234',pageName:'Team <Nord>',instagramUsername:null,instagramAccountId:null};
const linked={...ready,stage:'linked',canStart:false,canDisconnect:true,
  connection:{...page,id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,expiresAtMs:deadline}};
const upgrade={...linked,instagramUpgradeEnabled:true};
const blocked={...linked,instagramUpgradePending:true};
const upgradeBody={target:'instagram',connectionId:linked.connection.id,revision:linked.connection.revision};
const params=new URLSearchParams({client_id:'12',config_id:'34',response_type:'code',
  redirect_uri:siteOrigin+base+'callback',state:'a'.repeat(43)});
const authorizationUrl='https://www.facebook.com/v27.0/dialog/oauth?'+params;
function harness({readiness=ready,targets={targets:[],expiresAtMs:null},bluesky={ready:false},start,windowTarget}={}){
  const posts=[],visits=[];
  let snapshot,now=deadline-300000;
  const controller=createHostedAccounts({siteOrigin,windowTarget,now:()=>now,onChange:value=>{snapshot=value;},
    navigate:url=>visits.push(url),fetcher:async(path,options)=>{
      if(path===base+'start'){
        posts.push(options);
        return start?start():Response.json({authorizationUrl,expiresAtMs:deadline});
      }
      if(path===base+'readiness')return Response.json(readiness);
      if(path===base+'targets')return Response.json(targets);
      if(path==='/api/providers/bluesky/publishing/readiness')return Response.json(bluesky);
      throw Error('Unexpected request');
    }});
  return {controller,posts,visits,latest:()=>snapshot,advance(){now=deadline;},expire(){now=deadline;controller.checkExpiry();}};
}

test('one click opens Facebook without an intermediate form or duplicate requests',async()=>{
  const flow=harness({readiness:{...ready,directInstagram:true}});
  await flow.controller.refresh();
  const card=renderMetaAccount(flow.latest().meta);
  assert.match(card,/Mit Facebook verbinden/);
  assert.doesNotMatch(card,/Instagram|<form/);
  await Promise.all([flow.controller.start(),flow.controller.start(),flow.controller.refresh()]);
  assert.deepEqual(flow.visits,[authorizationUrl]);
  assert.equal(flow.posts.length,1);
  const [request]=flow.posts;
  assert.equal(request.method,'POST');
  assert.equal(request.credentials,'same-origin');
  assert.equal(request.headers['X-Planner-Request'],'1');
  assert.equal(request.body,'{}');
  assert.equal(request.redirect,'error');
  flow.controller.hide();
});

test('pending page picker wins over a second login until expiry',async()=>{
  const flow=harness({targets:{targets:[page,{...page,pageId:'9876'}],expiresAtMs:deadline}});
  await flow.controller.refresh();
  assert.match(renderMetaAccount(flow.latest().meta),/Seite wählen/);
  await flow.controller.start();
  assert.equal(flow.posts.length,0);
  flow.expire();
  assert.match(renderMetaAccount(flow.latest().meta),/Mit Facebook verbinden/);
  flow.controller.hide();
});

test('only an eligible Page can carry an explicit upgrade offer or a pending Facebook delivery',()=>{
  const normalized=readMetaReadiness({...upgrade,token:'secret',connection:{...linked.connection,accessToken:'secret'}});
  assert.equal(normalized.instagramUpgradeEnabled,true);
  assert.doesNotMatch(JSON.stringify(normalized),/secret/);
  assert.deepEqual(instagramUpgradeBody(normalized),upgradeBody);
  for(const status of [linked,ready,blocked]){
    const parsed=readMetaReadiness(status);
    assert.ok(!Object.hasOwn(parsed,'instagramUpgradeEnabled'));
    assert.equal(parsed.instagramUpgradePending,status.instagramUpgradePending);
    assert.throws(()=>instagramUpgradeBody(parsed));
  }
  for(const key of ['instagramUpgradeEnabled','instagramUpgradePending']){
    const flags={[key]:true};
    for (const patch of [
      {[key]:false},{[key]:undefined},{[key]:1},{instagramUpgradeEnabled:true,instagramUpgradePending:true},
      {stage:'expired',canStart:true},{stage:'ready',canStart:true,canDisconnect:false,connection:null},
      {canStart:true},{canDisconnect:false},{directInstagram:true},{instagramDiscoveryEnabled:true},
      {accountSelection:false},{publishingEnabled:false},{instagramPublishingEnabled:true},
      ...[{instagramAccountId:'55',instagramUsername:'studio'},{instagramUsername:'studio'},
        {id:'bad'},{revision:0},{expiresAtMs:0}].map(change=>({connection:{...linked.connection,...change}}))
    ]){
      const payload={...linked,...flags,...patch};
      assert.throws(()=>readMetaReadiness(payload));
      assert.throws(()=>instagramUpgradeBody(payload));
    }
  }
});

test('the Facebook card can add Instagram exactly once for this Page without replacing planning or publishing',async()=>{
  const pending=Promise.withResolvers(),storage=new Map([['takt.meta.login-post','old draft']]);
  const windowTarget={sessionStorage:{removeItem:key=>storage.delete(key),setItem:(key,value)=>storage.set(key,value)}};
  const flow=harness({readiness:upgrade,windowTarget,start:()=>pending.promise});
  await flow.controller.refresh();
  const card=renderMetaAccount(flow.latest().meta);
  assert.match(card,/data-account-row="instagram"/);
  assert.match(card,/href="\/meta\.html".*Versand öffnen/);
  assert.match(card,/data-account-plan="facebook"/);
  assert.match(card,/type="button"[^>]*data-meta-instagram-upgrade aria-label="Instagram hinzufügen · Facebook-Seite Team &lt;Nord&gt;".*takt-icons\.svg#instagram.*Instagram hinzufügen<\/button>/);
  assert.equal(card.match(/data-meta-instagram-upgrade/g).length,1);
  assert.doesNotMatch(card,/data-account-plan="instagram"|data-meta-start|data-meta-instagram-start|<Nord>|df51333b/);
  await flow.controller.start();
  await flow.controller.start('instagram');
  assert.equal(flow.posts.length,0);
  const click=flow.controller.start('instagram-upgrade');
  assert.match(renderMetaAccount(flow.latest().meta),/data-meta-instagram-upgrade[^>]+ disabled>/);
  await Promise.all([flow.controller.start('instagram-upgrade'),flow.controller.refresh()]);
  assert.equal(flow.posts.length,1);
  assert.deepEqual(JSON.parse(flow.posts[0].body),upgradeBody);
  pending.resolve(Response.json({authorizationUrl,expiresAtMs:deadline}));
  await click;
  assert.deepEqual(flow.visits,[authorizationUrl]);
  const saved=JSON.parse(storage.get('takt.meta.login-post'));
  assert.deepEqual(Object.keys(saved).sort(),['expiresAtMs','target']);
  assert.equal(saved.target,'instagram');
  flow.controller.hide();
});

test('no Page upgrade while pending, absent, already paired or during ordinary Instagram discovery',async()=>{
  const discovery={...ready,instagramDiscoveryEnabled:true};
  for (const readiness of [linked,blocked,discovery,{...linked,directInstagram:true},
    {...linked,connection:{...linked.connection,instagramAccountId:'55',instagramUsername:'team'}}]){
    const flow=harness({readiness});
    await flow.controller.refresh();
    const card=renderMetaAccount(flow.latest().meta);
    assert.doesNotMatch(card,/data-meta-instagram-upgrade/);
    assert.equal(card.includes('Instagram nach dem Facebook-Versand hinzufügen'),readiness===blocked);
    await flow.controller.start('instagram-upgrade');
    assert.equal(flow.posts.length,0);
    if(readiness===discovery){
      await flow.controller.start('instagram');
      assert.deepEqual(JSON.parse(flow.posts[0].body),{target:'instagram'});
    }
    if(readiness===blocked){
      assert.match(card,/data-account-plan="facebook"/);
      flow.expire();
      assert.ok(!Object.hasOwn(flow.latest().meta.readiness,'instagramUpgradePending'));
    }
    flow.controller.hide();
  }
});

test('stale Facebook grants, leaving connections and invalid redirects prevent an upgrade navigation',async()=>{
  for (const action of ['before','during','leave','invalid']){
    const pending=Promise.withResolvers();
    const flow=harness({readiness:upgrade,start:()=>pending.promise});
    await flow.controller.refresh();
    if(action==='before')flow.advance();
    const click=flow.controller.start('instagram-upgrade');
    if(action==='during')flow.advance();
    if(action==='leave')flow.controller.hide();
    pending.resolve(Response.json({authorizationUrl:action==='invalid'?authorizationUrl+'&state=bad':authorizationUrl,expiresAtMs:deadline+60000}));
    await click;
    assert.equal(flow.posts.length,action==='before'?0:1);
    assert.deepEqual(flow.visits,[]);
    if(['before','during'].includes(action)){
      assert.match(renderMetaAccount(flow.latest().meta),/Erneut verbinden/);
      assert.ok(!Object.hasOwn(flow.latest().meta.readiness,'instagramUpgradeEnabled'));
    }
    if(action==='invalid')assert.match(renderMetaAccount(flow.latest().meta),/Instagram-Anmeldung fehlgeschlagen/);
    flow.controller.hide();
  }
});

test('an upgrade conflict keeps Facebook available and requires a fresh check for a new offer',async()=>{
  for(const [code,copy] of [['META_PUBLICATION_PENDING','Instagram nach dem Facebook-Versand hinzufügen'],
      ['META_CONNECTION_CHANGED','Facebook-Verbindung hat sich geändert'],['META_INSTAGRAM_UNAVAILABLE','Instagram ist für diese Seite'],
      ['secret','Instagram-Anmeldung fehlgeschlagen']]){
    const flow=harness({readiness:upgrade,start:()=>Response.json({error:{code,message:'secret'}},{status:409})});
    await flow.controller.refresh();
    await flow.controller.start('instagram-upgrade');
    const card=renderMetaAccount(flow.latest().meta);
    assert.ok(card.includes(copy));
    assert.match(card,/data-account-plan="facebook"/);
    assert.match(card,/href="\/meta\.html"/);
    assert.doesNotMatch(JSON.stringify(flow.latest()),/secret/);
    assert.equal(card.includes('data-meta-instagram-upgrade'),code==='secret');
    await flow.controller.start('instagram-upgrade');
    assert.equal(flow.posts.length,code==='secret'?2:1);
    assert.deepEqual(flow.visits,[]);
    await flow.controller.refresh();
    assert.match(renderMetaAccount(flow.latest().meta),/data-meta-instagram-upgrade/);
    flow.controller.hide();
  }
});

test('one planning button per linked Meta target, including an Instagram profile connected through Facebook',()=>{
  const account={...page,id:'conn1',revision:1,expiresAtMs:deadline};
  const linked={...ready,stage:'linked',canStart:false,canDisconnect:true,connection:account};
  const paired={...linked,instagramPublishingEnabled:true,
    connection:{...account,instagramAccountId:'8822',instagramUsername:'stadtgarten'}};
  const render=(readiness,phase='ready')=>renderMetaAccount({phase,readiness});
  const plans=card=>[...card.matchAll(/data-account-plan="([a-z]+)"/g)].map(([,target])=>target);
  assert.deepEqual(plans(render(linked)),['facebook']);
  assert.deepEqual(plans(render({...paired,directInstagram:true})),['facebook']);
  const card=render(paired);
  assert.deepEqual(plans(card),['facebook','instagram']);
  assert.match(card,/href="\/meta\.html".*Versand öffnen/);
  for(const [provider,name] of [['facebook','Facebook'],['instagram','Instagram']]){
    const button=card.match(new RegExp('<button[^>]*data-account-plan="'+provider+'"[^>]*>.*?</button>'))?.[0];
    assert.match(button,/type="button"/);
    assert.ok(button.includes('Beitrag erstellen · '+name));
    assert.ok(button.includes('takt-icons.svg#'+provider));
  }
  const disabled=render({...paired,publishingEnabled:false,instagramPublishingEnabled:false});
  assert.deepEqual(plans(disabled),['facebook','instagram']);
  assert.match(disabled,/Versand deaktiviert.*[\s\S]*Verwalten/);
  assert.doesNotMatch(disabled,/Versand öffnen/);
  for (const phase of ['loading','starting','choose','error']) assert.deepEqual(plans(render(paired,phase)),[]);
  for (const data of [ready,{...linked,stage:'expired',canStart:true}]) assert.deepEqual(plans(render(data)),[]);
});

test('the configured Bluesky fallback offers planning only after a confirmed handle',()=>{
  const card=renderBlueskyAccount({phase:'ready',handle:'stadtgarten.bsky.social'});
  assert.match(card,/data-account-plan="bluesky"/);
  assert.match(card,/href="\/bluesky-publish\.html"/);
  for (const status of [{phase:'loading',handle:'stadtgarten.bsky.social'},{phase:'ready',handle:null},{phase:'error'}]) {
    assert.doesNotMatch(renderBlueskyAccount(status),/data-account-plan/);
  }
});

test('invalid redirects and responses arriving after leaving connections never navigate',async()=>{
  for(const url of [authorizationUrl.replace('www.facebook.com','www.facebook.com.invalid'),
      authorizationUrl.replace('planner.example','other.example'),authorizationUrl+'&state=other']){
    const flow=harness({start:()=>Response.json({authorizationUrl:url,expiresAtMs:deadline})});
    await flow.controller.refresh();
    await flow.controller.start();
    assert.deepEqual(flow.visits,[]);
    assert.equal(flow.latest().meta.phase,'startFailed');
    flow.controller.hide();
  }
  const pending=Promise.withResolvers();
  const flow=harness({start:()=>pending.promise});
  await flow.controller.refresh();
  const action=flow.controller.start();
  flow.controller.hide();
  pending.resolve(Response.json({authorizationUrl,expiresAtMs:deadline}));
  await action;
  assert.ok(flow.posts[0].signal.aborted);
  assert.deepEqual(flow.visits,[]);
});

test('a malformed Bluesky handle cannot hide Meta or inject markup, expired grants can reconnect',async()=>{
  const flow=harness({bluesky:{ready:true,handle:'<script>'},readiness:{...ready,stage:'linked',
    canStart:false,canDisconnect:true,connection:{...page,id:'conn1',revision:1,expiresAtMs:deadline}}});
  await flow.controller.refresh();
  assert.equal(flow.latest().bluesky.phase,'error');
  assert.doesNotMatch(renderBlueskyAccount(flow.latest().bluesky),/<script\b/i);
  assert.match(renderMetaAccount(flow.latest().meta),/Team &lt;Nord&gt;/);
  await flow.controller.start();
  assert.equal(flow.posts.length,0);
  flow.expire();
  assert.match(renderMetaAccount(flow.latest().meta),/Erneut verbinden/);
  flow.controller.hide();
});
