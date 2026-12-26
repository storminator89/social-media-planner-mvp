import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter} from '../data/support.mjs';
import {handleSocialOAuth,threadsPublishingReady} from '../../modules/oauth/social-http.mjs';
import {threadsTarget,validThreadsPost} from '../../modules/social/threads.mjs';

const siteOrigin = 'https://planner.example';
const base = '/api/providers/threads/oauth/';
const graph = 'https://graph.threads.com';
const text = 'Kaffee & Tee ☕\nhttps://example.org/a?b=c+d&d=3';
const subject = '17841405793187219';
const remoteId = '18013405793187297';
const secret = 'fixture-threads-app-secret';
const token = 'fixture-threads-user-token';
const start = 1796000000000;
const permissions = {type:'USER',is_valid:true,scopes:['threads_basic','threads_content_publish'],
  expires_at:start/1000+3600,user_id:subject};
const approve = async()=>true;
const secretFree = value=>assert.doesNotMatch(JSON.stringify(value),/fixture-threads|TH\||Authorization|access_token/);

function harness(t,{debug=permissions,publish,enabled=true}={}) {
  const DB = new D1TestAdapter();
  t.after(()=>DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../drizzle/0025_social_oauth.sql',import.meta.url),'utf8'));
  const env = {DB,TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:siteOrigin,TAKT_THREADS_CLIENT_ID:'1777',
    TAKT_THREADS_CLIENT_SECRET:secret,TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,32).toString('base64')}})};
  if (enabled) env.TAKT_THREADS_PUBLISHING_ENABLED = 'true';
  let time = start;
  const clock = ()=>time;
  const calls = [];
  const writes = [];
  const transport = async request=>{
    const url = new URL(request.url);
    calls.push(request);
    let response;
    if (url.origin !== graph) throw Error('Unexpected request');
    switch (request.method+' '+url.pathname) {
      case 'POST /oauth/access_token':
        response=Response.json({token_type:'bearer',access_token:'fixture-threads-temporary',user_id:subject});break;
      case 'GET /access_token':
        response=Response.json({token_type:'bearer',access_token:token,expires_in:5183944});break;
      case 'GET /v1.0/me':
        response=Response.json({id:subject,username:'studio.nord'});break;
      case 'GET /v1.0/debug_token':
        response=Response.json({data:debug});break;
      case 'POST /v1.0/'+subject+'/threads':
        writes.push(request);
        response=publish ? await publish(request) : Response.json({id:remoteId});break;
      default:throw Error('Unexpected request');
    }
    if (!response.url) Object.defineProperty(response,'url',{value:request.url});
    return response;
  };
  const send = (path,body,headers={})=>handleSocialOAuth(new Request(siteOrigin+path,{
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{'oai-authenticated-user-id':'alice',
      ...(body&&{Origin:siteOrigin,'Content-Type':'application/json','X-Planner-Request':'1'}),...headers}
  }),env,{transport,clock});
  async function begin() {
    const response=await send(base+'start',{});
    assert.equal(response.status,200);
    const auth=new URL((await response.json()).authorizationUrl);
    const cookie=response.headers.get('Set-Cookie').split(';')[0];
    const state=auth.searchParams.get('state');
    return {auth,callback:async()=>{
      const reply=await send(base+'callback?state='+state+'&code=example',null,{Cookie:cookie});
      secretFree(Object.fromEntries(reply.headers));
      assert.equal(reply.status,303);
      return new URL(reply.headers.get('Location')).searchParams.get('threads');
    }};
  }
  async function status() {
    const data=await (await send('/api/providers/social/readiness')).json();
    secretFree(data);
    assert.ok(data.providers.every(p=>p.provider==='threads'||!Object.hasOwn(p,'publishingEnabled')));
    return data.providers.find(p=>p.provider==='threads');
  }
  const login=async()=>assert.equal(await (await begin()).callback(),'linked');
  const target=(options={})=>threadsTarget(env,{owner:'alice',siteOrigin,transport,clock,...options});
  return {begin,login,target,status,env,send,calls,writes,setTime:n=>time=n};
}

