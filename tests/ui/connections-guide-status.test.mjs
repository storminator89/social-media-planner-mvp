import test from 'node:test';
import assert from 'node:assert/strict';
import {guideStatus} from '../../public/account-guide-status.js';
import {readMetaReadiness} from '../../public/meta-auth.js';
import {normalizeMastodonStatus} from '../../public/mastodon-status.js';
import {readSocialAccounts,socialIds} from '../../public/social-accounts.js';
import {NOW,ORIGIN,snapshot as youtube} from './youtube-fixtures.mjs';

const grant={id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,expiresAtMs:NOW+60000};
const page={...grant,pageId:'1234',pageName:'Atelier',instagramAccountId:null,instagramUsername:null};
const paired={...page,instagramAccountId:'567',instagramUsername:'atelier'};
const available={schemaVersion:1,provider:'meta',stage:'ready',canStart:true,canDisconnect:false,
  accountSelection:true,publishingEnabled:true,instagramPublishingEnabled:false,connection:null};
const linked={...available,stage:'linked',canStart:false,canDisconnect:true,connection:page};
const ready=readiness=>({phase:'ready',readiness,operation:'idle'});
const meta=raw=>ready(readMetaReadiness(raw));
const social=(id,row)=>({phase:'ready',accounts:{[id]:row}});
const publisher=(label='@atelier')=>({stage:'linked',publishingEnabled:true,connection:{...grant,label,canRefresh:false}});
const login={stage:'ready',publishingEnabled:true,connection:null};
const setup={stage:'not_configured',publishingEnabled:false,connection:null};
const storage={stage:'ready',publishingEnabled:false,mediaUnavailable:true,connection:null};
const linkedin={provider:'linkedin',schemaVersion:1,stage:'linked',connection:{...grant,status:'linked'},
  canDisconnect:true,authorizationUrl:null,targetConfirmed:true,requiredScopes:['openid','profile','w_member_social'],
  blockerCodes:[],capabilities:{initiation:false,callback:true,tokenExchange:true,accountVerification:true,publishing:true}};
const x={schemaVersion:1,provider:'x',stage:'not_connected',profileOnly:true,offlineAccess:false,connected:false,
  canPublish:false,canStart:true,canRefresh:false,canDisconnect:false,connection:null,blockerCodes:['PUBLISHING_DISABLED']};
const profile=normalizeMastodonStatus({provider:'mastodon',instance:'https://kanoa.de',phase:'linked',scope:'profile',
  canPublish:false,canStart:false,account:'atelier',verifiedAtMs:100});
const status=(id,input,now=NOW)=>guideStatus(id,{siteOrigin:ORIGIN,phase:'ready',...input},now);
const expected=(state,route='direct')=>({state,route});

test('all eleven hosted status summaries use the existing snapshots without copying grant fields or making requests',t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('offline');});
  const options={
    meta:meta({...linked,connection:paired,instagramPublishingEnabled:true}),linkedin:ready(linkedin),youtube:youtube(),
    mastodon:{phase:'ready',state:profile},mastodonLogin:{publishing:{phase:'linked',account:profile.account}},
    social:{phase:'ready',accounts:readSocialAccounts({providers:socialIds.map(provider=>({provider,...publisher()}))}),
      bluesky:social('bluesky',publisher('@atelier.example'))},
    x:ready(x),state:{authorizationUrl:'https://secret.invalid',accessToken:'secret'}
  };
  const before=structuredClone(options);
  let secretRead=false;
  Object.defineProperty(options.meta.readiness,'accessToken',{enumerable:true,configurable:true,get(){secretRead=true;}});
  for(const id of ['facebook','instagram','linkedin','youtube','bluesky','mastodon',...socialIds]){
    assert.deepEqual(status(id,options),expected('ready',id==='instagram'?'facebook':'direct'),id);
  }
  assert.deepEqual(status('x',options),{...expected('manual'),profileState:'login'});
  assert.equal(fetch.mock.callCount(),0);
  assert.equal(secretRead,false);
  delete options.meta.readiness.accessToken;
  assert.deepEqual(options,before);
});

