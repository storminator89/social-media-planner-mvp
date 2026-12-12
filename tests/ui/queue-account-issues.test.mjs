import test from 'node:test';
import assert from 'node:assert/strict';
import {readQueueLogins} from '../../public/queue-login.js';
import {NOW,ORIGIN,deferred,flush,readiness as youtube} from './youtube-fixtures.mjs';

const path=id=>'/api/providers/'+id+'/oauth/readiness';
const paths={meta:path('meta'),instagram:path('instagram'),linkedin:path('linkedin'),youtube:path('youtube'),
  bluesky:path('bluesky'),pinned:'/api/providers/bluesky/publishing/readiness',
  targets:'/api/providers/meta/oauth/targets',social:'/api/providers/social/readiness'};
const meta={schemaVersion:1,provider:'meta',stage:'ready',canStart:true,canDisconnect:false,
  publishingEnabled:true,instagramPublishingEnabled:false,connection:null};
const grant={id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:2,expiresAtMs:NOW+60000};
const paired={...meta,stage:'linked',canStart:false,canDisconnect:true,accountSelection:true,
  connection:{...grant,pageId:'1234',pageName:'Stadtgarten',instagramAccountId:'567',instagramUsername:'stadtgarten'}};
const direct={provider:'instagram',stage:'ready',publishingEnabled:true,connection:null};
const bluesky={provider:'bluesky',stage:'not_configured',publishingEnabled:false,connection:null};
const linkedin={schemaVersion:1,provider:'linkedin',stage:'ready',targetConfirmed:true,connection:null,
  canDisconnect:false,requiredScopes:['openid','profile','w_member_social'],authorizationUrl:null,
  capabilities:{initiation:true,callback:true,tokenExchange:true,accountVerification:true,publishing:false},
  blockerCodes:['PUBLISHING_DISABLED']};
const noLogin={stage:'not_configured',canStart:false,publishingEnabled:false};
const storage={publishingEnabled:false,mediaUnavailable:true};
const ids=['threads','pinterest','reddit','tiktok'];
const shared=patch=>({providers:ids.map(provider=>({provider,stage:'ready',connection:null,...patch[provider]}))});

function harness(replies) {
  const calls=[],issues=[];
  const controller=new AbortController();
  const options={siteOrigin:ORIGIN,signal:controller.signal,now:()=>NOW,
    onIssue:(...args)=>issues.push(args),
    fetcher:async(url,init)=>{
      const key=Object.keys(paths).find(id=>paths[id]===url);
      calls.push(key);
      const data=replies[key];
      if (!data || init.method!=='GET'||init.body!==undefined||init.credentials!=='same-origin'||
          init.headers['X-Planner-Request']!=='1'||init.redirect!=='error') throw Error('Unexpected request');
      if(typeof data==='function')return data();
      return Response.json(data);
    }};
  const read=(providers,extra)=>readQueueLogins(providers,{...options,...extra});
  return {calls,issues,controller,read};
}

test('sends only local issue codes alongside the unmodified login routes for the requested providers',async()=>{
  const h=harness({meta:{...meta,...noLogin,directInstagram:true},instagram:direct,linkedin,
    youtube:youtube('not_configured'),social:shared({threads:{publishingEnabled:true},reddit:{stage:'not_configured'},
      pinterest:storage,tiktok:storage})});
  assert.deepEqual(await h.read(['facebook','instagram','linkedin','youtube','x','mastodon',...ids,'threads']),
    {instagram:'instagram',threads:'start'});
  assert.deepEqual(h.issues.sort(),[['facebook','setup'],['linkedin','profile'],['pinterest','storage'],
    ['reddit','setup'],['tiktok','storage'],['youtube','setup']]);
  assert.deepEqual(h.calls.sort(),['instagram','linkedin','meta','social','youtube']);
});

test('one shared social readiness read distinguishes profile-only service, missing setup and an unavailable account',async()=>{
  const h=harness({social:shared({pinterest:{stage:'linked',connection:{...grant,label:'Studio'}},
    tiktok:{stage:'unavailable'},reddit:{stage:'not_configured',publishingEnabled:true}})});
  assert.deepEqual(await h.read(ids),{});
  assert.deepEqual(h.issues.sort(),[['pinterest','profile'],['reddit','setup'],['threads','profile']]);
  assert.deepEqual(h.calls,['social']);
  h.issues.length=0;
  assert.deepEqual(await h.read(['pinterest']),{});
  assert.deepEqual(h.issues,[['pinterest','profile']]);
});

