import assert from 'node:assert/strict';
import test from 'node:test';
import {readHomeAccounts} from '../../public/home-accounts.js';
import {NOW,ORIGIN,readiness as youtube,flush} from './youtube-fixtures.mjs';

const root='/api/providers/';
const oauth=id=>root+id+'/oauth/readiness';
const fb=oauth('meta'), ig=oauth('instagram'), targets=root+'meta/oauth/targets';
const social=root+'social/readiness', publishing=root+'mastodon/publishing/readiness';
const alert=(provider,accountId=provider,state='renew')=>({provider,state,accountId});
const page={pageId:'21',pageName:'Private Page',instagramAccountId:'91',instagramUsername:'private'};
const other={pageId:'22',pageName:'Other Page',instagramAccountId:null,instagramUsername:null};
const grant={id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,expiresAtMs:NOW-1};
const meta={schemaVersion:1,provider:'meta',stage:'expired',canStart:true,canDisconnect:true,
  publishingEnabled:true,instagramPublishingEnabled:true,connection:{...grant,...page}};
const instagram={provider:'instagram',stage:'expired',publishingEnabled:true,
  connection:{...grant,label:'@private',subject:'123',accessToken:'fixture'}};
const pick={...meta,stage:'ready',canDisconnect:false,connection:null,accountSelection:true,instagramPublishingEnabled:false};
const choices={targets:[page,other],expiresAtMs:NOW+30000};
const ids=['threads','pinterest','tiktok','reddit'];
const account=provider=>({provider,stage:'expired',publishingEnabled:true,
  connection:{...grant,label:'@private.example',subject:'private',accessToken:'fixture'}});
const x={schemaVersion:1,provider:'x',stage:'expired',connected:false,canPublish:false,canStart:false,
  profileOnly:true,offlineAccess:true,canRefresh:true,canDisconnect:true,connection:{...grant,username:'private'},
  blockerCodes:['PUBLISHING_DISABLED']};
const linkedin={provider:'linkedin',schemaVersion:1,stage:'expired',connection:{...grant,status:'expired'},
  targetConfirmed:true,authorizationUrl:null,canDisconnect:true,blockerCodes:['CONNECTION_EXPIRED'],
  requiredScopes:['openid','profile','w_member_social'],
  capabilities:{initiation:true,callback:true,tokenExchange:true,accountVerification:true,publishing:false}};
const profile={provider:'mastodon',phase:'linked',scope:'profile',instance:'https://kanoa.de',
  canStart:false,canPublish:false,account:'private'};
const writeGrant={phase:'linked',account:profile.account,canStart:false,canPublish:false,expired:true};

function harness(overrides={}) {
  const calls=[];
  const responses={[fb]:meta,[ig]:instagram,[targets]:choices,[oauth('mastodon')]:profile,[publishing]:writeGrant,
    [oauth('linkedin')]:linkedin,[oauth('x')]:x,[oauth('youtube')]:youtube('expired'),
    [oauth('bluesky')]:account('bluesky'),[social]:{providers:ids.map(account)},...overrides};
  const fetcher=async(path,options)=>{
    calls.push({path,...options});
    const data=responses[path];
    return typeof data==='function'?data(options):Response.json(data);
  };
  const read=(providers,options)=>readHomeAccounts(providers,{siteOrigin:ORIGIN,fetcher,now:()=>NOW,...options});
  return {read,calls,paths:()=>calls.map(c=>c.path)};
}

test('no requests for missing, unknown or cancelled providers and unsupported origins',async()=>{
  const h=harness();
  for (const list of [[],['constructor','../login','instagram-direct'],'x',null]) assert.deepEqual(await h.read(list),[]);
  for (const siteOrigin of [undefined,'http://127.0.0.1','https://planner.local',ORIGIN+'/path']) {
    assert.deepEqual(await h.read(['facebook'],{siteOrigin}),[]);
  }
  assert.deepEqual(await h.read(['mastodon'],{signal:AbortSignal.abort()}),[]);
  assert.deepEqual(h.paths(),[]);
});

test('one stored-status read per requested group, no external traffic or account details',async()=>{
  const h=harness({[fb]:{...meta,directInstagram:true}});
  const all=['youtube','facebook','instagram','mastodon','x','linkedin','bluesky',...ids];
  assert.deepEqual(await h.read([...all,...all]),all.map(id=>alert(id,
    id==='facebook'?'instagram':id==='instagram'?'instagram-direct':id)));
  assert.deepEqual(h.paths().sort(),[fb,ig,oauth('mastodon'),publishing,oauth('x'),oauth('linkedin'),
    oauth('bluesky'),oauth('youtube'),social].sort());
  for(const call of h.calls){
    assert.equal(call.method,'GET');
    assert.equal(call.body,undefined);
    assert.equal(call.credentials,'same-origin');
    assert.equal(call.cache,'no-store');
    assert.equal(call.redirect,'error');
    assert.equal(call.headers['X-Planner-Request'],'1');
  }
});

