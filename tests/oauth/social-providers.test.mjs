import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOCIAL_PROVIDERS,exchangeSocialCode,refreshSocialGrant,socialAuthorizationURL,validateRedditUserAgent
} from '../../modules/oauth/social-providers.mjs';

const now = 1796000000000;
const clientId = 'test-client_123';
const clientSecret = 'test-secret&+%';
const code = 'test-code&+%';
const state = 'a'.repeat(43);
const access = 'test-access-token';
const refresh = 'test-refresh-token';
const userAgent = 'web:takt.test:v1.0 (by /u/tester)';
const endpoints = {
  threads:['https://threads.com/oauth/authorize','threads_basic'],
  tiktok:['https://www.tiktok.com/v2/auth/authorize/','user.info.basic'],
  pinterest:['https://www.pinterest.com/oauth/','user_accounts:read'],
  reddit:['https://www.reddit.com/api/v1/authorize','identity']
};
function setup(provider) {
  return {provider,clientId,clientSecret,state,code,redditUserAgent:userAgent,clock:()=>now,
    redirectUri:'https://planner.example/api/providers/'+provider+'/oauth/callback'};
}
function mock(provider,results) {
  const calls = [];
  const input = {...setup(provider),transport:async request => {
    const index = calls.push(request)-1;
    const result = results[index];
    const response = result instanceof Response ? result : Response.json(result);
    Object.defineProperty(response,'url',{value:request.url});
    return response;
  }};
  return {input,calls};
}
function verified(request,url,method,auth = null) {
  assert.equal(request.url,url);
  assert.equal(request.method,method);
  assert.equal(request.redirect,'error');
  assert.equal(request.cache,'no-store');
  assert.equal(request.credentials,'omit');
  assert.equal(request.referrerPolicy,'no-referrer');
  assert.equal(request.headers.get('Cache-Control'),'no-store');
  assert.equal(request.headers.get('Authorization'),auth);
  assert.ok(request.signal.aborted);
}
function checkResult(result,subject,label,refreshSeconds = null) {
  const expected = {subject,label,expiresAtMs:now+3600000};
  if (refreshSeconds) expected.refreshExpiresAtMs = now+refreshSeconds*1000;
  assert.equal(result.accessToken,access);
  assert.equal(result.refreshToken,refreshSeconds ? refresh : undefined);
  assert.ok(Object.isFrozen(result));
  assert.deepEqual(JSON.parse(JSON.stringify(result)),expected);
}
const common = {access_token:access,token_type:'Bearer',expires_in:3600};
const short = {access_token:'short-token',token_type:'bearer',user_id:'17841405793187219'};
const rawId = (row,id) => new Response(JSON.stringify(row).replace('"user_id":"'+id+'"','"user_id":'+id),
  {headers:{'Content-Type':'application/json'}});
const basic = 'Basic '+btoa(clientId+':'+clientSecret);
const tiktok = {...common,open_id:'open-123',scope:'user.info.basic',refresh_token:refresh,refresh_expires_in:7200};
const tiktokProfile = {data:{user:{open_id:'open-123',display_name:'Studio Néon 🌙'}},error:{code:'ok'}};
const pinterest = {...common,scope:'user_accounts:read',refresh_token:refresh,
  refresh_token_expires_in:7200,refresh_token_expires_at:now/1000+7199};
const reddit = {...common,scope:'identity'};

test('authorization URLs request exactly one profile scope, server-owned callbacks and per-attempt state',()=>{
  assert.deepEqual(SOCIAL_PROVIDERS,Object.keys(endpoints));
  for (const [provider,[endpoint,scope]] of Object.entries(endpoints)) {
    const input = setup(provider);
    const url = new URL(socialAuthorizationURL(input));
    assert.equal(url.origin+url.pathname,endpoint);
    assert.deepEqual(Object.fromEntries(url.searchParams),{
      [provider==='tiktok'?'client_key':'client_id']:clientId,scope,state,response_type:'code',redirect_uri:input.redirectUri,
      ...provider==='reddit'&&{duration:'temporary'}
    });
    for (const patch of [{provider:'constructor'},{state:'short'},{clientId:'a&state=oops'},
      {redirectUri:input.redirectUri+'?forward=elsewhere'},{redirectUri:input.redirectUri.replace('https','http')},
      {redirectUri:input.redirectUri.replace('/oauth/','/../oauth/')}]) {
      assert.throws(()=>socialAuthorizationURL({...input,...patch}));
    }
  }
});

