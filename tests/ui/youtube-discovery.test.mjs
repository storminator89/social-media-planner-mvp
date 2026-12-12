import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createYouTubeConnectionClient,createYouTubeConnectionController,normalizeYouTubeReadiness,
  offersYouTubeLogin,renderYouTubeConnection
} from '../../public/youtube-connection.js';
import {readQueueVideoLogins,startQueueVideoLogin} from '../../public/queue-login-video.js';
import {CHANNEL,NOW,ORIGIN,flush,readiness,response} from './youtube-fixtures.mjs';

function discovery() {
  const account=readiness('ready');
  account.uploadPolicy.reconnect=true;
  return {...account,targetConfirmed:false,expectedChannelId:null,channelSelection:'google',
    blockerCodes:['TOKEN_REFRESH_UNAVAILABLE','PUBLISHING_DISABLED']};
}

function setup(account) {
  const calls=[];
  const base='/api/providers/youtube/oauth/';
  const params=new URLSearchParams({
    response_type:'code',redirect_uri:ORIGIN+base+'callback',state:'S'.repeat(43),nonce:'N'.repeat(43),
    client_id:'123-test.apps.googleusercontent.com',scope:account.requiredScopes.join(' '),
    code_challenge:'C'.repeat(43),code_challenge_method:'S256',access_type:'online',
    include_granted_scopes:'false',prompt:'select_account'
  });
  const url='https://accounts.google.com/o/oauth2/v2/auth?'+params;
  const fetcher=async(path,{method,body})=>{
    calls.push([method,path,body?JSON.parse(body):null]);
    if(path===base+'readiness')return response(account);
    if(path===base+'start')return response({authorizationUrl:url,expiresAtMs:NOW+60000});
    throw Error('Unexpected request');
  };
  return {calls,url,options:{fetcher,siteOrigin:ORIGIN,now:()=>NOW}};
}

test('first login offers channel choice at Google without claiming a target or enabling uploads',async t=>{
  const account=discovery();
  const {options,calls,url}=setup(account);
  const navigations=[];
  const controller=createYouTubeConnectionController({...options,client:createYouTubeConnectionClient(options),
    navigate:href=>navigations.push(href)});
  t.after(()=>controller.destroy());
  controller.show();
  await flush();
  assert.deepEqual(controller.snapshot.readiness,account);
  const html=renderYouTubeConnection(controller.snapshot);
  assert.match(html,/Kanal bei Google auswählen/);
  assert.match(html,/data-youtube-start >/);
  assert.doesNotMatch(html,/data-youtube-upload|data-youtube-disconnect|data-account-plan|youtube-target/);
  assert.deepEqual(calls,[['GET','/api/providers/youtube/oauth/readiness',null]]);
  assert.deepEqual(navigations,[]);
  await controller.start();
  assert.deepEqual(calls.slice(1),[['POST','/api/providers/youtube/oauth/start',{accountType:'channel'}]]);
  assert.deepEqual(navigations,[url]);
  assert.doesNotMatch(renderYouTubeConnection(controller.snapshot),/data-youtube-upload/);
});

test('selection is an explicit exception only for an unpinned ready account',()=>{
  for(const stage of ['ready','not_configured','error','linked','expired','disconnected']){
    const account=readiness(stage);
    assert.deepEqual(normalizeYouTubeReadiness(account),account);
    const invalid={...account,channelSelection:'google'};
    assert.throws(()=>normalizeYouTubeReadiness(invalid));
    assert.equal(offersYouTubeLogin(invalid),false);
  }
  for(const mutate of [
    a=>delete a.channelSelection,a=>a.channelSelection=undefined,a=>a.channelSelection='manual',
    a=>a.expectedChannelId=CHANNEL,a=>a.targetConfirmed=true,a=>a.stage='not_configured',
    a=>a.capabilities.accountVerification=false,a=>a.capabilities.initiation=false,
    a=>a.capabilities.mediaIngest=true,a=>a.capabilities.privateUpload=true,
    a=>a.capabilities.publishing=true,a=>a.canDisconnect=true,a=>a.connection=readiness().connection,
    a=>a.blockerCodes.push('ACCOUNT_TARGET_UNCONFIRMED'),a=>a.unexpected=true
  ]){
    const value=discovery();
    mutate(value);
    assert.throws(()=>normalizeYouTubeReadiness(value),String(mutate));
    assert.equal(offersYouTubeLogin(value),false,String(mutate));
  }
});

test('queue starts channel discovery and waits for a verified linked response to offer upload',async()=>{
  const account=discovery();
  const {options,calls,url}=setup(account);
  assert.deepEqual(await readQueueVideoLogins(options,['youtube']),{youtube:'start'});
  assert.equal(await startQueueVideoLogin('youtube',options),url);
  assert.deepEqual(calls.map(c=>c[0]),['GET','GET','POST']);
  assert.deepEqual(calls[2][2],{accountType:'channel'});
  account.blockerCodes.push('PRIVATE_UPLOAD_DISABLED');
  assert.deepEqual(await readQueueVideoLogins(options,['youtube']),{});
  await assert.rejects(startQueueVideoLogin('youtube',options));
  delete account.channelSelection;
  account.blockerCodes=[];
  await assert.rejects(startQueueVideoLogin('youtube',options));
  assert.equal(calls.filter(c=>c[0]==='POST').length,1);
  const linked=readiness('linked');
  assert.deepEqual(await readQueueVideoLogins(setup(linked).options,['youtube']),{youtube:'linked'});
  const html=renderYouTubeConnection({phase:'ready',readiness:normalizeYouTubeReadiness(linked)});
  assert.match(html,/data-youtube-upload/);
  assert.doesNotMatch(html,/Kanal bei Google auswählen|data-youtube-start/);
});