test('Meta pairs share one action, direct Instagram is independent and unrelated calls are skipped',async()=>{
  const h=harness();
  assert.deepEqual(await h.read(['instagram','facebook']),[alert('facebook','instagram')]);
  assert.deepEqual(await h.read(['instagram']),[alert('instagram')]);
  assert.deepEqual(h.paths(),[fb,fb]);
  const direct=harness({[fb]:{...pick,directInstagram:true}});
  assert.deepEqual(await direct.read(['instagram']),[alert('instagram','instagram-direct')]);
  assert.deepEqual(direct.paths(),[fb,ig]);
  const pageOnly=harness({[fb]:{...meta,instagramPublishingEnabled:false,connection:{...grant,...other}}});
  assert.deepEqual(await pageOnly.read(['instagram']),[]);
  assert.deepEqual(pageOnly.paths(),[fb]);
  const failed=harness({[fb]:()=>new Response(null,{status:503})});
  assert.deepEqual(await failed.read(['facebook','instagram']),[alert('instagram','instagram-direct')]);
});

test('a live Page selection takes priority only for eligible destinations',async()=>{
  const h=harness({[fb]:{...meta,accountSelection:true}});
  assert.deepEqual(await h.read(['facebook','instagram']),[alert('facebook','instagram','choose')]);
  assert.deepEqual(await h.read(['instagram']),[alert('instagram','instagram','choose')]);
  assert.deepEqual(h.paths(),[fb,targets,fb,targets]);
  for(const value of [{...choices,targets:[other,{...other,pageId:'23'}]},
      {...choices,expiresAtMs:NOW},{...choices,targets:[page,page]},{targets:[],expiresAtMs:null}]) {
    assert.deepEqual(await harness({[fb]:pick,[targets]:value}).read(['instagram']),[]);
  }
  const independent=harness({[fb]:{...pick,directInstagram:true},[targets]:()=>{throw Error();}});
  assert.deepEqual(await independent.read(['facebook','instagram']),[alert('instagram','instagram-direct')]);
});

test('Mastodon needs a matched, previously linked and expired publishing grant',async()=>{
  const h=harness({[oauth('mastodon')]:{...profile,phase:'not_connected',canStart:true}});
  assert.deepEqual(await h.read(['mastodon']),[]);
  assert.deepEqual(h.paths(),[oauth('mastodon')]);
  for(const patch of [{account:'other'},{accountMismatch:true},{expired:false},{phase:'recovery_pending'},
    {canStart:true},{canPublish:true},{profileRequired:true},{recoveryPending:true}]){
    assert.deepEqual(await harness({[publishing]:{...writeGrant,...patch}}).read(['mastodon']),[]);
  }
});

test('unlinked profiles, cost-blocked X, legacy Bluesky and fresh connections are silent',async()=>{
  const disabled={schemaVersion:1,provider:'x',stage:'not_configured',connected:false,canPublish:false,
    canStart:false,canRefresh:false,canDisconnect:false,connection:null,
    blockerCodes:['X_RUNTIME_AND_AUTHORIZATION_REQUIRED','X_COST_APPROVAL_REQUIRED','PUBLISHING_DISABLED']};
  const h=harness({[oauth('x')]:disabled,[oauth('youtube')]:youtube('disconnected'),
    [oauth('bluesky')]:{provider:'bluesky',stage:'not_configured',publishingEnabled:false,connection:null},
    [social]:{providers:ids.map((provider,i)=>({provider,stage:['ready','unavailable','not_configured','linked'][i],
      connection:i===3?{...grant,label:'u/private',expiresAtMs:NOW+1}:null}))}});
  assert.deepEqual(await h.read(['x','bluesky','youtube',...ids]),[]);
  assert.deepEqual(h.paths().sort(),[oauth('x'),oauth('bluesky'),oauth('youtube'),social].sort());
  const one=harness();
  assert.deepEqual(await one.read(['reddit','reddit']),[alert('reddit')]);
  assert.deepEqual(one.paths(),[social]);
});

test('invalid evidence stays isolated and expiration uses the final clock',async()=>{
  const h=harness({[oauth('linkedin')]:()=>new Response('{}',{headers:{'Content-Type':'text/html'}}),
    [oauth('x')]:{...x,canPublish:true},[oauth('youtube')]:youtube('linked'),[social]:{providers:[account('reddit')]}});
  const requested=['linkedin','x','youtube','reddit','bluesky'];
  assert.deepEqual(await h.read(requested),[alert('bluesky')]);
  assert.deepEqual(await h.read(requested,{now:()=>NOW+600000}),[alert('youtube'),alert('bluesky')]);
  assert.deepEqual(await h.read(requested,{now:()=>NaN}),[]);
});

test('caller cancellation drops even completed results and prevents follow-up reads',async()=>{
  const controller=new AbortController();
  const h=harness({[fb]:()=>new Promise(()=>{})});
  const pending=h.read(['facebook','instagram','reddit'],{signal:controller.signal});
  await flush();
  controller.abort();
  assert.deepEqual(await pending,[]);
  assert.deepEqual(h.paths().sort(),[fb,social].sort());
  assert.ok(h.calls.every(call=>call.signal.aborted));
});

test('a hanging response is bounded without losing healthy provider alerts',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const h=harness({[targets]:()=>new Promise(()=>{}),[fb]:{...pick,directInstagram:true}});
  const pending=h.read(['facebook','instagram','youtube']);
  await flush();
  t.mock.timers.tick(10000);
  assert.deepEqual(await pending,[alert('instagram','instagram-direct'),alert('youtube')]);
  assert.equal(h.calls.find(c=>c.path===targets).signal.aborted,true);
});