test('Threads exchanges the short credential for a long one and uses the exact string ID from /me',async()=>{
  const id = '17841405793187219';
  assert.notEqual(String(Number(id)),id);
  const {input,calls} = mock('threads',[rawId(short,id),common,{id,username:'studio.nord'}]);
  checkResult(await exchangeSocialCode(input),id,'@studio.nord');
  assert.equal(calls.length,3);
  verified(calls[0],'https://graph.threads.com/oauth/access_token','POST');
  assert.deepEqual(Object.fromEntries(await calls[0].formData()),{
    grant_type:'authorization_code',code,redirect_uri:input.redirectUri,client_id:clientId,client_secret:clientSecret
  });
  const params = new URLSearchParams({grant_type:'th_exchange_token',client_secret:clientSecret,access_token:short.access_token});
  verified(calls[1],'https://graph.threads.com/access_token?'+params,'GET');
  verified(calls[2],'https://graph.threads.com/v1.0/me?fields=id,username','GET','Bearer '+access);
});

for (const renew of [false,true]) {
  const flow = renew ? refreshSocialGrant : exchangeSocialCode;
  const action = renew ? 'refresh' : 'authorization';
  function grant(input) {
    return renew ? {grant_type:'refresh_token',refresh_token:'old-token'} :
      {grant_type:'authorization_code',code,redirect_uri:input.redirectUri};
  }
  test('TikTok '+action+' verifies the token open_id and basic display name, preserving rotation',async()=>{
    const {input,calls} = mock('tiktok',[tiktok,tiktokProfile]);
    checkResult(await flow({...input,refreshToken:'old-token'}),'open-123','Studio Néon 🌙',7200);
    assert.equal(calls.length,2);
    verified(calls[0],'https://open.tiktokapis.com/v2/oauth/token/','POST');
    assert.equal(calls[0].headers.get('Content-Type'),'application/x-www-form-urlencoded');
    assert.deepEqual(Object.fromEntries(await calls[0].formData()),{
      ...grant(input),client_key:clientId,client_secret:clientSecret
    });
    verified(calls[1],'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name','GET','Bearer '+access);
  });
  test('TikTok inbox '+action+' requires an exact profile and upload grant in either order',async()=>{
    const grantScopes='user.info.basic,video.upload';
    const approval=new URL(socialAuthorizationURL({...setup('tiktok'),tiktokUpload:true}));
    assert.equal(approval.searchParams.get('scope'),grantScopes);
    assert.equal(approval.searchParams.get('client_key'),clientId);
    assert.equal(approval.searchParams.has('client_id'),false);
    for (const scope of [grantScopes,'video.upload,user.info.basic']) {
      const {input,calls}=mock('tiktok',[{...tiktok,scope},tiktokProfile]);
      checkResult(await flow({...input,tiktokUpload:true,refreshToken:'old-token'}),'open-123','Studio Néon 🌙',7200);
      assert.equal(calls.length,2);
      assert.deepEqual(Object.fromEntries(await calls[0].formData()),{
        ...grant(input),client_key:clientId,client_secret:clientSecret
      });
      verified(calls[1],'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name','GET','Bearer '+access);
      const profile=mock('tiktok',[{...tiktok,scope},tiktokProfile]);
      await assert.rejects(flow({...profile.input,refreshToken:'old-token'}),/Kontoverbindung/);
      assert.equal(profile.calls.length,1);
    }
    for (const scope of [undefined,null,[],['user.info.basic','video.upload'],'user.info.basic','video.upload',
      'user.info.basic,video.publish','video.upload,video.upload','user.info.basic video.upload',
      grantScopes+',user.info.basic',grantScopes+',video.publish',grantScopes+',',grantScopes+'\n']) {
      const {input,calls}=mock('tiktok',[{...tiktok,scope},tiktokProfile]);
      await assert.rejects(flow({...input,tiktokUpload:true,refreshToken:'old-token'}),/Kontoverbindung/);
      assert.equal(calls.length,1);
    }
  });
  test('Pinterest '+action+' uses HTTP Basic and the earlier continuous refresh expiry',async()=>{
    const {input,calls} = mock('pinterest',[pinterest,{id:'1234567890123456789',username:'studio_nord'}]);
    checkResult(await flow({...input,refreshToken:'old-token'}),'1234567890123456789','@studio_nord',7199);
    assert.equal(calls.length,2);
    verified(calls[0],'https://api.pinterest.com/v5/oauth/token','POST',basic);
    assert.deepEqual(Object.fromEntries(await calls[0].formData()),{
      ...grant(input),...renew?{scope:'user_accounts:read'}:{continuous_refresh:'true'}
    });
    verified(calls[1],'https://api.pinterest.com/v5/user_account','GET','Bearer '+access);
  });
}