test('Threads requests a new verified grant for writing without reusing profile-only state or credentials',async t=>{
  const h=harness(t,{enabled:false});
  assert.equal(await threadsPublishingReady(h.env,siteOrigin),false);
  assert.deepEqual(await h.status(),{provider:'threads',stage:'ready',connection:null});
  const old=await h.begin();
  assert.equal(old.auth.searchParams.get('scope'),'threads_basic');
  h.env.TAKT_THREADS_PUBLISHING_ENABLED='true';
  assert.equal(await old.callback(),'failed');
  assert.equal(h.calls.length,0);
  h.env.TAKT_THREADS_PUBLISHING_ENABLED='false';
  await h.login();
  assert.equal(h.calls.length,3);
  assert.equal(await h.target(),null);
  const oldId=(await h.status()).connection.id;
  h.env.TAKT_THREADS_PUBLISHING_ENABLED='true';
  assert.equal(await threadsPublishingReady(h.env,siteOrigin),true);
  assert.equal(await threadsPublishingReady(h.env,'https://other.example'),false);
  assert.equal(await h.target(),null);
  assert.deepEqual(await h.status(),{provider:'threads',stage:'ready',connection:null,publishingEnabled:true});
  const fresh=await h.begin();
  assert.equal(fresh.auth.searchParams.get('scope'),'threads_basic,threads_content_publish');
  assert.equal(await fresh.callback(),'linked');
  assert.equal(h.calls.length,7);
  const debug=new URL(h.calls.at(-1).url);
  assert.equal(debug.pathname,'/v1.0/debug_token');
  assert.deepEqual(Object.fromEntries(debug.searchParams),{access_token:'TH|1777|'+secret,input_token:token});
  const {connection,publishingEnabled,stage}=await h.status();
  assert.equal(stage,'linked');
  assert.equal(publishingEnabled,true);
  assert.notEqual(connection.id,oldId);
  assert.equal(connection.expiresAtMs,permissions.expires_at*1000);
  secretFree(h.env.DB.sql.prepare('SELECT * FROM planner_social_credentials').all());
  const target=await h.target();
  secretFree(target);
  assert.deepEqual(JSON.parse(JSON.stringify(target)),{siteId:'test-site',connectionId:connection.id,
    revision:2,subject,label:'@studio.nord',expiresAtMs:permissions.expires_at*1000});
  assert.equal(await h.target({owner:'bob'}),null);
  assert.equal(await h.target({siteOrigin:'https://other.example'}),null);
  assert.equal(h.calls.length,7);
  h.env.TAKT_THREADS_CLIENT_ID='1778';
  assert.equal(await h.target(),null);
  h.env.TAKT_THREADS_CLIENT_SECRET='';
  assert.equal(await threadsPublishingReady(h.env,siteOrigin),false);
  assert.deepEqual(await h.status(),{provider:'threads',stage:'not_configured',connection:null,publishingEnabled:true});
});

test('missing permission, a different account/app or an invalid lifetime cannot unlock publication',async t=>{
  for (const patch of [{scopes:['threads_basic']},{scopes:['threads_content_publish']},{scopes:null},
      {user_id:'12345'},{type:'APP'},{is_valid:false},{app_id:'9'},{expires_at:start/1000},
      {data_access_expires_at:start/1000-1},{expires_at:'9999999999'},{error:{code:10}}]) {
    const h=harness(t,{debug:{...permissions,...patch}});
    assert.equal(await (await h.begin()).callback(),'failed');
    assert.equal(await h.target(),null);
    assert.equal(h.calls.length,4);
    assert.equal(h.writes.length,0);
    assert.equal(h.env.DB.sql.prepare('SELECT COUNT(*) AS n FROM planner_social_credentials').get().n,0);
  }
});

test('Threads text budget counts UTF-8 emoji bytes and preserves language-specific graphemes',()=>{
  for (const valid of ['a'.repeat(500),'ü'.repeat(500),'e\u0301'.repeat(500),'🌟'.repeat(125),'a'.repeat(496)+'🌟',text]) {
    assert.equal(validThreadsPost(valid),true);
  }
  for (const invalid of [null,9,{},'', '  \n\t','\udffe','a\x00b','a'.repeat(501),'a'.repeat(497)+'🌟','🌟'.repeat(126)]) {
    assert.equal(validThreadsPost(invalid),false);
  }
});

test('Workers without grapheme segmentation still load Threads and conservatively count UTF-8 bytes',async t=>{
  const saved=Intl.Segmenter;
  t.after(()=>{Intl.Segmenter=saved;});
  Intl.Segmenter=undefined;
  const {validThreadsPost:valid}=await import('../../modules/social/threads.mjs?fallback');
  assert.equal(valid('x'.repeat(500)),true);
  assert.equal(valid('é'.repeat(250)),true);
  assert.equal(valid('é'.repeat(251)),false);
  assert.equal(valid('🌟'.repeat(126)),false);
});

test('one approved request publishes text verbatim for the verified ID and returns only the media ID',async t=>{
  const h=harness(t);
  await h.login();
  const target=await h.target();
  let approvals=0;
  const result=await target.send({text,beforeSend:async()=>{
    assert.equal(h.writes.length,0);
    approvals++;
    return true;
  }});
  assert.equal(approvals,1);
  assert.deepEqual(result,{state:'published',remoteId,remoteUrl:null});
  assert.equal(h.calls.length,5);
  assert.equal(h.writes.length,1);
  const [request]=h.writes;
  assert.equal(request.url,graph+'/v1.0/'+subject+'/threads');
  assert.equal(request.method,'POST');
  assert.equal(request.redirect,'error');
  assert.equal(request.headers.get('Authorization'),'Bearer '+token);
  assert.equal(request.headers.get('Content-Type'),'application/x-www-form-urlencoded');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(await request.text())),{media_type:'TEXT',text,auto_publish_text:'true'});
});