test('Meta never turns an unpaired Page into an Instagram grant and checks selection, availability and expiry',()=>{
  const via=(raw,state,fields={})=>assert.deepEqual(status('instagram',{meta:{...meta(raw),...fields}}),expected(state,'facebook'));
  via(linked,'setup');
  via({...linked,instagramUpgradeEnabled:true},'login');
  via({...linked,instagramUpgradePending:true},'afterFacebook');
  via({...linked,instagramUpgradePending:true,connection:{...page,expiresAtMs:NOW}},'renew');
  via({...linked,stage:'expired',canStart:true,connection:{...page,expiresAtMs:NOW}},'renew');
  via({...linked,instagramUpgradeEnabled:true},'unknown',{upgradeError:'failed'});
  via({...linked,instagramUpgradeEnabled:true,connection:{...page,expiresAtMs:NOW}},'renew');
  via({...linked,instagramMediaUnavailable:true},'storage');
  via({...linked,connection:paired},'profile');
  via({...linked,connection:paired,instagramPublishingEnabled:true},'ready');
  via(available,'setup');
  via({...available,instagramDiscoveryEnabled:true},'login');
  via({...available,accountSelection:false,instagramPublishingEnabled:true},'login');
  const choice={phase:'choose',expiresAtMs:NOW+1000,hasInstagramTarget:true};
  via(available,'choose',choice);
  via(available,'setup',{...choice,hasInstagramTarget:false});
  via({...available,instagramDiscoveryEnabled:true},'unknown',{...choice,hasInstagramTarget:undefined});
  via({...available,instagramDiscoveryEnabled:true},'choose',choice);
  via({...available,instagramDiscoveryEnabled:true},'unknown',{...choice,expiresAtMs:NOW});
  assert.deepEqual(status('facebook',{meta:{...meta(available),...choice}}),expected('choose'));
  assert.deepEqual(status('facebook',{meta:meta({...linked,instagramMediaUnavailable:true})}),expected('ready'));
  assert.deepEqual(status('facebook',{meta:meta({...available,publishingEnabled:false})}),expected('profile'));
  assert.deepEqual(status('facebook',{meta:meta(linked)},grant.expiresAtMs),expected('renew'));
  assert.deepEqual(status('facebook',{meta:ready({...linked,connection:{...page,revision:0}})}),expected('unknown'));
});

test('direct Instagram does not inherit stale Page permission or require Facebook login',()=>{
  const direct=meta({...linked,directInstagram:true,connection:paired});
  const directOnly=meta({...available,stage:'not_configured',canStart:false,publishingEnabled:false,directInstagram:true});
  const check=(row,source=direct,now=NOW)=>status('instagram',{meta:source,social:{instagram:social('instagram',row)}},now);
  assert.deepEqual(check(setup),expected('setup'));
  assert.deepEqual(check(login),expected('login'));
  assert.deepEqual(check(publisher(),directOnly),expected('ready'));
  assert.deepEqual(check(storage),expected('storage'));
  assert.deepEqual(check(publisher(),direct,grant.expiresAtMs),expected('renew'));
  assert.deepEqual(check({...publisher(),publishingEnabled:false}),expected('profile'));
  assert.deepEqual(check(publisher('invalid')),expected('unknown'));
  assert.deepEqual(check(publisher(),{phase:'error'}),expected('ready'));
  assert.deepEqual(check(login,{phase:'error'}),expected('login'));
  assert.deepEqual(check(setup,{phase:'error'}),expected('unknown','unknown'));
  assert.deepEqual(check(publisher(),{phase:'loading'}),expected('loading','unknown'));
  assert.deepEqual(check(setup,meta({...available,stage:'not_configured',canStart:false,publishingEnabled:false})),expected('setup','unknown'));
});

test('LinkedIn and Google require verified targets and an enabled delivery or private upload capability',()=>{
  const li=raw=>status('linkedin',{linkedin:ready(raw)});
  const signIn={...linkedin,stage:'ready',connection:null,canDisconnect:false,
    capabilities:{...linkedin.capabilities,initiation:true,publishing:false}};
  assert.deepEqual(li(signIn),expected('login'));
  assert.deepEqual(li({...signIn,blockerCodes:['PUBLISHING_DISABLED']}),expected('profile'));
  assert.deepEqual(li({...linkedin,connection:{...linkedin.connection,expiresAtMs:NOW}}),expected('renew'));
  assert.deepEqual(li({...linkedin,targetConfirmed:false}),expected('unknown'));
  const channel=youtube('ready');
  assert.deepEqual(status('youtube',{youtube:channel}),expected('profile'));
  channel.readiness.blockerCodes=['TOKEN_REFRESH_UNAVAILABLE','PUBLISHING_DISABLED'];
  Object.assign(channel.readiness,{targetConfirmed:false,expectedChannelId:null,channelSelection:'google'});
  assert.deepEqual(status('youtube',{youtube:channel}),expected('login'));
  const missing=youtube('linked',false);
  missing.readiness.mediaUnavailable=true;
  assert.deepEqual(status('youtube',{youtube:missing}),expected('storage'));
  assert.deepEqual(status('youtube',{youtube:youtube('expired')}),expected('renew'));
  assert.deepEqual(status('youtube',{youtube:youtube('not_configured')}),expected('setup'));
  for(const patch of [{connection:null},{expectedChannelId:null},{blockerCodes:['CONNECTION_REMOVED']}]){
    assert.deepEqual(status('youtube',{youtube:ready({...youtube().readiness,...patch})}),expected('unknown'));
  }
});