test('Reddit uses the configured developer User-Agent on both requests and only asks for temporary identity',async()=>{
  const {input,calls} = mock('reddit',[reddit,{id:'z123ab',name:'Studio_Nord'}]);
  checkResult(await exchangeSocialCode(input),'z123ab','u/Studio_Nord');
  assert.equal(calls.length,2);
  assert.ok(validateRedditUserAgent(userAgent));
  for (const request of calls) assert.equal(request.headers.get('User-Agent'),userAgent);
  verified(calls[0],'https://www.reddit.com/api/v1/access_token','POST',basic);
  assert.deepEqual(Object.fromEntries(await calls[0].formData()),{grant_type:'authorization_code',code,redirect_uri:input.redirectUri});
  verified(calls[1],'https://oauth.reddit.com/api/v1/me','GET','Bearer '+access);
});

test('Reddit permanent consent and renewal verify the same four scopes and re-read the account',async()=>{
  const consent = {...setup('reddit'),redditPublishing:true};
  const url = new URL(socialAuthorizationURL(consent));
  assert.equal(url.searchParams.get('scope'),'identity read submit flair');
  assert.equal(url.searchParams.get('duration'),'permanent');
  for (const [renew,scope,issued] of [
    [false,'read identity submit flair',refresh],
    [true,'submit flair identity read',undefined],
    [true,'flair,identity,read,submit','rotated-token']
  ]) {
    const {input,calls} = mock('reddit',[{...reddit,scope,refresh_token:issued},{id:'z123ab',name:'Studio_Nord'}]);
    const flow = renew ? refreshSocialGrant : exchangeSocialCode;
    const result = await flow({...input,redditPublishing:true,...renew&&{refreshToken:refresh}});
    assert.equal(result.refreshToken,issued ?? refresh);
    assert.equal(result.accessToken,access);
    assert.deepEqual(JSON.parse(JSON.stringify(result)),{subject:'z123ab',label:'u/Studio_Nord',
      expiresAtMs:now+3600000,refreshExpiresAtMs:Number.MAX_SAFE_INTEGER});
    assert.equal(calls.length,2);
    for (const request of calls) assert.equal(request.headers.get('User-Agent'),userAgent);
    verified(calls[0],'https://www.reddit.com/api/v1/access_token','POST',basic);
    assert.deepEqual(Object.fromEntries(await calls[0].formData()),renew ?
      {grant_type:'refresh_token',refresh_token:refresh} : {grant_type:'authorization_code',code,redirect_uri:input.redirectUri});
    verified(calls[1],'https://oauth.reddit.com/api/v1/me','GET','Bearer '+access);
  }
});

test('Reddit refuses incomplete, duplicate, excess and invalid grants at exchange and renewal',async()=>{
  const scope = 'identity read submit flair';
  const scopes = scope.split(' ');
  const invalid = [undefined,null,'*','identity',scope+' edit','identity identity read submit',scope+' submit',
    ...scopes.map((_,i)=>scopes.toSpliced(i,1).join(' '))];
  for (const flow of [exchangeSocialCode,refreshSocialGrant]) {
    for (const patch of [
      ...invalid.map(scope=>({scope})),{refresh_token:null},{refresh_token:''},{refresh_token:access},
      ...flow===exchangeSocialCode?[{refresh_token:undefined}]:[]
    ]) {
      const {input} = mock('reddit',[{...reddit,scope,refresh_token:refresh,...patch},{id:'abc',name:'tester'}]);
      await assert.rejects(flow({...input,redditPublishing:true,refreshToken:refresh}),/Kontoverbindung/);
    }
  }
});

