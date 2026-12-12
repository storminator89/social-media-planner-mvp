import {beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {checkSetup} from '../../scripts/check-setup.mjs';
import {exampleEnv} from './fixture.mjs';

const providers=['facebook','instagram','linkedin','youtube','bluesky','mastodon','threads','pinterest','reddit','tiktok','x'];
const callback=(env,path)=>env.TAKT_SITE_ORIGIN+'/api/providers/'+path+'/oauth/callback';

beforeEach(t=>{
  const blocked=t.mock.method(globalThis,'fetch',async()=>{throw Error('Network disabled during setup checks');});
  t.after(()=>assert.equal(blocked.mock.callCount(),0,'Preflight must never contact a provider'));
});

async function report(env,ids){
  const rows=await checkSetup(env,ids);
  assert.deepEqual(rows.map(row=>row.id).sort(),[...(ids??providers)].sort());
  for(const row of rows){
    assert.ok(Array.isArray(row.issues)&&row.issues.every(issue=>typeof issue==='string'&&issue.trim()));
    assert.ok(Array.isArray(row.callbacks));
  }
  return Object.fromEntries(rows.map(row=>[row.id,row]));
}

function expectStatus(row,login,delivery){
  assert.equal(row.login,login,row.id+' login');
  assert.equal(row.delivery,delivery,row.id+' delivery');
}

test('all eleven configured logins use canonical callbacks without attempting authorization',async()=>{
  const env=exampleEnv('https://team.example','custom-team');
  const rows=await report(env);
  for(const id of providers){
    expectStatus(rows[id],true,id!=='x');
    const paths=id==='mastodon'?['mastodon','mastodon/publishing']:[id==='facebook'?'meta':id];
    assert.deepEqual([...rows[id].callbacks].sort(),paths.map(path=>callback(env,path)).sort(),id);
  }
  const output=JSON.stringify(rows);
  for(const [name,value] of Object.entries(env)){
    if(name.endsWith('_SECRET'))assert.ok(!output.includes(value),name);
    if(name.endsWith('_KEYRING_JSON'))assert.ok(!output.includes(JSON.parse(value).keys.k1),name);
  }
});

test('direct Instagram stays separate from Facebook, Page discovery uses Meta when direct login is off',async()=>{
  const env=exampleEnv(), ids=['facebook','instagram'];
  const solo=await report({...env,TAKT_META_CONFIGURATION:undefined,TAKT_META_APP_SECRET:undefined,TAKT_META_KEYRING_JSON:undefined},ids);
  expectStatus(solo.facebook,false,false);
  expectStatus(solo.instagram,true,true);
  assert.deepEqual(solo.instagram.callbacks,[callback(env,'instagram')]);
  const broken=await report({...env,TAKT_INSTAGRAM_CLIENT_ID:'invalid'},ids);
  expectStatus(broken.facebook,true,true);
  expectStatus(broken.instagram,false,false);
  assert.ok(broken.instagram.issues.length);
  const viaPage=await report({...env,TAKT_INSTAGRAM_LOGIN_ENABLED:'false'},ids);
  for(const id of ids){
    expectStatus(viaPage[id],true,true);
    assert.deepEqual(viaPage[id].callbacks,[callback(env,'meta')]);
  }
});

test('a pinned Facebook Page only authorizes Instagram if the grant includes a target',async()=>{
  const env=exampleEnv();
  const page={...JSON.parse(env.TAKT_META_CONFIGURATION),pageId:'1234'};
  const pin=instagramAccountId=>JSON.stringify({...page,instagramAccountId});
  const facebookOnly=await report({...env,TAKT_INSTAGRAM_LOGIN_ENABLED:'false',
    TAKT_META_CONFIGURATION:pin(null)},['facebook','instagram']);
  expectStatus(facebookOnly.facebook,true,true);
  expectStatus(facebookOnly.instagram,false,false);
  assert.ok(facebookOnly.instagram.issues.length);
  // An explicit Instagram target retains the Meta grant even if direct login is also enabled.
  const linked=await report({...env,TAKT_META_CONFIGURATION:pin('5678')},['instagram']);
  expectStatus(linked.instagram,true,true);
  assert.deepEqual(linked.instagram.callbacks,[callback(env,'meta')]);
});

test('a working legacy Bluesky pin suppresses OAuth for its configured owner',async()=>{
  const env={...exampleEnv(),TAKT_BLUESKY_ENABLED:'true',TAKT_BLUESKY_OWNER_ID:'legacy-owner',
    TAKT_BLUESKY_DID:'did:plc:'+'a'.repeat(24),TAKT_BLUESKY_PDS_ORIGIN:'https://test.demo.host.bsky.network',
    TAKT_BLUESKY_HANDLE:'legacy.bsky.social',TAKT_BLUESKY_APP_PASSWORD:'test-demo-here-only'};
  const rows=await report(env,['bluesky','linkedin']);
  expectStatus(rows.bluesky,false,false);
  assert.ok(rows.bluesky.issues.length);
  assert.doesNotMatch(JSON.stringify(rows),/legacy-owner|legacy\.bsky\.social|test-demo-here-only/);
  expectStatus(rows.linkedin,true,true);
  const oauth=await report({...env,TAKT_BLUESKY_ENABLED:'false'},['bluesky']);
  expectStatus(oauth.bluesky,true,true);
});

test('bad credentials and disabled login affect only the responsible provider',async()=>{
  const env=exampleEnv();
  for(const [id,key,value] of [
    ['pinterest','TAKT_PINTEREST_CLIENT_ID','invalid client id'],
    ['threads','TAKT_THREADS_CLIENT_SECRET','invalid secret sentinel'],
    ['reddit','TAKT_REDDIT_USER_AGENT','bad-agent'],
    ['linkedin','TAKT_LINKEDIN_ENABLED','false'],
  ]){
    const rows=await report({...env,[key]:value});
    for(const other of providers)expectStatus(rows[other],other!==id,other!==id&&other!=='x');
    assert.ok(rows[id].issues.length,id);
    if(value!=='false')assert.ok(!JSON.stringify(rows).includes(value),key);
  }
});

test('a missing or unusable keyring blocks just the logins that depend on it',async()=>{
  for(const [key,affected] of [
    ['TAKT_SOCIAL_KEYRING_JSON',['threads','pinterest','reddit','tiktok','instagram']],
    ['TAKT_TOKEN_KEYRING_JSON',['linkedin','youtube']],
    ['TAKT_BLUESKY_KEYRING_JSON',['bluesky']],
  ]){
    const env=exampleEnv();
    if(key==='TAKT_BLUESKY_KEYRING_JSON')env[key]='not-a-keyring';
    else delete env[key];
    const rows=await report(env);
    for(const id of providers){
      expectStatus(rows[id],!affected.includes(id),!affected.includes(id)&&id!=='x');
      if(affected.includes(id))assert.ok(rows[id].issues.length,id);
    }
    assert.ok(!JSON.stringify(rows).includes('not-a-keyring'));
  }
});

test('profile access alone does not promise publishing or upload',async()=>{
  const env=exampleEnv();
  for(const key of Object.keys(env)){
    if(key.endsWith('_PUBLISHING_ENABLED')||key.endsWith('_UPLOAD_ENABLED'))env[key]='false';
  }
  const rows=await report(env);
  for(const id of providers)expectStatus(rows[id],true,false);
});

test('media prerequisites gate only their respective delivery paths',async()=>{
  const env={...exampleEnv(),TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED:'false',TAKT_TIKTOK_MEDIA_ORIGIN:'http://media.example'};
  const rows=await report(env,['facebook','instagram','tiktok']);
  expectStatus(rows.facebook,true,true);
  expectStatus(rows.instagram,true,false);
  expectStatus(rows.tiktok,true,false);
});

test('foreign redirect URIs never replace the canonical callback or leak into diagnostics',async()=>{
  for(const id of ['linkedin','youtube']){
    const env=exampleEnv(),key='TAKT_'+id.toUpperCase()+'_CONFIGURATION';
    const redirectUri='https://invalid.example/callback?token=private-sentinel';
    env[key]=JSON.stringify({...JSON.parse(env[key]),redirectUri});
    const rows=await report(env,['linkedin','youtube']);
    expectStatus(rows[id],false,false);
    expectStatus(rows[id==='linkedin'?'youtube':'linkedin'],true,true);
    assert.ok(rows[id].issues.length);
    assert.doesNotMatch(JSON.stringify(rows),/invalid\.example|private-sentinel/);
  }
});

test('X requires explicit cost approval for profile login and never offers automatic delivery',async()=>{
  const env=exampleEnv();
  const policy=JSON.parse(env.TAKT_X_ACCESS_POLICY);
  for(const changes of [{apiCostsApproved:false},{clientId:'unrelated-client'}]){
    const rows=await report({...env,TAKT_X_ACCESS_POLICY:JSON.stringify({...policy,...changes})},['x']);
    expectStatus(rows.x,false,false);
    assert.ok(rows.x.issues.length);
  }
  for(const key of Object.keys(env))if(key.startsWith('TAKT_X_'))delete env[key];
  const {x}=await report(env,['x']);
  expectStatus(x,false,false);
  assert.deepEqual(x.issues,[],'the manual editor does not require API credentials');
});

test('invalid DNS labels cannot be used even if every callback exactly matches that site',async()=>{
  for(const origin of ['https://invalid..example','https://test._.example','https://-.example']){
    const rows=await report(exampleEnv(origin));
    for(const row of Object.values(rows)){
      expectStatus(row,false,false);
      assert.deepEqual(row.callbacks,[]);
      assert.ok(row.issues.length,row.id);
    }
  }
});

test('an invalid site origin blocks every login without returning unsafe callback URLs',async()=>{
  for(const origin of ['http://planner.example','https://planner.example/?private-sentinel','https://private-sentinel@planner.example']){
    const rows=await report({...exampleEnv(),TAKT_SITE_ORIGIN:origin});
    for(const row of Object.values(rows)){
      expectStatus(row,false,false);
      assert.deepEqual(row.callbacks,[]);
      assert.ok(row.issues.length,row.id);
    }
    assert.doesNotMatch(JSON.stringify(rows),/private-sentinel/);
  }
});

test('Google can choose the first YouTube channel without a preconfigured channel ID',async()=>{
  const env=exampleEnv();
  const {expectedChannelId,approvedTargetChannel,...common}=JSON.parse(env.TAKT_YOUTUBE_CONFIGURATION);
  const automatic={...common,channelSelection:'google',approvedChannelSelection:true};
  const check=async(input,flags={})=>(await report({...env,...flags,TAKT_YOUTUBE_CONFIGURATION:JSON.stringify(input)},['youtube'])).youtube;
  expectStatus(await check(automatic),true,true);
  expectStatus(await check(automatic,{TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED:'false'}),true,false);
  expectStatus(await check({...automatic,expectedChannelId,approvedTargetChannel}),false,false);
  expectStatus(await check({...automatic,approvedChannelSelection:false}),false,false);
});
