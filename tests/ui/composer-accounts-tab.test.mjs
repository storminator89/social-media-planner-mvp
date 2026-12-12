import test from 'node:test';
import assert from 'node:assert/strict';
import {createComposerAccounts} from '../../public/composer-accounts.js';
import {CHANNELS} from '../../public/data-client/planner-targets.mjs';
import {mastodonComposerAccount} from '../../public/mastodon-planning.js';
import {NOW,ORIGIN,readiness as youtube} from './youtube-fixtures.mjs';

const ids=CHANNELS.map(channel=>channel.id);
const oauth=ids.filter(id=>!['mastodon','x'].includes(id));
const path=id=>'/api/providers/'+id+'/oauth/readiness';
const social='/api/providers/social/readiness',writing='/api/providers/mastodon/publishing/readiness';
const pending=provider=>({provider,stage:'ready',connection:null,publishingEnabled:true});
const profile={provider:'mastodon',instance:'https://kanoa.de',scope:'profile',phase:'not_connected',
  canPublish:false,canStart:true,recoveryVersion:null};
const grant={phase:'not_connected',canPublish:false,canStart:false,profileRequired:true};

function harness(t){
  const responses={
    [path('meta')]:{...pending('meta'),schemaVersion:1,canStart:true,canDisconnect:false,accountSelection:true,
      instagramPublishingEnabled:false,instagramDiscoveryEnabled:true},
    '/api/providers/meta/oauth/targets':{targets:[],expiresAtMs:null},
    [path('instagram')]:pending('instagram'),
    [path('linkedin')]:{schemaVersion:1,provider:'linkedin',stage:'ready',connection:null,canDisconnect:false,
      authorizationUrl:null,targetConfirmed:true,requiredScopes:['openid','profile','w_member_social'],blockerCodes:[],
      capabilities:{initiation:true,callback:true,tokenExchange:true,accountVerification:true,publishing:false}},
    [path('youtube')]:{...youtube('ready'),blockerCodes:['TOKEN_REFRESH_UNAVAILABLE','PUBLISHING_DISABLED']},
    [path('bluesky')]:pending('bluesky'),
    [social]:{providers:['threads','reddit','pinterest','tiktok'].map(pending)},
    [path('mastodon')]:profile,[writing]:grant
  };
  const inputs=ids.map(value=>({value,checked:false,disabled:false}));
  const select=values=>inputs.forEach(input=>input.checked=values.includes(input.value));
  const calls=[],blocked=new Set();
  let time=NOW;
  const ui=createComposerAccounts({
    root:{querySelectorAll:selector=>selector.startsWith('input')?inputs:[]},
    bulk:{querySelector:()=>({}),addEventListener(){}},preview:{},siteOrigin:ORIGIN,
    allowed:id=>!blocked.has(id),now:()=>time,fetcher:async(url,request)=>{
      calls.push({url,...request});
      return responses[url]?Response.json(responses[url]):new Response(null,{status:503});
    }
  });
  const open=()=>ui.open(mastodonComposerAccount(responses[path('mastodon')],responses[writing]));
  t.after(()=>ui.close());
  return {ui,open,select,inputs,calls,blocked,responses,setTime:value=>time=value};
}

test('only the explicit channel tab can start a login among two to eleven checked variants',async t=>{
  const h=harness(t);
  h.select(ids);
  assert.equal(h.ui.captureLogin(ids,'linkedin'),null);
  await h.open();
  h.calls.length=0;
  for(const provider of oauth){
    const order=[...ids].reverse();
    const ticket=h.ui.captureLogin(order,provider);
    assert.ok(Object.isFrozen(ticket)&&Object.isFrozen(ticket.selection));
    assert.deepEqual(Reflect.ownKeys(ticket).sort(),['current','provider','route','selection']);
    assert.equal(ticket.provider,provider);
    assert.equal(ticket.route,'start');
    assert.equal(ticket.current(),true);
    order.pop();
    assert.deepEqual(ticket.selection,[...ids].reverse());
    assert.equal(h.ui.captureMastodonSetup(ids,provider),null);
  }
  for(let n=2;n<=ids.length;n++){
    const group=ids.slice(0,n);
    h.select(group);
    assert.deepEqual(h.ui.captureLogin(group,group[0]).selection,group);
    assert.equal(h.ui.captureReview(group),null);
    for(const tab of [undefined,null,'','all','base','mastodon','x','__proto__',{},['instagram']]){
      assert.equal(h.ui.captureLogin(group,tab),null);
    }
  }
  h.select(['threads','x']);
  h.ui.updateSelection('threads');
  assert.equal(h.ui.captureLogin(['threads','x']),null,'a preview is not an explicit text tab');
  assert.equal(h.ui.captureLogin(['threads','x'],'youtube'),null,'another configured channel is not selected');
  h.select(['threads']);
  assert.deepEqual(Reflect.ownKeys(h.ui.captureLogin(['threads'])).sort(),['current','provider','route']);
  assert.deepEqual(h.calls,[]);
});

