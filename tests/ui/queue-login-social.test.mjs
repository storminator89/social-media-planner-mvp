import test from 'node:test';
import assert from 'node:assert/strict';
import {readQueueSocialLogins,startQueueSocialLogin} from '../../public/queue-login-social.js';

const siteOrigin = 'https://planner.example';
const time = 1796000000000;
const shared = '/api/providers/social/readiness';
const endpoint = provider => '/api/providers/'+provider+'/oauth/';
const bluesky = endpoint('bluesky')+'readiness';
const scopes = {
  threads:['https://threads.com/oauth/authorize','threads_basic,threads_content_publish'],
  tiktok:['https://www.tiktok.com/v2/auth/authorize/','user.info.basic,video.upload'],
  pinterest:['https://www.pinterest.com/oauth/','user_accounts:read,boards:read,boards:write,pins:read,pins:write'],
  reddit:['https://www.reddit.com/api/v1/authorize','identity read submit flair']
};
const all = [...Object.keys(scopes),'bluesky'];
const account = {id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,label:'@studio.example',expiresAtMs:time+60000};
const linked = {stage:'linked',connection:account};
const expired = {stage:'expired',connection:{...account,expiresAtMs:time-1}};
const renewable = {stage:'expired',connection:{...expired.connection,canRefresh:true}};
const row = (provider,patch) => ({provider,stage:'ready',connection:null,publishingEnabled:true,...patch});
const readiness = patch => ({providers:Object.keys(scopes).map(id => row(id,patch?.[id]))});
function authorize(provider) {
  const [base,scope] = scopes[provider] ?? ['https://bsky.social/oauth/authorize'];
  const params = provider === 'bluesky' ?
    new URLSearchParams({client_id:'https://public.example/bluesky-client-metadata.json',
      request_uri:'urn:ietf:params:oauth:request_uri:request_1'}) :
    new URLSearchParams({[provider === 'tiktok' ? 'client_key' : 'client_id']:'example123',scope,
      response_type:'code',redirect_uri:siteOrigin+endpoint(provider)+'callback',state:'B'.repeat(43)});
  if (provider === 'reddit') params.set('duration','permanent');
  return {authorizationUrl:base+'?'+params,expiresAtMs:time+300000};
}

function harness(patch = {},overrides = {}) {
  const calls = [];
  const fetcher = async (path,options) => {
    calls.push({path,...options});
    if (Object.hasOwn(overrides,path)) return overrides[path]();
    if (path === shared) return Response.json(readiness(patch));
    if (path === bluesky) return Response.json(row('bluesky',patch.bluesky));
    if (options.method === 'POST') return Response.json(authorize(path.split('/')[3]));
    throw Error('Unexpected request');
  };
  return {calls,options:{fetcher,siteOrigin,now:()=>time}};
}

test('one read for each requested group, no account details or unrelated actions',async()=>{
  const {calls,options} = harness({threads:linked,pinterest:expired,tiktok:renewable,bluesky:linked});
  const statuses = await readQueueSocialLogins(options,['threads','tiktok','threads','pinterest','bluesky','instagram','x']);
  assert.deepEqual(statuses,{threads:'linked',pinterest:'start',bluesky:'linked'});
  assert.deepEqual(calls.map(c=>c.path),[shared,bluesky]);
  assert.ok(calls.every(c => c.method === 'GET' && c.body === undefined && c.redirect === 'error' &&
    c.credentials === 'same-origin' && c.cache === 'no-store' && c.headers['X-Planner-Request'] === '1'));
});

for (const provider of all) test(provider+' rechecks its account and starts one exact publishing login',async()=>{
  const {calls,options} = harness({[provider]:expired});
  const result = await startQueueSocialLogin(provider,options);
  assert.equal(result,authorize(provider).authorizationUrl);
  assert.deepEqual(calls.map(c=>c.path),[provider === 'bluesky'?bluesky:shared,endpoint(provider)+'start']);
  const post = calls[1];
  assert.equal(post.method,'POST');
  assert.equal(post.body,'{}');
  assert.equal(post.redirect,'error');
  assert.equal(post.headers['X-Planner-Request'],'1');
  assert.equal(post.headers['Content-Type'],'application/json');
  assert.equal(post.credentials,'same-origin');
  assert.equal(post.cache,'no-store');
});

