import {beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {accountContract} from '../../scripts/account-contracts.mjs';
import {readLinkedInRuntimeConfiguration} from '../../modules/oauth/runtime-config.mjs';
import {readYouTubeRuntimeConfiguration} from '../../modules/youtube/runtime-config.mjs';
import {YOUTUBE_DISCOVERY_TARGET} from '../../modules/oauth/youtube-contract.mjs';
import {resolveMetaOAuthRuntime} from '../../modules/meta/oauth-contract.mjs';
import {configuration as mastodonProfile} from '../../modules/mastodon/oauth.mjs';
import {configuration as mastodonWriting} from '../../modules/mastodon/publishing-oauth.mjs';
import {readXRuntime} from '../../modules/oauth/x/http-router.mjs';
import {hostedXPolicy} from '../../modules/oauth/x/access-policy.mjs';
import {guideAddresses} from '../../public/account-guide-addresses.js';
import {exampleEnv} from './fixture.mjs';

const site={siteId:'studio_3-nord',origin:'https://studio.example'};
const fixture=exampleEnv(site.origin,site.siteId);
const key=id=>'TAKT_'+id.toUpperCase()+'_CONFIGURATION';
const config=id=>JSON.parse(accountContract(id,site)[key(id)]);

beforeEach(t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});
  t.after(()=>assert.equal(fetch.mock.callCount(),0));
});

test('only the requested JSON settings are returned and every approval starts disabled',()=>{
  for(const id of ['linkedin','youtube','meta','mastodon','x']){
    const result=accountContract(id,{...site,clientId:'ignored',ownerId:'ignored',apiCostsApproved:true});
    assert.equal(Object.getPrototypeOf(result),Object.prototype);
    assert.deepEqual(Object.keys(result).sort(),[key(id),...(id==='x'?['TAKT_X_ACCESS_POLICY']:[])].sort());
    for(const text of Object.values(result)){
      assert.equal(typeof text,'string');
      assert.doesNotMatch(text,/ignored|secret|keyring|token/i);
      assert.ok(Object.values(JSON.parse(text)).every(value=>typeof value==='string'||value===false));
    }
    const data=config(id);
    assert.equal(data.siteId,site.siteId);
    assert.equal(data.siteOrigin,site.origin);
    if(id!=='mastodon')assert.equal(data.redirectUri,guideAddresses(id==='meta'?'facebook':id,site.origin)[0]);
    if(['linkedin','youtube','x'].includes(id))assert.equal(data.clientId,'');
  }
});

test('unknown contract names and unsafe origins or site IDs do not create settings',()=>{
  for(const id of ['facebook','instagram','threads','__proto__','constructor','X',null]){
    assert.equal(accountContract(id,site),null);
  }
  for(const origin of ['http://studio.example','https://studio.example/path','https://user@studio.example','https://studio.local']){
    assert.equal(accountContract('linkedin',{...site,origin}),null);
  }
  for(const siteId of ['',null,'bad\nname','a'.repeat(101)]){
    assert.equal(accountContract('mastodon',{...site,siteId}),null);
  }
});

test('LinkedIn requires all personal-account confirmations after the client ID is supplied',async()=>{
  const data=config('linkedin');
  data.clientId='fixture-client';
  const read=()=>readLinkedInRuntimeConfiguration({...fixture,TAKT_LINKEDIN_CONFIGURATION:JSON.stringify(data)});
  for(const field of ['reviewedSiteIdentity','reviewedNonceContract','approvedPersonalAccount']){
    assert.equal(data[field],false);
    assert.equal((await read()).ready,false);
    data[field]=true;
  }
  assert.equal((await read()).ready,true);
});

test('Google discovery requires separate approval before channel selection and before uploads',async()=>{
  const data=config('youtube');
  assert.equal(data.channelSelection,'google');
  assert.ok(!Object.hasOwn(data,'expectedChannelId')&&!Object.hasOwn(data,'approvedTargetChannel'));
  data.clientId='123456-fixture.apps.googleusercontent.com';
  const read=()=>readYouTubeRuntimeConfiguration({...fixture,TAKT_YOUTUBE_CONFIGURATION:JSON.stringify(data)});
  for(const field of ['reviewedSiteIdentity','reviewedGoogleWebContract','approvedChannelSelection']){
    assert.equal(data[field],false);
    assert.equal((await read()).ready,false);
    data[field]=true;
  }
  const initial=await read();
  assert.equal(initial.configuration.expectedChannelId,YOUTUBE_DISCOVERY_TARGET);
  assert.equal(initial.privateUploads,false);
  assert.equal(initial.publicUploads,false);
  data.reviewedCloudUploadContract=true;
  assert.equal((await read()).privateUploads,true);
});

test('Meta discovers Pages after the App and Login configuration IDs have been supplied',async()=>{
  const data=config('meta');
  assert.equal(data.appId,'');
  assert.equal(data.loginConfigId,'');
  assert.ok(!Object.hasOwn(data,'pageId')&&!Object.hasOwn(data,'instagramAccountId'));
  const DB={prepare:assert.fail,batch:assert.fail};
  const read=()=>resolveMetaOAuthRuntime({...fixture,DB,TAKT_META_CONFIGURATION:JSON.stringify(data)},site.origin);
  assert.equal(await read(),null);
  data.appId='123456';
  data.loginConfigId='654321';
  assert.equal((await read()).config.discoverPages,true);
});

test('one Mastodon configuration yields the two expected consent callbacks',()=>{
  const data=config('mastodon');
  assert.equal(data.instance,'https://kanoa.de');
  assert.deepEqual([mastodonProfile(data).callback,mastodonWriting(data).callback],guideAddresses('mastodon',site.origin));
});

test('X uses a matching profile-only policy and requires explicit storage and cost approval',async()=>{
  const data=config('x'),policy=JSON.parse(accountContract('x',site).TAKT_X_ACCESS_POLICY);
  assert.equal(policy.ownerId,'');
  assert.equal(policy.clientId,'');
  assert.equal(policy.offlineAccess,false);
  assert.equal(data.offlineAccess,false);
  data.clientId=policy.clientId='fixture_app';
  policy.ownerId='fixture-owner';
  const {configuration}=await readXRuntime({...fixture,TAKT_X_CONFIGURATION:JSON.stringify(data)},{profileOnly:true});
  assert.deepEqual(configuration.scopes,['tweet.read','users.read']);
  const read=()=>hostedXPolicy({...fixture,TAKT_X_ACCESS_POLICY:JSON.stringify(policy)},
    configuration,policy.ownerId,new URL(data.redirectUri));
  for(const field of ['profileAccess','storeCredentials','apiCostsApproved']){
    assert.equal(policy[field],false);
    assert.equal(await read(),null);
    policy[field]=true;
  }
  assert.equal(typeof await read(),'function');
});