test('shared social snapshots distinguish storage, profile-only, pending operations, expired and malformed grants',()=>{
  for(const id of socialIds){
    const check=(row,fields={})=>status(id,{social:{...social(id,row),...fields}});
    assert.deepEqual(check(setup),expected('setup'));
    assert.deepEqual(check({...setup,publishingEnabled:true}),expected('setup'),'missing secret with configured write scope');
    assert.deepEqual(check(login),expected('login'));
    assert.deepEqual(check({...login,publishingEnabled:undefined}),expected('profile'));
    assert.deepEqual(check({...publisher(),publishingEnabled:false}),expected('profile'));
    assert.deepEqual(check({...publisher(),stage:'expired'}),expected('renew'));
    assert.deepEqual(check(publisher(),{operation:{id,kind:'disconnect'}}),expected('loading'));
    assert.deepEqual(check(publisher(),{phase:'error'}),expected('unknown'));
    if(['pinterest','tiktok'].includes(id))assert.deepEqual(check(storage),expected('storage'));
    for(const patch of [{id:'bad'},{revision:0},{label:''},{expiresAtMs:'9999999999999'},{canRefresh:true}]){
      assert.deepEqual(check({...publisher(),connection:{...publisher().connection,...patch}}),expected('unknown'));
    }
    assert.deepEqual(status(id,{social:social(id,publisher())},grant.expiresAtMs),expected('renew'));
  }
});

test('Bluesky pinned handles are valid only after the OAuth endpoint confirmed it is disabled',()=>{
  const sky=(row,handle='atelier.example',phase='ready')=>status('bluesky',{
    bluesky:{phase:'ready',handle},social:{bluesky:{...social('bluesky',row),phase}}
  });
  assert.deepEqual(sky(setup),expected('ready'));
  assert.deepEqual(sky(setup,null),expected('setup'));
  assert.deepEqual(sky(setup,'@invalid'),expected('unknown'));
  assert.deepEqual(sky(setup,'atelier.example','error'),expected('unknown'));
  assert.deepEqual(sky(login),expected('login'));
  assert.deepEqual(sky({...publisher('@atelier.example'),stage:'expired'}),expected('renew'));
  assert.deepEqual(sky(publisher('@no-domain')),expected('unknown'));
});

test('Mastodon needs the same verified account and distinct write approval',()=>{
  const check=(state,publishing,fields={})=>status('mastodon',{mastodon:{phase:'ready',state},mastodonLogin:{publishing,...fields}});
  const consent={phase:'available',account:profile.account},active={...consent,phase:'linked'};
  assert.deepEqual(check({phase:'not_connected'}),expected('login'));
  assert.deepEqual(check({phase:'declined',canStart:true}),expected('login'));
  assert.deepEqual(check({phase:'declined'}),expected('unknown'));
  assert.deepEqual(check({phase:'not_configured'}),expected('setup'));
  assert.deepEqual(check(profile),expected('loading'));
  assert.deepEqual(check(profile,consent),expected('profile'));
  assert.deepEqual(check(profile,active),expected('ready'));
  assert.deepEqual(check(profile,active,{busy:true}),expected('loading'));
  assert.deepEqual(check(profile,active,{error:true}),expected('unknown'));
  for(const grant of [{phase:'blocked'},{phase:'error'},{...active,account:'other'},{...consent,account:'other'},
    {...active,expired:true},{...active,canPublish:false}]){
    assert.deepEqual(check(profile,grant),expected('unknown'));
  }
});

test('X always uses manual posting regardless of optional profile access',()=>{
  const check=(readiness,profileState)=>assert.deepEqual(status('x',{x:ready(readiness)}),{...expected('manual'),profileState});
  const account={...x,stage:'linked',connected:true,canStart:false,canDisconnect:true,connection:{...grant,username:'atelier'}};
  check(account,'profile');
  check({...account,connection:{...grant,expiresAtMs:NOW}},'renew');
  check({...account,canPublish:true},'unknown');
  const {offlineAccess,profileOnly,...closed}=x;
  check({...closed,stage:'not_configured',canStart:false,blockerCodes:['X_COST_APPROVAL_REQUIRED','PUBLISHING_DISABLED']},'setup');
});

test('invalid inputs never show ready and refresh does not reuse an old successful snapshot',()=>{
  const data={linkedin:ready(linkedin)};
  for(const input of [{siteOrigin:null},{siteOrigin:'http://localhost:3000'},{phase:'error'}]){
    assert.deepEqual(status('linkedin',{...data,...input}),expected('unknown'));
  }
  assert.deepEqual(status('linkedin',{...data,phase:'loading'}),expected('loading'));
  assert.deepEqual(status('linkedin',data,NaN),expected('unknown'));
  assert.deepEqual(status('__proto__',data),expected('unknown'));
  assert.deepEqual(guideStatus('instagram',null),expected('unknown','unknown'));
});
