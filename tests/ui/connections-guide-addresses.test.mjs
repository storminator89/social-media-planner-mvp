import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {guideAddresses,guideOrigin} from '../../public/account-guide-addresses.js';
import {checkSetup} from '../../scripts/check-setup.mjs';
import {exampleEnv} from '../setup/fixture.mjs';

const origin='https://team-2.planner.example';
const services={
  facebook:['meta'],instagram:['instagram'],linkedin:['linkedin'],youtube:['youtube'],
  mastodon:['mastodon','mastodon/publishing'],bluesky:['bluesky'],threads:['threads'],
  pinterest:['pinterest'],reddit:['reddit'],tiktok:['tiktok'],x:['x']
};
const addresses=Object.fromEntries(Object.entries(services).map(([id,paths])=>[
  id,paths.map(service=>origin+'/api/providers/'+service+'/oauth/callback')
]));

test('all eleven registration addresses agree with the offline CLI, including both Mastodon grants',()=>{
  const cli=fileURLToPath(new URL('../../scripts/check-setup.mjs',import.meta.url));
  const output=execFileSync(process.execPath,[cli,'--callbacks',origin,'--json'],{encoding:'utf8',env:{},timeout:15000});
  assert.deepEqual(JSON.parse(output),{offline:true,callbacks:addresses});
  for (const [id,urls] of Object.entries(addresses)) {
    assert.deepEqual(guideAddresses(id,origin),urls);
    assert.deepEqual(guideAddresses(id,origin,'direct'),urls);
    guideAddresses(id,origin).reverse().push('other');
    assert.deepEqual(guideAddresses(id,origin),urls);
  }
});

test('the configured Instagram route selects the same callback in the guide and the credential check',async t=>{
  const network=t.mock.method(globalThis,'fetch',async()=>assert.fail('unexpected network request'));
  const env=exampleEnv(origin);
  const meta=JSON.parse(env.TAKT_META_CONFIGURATION);
  for (const [patch,route] of [
    [{},'direct'],
    [{TAKT_INSTAGRAM_LOGIN_ENABLED:'false'},'facebook'],
    [{TAKT_META_CONFIGURATION:JSON.stringify({...meta,pageId:'1234',instagramAccountId:'5678'})},'facebook']
  ]) {
    const [instagram,facebook]=await checkSetup({...env,...patch},['instagram','facebook']);
    assert.deepEqual(instagram.callbacks,guideAddresses('instagram',origin,route));
    assert.deepEqual(instagram.callbacks,addresses[route==='direct'?'instagram':'facebook']);
    assert.deepEqual(facebook.callbacks,addresses.facebook);
  }
  assert.equal(network.mock.callCount(),0);
});

test('the shared origin check accepts only canonical public HTTPS origins within the CLI limits',async()=>{
  const label='a'.repeat(63);
  const longest='https://'+[label,label,label,'b'.repeat(53)].join('.');
  assert.equal(longest.length,253);
  for (const value of [origin,'https://a.b','https://xn--bcher-kva.example',longest]) {
    assert.equal(guideOrigin(value),true);
    assert.deepEqual(guideAddresses('facebook',value),[value+'/api/providers/meta/oauth/callback']);
  }
  for (const value of [null,undefined,123,{},new URL(origin),'',origin+'/',origin+'/path',origin+'?code=sensitive',
    origin+'#fragment',origin+':443',origin+':8443',origin+'.',' '+origin,origin+'\n',longest+'x',
    'https://'+label+'a.example','https://-bad.example','https://bad-.example','https://bad_name.example',
    'https://bad..example','https://host','https://user:pass@team.example','http://team.example',
    'https://BÜCHER.example','https://TEAM.example','https://127.0.0.1','https://[::1]',
    ...['localhost','local','internal','lan','home'].map(tld=>'https://team.'+tld)]) {
    assert.equal(guideOrigin(value),false);
    assert.deepEqual(guideAddresses('instagram',value,'facebook'),[]);
    assert.deepEqual(guideAddresses('mastodon',value),[]);
    const [row]=await checkSetup({TAKT_SITE_ORIGIN:value},['x']);
    assert.deepEqual(row.callbacks,[]);
    assert.deepEqual(row.issues,['TAKT_SITE_ORIGIN']);
  }
});

test('unknown service IDs or route arguments cannot supply a callback path',()=>{
  for (const id of [null,undefined,{},['reddit'],'meta','mastodon/publishing','__proto__','constructor',
    'Facebook','instagram-direct','instagram/../meta','instagram?redirect=other','x#target']) {
    assert.deepEqual(guideAddresses(id,origin),[]);
  }
  for (const id of Object.keys(services)) {
    if (id!=='instagram') assert.deepEqual(guideAddresses(id,origin,'facebook'),[]);
    for (const route of [null,false,{},['direct'],'','start','instagram','meta','/facebook']) {
      assert.deepEqual(guideAddresses(id,origin,route),[]);
    }
  }
});
