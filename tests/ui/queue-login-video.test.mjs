import test from 'node:test';
import assert from 'node:assert/strict';
import {readQueueVideoLogins,startQueueVideoLogin} from '../../public/queue-login-video.js';
import {NOW,ORIGIN,readiness as youtube} from './youtube-fixtures.mjs';
import {YOUTUBE_SCOPES} from '../../public/youtube-auth.js';

const providers = ['linkedin','youtube'];
const callbacks = {linkedin:'https://www.linkedin.com/oauth/v2/authorization',youtube:'https://accounts.google.com/o/oauth2/v2/auth'};
const paths = provider => '/api/providers/'+provider+'/oauth/';
const linkedinScopes = ['openid','profile','w_member_social'];
function ready(provider,stage='ready') {
  const account = youtube(stage);
  account.capabilities.initiation = stage!=='linked';
  if (stage==='expired') account.blockerCodes.push('CONNECTION_EXPIRED');
  if (stage==='disconnected') account.blockerCodes.push('CONNECTION_REMOVED');
  if (provider==='youtube') {
    account.uploadPolicy.reconnect = true;
    account.blockerCodes = account.blockerCodes.filter(code => code!=='PRIVATE_UPLOAD_DISABLED');
    return account;
  }
  const {capabilities,connection} = account;
  delete capabilities.mediaIngest;
  delete capabilities.privateUpload;
  capabilities.publishing = stage==='linked';
  if (connection) delete connection.channelId;
  return {schemaVersion:1,provider,stage,capabilities,connection,canDisconnect:account.canDisconnect,
    targetConfirmed:true,requiredScopes:linkedinScopes,authorizationUrl:null,
    blockerCodes:account.blockerCodes.filter(code => code.startsWith('CONNECTION_'))};
}

function authorize(provider) {
  const params = new URLSearchParams({response_type:'code',redirect_uri:ORIGIN+paths(provider)+'callback',
    state:'S'.repeat(43),nonce:'N'.repeat(43),...(provider==='linkedin'?
      {client_id:'client123',scope:linkedinScopes.join(' ')}:
      {client_id:'123-test.apps.googleusercontent.com',scope:YOUTUBE_SCOPES.join(' '),code_challenge:'C'.repeat(43),
        code_challenge_method:'S256',access_type:'online',include_granted_scopes:'false',prompt:'select_account'})});
  return {authorizationUrl:callbacks[provider]+'?'+params,expiresAtMs:NOW+60000};
}

function setup(accounts={},start=authorize) {
  const calls = [];
  const fetcher = async (path,options) => {
    const {method,credentials,redirect,cache,body,headers} = options;
    calls.push({method,path,...(body?{body:JSON.parse(body)}:{})});
    assert.equal(credentials,'same-origin');
    assert.equal(redirect,'error');
    assert.equal(cache,'no-store');
    assert.equal(headers['X-Planner-Request'],'1');
    const provider = providers.find(id => path.startsWith(paths(id)));
    if (path===paths(provider)+'readiness') return Response.json(accounts[provider]??ready(provider));
    if (path===paths(provider)+'start') return Response.json(start(provider));
    throw Error('Unexpected request');
  };
  return {calls,options:{fetcher,siteOrigin:ORIGIN,now:()=>NOW}};
}

test('reads only selected providers once, in isolation, and never starts login on read',async()=>{
  const {calls,options} = setup({linkedin:{provider:'linkedin',stage:'ready'}});
  assert.deepEqual(await readQueueVideoLogins(options,['unknown','youtube','youtube']),{youtube:'start'});
  assert.deepEqual(calls,[{method:'GET',path:paths('youtube')+'readiness'}]);
  assert.deepEqual(await readQueueVideoLogins(options,providers),{youtube:'start'});
  assert.deepEqual(calls.slice(1).map(call => call.method),['GET','GET']);
  assert.deepEqual(await readQueueVideoLogins(setup({linkedin:ready('linkedin','linked')}).options,providers),
    {linkedin:'linked',youtube:'start'});
});

test('older servers, profile-only and disabled upload settings do not advertise a login to publish',async()=>{
  const linkedin = ready('linkedin');
  linkedin.blockerCodes = ['PUBLISHING_DISABLED'];
  const {options,calls} = setup({linkedin,youtube:youtube('ready')});
  assert.deepEqual(await readQueueVideoLogins(options,providers),{});
  for (const id of providers) await assert.rejects(startQueueVideoLogin(id,options));
  assert.equal(calls.some(entry=>entry.method==='POST'),false);
  const channel = ready('youtube','expired');
  channel.uploadPolicy.reconnect = false;
  assert.deepEqual(await readQueueVideoLogins(setup({youtube:channel}).options,['youtube']),{});
});

test('unknown services, local origins and pre-cancelled attempts never initiate a request',async()=>{
  const {options,calls} = setup();
  for (const provider of ['__proto__','facebook','constructor']) await assert.rejects(startQueueVideoLogin(provider,options));
  for (const patch of [{siteOrigin:'http://localhost:3000'},{signal:AbortSignal.abort()}]) {
    assert.deepEqual(await readQueueVideoLogins({...options,...patch},providers),{});
    await assert.rejects(startQueueVideoLogin('youtube',{...options,...patch}));
  }
  assert.deepEqual(calls,[]);
});

for (const provider of providers) {
  test(provider+' requires a fresh confirmed and unexpired publication or upload grant on return',async()=>{
    const account = ready(provider,'linked');
    const {options,calls} = setup({[provider]:account});
    assert.deepEqual(await readQueueVideoLogins(options,[provider]),{[provider]:'linked'});
    await assert.rejects(startQueueVideoLogin(provider,options));
    account.connection.expiresAtMs = NOW;
    assert.deepEqual(await readQueueVideoLogins(options,[provider]),{});
    account.connection.expiresAtMs = NOW+10000;
    account.capabilities[provider==='youtube'?'privateUpload':'publishing'] = false;
    assert.deepEqual(await readQueueVideoLogins(options,[provider]),{});
    assert.ok(calls.every(call=>call.method==='GET'));
  });

  test(provider+' validates start after checking current connection and pins reconnect to its revision',async()=>{
    for (const stage of ['ready','expired','disconnected']) {
      const account = ready(provider,stage);
      if (account.connection) account.connection.revision = 8;
      const {options,calls} = setup({[provider]:account});
      assert.equal(await startQueueVideoLogin(provider,options),authorize(provider).authorizationUrl);
      const body = {accountType:provider==='youtube'?'channel':'personal'};
      if (stage!=='ready') Object.assign(body,{connectionId:account.connection.id,expectedRevision:8});
      assert.deepEqual(calls,[{method:'GET',path:paths(provider)+'readiness'},
        {method:'POST',path:paths(provider)+'start',body}]);
    }
  });

  test(provider+' refuses a cross-site callback, stale start or aborted request without retrying',async()=>{
    for (const change of ['origin','expiry','cancel']) {
      const control = new AbortController();
      const {options,calls} = setup({},id=>{
        const result = authorize(id);
        if (change==='origin') result.authorizationUrl=result.authorizationUrl.replace('planner.example','other.example');
        if (change==='expiry') result.expiresAtMs=NOW;
        if (change==='cancel') control.abort();
        return result;
      });
      await assert.rejects(startQueueVideoLogin(provider,{...options,signal:control.signal}));
      assert.deepEqual(calls.map(call=>call.method),['GET','POST']);
    }
  });
}