test('invalid inputs never reach a provider, unsupported refresh has no network fallback',async()=>{
  const {input,calls} = mock('reddit',[]);
  for (const redditUserAgent of ['web:takt:v1','web:takt:v1 (by /u/test)\n','default',undefined]) {
    assert.equal(validateRedditUserAgent(redditUserAgent),false);
    await assert.rejects(exchangeSocialCode({...input,redditUserAgent}));
  }
  for (const patch of [{clientSecret:''},{clientId:'invalid:client'},{provider:'custom'},{code:'bad\ncode'},
    {code:undefined},{clock:()=>NaN},{redirectUri:setup('tiktok').redirectUri}]) await assert.rejects(exchangeSocialCode({...input,...patch}));
  for (const provider of ['reddit','threads']) {
    await assert.rejects(refreshSocialGrant({...input,...setup(provider),refreshToken:refresh}));
  }
  assert.equal(calls.length,0);
});

test('mismatched users, missing permissions, invalid profiles and expired grants fail closed',async()=>{
  for (const [provider,...replies] of [
    ['threads',{...short,user_id:1234},common,{id:'8888',username:'other'}],
    ['threads',short,common,{id:Number(short.user_id),username:'rounded'}],
    ['threads',short,{...common,expires_in:0}],
    ['pinterest',{...pinterest,scope:'user_accounts:read pins:write'},{id:'4',username:'tester'}],
    ['pinterest',{...pinterest,response_type:'client_credentials'},{id:'4',username:'tester'}],
    ['pinterest',{...pinterest,refresh_token_expires_at:now/1000},{id:'4',username:'tester'}],
    ['pinterest',pinterest,{id:'4',username:'<div>'}],
    ['tiktok',{...tiktok,scope:'user.info.profile'},tiktokProfile],
    ['tiktok',{...tiktok,open_id:'other-user'},tiktokProfile],
    ['tiktok',{...tiktok,refresh_expires_in:-1},tiktokProfile],
    ['tiktok',tiktok,{...tiktokProfile,error:{code:'unauthorized'}}],
    ['tiktok',tiktok,{...tiktokProfile,data:{user:{open_id:'open-123',display_name:'\u202eBidi'}}}],
    ['reddit',reddit,{id:'abc',name:'Test',is_suspended:true}],
    ['reddit',{...reddit,token_type:'Basic'},{id:'abc',name:'Test'}],
    ['reddit',{...reddit,access_token:'\nforged'},{id:'abc',name:'Test'}],
    ['reddit',{...reddit,expires_in:now},{id:'abc',name:'Test'}]
  ]) await assert.rejects(exchangeSocialCode(mock(provider,replies).input),/Kontoverbindung/);
  const {input} = mock('reddit',[reddit,{id:'abc',name:'Test'}]);
  let start = now;
  await assert.rejects(exchangeSocialCode({...input,clock:()=>start+=3600000}),/Kontoverbindung/);
});

test('provider failures are bounded and redacted, with no redirects or retries',async()=>{
  for (const response of [
    new Response('{"access_token":"a","access_token":"b"}',{headers:{'Content-Type':'application/json'}}),
    Response.json({error:clientSecret,error_description:access}),
    Response.json({...reddit,extra:'x'.repeat(65536)}),
    Response.json(reddit,{status:302,headers:{Location:'https://elsewhere.invalid/'}}),
    Response.json(reddit,{status:500}),
    new Response(JSON.stringify(reddit),{headers:{'Content-Type':'text/html'}})
  ]) {
    const {input,calls} = mock('reddit',[response]);
    await assert.rejects(exchangeSocialCode(input),{message:'Die Kontoverbindung konnte nicht bestätigt werden.'});
    assert.equal(calls.length,1);
  }
  for (const transport of [async()=>{throw Error(clientSecret);},async()=>Response.json(reddit)]) {
    await assert.rejects(exchangeSocialCode({...setup('reddit'),transport}),{message:'Die Kontoverbindung konnte nicht bestätigt werden.'});
  }
});

const instagramId = '17841405793187219';
const instagramScopes = 'instagram_business_basic,instagram_business_content_publish';
const instagramShort = {access_token:'ig-short',user_id:instagramId,permissions:instagramScopes};
const instagramProfile = {user_id:instagramId,username:'studio.nord'};
const instagramLong = {...common,expires_in:5183944};
const instagramClient = '1023456789012345';
function instagramMock(replies) {
  const values = mock('instagram',replies);
  values.input.clientId = instagramClient;
  return values;
}

