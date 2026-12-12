import test from 'node:test';
import assert from 'node:assert/strict';
import {D1TestAdapter,fixtureCipher} from './support.mjs';
import {createProviderFixture} from './youtube-provider-fixture.mjs';
import {channelId,contextSnapshot,opaque} from '../../modules/providers/youtube-cipher.mjs';
import {createYouTubeDiscoveryConfiguration,createYouTubeOfflineConfiguration,GOOGLE_ISSUER,
  YOUTUBE_DISCOVERY_TARGET,YOUTUBE_REQUIRED_SCOPES} from '../../modules/oauth/youtube-contract.mjs';
import {YouTubeOAuthStateRepository} from '../../modules/oauth/youtube-state-repository.mjs';
import {createYouTubeConfidentialWebFlow,YOUTUBE_CHANNELS_ENDPOINT} from '../../modules/oauth/youtube-web-transport.mjs';

const clock=()=>1794000000000;
const selected='UC'+'aB_-12'.repeat(3)+'Z123';
const other='UC'+'B'.repeat(22);
const input={siteId:'test-site',siteOrigin:'https://planner.example',accountType:'channel',
  clientId:'123456789012-fixture.apps.googleusercontent.com',appConfigVersion:'v1',
  redirectUri:'https://planner.example/api/providers/youtube/oauth/callback'};

async function setup(t) {
  const db=new D1TestAdapter();
  t.after(()=>db.sql.close());
  const cipher=await fixtureCipher(), provider=await createProviderFixture({clock});
  const bindings=[];
  const options={clock,cipher,clientSecret:provider.clientSecret,transport:provider.transport,
    operatingContract:{issuer:GOOGLE_ISSUER,codeInjectionDefense:'pkce_s256_and_oidc_nonce',serverConfirmedWebContract:true},
    beforeExchange:async binding=>{bindings.push(binding);return true;}};
  const discovery=createYouTubeConfidentialWebFlow(db,await createYouTubeDiscoveryConfiguration(input),options);
  const pinned=createYouTubeConfidentialWebFlow(db,await createYouTubeOfflineConfiguration({...input,expectedChannelId:selected}),options);
  let count=0;
  async function begin(flow) {
    const trustedOwner='fixture-'+(++count),browserBinding=opaque();
    const attempt=await flow.begin(trustedOwner,browserBinding);
    provider.setAttempt(attempt);
    const query=new URLSearchParams({state:attempt.state,code:'fixture-authorization-code',iss:GOOGLE_ISSUER});
    return {trustedOwner,browserBinding,callbackUrl:input.redirectUri+'?'+query};
  }
  return {db,provider,bindings,discovery,pinned,begin};
}

test('only the OAuth verifier can be encrypted or opened before choosing a YouTube channel',async t=>{
  const db=new D1TestAdapter();
  t.after(()=>db.sql.close());
  const cipher=await fixtureCipher(),config=await createYouTubeDiscoveryConfiguration(input);
  const {siteId,provider,configFingerprint,contextFingerprint,expectedChannelId,redirectUri,scopeFingerprint,flowVersion}=config;
  const context={siteId,ownerId:'alice',provider,configFingerprint,contextFingerprint,expectedChannelId};
  const pkce={stateHash:'a'.repeat(64),browserBindingHash:'b'.repeat(64),nonceFingerprint:'c'.repeat(64),
    createdAtMs:clock(),expiresAtMs:clock()+300000,flowVersion,redirectUri,scopeFingerprint};
  assert.equal(expectedChannelId,YOUTUBE_DISCOVERY_TARGET);
  assert.equal(channelId(expectedChannelId),false);
  assert.throws(()=>contextSnapshot(context),{code:'CIPHER_CONTEXT_INVALID'});
  const verifier=opaque(), sealed=await cipher.seal('pkce',context,pkce,verifier);
  assert.equal(await cipher.open('pkce',context,pkce,sealed),verifier);
  const concrete={...context,expectedChannelId:selected};
  await assert.rejects(cipher.open('pkce',concrete,pkce,sealed),{code:'DECRYPTION_FAILED'});
  for (const invalid of ['','google-selected ','any',null,undefined]) {
    assert.throws(()=>new YouTubeOAuthStateRepository(db,{...config,cipher,clock,expectedChannelId:invalid}),{code:'STATE_CONFIG_INVALID'});
    await assert.rejects(cipher.seal('pkce',{...context,expectedChannelId:invalid},pkce,verifier),{code:'CIPHER_CONTEXT_INVALID'});
  }
  const token={connectionId:'test',revision:1,epoch:1,subject:'subject',channelId:selected,
    scopes:YOUTUBE_REQUIRED_SCOPES,expiresAtMs:clock()+60000};
  const session={connectionId:'test',authEpoch:1,operationId:'op',attemptId:'attempt',revision:1,mediaId:'file',
    mediaSha256:'d'.repeat(64),totalBytes:1000,mimeType:'video/mp4',operationFingerprint:'e'.repeat(64)};
  for (const [purpose,binding,value] of [['token',token,opaque()],
    ['session',session,'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=fixture']]) {
    const envelope=await cipher.seal(purpose,concrete,binding,value);
    await assert.rejects(cipher.open(purpose,context,binding,envelope),{code:'CIPHER_CONTEXT_INVALID'});
    await assert.rejects(cipher.seal(purpose,context,binding,value),{code:'CIPHER_CONTEXT_INVALID'});
  }
});