test('both shortcuts reject missing, disabled, duplicate, unknown and mismatched selections',async t=>{
  const h=harness(t),group=['threads','mastodon'];
  await h.open();
  const reject=selection=>{
    assert.equal(h.ui.captureLogin(selection,'threads'),null);
    assert.equal(h.ui.captureMastodonSetup(selection,'mastodon'),null);
  };
  h.select(group);
  for(const selection of [null,'threads',[],['threads'],['mastodon'],[...group,'threads'],[...group,'x'],
    ['threads','threads'],['mastodon','mastodon'],['threads','x'],['mastodon','youtube'],[...ids,'threads']]){
    reject(selection);
  }
  for(const id of group){
    const input=h.inputs.find(item=>item.value===id);
    input.disabled=true;
    reject(group);
    input.disabled=false;
    h.blocked.add(id);
    reject(group);
    h.blocked.clear();
  }
  h.inputs.push({value:'custom',checked:true,disabled:false});
  reject([...group,'custom']);
  reject(group);
  h.inputs.pop();
  h.select(['threads']);
  h.inputs.push({value:'threads',checked:true,disabled:false});
  reject(group);
  h.inputs.pop();
  h.select(group);
  h.setTime(NaN);
  reject(group);
  h.setTime(NOW);
  assert.ok(h.ui.captureLogin(group,'threads'));
  assert.ok(h.ui.captureMastodonSetup(group,'mastodon'));
});

test('unavailable tabs never fall through to a different login, while other checked targets may remain unconfigured',async t=>{
  const h=harness(t);
  h.select(ids);
  h.responses[path('meta')].directInstagram=true;
  h.responses[path('meta')].instagramDiscoveryEnabled=false;
  h.responses[path('linkedin')].blockerCodes=['PUBLISHING_DISABLED'];
  h.responses[path('youtube')]=youtube('linked');
  h.responses[path('bluesky')]=null;
  Object.assign(h.responses[social].providers[2],{publishingEnabled:false,mediaUnavailable:true});
  await h.open();
  for(const provider of ['youtube','linkedin','bluesky','pinterest'])assert.equal(h.ui.captureLogin(ids,provider),null);
  const ticket=h.ui.captureLogin(ids,'instagram');
  assert.equal(ticket.route,'instagram');
  assert.equal(h.ui.captureLogin(ids,'facebook').route,'start');
  h.ui.close();
  h.blocked.add('linkedin');
  assert.equal(ticket.current(),true);
  h.blocked.add('instagram');
  assert.equal(ticket.current(),false);
  h.blocked.clear();
  await h.open();
  assert.equal(ticket.current(),false);
});

test('an Instagram upgrade still pins the selected Page and respects its deadline after closing the editor',async t=>{
  const h=harness(t),group=['facebook','instagram'];
  const connection={id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,expiresAtMs:NOW+100,
    pageId:'120',pageName:'Atelier',instagramAccountId:null,instagramUsername:null};
  Object.assign(h.responses[path('meta')],{stage:'linked',canStart:false,canDisconnect:true,connection,
    instagramDiscoveryEnabled:false,instagramUpgradeEnabled:true});
  h.select(group);
  await h.open();
  assert.equal(h.ui.captureLogin(group,'facebook'),null);
  const ticket=h.ui.captureLogin(group,'instagram');
  assert.ok(Object.isFrozen(ticket.route));
  assert.deepEqual(ticket.route,{target:'instagram',connectionId:connection.id,revision:4,expiresAtMs:NOW+100});
  h.ui.close();
  assert.equal(ticket.current(),true);
  h.setTime(NOW+100);
  assert.equal(ticket.current(),false);
});

for(const route of ['profile','writing'])test('Mastodon '+route+' verifies only its own pair of approvals after save',async t=>{
  const h=harness(t);
  if(route==='writing'){
    h.responses[path('mastodon')]={...profile,phase:'linked',account:'atelier',verifiedAtMs:100,recoveryVersion:3,canStart:false};
    h.responses[writing]={phase:'not_connected',account:'atelier',canStart:true,canPublish:false};
  }
  await h.open();
  h.calls.length=0;
  h.select(['mastodon']);
  assert.equal(Object.hasOwn(h.ui.captureMastodonSetup(['mastodon']),'selection'),false);
  const selection=[...ids].reverse();
  h.select(selection);
  assert.equal(h.ui.captureMastodonSetup(selection),null);
  assert.equal(h.ui.captureLogin(selection,'mastodon'),null);
  const ticket=h.ui.captureMastodonSetup(selection,'mastodon');
  assert.ok(Object.isFrozen(ticket)&&Object.isFrozen(ticket.selection));
  assert.deepEqual(Reflect.ownKeys(ticket).sort(),['current','provider','route','selection','verify']);
  assert.equal(ticket.provider,'mastodon');
  assert.equal(ticket.route,route);
  selection.reverse();
  assert.deepEqual(ticket.selection,[...ids].reverse());
  h.ui.close();
  h.blocked.add('youtube');
  assert.deepEqual(h.calls,[]);
  assert.equal(ticket.current(),true);
  assert.equal(await ticket.verify(),true);
  assert.deepEqual(h.calls.map(call=>[call.url,call.method]),[[path('mastodon'),'GET'],[writing,'GET']]);
  h.responses[writing]={...h.responses[writing],phase:'revoked'};
  assert.equal(await ticket.verify(),false);
  h.calls.length=0;
  h.blocked.add('mastodon');
  assert.equal(ticket.current(),false);
  assert.equal(await ticket.verify(),false);
  assert.deepEqual(h.calls,[]);
});