test('expired or disconnected credentials, invalid content and failed send fences block before a write',async t=>{
  const debug={...permissions,data_access_expires_at:start/1000+60};
  const h=harness(t,{debug});
  await h.login();
  const target=await h.target();
  assert.equal(target.expiresAtMs,start+60000);
  for (const input of [{text:'',beforeSend:approve},{text},{text,beforeSend:async()=>false},
      {text,beforeSend:async()=>{throw Error(secret);}},{text,beforeSend:async()=>1}]) {
    await assert.rejects(target.send(input),/^Error: THREADS_SEND_BLOCKED$/);
  }
  await assert.rejects(target.send({text,beforeSend:async()=>{h.setTime(start+60000);return true;}}),/THREADS_SEND_BLOCKED/);
  assert.equal((await h.status()).stage,'expired');
  assert.equal((await h.status()).publishingEnabled,true);
  assert.equal(await h.target(),null);
  debug.data_access_expires_at+=3600;
  await h.login();
  const current=await h.target();
  const reply=await h.send(base+'disconnect',{connectionId:current.connectionId,revision:current.revision});
  assert.equal(reply.status,204);
  await assert.rejects(current.send({text,beforeSend:approve}),/THREADS_SEND_BLOCKED/);
  assert.equal(await h.target(),null);
  assert.equal(h.writes.length,0);
});

test('Threads never repeats ambiguous writes or mistakes a transient or malformed error for a definitive rejection',async t=>{
  for (const [state,publish] of [
    ['rejected',()=>Response.json({error:{code:190,message:token}},{status:401})],
    ['rejected',()=>Response.json({error:{code:100}},{status:400})],
    ['unconfirmed',()=>Response.json({error:{code:100,is_transient:true}},{status:400})],
    ['unconfirmed',()=>Response.json({error:{code:190},id:remoteId},{status:400})],
    ['unconfirmed',()=>Response.json({error:{code:100}},{status:500})],
    ['unconfirmed',()=>Response.json({id:'https://other.example/'})],
    ['unconfirmed',()=>new Response('{"id":"123","id":"456"}',{headers:{'Content-Type':'application/json'}})],
    ['unconfirmed',()=>Response.redirect('https://other.example/',307)],
    ['unconfirmed',()=>{throw Error(token);}],
  ]) {
    const h=harness(t,{publish});
    await h.login();
    assert.deepEqual(await (await h.target()).send({text,beforeSend:approve}),{state});
    assert.equal(h.writes.length,1);
    assert.equal(h.calls.length,5);
  }
});

test('Threads insights require a matching verified read scope and do not imply write access',async t=>{
  const h=harness(t,{enabled:false,debug:{...permissions,scopes:['threads_basic','threads_manage_insights']}});
  h.env.TAKT_THREADS_ANALYTICS_ENABLED='true';
  const step=await h.begin();
  assert.equal(step.auth.searchParams.get('scope'),'threads_basic,threads_manage_insights');
  assert.equal(await step.callback(),'linked');
  assert.equal(await h.target(),null);
  const {getInsightsGrant}=await import('../../modules/oauth/social-http.mjs');
  const scope={owner:'alice',siteOrigin,clock:()=>start};
  const read=await getInsightsGrant('threads',h.env,scope);
  assert.equal(read.subject,subject);
  assert.equal(await read.readAccess(),token);
  h.env.TAKT_THREADS_ANALYTICS_ENABLED='false';
  assert.equal(await read.readAccess(),null);
  const partial=harness(t);
  partial.env.TAKT_THREADS_ANALYTICS_ENABLED='true';
  const login=await partial.begin();
  assert.equal(login.auth.searchParams.get('scope'),'threads_basic,threads_content_publish,threads_manage_insights');
  assert.equal(await login.callback(),'failed');
});

test('Threads comment reads bind a separate verified scope and do not enable publishing',async t=>{
  for(const allowed of [true,false]){
    const scopes=['threads_basic','threads_manage_insights'];
    if(allowed)scopes.push('threads_read_replies');
    const h=harness(t,{enabled:false,debug:{...permissions,scopes}});
    h.env.TAKT_THREADS_ANALYTICS_ENABLED=h.env.TAKT_THREADS_COMMENTS_ENABLED='true';
    const step=await h.begin();
    assert.equal(step.auth.searchParams.get('scope'),'threads_basic,threads_manage_insights,threads_read_replies');
    assert.equal(await step.callback(),allowed?'linked':'failed');
    assert.equal(await h.target(),null);
  }
});