test('Google-selected attempt stays separate from a pinned login and returns only the verified channel',async t=>{
  const {db,provider,bindings,discovery,pinned,begin}=await setup(t);
  const context=await begin(discovery);
  const state=db.sql.prepare('SELECT expected_channel_id FROM planner_youtube_oauth_states').get();
  assert.equal(state.expected_channel_id,YOUTUBE_DISCOVERY_TARGET);
  assert.equal((await pinned.completeCallback(context)).status,'invalid_attempt');
  assert.equal((await discovery.completeCallback({...context,browserBinding:opaque()})).status,'invalid_attempt');
  assert.equal((await discovery.completeCallback({...context,trustedOwner:'other'})).status,'invalid_attempt');
  assert.equal(provider.requests.length,0);
  provider.options.channels={pageInfo:{totalResults:1,resultsPerPage:5},items:[{id:selected,snippet:{title:'private'}}]};
  const result=await discovery.completeCallback(context);
  assert.equal(result.status,'identity_verified');
  assert.equal(result.identity.channelId,selected);
  assert.equal(result.identity.subject,provider.subject);
  assert.equal(result.attemptBinding.expectedChannelId,YOUTUBE_DISCOVERY_TARGET);
  assert.deepEqual(bindings,[result.attemptBinding]);
  assert.equal(result.connected,false);
  assert.equal(result.publishing,false);
  assert.ok(!JSON.stringify(result).includes(provider.accessToken));
  assert.ok(!JSON.stringify(result).includes('private'));
  const request=provider.requests.at(-1);
  assert.equal(request.url,YOUTUBE_CHANNELS_ENDPOINT);
  assert.equal(new URL(request.url).search,'?part=id&mine=true');
  assert.equal(request.method,'GET');
  assert.equal((await discovery.completeCallback(context)).status,'invalid_attempt');
  assert.equal(provider.requests.length,4);
  const pinnedContext=await begin(pinned);
  assert.equal((await discovery.completeCallback(pinnedContext)).status,'invalid_attempt');
  provider.options.channels={items:[{id:other}]};
  assert.equal((await pinned.completeCallback(pinnedContext)).code,'YOUTUBE_CHANNEL_INVALID');
});

test('neither login mode accepts ambiguous channels, pagination, or inconsistent result counts',async t=>{
  const {discovery,pinned,provider,begin}=await setup(t);
  const items=[{id:selected}];
  const invalid=[
    {},{items:[]},{items:[...items,{id:other}]},{items:[...items,...items]},{items:[null]},{items:[{}]},
    ...[YOUTUBE_DISCOVERY_TARGET,'UCshort','YT'+'A'.repeat(22),selected+'\n',selected+'x',123,null,[selected]].map(id=>({items:[{id}]})),
    {items,nextPageToken:''},{items,prevPageToken:'before'},{items,previousPageToken:null},{items,error:{code:403}},
    ...[null,{},[],{totalResults:2,resultsPerPage:1},{totalResults:'1',resultsPerPage:5},
      ...[0,-1,'1',1.5,51,undefined].map(resultsPerPage=>({totalResults:1,resultsPerPage}))
    ].map(pageInfo=>({items,pageInfo}))
  ];
  for (const flow of [discovery,pinned]) {
    for (const response of invalid) {
      const before=provider.requests.length;
      provider.options.channels=response;
      const failed=await flow.completeCallback(await begin(flow));
      assert.equal(failed.code,'YOUTUBE_CHANNEL_INVALID',JSON.stringify(response));
      assert.equal(failed.status,'verification_failed');
      assert.equal(failed.retryAllowed,false);
      assert.equal(Object.hasOwn(failed,'accessToken'),false);
      assert.equal(provider.requests.length-before,4);
    }
    provider.options.channels={items};
    assert.equal((await flow.completeCallback(await begin(flow))).identity.channelId,selected);
  }
});
