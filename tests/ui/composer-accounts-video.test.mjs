import test from 'node:test';
import assert from 'node:assert/strict';
import {readComposerVideo} from '../../public/composer-accounts-video.js';
import {NOW,ORIGIN,readiness as youtube} from './youtube-fixtures.mjs';

const expiresAtMs=NOW+600000;
const ready={state:'ready',expiresAtMs},profile={state:'profile',expiresAtMs},manual={state:'manual'};
const unknown={state:'unknown'},login={state:'login'},renew={state:'renew'},setup={state:'setup'};
const xProfile={...profile,label:'@studio_nord'};

function linkedin(stage='linked',publishing=true){
  const configured=!['not_configured','error'].includes(stage),linked=stage==='linked';
  const {connection,canDisconnect}=youtube(stage);
  if(connection)delete connection.channelId;
  return {provider:'linkedin',schemaVersion:1,stage,connection,canDisconnect,authorizationUrl:null,targetConfirmed:configured,
    requiredScopes:['openid','profile','w_member_social'],blockerCodes:publishing?[]:['PUBLISHING_DISABLED'],
    capabilities:{initiation:configured&&!linked,callback:configured,tokenExchange:configured,
      accountVerification:configured,publishing:linked&&publishing}};
}

function x(stage='linked'){
  const connected=stage==='linked',hasGrant=connected||stage==='expired';
  return {schemaVersion:1,provider:'x',stage,connected,canPublish:false,canStart:stage==='not_connected',
    ...(stage==='not_configured'?{}:{profileOnly:true,offlineAccess:true}),canRefresh:hasGrant,canDisconnect:hasGrant,
    connection:hasGrant?{id:'connection_1',revision:2,username:'studio_nord',expiresAtMs:connected?expiresAtMs:NOW-1}:null,
    blockerCodes:['PUBLISHING_DISABLED']};
}

function read(accounts={},options={}){
  const responses={linkedin:linkedin(),youtube:youtube(),x:x(),...accounts};
  return readComposerVideo({siteOrigin:ORIGIN,now:()=>NOW,fetcher:async path=>{
    const value=responses[path.split('/')[3]];
    if(value instanceof Error)throw value;
    return Response.json(value);
  },...options});
}

test('reads only three same-origin readiness endpoints and exposes no raw IDs or grants',async()=>{
  const calls=[];
  const result=await read({}, {fetcher:async(path,{method,body,credentials,redirect,cache,headers})=>{
    calls.push({path,method,body,credentials,redirect,cache,planner:headers['X-Planner-Request']});
    return Response.json({linkedin:linkedin(),youtube:youtube(),x:x()}[path.split('/')[3]]);
  }});
  assert.deepEqual(calls,['linkedin','youtube','x'].map(id=>({path:'/api/providers/'+id+'/oauth/readiness',
    method:'GET',body:undefined,credentials:'same-origin',redirect:'error',cache:'no-store',planner:'1'})));
  assert.deepEqual(result,{linkedin:ready,youtube:ready,x:xProfile});
});

test('missing YouTube media storage is distinct from profile-only approval',async()=>{
  for(const stage of ['linked','ready']){
    const data={...youtube(stage,false),mediaUnavailable:true};
    assert.deepEqual((await read({youtube:data})).youtube,{state:'storage'});
  }
});

test('profile-only access differs from private or public upload and from publishing',async()=>{
  const unnamed=x();
  delete unnamed.connection.username;
  assert.deepEqual(await read({linkedin:linkedin('linked',false),youtube:youtube('linked',false),x:unnamed}),
    {linkedin:profile,youtube:profile,x:profile});
  const publicUpload=youtube();
  publicUpload.capabilities.publishing=true;
  publicUpload.blockerCodes=['TOKEN_REFRESH_UNAVAILABLE'];
  assert.deepEqual((await read({youtube:publicUpload})).youtube,ready);
});

test('login and setup are distinct, X always retains the manual editor without a valid profile',async()=>{
  for(const [stage,xStage,state] of [['ready','not_connected',login],['not_configured','not_configured',setup],
    ['expired','expired',renew],['disconnected','not_connected',login]]){
    const channel=youtube(stage);
    channel.uploadPolicy.reconnect=true;
    assert.deepEqual(await read({linkedin:linkedin(stage),youtube:channel,x:x(xStage)}),{linkedin:state,youtube:state,x:manual});
  }
});

test('expiry is evaluated after all reads without preserving stale labels or access times',async()=>{
  assert.deepEqual(await read({}, {now:()=>expiresAtMs}),{linkedin:renew,youtube:renew,x:manual});
});

test('failed reads, malformed status and contradictory grants fail independently',async()=>{
  const malformed=x();
  malformed.connection.username='<private>';
  assert.deepEqual(await read({linkedin:Error('offline'),x:malformed}),{linkedin:unknown,youtube:ready,x:manual});
  const blocked=youtube();
  blocked.blockerCodes.push('ACCOUNT_TARGET_UNCONFIRMED');
  assert.deepEqual(await read({youtube:blocked}),{linkedin:ready,youtube:unknown,x:xProfile});
  assert.deepEqual(await read({linkedin:{...linkedin(),token:'private'},youtube:Error('offline'),x:Error('offline')}),
    {linkedin:unknown,youtube:unknown,x:manual});
});

test('invalid origins and cancelled requests do not start reads or return linked data',async()=>{
  let calls=0;
  for(const options of [{signal:AbortSignal.abort()},{siteOrigin:'http://localhost'}]){
    assert.deepEqual(await read({}, {...options,fetcher:async()=>{calls++;}}),{linkedin:unknown,youtube:unknown,x:manual});
  }
  assert.equal(calls,0);
});