test('profile-only, unavailable, stale and renewable grants are omitted and never replaced',async()=>{
  for (const patch of [
    {threads:{...linked,publishingEnabled:false},tiktok:renewable,pinterest:renewable,reddit:renewable,
      bluesky:{publishingEnabled:false}},
    {threads:{stage:'unavailable'},tiktok:{stage:'not_configured'},pinterest:{publishingEnabled:false},
      reddit:{stage:'linked',connection:{...account,expiresAtMs:time}},bluesky:{stage:'not_configured'}}
  ]) {
    const {calls,options} = harness(patch);
    assert.deepEqual(await readQueueSocialLogins(options,all),{});
    for (const provider of all) await assert.rejects(startQueueSocialLogin(provider,options));
    assert.ok(calls.every(c=>c.method==='GET'));
  }
});

test('a concurrent successful login blocks starting from a stale button',async()=>{
  const patch = {}, {calls,options} = harness(patch);
  assert.deepEqual(await readQueueSocialLogins(options,['reddit']),{reddit:'start'});
  patch.reddit = linked;
  await assert.rejects(startQueueSocialLogin('reddit',options));
  assert.deepEqual(calls.map(c=>c.method),['GET','GET']);
});

test('missing media storage keeps pin and inbox actions out of the Queue without blocking unrelated channels',async()=>{
  const missing = {publishingEnabled:false,mediaUnavailable:true};
  const ids = ['pinterest','tiktok','threads'];
  for (const stage of [{},linked,expired,renewable]) {
    const {calls,options} = harness({pinterest:{...stage,...missing},tiktok:{...stage,...missing},threads:linked});
    assert.deepEqual(await readQueueSocialLogins(options,ids),{threads:'linked'});
    for (const provider of ['pinterest','tiktok']) await assert.rejects(startQueueSocialLogin(provider,options));
    assert.ok(calls.every(c=>c.method==='GET' && c.path===shared));
  }
});

test('the two endpoints fail independently and a malformed account is never verified',async()=>{
  const ids = ['reddit','bluesky'];
  for (const failure of [()=>{throw Error('offline');},()=>Response.json({},{status:503}),
    ()=>Response.json(readiness({reddit:{...linked,connection:{...account,revision:0}}}))]) {
    const {options} = harness({bluesky:linked},{[shared]:failure});
    assert.deepEqual(await readQueueSocialLogins(options,ids),{bluesky:'linked'});
  }
  const {options} = harness({reddit:linked,bluesky:{...linked,connection:{...account,label:'unexpected'}}});
  assert.deepEqual(await readQueueSocialLogins(options,ids),{reddit:'linked'});
});

test('irrelevant channels and invalid planner origins make no requests',async()=>{
  const {calls,options} = harness();
  for (const provider of ['instagram','x','constructor','__proto__','bluesky/../instagram','linkedin']) {
    await assert.rejects(startQueueSocialLogin(provider,options));
  }
  for (const origin of [null,'http://planner.example',siteOrigin+'/path','https://planner.local']) {
    await assert.rejects(startQueueSocialLogin('threads',{...options,siteOrigin:origin}));
  }
  assert.deepEqual(calls,[]);
});

test('refuse wrong scopes, altered callbacks, invalid Bluesky requests and expired starts',async()=>{
  for (const [provider,change] of [
    ['threads',url=>url.replace('threads.com','threads.com.example.net')],
    ['pinterest',url=>url.replace('planner.example','other.example')],
    ['reddit',url=>url.replace('permanent','temporary')],
    ['tiktok',url=>url.replace('%2Cvideo.upload','')],
    ['bluesky',url=>url.replace('request_uri%3A','request%3A')],
    ['bluesky',url=>url+'&state=unexpected']
  ]) {
    const payload = authorize(provider);
    const {calls,options} = harness({},{
      [endpoint(provider)+'start']:()=>Response.json({...payload,authorizationUrl:change(payload.authorizationUrl)})
    });
    await assert.rejects(startQueueSocialLogin(provider,options));
    assert.equal(calls.filter(c=>c.method==='POST').length,1);
  }
  const {options} = harness({},{
    [endpoint('reddit')+'start']:()=>Response.json({...authorize('reddit'),expiresAtMs:time})
  });
  await assert.rejects(startQueueSocialLogin('reddit',options));
});

test('an aborted refresh cannot begin login or reuse a late response',async()=>{
  const controller = new AbortController();
  const {calls,options} = harness({},{
    [shared]:()=>{controller.abort();return Response.json(readiness());}
  });
  await assert.rejects(startQueueSocialLogin('threads',{...options,signal:controller.signal}),{name:'AbortError'});
  assert.deepEqual(calls.map(c=>c.method),['GET']);
});
