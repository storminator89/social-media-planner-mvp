import test from 'node:test';
import {D1TestAdapter} from '../data/support.mjs';
import {createProviderFixture,fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {linkedInTarget,linkedInPublishingReady,validLinkedInPost} from '../../modules/social/linkedin.mjs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {handleLinkedInOAuth} from '../../modules/oauth/http-router.mjs';

// Install a real encrypted grant through the signed OIDC fixture, without external traffic.
async function connectLinkedIn({DB,owner='alice',siteOrigin='https://planner.example',siteId='fixture-site',clock=Date.now}){
  const provider=await createProviderFixture({clock});
  const base=siteOrigin+'/api/providers/linkedin/oauth/';
  const config={siteOrigin,siteId,clientId:provider.clientId,accountType:'personal',appConfigVersion:'v1',
    redirectUri:base+'callback',expectedIssuer:provider.issuer,reviewedSiteIdentity:true,
    reviewedNonceContract:true,approvedPersonalAccount:true};
  const env={DB,TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',
    TAKT_LINKEDIN_CONFIGURATION:JSON.stringify(config),TAKT_LINKEDIN_CLIENT_SECRET:provider.clientSecret,
    TAKT_TOKEN_KEYRING_JSON:JSON.stringify({activeKeyId:'k',keys:{k:randomBytes(32).toString('base64')}})};
  const options={clock,transport:provider.transport};
  const identity={'oai-authenticated-user-id':owner};
  const response=await handleLinkedInOAuth(new Request(base+'start',{method:'POST',
    headers:{...identity,Origin:siteOrigin,'X-Planner-Request':'1','Content-Type':'application/json'},
    body:JSON.stringify({accountType:'personal'})}),env,options);
  assert.equal(response.status,200);
  const auth=new URL((await response.json()).authorizationUrl);
  provider.setNonce(auth.searchParams.get('nonce'));
  const callback=await handleLinkedInOAuth(new Request(config.redirectUri+'?code=fixture&state='+auth.searchParams.get('state'),
    {headers:{...identity,Cookie:response.headers.get('Set-Cookie').split(';')[0],'Sec-Fetch-Site':'cross-site'}}),env,options);
  assert.equal(new URL(callback.headers.get('Location')).searchParams.get('linkedin'),'linked');
  return {env,provider};
}

const endpoint='https://api.linkedin.com/v2/ugcPosts';
const profile='https://api.linkedin.com/v2/userinfo';
const siteOrigin='https://planner.example';
const beforeSend=async()=>true;
const text="Über den Wolken ☀️\nIt's Tuesday! #takt";
const remoteId='urn:li:share:7194385069046551018';

async function setup(t){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  let now=1794000000000;
  const clock=()=>now;
  const {env,provider}=await connectLinkedIn({DB,clock});
  const options={owner:'alice',siteOrigin,transport:provider.transport,clock};
  provider.requests.length=0;
  const target=await linkedInTarget(env,options);
  assert.equal(provider.requests.length,0);
  return {DB,env,provider,options,target,setTime:time=>{now=time;}};
}

test('LinkedIn accepts 3000 well-formed characters, line breaks and emoji',()=>{
  for(const valid of [text,'💜'.repeat(3000),'a\tb\r\nc'])assert.ok(validLinkedInPost(valid));
  for(const value of [null,4,{},'','  \n\t','a'.repeat(3001),'🦭'.repeat(3001),'x\x00','\x7Fy','a\ud800','\udc00b']){
    assert.equal(validLinkedInPost(value),false);
  }
});

test('LinkedIn readiness checks deployment configuration without account or network reads',async t=>{
  const {env,provider,options,target}=await setup(t);
  assert.equal(await linkedInPublishingReady(env,siteOrigin),true);
  assert.equal(await linkedInPublishingReady(env,'https://other.example'),false);
  assert.equal(await linkedInTarget(env,{...options,owner:'bob'}),null);
  assert.equal(await linkedInTarget(env,{...options,siteOrigin:'https://other.example'}),null);
  for(const patch of [{TAKT_LINKEDIN_PUBLISHING_ENABLED:'false'},{TAKT_LINKEDIN_ENABLED:'false'},
      {TAKT_LINKEDIN_CLIENT_SECRET:''},{TAKT_TOKEN_KEYRING_JSON:'{}'},{DB:null}]){
    assert.equal(await linkedInPublishingReady({...env,...patch},siteOrigin),false);
  }
  assert.equal(await linkedInTarget({...env,TAKT_LINKEDIN_PUBLISHING_ENABLED:'false'},options),null);
  const changed={...JSON.parse(env.TAKT_LINKEDIN_CONFIGURATION),clientId:'new-app'};
  assert.equal(await linkedInTarget({...env,TAKT_LINKEDIN_CONFIGURATION:JSON.stringify(changed)},options),null);
  assert.equal(target.siteId,'fixture-site');
  assert.equal(target.subject,provider.subject);
  assert.equal(provider.requests.length,0);
  for(const secret of [provider.accessToken,provider.clientSecret,env.TAKT_TOKEN_KEYRING_JSON]){
    assert.equal(JSON.stringify(target).includes(secret),false);
  }
});

test('LinkedIn preview uses only the verified member and withholds private fields or malformed profiles',async t=>{
  const {provider,target}=await setup(t);
  provider.options.userinfo={name:'Nora Beispiel',email:'private@example.com'};
  assert.equal(await target.verifyLabel(),'Nora Beispiel');
  const [request]=provider.requests;
  assert.equal(request.method,'GET');
  assert.equal(request.url,profile);
  assert.equal(request.headers.get('Authorization'),'Bearer '+provider.accessToken);
  provider.options.userinfo={given_name:'Lin',family_name:'Nord'};
  assert.equal(await target.verifyLabel(),'Lin Nord');
  provider.options.userinfo={};
  assert.equal(await target.verifyLabel(),target.label);
  for(const fields of [{sub:'other'},{name:'Lin\u202ENord'},{name:'private\nname'},{name:provider.accessToken},{error:'denied'}]){
    provider.options.userinfo=fields;
    await assert.rejects(target.verifyLabel(),{message:'LINKEDIN_PROFILE_UNCONFIRMED'});
  }
  provider.overrides.set(profile,()=>fixtureResponse('https://other.example',{sub:provider.subject}));
  await assert.rejects(target.verifyLabel(),{message:'LINKEDIN_PROFILE_UNCONFIRMED'});
  assert.ok(provider.requests.every(req=>req.url===profile));
});

test('LinkedIn personal text request uses exact JSON, bearer auth and a verified 201 header',async t=>{
  const {provider,target}=await setup(t);
  const order=[];
  provider.overrides.set(endpoint,()=>{
    order.push('send');
    return fixtureResponse(endpoint,{id:remoteId},{status:201,headers:{'X-RestLi-Id':remoteId}});
  });
  const result=await target.send({text,beforeSend:async()=>{order.push('guard');return true;}});
  assert.deepEqual(order,['guard','send']);
  assert.deepEqual(result,{state:'published',remoteId,remoteUrl:'https://www.linkedin.com/feed/update/'+remoteId+'/'});
  assert.equal(provider.requests.length,1);
  const [request]=provider.requests;
  assert.equal(request.url,endpoint);
  assert.equal(request.method,'POST');
  assert.equal(request.redirect,'error');
  assert.equal(request.credentials,'omit');
  assert.equal(request.headers.get('Authorization'),'Bearer '+provider.accessToken);
  assert.equal(request.headers.get('X-RestLi-Protocol-Version'),'2.0.0');
  assert.equal(request.headers.get('Content-Type'),'application/json');
  assert.deepEqual(await request.json(),{
    author:'urn:li:person:'+provider.subject,lifecycleState:'PUBLISHED',
    specificContent:{'com.linkedin.ugc.ShareContent':{shareMediaCategory:'NONE',shareCommentary:{text}}},
    visibility:{'com.linkedin.ugc.MemberNetworkVisibility':'PUBLIC'}
  });
});

test('LinkedIn handles empty 201s with no content type, JSON or text/plain and an encoded member post URN',async t=>{
  const {provider,target}=await setup(t);
  const id='urn:li:ugcPost:7187654321098765432';
  for(const type of [null,'application/json','text/plain; charset=utf-8']){
    provider.overrides.set(endpoint,()=>{
      const headers={'x-restli-id':encodeURIComponent(id)};
      if(type)headers['content-type']=type;
      const response=new Response(type?'':null,{status:201,headers});
      Object.defineProperty(response,'url',{value:endpoint});
      return response;
    });
    assert.deepEqual(await target.send({text,beforeSend}),
      {state:'published',remoteId:id,remoteUrl:'https://www.linkedin.com/feed/update/'+id+'/'});
  }
});

test('LinkedIn malformed, redirected, oversized and uncertain writes are never retried or reported as successes',async t=>{
  const {provider,target}=await setup(t);
  const result=(id,options={},body={})=>fixtureResponse(endpoint,body,{status:201,headers:{'x-restli-id':id},...options});
  const invalid=[
    ()=>fixtureResponse(endpoint,{id:remoteId},{status:201}),
    ()=>fixtureResponse('https://other.example',{}, {status:201,headers:{'x-restli-id':remoteId}}),
    ()=>result('urn:li:person:1234'),()=>result(remoteId+'?test'),()=>result(remoteId+', '+remoteId),
    ()=>result(remoteId,{status:200}),()=>result(remoteId,{redirected:true}),()=>result(remoteId,{status:307}),
    ()=>result(remoteId,{}, {id:'urn:li:share:42'}),()=>result(remoteId,{}, {error:'denied'}),
    ()=>result(remoteId,{}, {status:400}),()=>result(remoteId,{}, {success:false}),
    ()=>fixtureResponse(endpoint,{id:remoteId},{status:422}),()=>fixtureResponse(endpoint,{status:201},{status:400}),
    ()=>result(remoteId,{raw:true},'x'.repeat(65537)),()=>result(remoteId,{raw:true},'{"id":"a","id":"b"}'),
    ()=>result(remoteId,{headers:{'Content-Type':'text/plain','X-Restli-Id':remoteId},raw:true},'hello'),
    ()=>result(remoteId,{status:422}),()=>fixtureResponse(endpoint,{}, {status:500}),
    ()=>{throw Error('SECRET '+provider.accessToken);}
  ];
  for(const response of invalid){
    const count=provider.requests.length;
    provider.overrides.set(endpoint,response);
    assert.deepEqual(await target.send({text,beforeSend}),{state:'unconfirmed'});
    assert.equal(provider.requests.length,count+1);
  }
  for(const status of [400,401,403,409,422,429]){
    provider.overrides.set(endpoint,()=>fixtureResponse(endpoint,{message:'private detail'},{status}));
    assert.deepEqual(await target.send({text,beforeSend}),{state:'rejected'});
  }
});

test('LinkedIn stops before transport on invalid text, missing claim or expiry during claim',async t=>{
  const {env,options,target,provider,setTime}=await setup(t);
  for(const body of [{text:''},{text:'💜'.repeat(3001),beforeSend},{text},{text,beforeSend:()=>1},
      {text,beforeSend:async()=>false},{text,beforeSend:()=>{throw Error('private data');}},
      {text,beforeSend:async()=>{setTime(target.expiresAtMs);return true;}}]){
    await assert.rejects(target.send(body),{message:'LINKEDIN_SEND_BLOCKED'});
  }
  assert.equal(await linkedInTarget(env,options),null);
  assert.equal(provider.requests.length,0);
});

test('LinkedIn blocks stale credentials, changed permissions and local disconnects before the send claim',async t=>{
  const {DB,target,provider,env,options}=await setup(t);
  for(const mutation of ["subject='foreign'","scopes_json='[\"openid\",\"profile\"]'","revision=revision+1","key_id='other'"]){
    DB.sql.exec('BEGIN');
    DB.sql.exec('UPDATE planner_provider_credentials SET '+mutation);
    await assert.rejects(target.send({text,beforeSend}),{message:'LINKEDIN_SEND_BLOCKED'});
    DB.sql.exec('ROLLBACK');
  }
  const disconnect=await handleLinkedInOAuth(new Request(siteOrigin+'/api/providers/linkedin/disconnect',{
    method:'POST',headers:{Origin:siteOrigin,'oai-authenticated-user-id':'alice',
      'X-Planner-Request':'1','Content-Type':'application/json'},
    body:JSON.stringify({connectionId:target.connectionId,expectedRevision:target.revision})}),env,options);
  assert.equal(disconnect.status,204);
  assert.equal(await linkedInTarget(env,options),null);
  await assert.rejects(target.send({text,beforeSend}),{message:'LINKEDIN_SEND_BLOCKED'});
  assert.equal(provider.requests.length,0);
});