test('only an explicit lack of both OAuth and pinned publishing indicates missing Bluesky setup',async()=>{
  for(const [pinned,expected] of [
    [{ready:false},[['bluesky','setup']]],[{ready:true,handle:'studio.bsky.social'},[]],
    [{ready:false,handle:'unexpected'},[]],[{ready:0},[]],[null,[]]
  ]){
    const h=harness({bluesky,pinned});
    assert.deepEqual(await h.read(['bluesky']),{});
    assert.deepEqual(h.calls,['bluesky','pinned']);
    assert.deepEqual(h.issues,expected);
  }
  const old=harness({bluesky});
  assert.deepEqual(await old.read(['bluesky'],{onIssue:undefined}),{});
  assert.deepEqual(old.calls,['bluesky']);
  for(const [stage,publishingEnabled,expected] of [['ready',true,{bluesky:'start'}],['ready',false,{}],['unavailable',false,{}]]){
    const h=harness({bluesky:{...bluesky,stage,publishingEnabled}});
    assert.deepEqual(await h.read(['bluesky']),expected);
    assert.deepEqual(h.calls,['bluesky']);
    assert.deepEqual(h.issues,stage==='ready'&&!publishingEnabled?[['bluesky','profile']]:[]);
  }
});

test('a slow social service cannot delay the independent pinned Bluesky check',async()=>{
  const slow=deferred();
  const h=harness({bluesky,pinned:{ready:true,handle:'studio.bsky.social'},social:()=>slow.promise});
  const result=h.read(['bluesky','threads']);
  await flush();
  assert.deepEqual(h.calls,['social','bluesky','pinned']);
  slow.resolve(Response.json(shared({threads:{publishingEnabled:true}})));
  assert.deepEqual(await result,{threads:'start'});
  assert.deepEqual(h.issues,[]);
});

test('Instagram status follows its own sign-in mode and does not interfere with Facebook or a pending selection',async()=>{
  const through={...meta,accountSelection:true};
  const pageOnly={...paired,connection:{...paired.connection,instagramAccountId:null,instagramUsername:null}};
  const targets={targets:[],expiresAtMs:null};
  for(const [replies,routes,issues] of [
    [{meta:{...meta,...noLogin}},{},{facebook:'setup',instagram:'setup'}],
    [{meta:{...meta,publishingEnabled:false}},{},{facebook:'profile',instagram:'setup'}],
    [{meta:{...through,instagramMediaUnavailable:true}},{facebook:'start'},{instagram:'storage'}],
    [{meta:{...through,instagramDiscoveryEnabled:true}},{facebook:'start',instagram:'start'},{}],
    [{meta:{...through,instagramDiscoveryEnabled:true},targets:null},{},{}],
    [{meta:through},{facebook:'start'},{instagram:'setup'}],
    [{meta:paired},{facebook:'linked'},{instagram:'profile'}],
    [{meta:{...pageOnly,instagramUpgradePending:true}},{facebook:'linked'},{}],
    [{meta:{...meta,directInstagram:true},instagram:{...direct,...storage}},{facebook:'start'},{instagram:'storage'}],
    [{meta:{...meta,directInstagram:true},instagram:{...direct,publishingEnabled:false}},{facebook:'start'},{instagram:'profile'}],
    [{meta:{...meta,directInstagram:true},instagram:{...direct,...noLogin}},{facebook:'start'},{instagram:'setup'}],
    [{meta:null,instagram:{...direct,...noLogin}},{},{}],
    [{meta:null,instagram:{...direct,...storage}},{},{instagram:'storage'}]
  ]){
    const h=harness({targets,...replies});
    assert.deepEqual(await h.read(['instagram','facebook']),routes);
    assert.deepEqual(h.issues.sort(),Object.entries(issues).sort());
  }
});

test('YouTube private upload counts as available even when public uploads are disabled',async()=>{
  for(const [account,issue] of [[youtube('linked'),null],[youtube('linked',false),'profile'],
    [youtube('not_configured'),'setup'],[{...youtube('ready'),mediaUnavailable:true},'storage'],[youtube('error'),null]]){
    const h=harness({youtube:account});
    assert.deepEqual(await h.read(['youtube']),account.capabilities.privateUpload?{youtube:'linked'}:{});
    assert.deepEqual(h.issues,issue?[['youtube',issue]]:[]);
  }
});

test('unverified or cancelled checks never misreport an issue or suppress an unrelated valid route',async()=>{
  const h=harness({social:shared({reddit:{...storage}}),meta:{...meta,instagramMediaUnavailable:'true'},
    instagram:null,linkedin:{stage:'not_configured'},youtube:youtube('linked')});
  assert.deepEqual(await h.read(['facebook','instagram','linkedin','threads','pinterest','youtube']),{youtube:'linked'});
  assert.deepEqual(h.issues,[]);
  const pending=harness({social:shared({}),bluesky,pinned:()=>{
    pending.controller.abort();
    return Response.json({ready:false});
  }});
  assert.deepEqual(await pending.read(['threads','bluesky']),{});
  assert.deepEqual(pending.issues,[]);
});
