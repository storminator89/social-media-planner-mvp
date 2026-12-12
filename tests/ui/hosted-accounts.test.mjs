import test from 'node:test';
import assert from 'node:assert/strict';
import {createHostedAccounts,renderMetaAccount,renderBlueskyAccount} from '../../public/hosted-accounts.js';

const siteOrigin='https://planner.example', base='/api/providers/meta/oauth/';
const ready={schemaVersion:1,provider:'meta',stage:'ready',canStart:true,canDisconnect:false,
  publishingEnabled:true,instagramPublishingEnabled:false,accountSelection:true,connection:null};
const deadline=1796000300000;
const page={pageId:'1234',pageName:'Team <Nord>',instagramUsername:null,instagramAccountId:null};
const params=new URLSearchParams({client_id:'12',config_id:'34',response_type:'code',
  redirect_uri:siteOrigin+base+'callback',state:'a'.repeat(43)});
const authorizationUrl='https://www.facebook.com/v27.0/dialog/oauth?'+params;
function harness({readiness=ready,targets={targets:[],expiresAtMs:null},bluesky={ready:false},start}={}){
  const posts=[],visits=[];
  let snapshot,now=deadline-300000;
  const controller=createHostedAccounts({siteOrigin,now:()=>now,onChange:value=>{snapshot=value;},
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
  return {controller,posts,visits,latest:()=>snapshot,expire(){now=deadline;controller.checkExpiry();}};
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
  assert.doesNotMatch(renderBlueskyAccount(flow.latest().bluesky),/<script>/);
  assert.match(renderMetaAccount(flow.latest().meta),/Team &lt;Nord&gt;/);
  await flow.controller.start();
  assert.equal(flow.posts.length,0);
  flow.expire();
  assert.match(renderMetaAccount(flow.latest().meta),/Erneut verbinden/);
  flow.controller.hide();
});
