import {beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {parseEnv} from 'node:util';
import {accountTemplate} from '../../scripts/account-template.mjs';
import {checkSetup} from '../../scripts/check-setup.mjs';
import {exampleEnv} from './fixture.mjs';

const origin='https://studio.example',siteId='new-studio';
const fixture=exampleEnv(origin,siteId);
const providers=['facebook','instagram','linkedin','youtube','bluesky','mastodon','threads','pinterest','reddit','tiktok','x'];
const fields=['TAKT_META_APP_SECRET','TAKT_LINKEDIN_CLIENT_SECRET','TAKT_YOUTUBE_CLIENT_SECRET',
  'TAKT_MASTODON_OWNER_ID','TAKT_REDDIT_USER_AGENT','TAKT_TIKTOK_MEDIA_ORIGIN',
  ...['INSTAGRAM','THREADS','PINTEREST','REDDIT','TIKTOK'].flatMap(id=>['TAKT_'+id+'_CLIENT_ID','TAKT_'+id+'_CLIENT_SECRET'])];
const approvals={
  LINKEDIN:['reviewedSiteIdentity','reviewedNonceContract','approvedPersonalAccount'],
  YOUTUBE:['reviewedSiteIdentity','reviewedGoogleWebContract','approvedChannelSelection','reviewedCloudUploadContract']
};

beforeEach(t=>{
  const network=t.mock.method(globalThis,'fetch',async()=>assert.fail('Unexpected provider request'));
  t.after(()=>assert.equal(network.mock.callCount(),0));
});

// Fill only operator input fields. Retain generated keyrings, callbacks, site
// identity, delivery flags and the first-login channel selection from the file.
function configured(options,approve=true) {
  const env=parseEnv(accountTemplate({origin,siteId,...options}));
  for (const key of fields) if (Object.hasOwn(env,key)) env[key]=fixture[key];
  for (const service of ['META','LINKEDIN','YOUTUBE']) {
    const key='TAKT_'+service+'_CONFIGURATION';
    if (!Object.hasOwn(env,key)) continue;
    const config=JSON.parse(env[key]),sample=JSON.parse(fixture[key]);
    for (const field of service==='META'?['appId','loginConfigId']:['clientId']) {
      assert.ok(Object.hasOwn(config,field));
      config[field]=sample[field];
    }
    for (const field of approvals[service]??[]) {
      assert.equal(config[field],false,key+'.'+field);
      // The fixture uses a pinned channel. Simulate a separate approval for Google selection.
      if (approve) config[field]=field==='approvedChannelSelection'?true:sample[field];
    }
    env[key]=JSON.stringify(config);
  }
  return env;
}

for (const [mode,options] of [
  ['defaults',{}],['delivery',{delivery:true}],['delivery via Facebook',{delivery:true,viaFacebook:true}]
]) test('new installation with operator inputs supports ten logins and free X · '+mode,async()=>{
  const env=configured(options);
  assert.equal(env.TAKT_SITE_ORIGIN,origin);
  assert.equal(env.TAKT_SITE_ID,siteId);
  assert.equal(env.TAKT_X_ENABLED,'false');
  assert.equal(JSON.parse(env.TAKT_X_ACCESS_POLICY).apiCostsApproved,false);
  assert.notEqual(env.TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED,'true');
  const youtube=JSON.parse(env.TAKT_YOUTUBE_CONFIGURATION);
  assert.equal(youtube.channelSelection,'google');
  assert.ok(!Object.hasOwn(youtube,'expectedChannelId') && !Object.hasOwn(youtube,'approvedTargetChannel'));
  const rows=await checkSetup(env);
  assert.deepEqual(rows.map(row=>row.id).sort(),[...providers].sort());
  for (const row of rows) {
    assert.equal(row.login,row.id!=='x',row.id+' login');
    assert.equal(row.delivery,options.delivery===true && row.id!=='x',row.id+' delivery');
    if (options.delivery || row.id==='x') assert.deepEqual(row.issues,[],row.id);
  }
  const route=options.viaFacebook?'meta':'instagram';
  assert.deepEqual(rows.find(row=>row.id==='instagram').callbacks,[origin+'/api/providers/'+route+'/oauth/callback']);
});

test('delivery does not authorize LinkedIn or Google contracts, and Google login alone cannot upload',async()=>{
  const ids=['linkedin','youtube'],options={ids,delivery:true};
  const unapproved=await checkSetup(configured(options,false),ids);
  assert.deepEqual(unapproved.map(row=>[row.login,row.delivery]),[[false,false],[false,false]]);
  const env=configured(options);
  const config=JSON.parse(env.TAKT_YOUTUBE_CONFIGURATION);
  env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify({...config,reviewedCloudUploadContract:false});
  const [youtube]=await checkSetup(env,['youtube']);
  assert.equal(youtube.login,true);
  assert.equal(youtube.delivery,false);
});

test('Instagram alone needs only the chosen app and keeps the configured callback',async()=>{
  for (const viaFacebook of [false,true]) {
    const ids=['instagram'];
    const env=configured({ids,viaFacebook,delivery:true});
    assert.equal(Object.hasOwn(env,'TAKT_META_CONFIGURATION'),viaFacebook);
    assert.equal(Object.hasOwn(env,'TAKT_INSTAGRAM_CLIENT_SECRET'),!viaFacebook);
    const [instagram]=await checkSetup(env,ids);
    assert.deepEqual([instagram.login,instagram.delivery],[true,true]);
    assert.deepEqual(instagram.callbacks,[origin+'/api/providers/'+(viaFacebook?'meta':'instagram')+'/oauth/callback']);
  }
});

test('individual provider templates include their own runtime dependencies without relying on another selection',async()=>{
  for (const id of providers.filter(id=>id!=='instagram')) {
    const ids=[id];
    const [row]=await checkSetup(configured({ids,delivery:true}),ids);
    assert.deepEqual([row.id,row.login,row.delivery,row.issues],[id,id!=='x',id!=='x',[]]);
  }
});

test('checking an empty template points to exact nested inputs without printing operator data',async()=>{
  const env=parseEnv(accountTemplate({origin,siteId,delivery:true}));
  const marker='do-not-echo-operator-data';
  const config=JSON.parse(env.TAKT_META_CONFIGURATION);
  env.TAKT_META_CONFIGURATION=JSON.stringify({...config,[marker]:marker});
  env.TAKT_X_ENABLED='true';
  const rows=await checkSetup(env);
  const fields={
    facebook:['TAKT_META_CONFIGURATION.appId','TAKT_META_CONFIGURATION.loginConfigId','TAKT_META_APP_SECRET'],
    linkedin:['TAKT_LINKEDIN_CONFIGURATION.clientId','TAKT_LINKEDIN_CONFIGURATION.reviewedNonceContract'],
    youtube:['TAKT_YOUTUBE_CONFIGURATION.clientId','TAKT_YOUTUBE_CONFIGURATION.approvedChannelSelection'],
    tiktok:['TAKT_TIKTOK_MEDIA_ORIGIN'],
    x:['TAKT_X_ACCESS_POLICY.apiCostsApproved','TAKT_X_ACCESS_POLICY.ownerId','TAKT_X_CONFIGURATION.clientId']
  };
  for(const [id,keys] of Object.entries(fields)){
    const row=rows.find(item=>item.id===id);
    assert.equal(row.login,false);
    for(const key of keys)assert.ok(row.issues.includes(key),key);
  }
  assert.ok(!JSON.stringify(rows).includes(marker));
  assert.ok(!JSON.stringify(rows).includes(JSON.parse(env.TAKT_META_KEYRING_JSON).keys.k1));
});

test('the setup check distinguishes a pinned YouTube target from first-login selection',async()=>{
  const env=exampleEnv(origin,siteId);
  const key='TAKT_YOUTUBE_CONFIGURATION';
  const config=JSON.parse(env[key]);
  env[key]=JSON.stringify({...config,expectedChannelId:'',approvedTargetChannel:false});
  const [row]=await checkSetup(env,['youtube']);
  assert.ok(row.issues.includes(key+'.expectedChannelId'));
  assert.ok(row.issues.includes(key+'.approvedTargetChannel'));
  assert.ok(!row.issues.includes(key+'.approvedChannelSelection'));
});

test('Facebook-only discovery never promises a dedicated Instagram login',async()=>{
  const ids=['facebook','instagram'];
  const env=configured({ids,viaFacebook:true});
  const [facebook,instagram]=await checkSetup(env,ids);
  assert.equal(facebook.login,true);
  assert.equal(instagram.login,false);
  assert.equal(instagram.delivery,false);
  assert.ok(instagram.issues.includes('TAKT_META_PUBLISHING_ENABLED'));
  assert.ok(instagram.issues.includes('TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED'));
  const [direct]=await checkSetup(configured({ids}),['instagram']);
  assert.equal(direct.login,true);
  assert.equal(direct.delivery,false);
});