test('standalone Instagram requests basic and publishing access directly without a Facebook login or forced reauthentication',()=>{
  const {input} = instagramMock([]);
  const url = new URL(socialAuthorizationURL(input));
  assert.equal(url.origin+url.pathname,'https://www.instagram.com/oauth/authorize');
  assert.deepEqual(Object.fromEntries(url.searchParams),{
    client_id:instagramClient,scope:instagramScopes,state,response_type:'code',redirect_uri:input.redirectUri,enable_fb_login:'false'
  });
  assert.equal(SOCIAL_PROVIDERS.includes('instagram'),false);
  for (const patch of [{clientId:'0'},{clientId:'not-an-app-id'},{redirectUri:setup('threads').redirectUri}]) {
    assert.throws(()=>socialAuthorizationURL({...input,...patch}));
  }
});

test('direct Instagram verifies the exact token and profile identities and returns only the long-lived grant',async()=>{
  for (const wrapped of [true,false]) {
    const first = wrapped ? {data:[instagramShort]} :
      rawId({...instagramShort,permissions:'instagram_business_content_publish, instagram_business_basic'},instagramId);
    const profile = wrapped ? {data:[instagramProfile]} : {...instagramProfile,id:'42'};
    const {input,calls} = instagramMock([first,instagramLong,profile]);
    const result = await exchangeSocialCode(input);
    assert.deepEqual(JSON.parse(JSON.stringify(result)),{
      subject:instagramId,label:'@studio.nord',expiresAtMs:now+5183944000
    });
    assert.equal(result.accessToken,access);
    assert.equal(result.refreshToken,undefined);
    assert.equal(calls.length,3);
    verified(calls[0],'https://api.instagram.com/oauth/access_token','POST');
    assert.deepEqual(Object.fromEntries(await calls[0].formData()),{
      grant_type:'authorization_code',code,redirect_uri:input.redirectUri,client_id:instagramClient,client_secret:clientSecret
    });
    const params = new URLSearchParams({grant_type:'ig_exchange_token',client_secret:clientSecret,access_token:'ig-short'});
    verified(calls[1],'https://graph.instagram.com/access_token?'+params,'GET');
    verified(calls[2],'https://graph.instagram.com/v27.0/me?fields=user_id,username','GET','Bearer '+access);
  }
});

test('direct Instagram refuses ambiguous grants, missing publishing rights, extra permissions and unsupported refresh',async()=>{
  for (const first of [
    {data:[instagramShort,instagramShort]},
    {data:[instagramShort],...instagramShort},
    {error:{message:clientSecret},...instagramShort},
    {...instagramShort,permissions:'instagram_business_basic'},
    {...instagramShort,permissions:instagramScopes+',instagram_business_manage_comments'},
    {...instagramShort,permissions:'instagram_business_basic,instagram_business_basic'},
    {...instagramShort,user_id:'1'.repeat(32)},
    {...instagramShort,user_id:'0'},
    {...instagramShort,user_id:null}
  ]) {
    const {input,calls} = instagramMock([first,instagramLong,instagramProfile]);
    await assert.rejects(exchangeSocialCode(input),{message:'Die Kontoverbindung konnte nicht bestätigt werden.'});
    assert.equal(calls.length,1);
  }
  const {input,calls} = instagramMock([]);
  await assert.rejects(refreshSocialGrant({...input,refreshToken:refresh}));
  assert.equal(calls.length,0);
});

test('direct Instagram rejects even adjacent numeric token IDs, non-string profile IDs, invalid handles and expired tokens',async()=>{
  const rounded = String(Number(instagramId));
  assert.notEqual(rounded,instagramId);
  for (const profile of [
    {user_id:rounded,username:'other'},
    {user_id:Number(instagramId),username:'rounded'},
    {id:instagramId,username:'missing_user_id'},
    {...instagramProfile,username:'unknown profile'},
    {data:[instagramProfile,instagramProfile]},
    {data:[instagramProfile],error:{message:access}}
  ]) {
    const {input} = instagramMock([rawId({data:[instagramShort]},instagramId),instagramLong,profile]);
    await assert.rejects(exchangeSocialCode(input),/Kontoverbindung/);
  }
  for (const patch of [{token_type:'Basic'},{expires_in:0},{error:'oauth_exception'},{access_token:'a'.repeat(4097)}]) {
    const {input,calls} = instagramMock([instagramShort,{...instagramLong,...patch},instagramProfile]);
    await assert.rejects(exchangeSocialCode(input),/Kontoverbindung/);
    assert.equal(calls.length,2);
  }
});
