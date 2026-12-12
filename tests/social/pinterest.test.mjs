import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter,png} from '../data/support.mjs';
import {fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {handleSocialOAuth} from '../../modules/oauth/social-http.mjs';
import {pinterestPublishingReady,pinterestTarget,validPinField,validPinLink} from '../../modules/social/pinterest.mjs';

const origin='https://planner.example',api='https://api.pinterest.com/v5';
const oauth='/api/providers/pinterest/oauth/',start=1796000000000;
const scope='user_accounts:read,boards:read,boards:write,pins:read,pins:write';
const token='fixture-pinterest-access',refresh='fixture-pinterest-refresh',secret='fixture-pinterest-secret';
const subject='982927957281000123',remoteId='9789235049234279188';
const board={id:'1234567890123456789',name:'Frühling 🌱',owner:{username:'studio'},privacy:'PUBLIC'};
const pin={boardId:board.id,boardName:board.name,title:'Balkon',description:'Blühender Garten\n🌼',
  alt:'Narzissen',link:'https://example.org/a?b=c+d&e=f',type:'image/png'};
const approved={pin,bytes:png,beforeSend:async()=>true};
const clean=value=>assert.doesNotMatch(JSON.stringify(value),/fixture-pinterest|Authorization|Bearer /);

function setup(t,{enabled=true}={}) {
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../drizzle/0025_social_oauth.sql',import.meta.url),'utf8'));
  const env={DB,BUCKET:{get(){throw Error('OAuth must not read media');}},
    TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin,TAKT_PINTEREST_CLIENT_ID:'1777',
    TAKT_PINTEREST_CLIENT_SECRET:secret,TAKT_PINTEREST_PUBLISHING_ENABLED:String(enabled),
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,32).toString('base64')}})};
  let time=start;
  const clock=()=>time;
  const calls=[],writes=[],forms=[];
  const provider={
    scopes:enabled?scope.split(',').reverse().join(' '):'user_accounts:read',
    profile:{id:subject,username:'studio'},
    list:url=>fixtureResponse(url,{items:[board],bookmark:null}),
    get:url=>fixtureResponse(url,board),
    publish:url=>fixtureResponse(url,{id:remoteId,board_id:board.id},{status:201})
  };
  async function transport(request) {
    calls.push(request);
    const url=request.url;
    if (url===api+'/oauth/token'&&request.method==='POST') {
      const form=Object.fromEntries(new URLSearchParams(await request.text()));
      forms.push(form);
      return fixtureResponse(url,{token_type:'bearer',access_token:token,expires_in:3600,scope:provider.scopes,
        response_type:form.grant_type,refresh_token:refresh+forms.length,refresh_token_expires_in:5184000});
    }
    if (url===api+'/user_account'&&request.method==='GET') return fixtureResponse(url,provider.profile);
    if (url.startsWith(api+'/boards?')&&request.method==='GET') return provider.list(url);
    if (url===api+'/boards/'+board.id&&request.method==='GET') return provider.get(url);
    if (url===api+'/pins'&&request.method==='POST') {
      writes.push(request);
      return provider.publish(url);
    }
    throw Error('Unexpected request');
  }
  const route=(path,body,headers={})=>handleSocialOAuth(new Request(origin+path,{
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{'oai-authenticated-user-id':'alice',
      ...(body&&{Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'}),...headers}
  }),env,{transport,clock});
  async function begin() {
    const response=await route(oauth+'start',{});
    assert.equal(response.status,200);
    const auth=new URL((await response.json()).authorizationUrl);
    const Cookie=response.headers.get('Set-Cookie').split(';')[0];
    return {auth,callback:async()=>{
      const reply=await route(oauth+'callback?state='+auth.searchParams.get('state')+'&code=example',null,{Cookie});
      clean(Object.fromEntries(reply.headers));
      assert.equal(reply.status,303);
      return new URL(reply.headers.get('Location')).searchParams.get('pinterest');
    }};
  }
  async function status() {
    const result=await (await route('/api/providers/social/readiness')).json();
    clean(result);
    return result.providers.find(p=>p.provider==='pinterest');
  }
  const target=(options={})=>pinterestTarget(env,{owner:'alice',siteOrigin:origin,transport,clock,...options});
  const login=async()=>{assert.equal(await (await begin()).callback(),'linked');return target();};
  const action=(operation,{connectionId,revision})=>route(oauth+operation,{connectionId,revision});
  return {env,provider,begin,login,target,status,action,calls,writes,forms,setTime:n=>time=n};
}

test('Pinterest publishing requires fresh OAuth consent bound to app, owner, site and enabled scope',async t=>{
  const h=setup(t,{enabled:false});
  assert.equal(await pinterestPublishingReady(h.env,origin),false);
  assert.deepEqual(await h.status(),{provider:'pinterest',stage:'ready',connection:null});
  const old=await h.begin();
  assert.equal(old.auth.searchParams.get('scope'),'user_accounts:read');
  h.env.TAKT_PINTEREST_PUBLISHING_ENABLED='true';
  assert.equal(await old.callback(),'failed');
  assert.equal(h.calls.length,0);
  h.env.TAKT_PINTEREST_PUBLISHING_ENABLED='false';
  assert.equal(await h.login(),null);
  const oldId=(await h.status()).connection.id;
  h.env.TAKT_PINTEREST_PUBLISHING_ENABLED='true';
  assert.equal(await pinterestPublishingReady(h.env,origin),true);
  assert.equal(await pinterestPublishingReady(h.env,'https://other.example'),false);
  assert.deepEqual(await h.status(),{provider:'pinterest',stage:'ready',connection:null,publishingEnabled:true});
  assert.equal(await h.target(),null);
  h.provider.scopes=scope;
  const fresh=await h.begin();
  assert.equal(fresh.auth.searchParams.get('scope'),scope);
  assert.equal(await fresh.callback(),'linked');
  const target=await h.target();
  const {connection,stage,publishingEnabled}=await h.status();
  assert.equal(stage,'linked');
  assert.equal(publishingEnabled,true);
  assert.notEqual(connection.id,oldId);
  assert.deepEqual(JSON.parse(JSON.stringify(target)),{siteId:'test-site',connectionId:connection.id,
    revision:2,subject,label:'@studio',expiresAtMs:start+3600000});
  clean(h.env.DB.sql.prepare('SELECT * FROM planner_social_credentials').all());
  assert.equal(await h.target({owner:'bob'}),null);
  assert.equal(await h.target({siteOrigin:'https://other.example'}),null);
  assert.equal(h.calls.length,4);
  h.env.TAKT_PINTEREST_CLIENT_ID='1778';
  assert.equal(await h.target(),null);
  await assert.rejects(target.boards(),/PINTEREST_BOARD_UNAVAILABLE/);
  h.env.TAKT_PINTEREST_CLIENT_SECRET='';
  assert.equal(await pinterestPublishingReady(h.env,origin),false);
  assert.equal((await h.status()).stage,'not_configured');
});

test('Pinterest keeps OAuth scopes and credentials when private media cannot be read',async t=>{
  const h=setup(t),bucket=h.env.BUCKET;
  const unavailable={provider:'pinterest',stage:'ready',connection:null,publishingEnabled:false,mediaUnavailable:true};
  delete h.env.BUCKET;
  h.env.TAKT_PINTEREST_PUBLISHING_ENABLED='false';
  assert.deepEqual(await h.status(),{provider:'pinterest',stage:'ready',connection:null});
  h.env.TAKT_PINTEREST_PUBLISHING_ENABLED='true';
  assert.deepEqual(await h.status(),unavailable);
  const attempt=await h.begin();
  assert.equal(attempt.auth.searchParams.get('scope'),scope);
  assert.equal(await attempt.callback(),'linked');
  const {connection}=await h.status();
  assert.equal(connection.label,'@studio');
  h.env.BUCKET=bucket;
  assert.deepEqual(await h.status(),{provider:'pinterest',stage:'linked',connection,publishingEnabled:true});
  const target=await h.target();
  assert.equal(target.connectionId,connection.id);
  for(const storage of [undefined,{}, {get:true}]) {
    h.env.BUCKET=storage;
    assert.deepEqual(await h.status(),{...unavailable,stage:'linked',connection});
    assert.equal(await pinterestPublishingReady(h.env,origin),false);
    assert.equal(await h.target(),null);
    await assert.rejects(target.boards(),/PINTEREST_BOARD_UNAVAILABLE/);
    await assert.rejects(target.send(approved),/PINTEREST_SEND_BLOCKED/);
  }
  assert.equal((await h.action('disconnect',target)).status,204);
  assert.deepEqual(await h.status(),unavailable);
  assert.equal(h.calls.length,2);
  assert.deepEqual(h.writes,[]);
});

test('missing, extra or duplicate scopes cannot authorize a Pin, including on refresh',async t=>{
  for (const bad of [null,'user_accounts:read',scope.replace(',boards:write',''),scope+',ads:read',
    scope.replace('pins:read','pins:write'),scope+',pins:write',scope.replace(',pins:write','')]) {
    const h=setup(t);
    h.provider.scopes=bad;
    assert.equal(await (await h.begin()).callback(),'failed');
    assert.equal(await h.target(),null);
    assert.equal(h.calls.length,1);
  }
  const h=setup(t);
  const original=await h.login();
  assert.equal(h.forms[0].continuous_refresh,'true');
  h.setTime(original.expiresAtMs);
  assert.equal((await h.status()).connection.canRefresh,true);
  h.provider.scopes=scope.split(',').reverse().join(', ');
  assert.equal((await h.action('refresh',original)).status,204);
  assert.deepEqual(h.forms[1],{grant_type:'refresh_token',scope,refresh_token:refresh+'1'});
  const renewed=await h.target();
  assert.equal(renewed.connectionId,original.connectionId);
  assert.equal(renewed.revision,original.revision+1);
  await assert.rejects(original.board(board.id),/PINTEREST_BOARD_UNAVAILABLE/);
  h.setTime(renewed.expiresAtMs);
  h.provider.scopes='user_accounts:read';
  assert.equal((await h.action('refresh',renewed)).status,503);
  assert.equal(await h.target(),null);
  assert.equal((await h.action('refresh',renewed)).status,409);
  assert.equal(h.forms.length,3);
  assert.equal(h.writes.length,0);
});

test('only public, owned, non-ad boards are returned and every cursor stays in the Pinterest query',async t=>{
  const h=setup(t),target=await h.login();
  const bookmark='ab+/==&privacy=ALL';
  const excluded=[{privacy:'SECRET'},{privacy:'PROTECTED'},{privacy:undefined},{is_ads_only:true},{owner:null},
    {owner:{username:'other'}},{id:'00'},{id:42},{name:'\u202e'},{name:'x'.repeat(201)},{name:token}];
  h.provider.list=url=>fixtureResponse(url,{items:[{...board,owner:{username:'STUDIO'},description:token},
    ...excluded.map(p=>({...board,...p}))],bookmark});
  const dto={id:board.id,name:board.name};
  assert.deepEqual(await target.boards(),{boards:[dto],bookmark});
  assert.equal(h.calls.at(-1).url,api+'/boards?privacy=PUBLIC&page_size=20');
  h.provider.list=url=>fixtureResponse(url,{items:[]});
  assert.deepEqual(await target.boards(bookmark),{boards:[],bookmark:null});
  assert.deepEqual([...new URL(h.calls.at(-1).url).searchParams],[['privacy','PUBLIC'],['page_size','20'],['bookmark',bookmark]]);
  assert.deepEqual(await target.board(board.id),dto);
  const before=h.calls.length;
  for (const id of [null,'0','+12','12/../oauth','9'.repeat(33),123]) await assert.rejects(target.board(id),/PINTEREST_BOARD_UNAVAILABLE/);
  for (const value of ['','\n','x'.repeat(2049),[]]) await assert.rejects(target.boards(value),/PINTEREST_BOARD_UNAVAILABLE/);
  assert.equal(h.calls.length,before);
  for (const row of [...excluded,{id:'123'}]) {
    h.provider.get=url=>fixtureResponse(url,{...board,...row});
    await assert.rejects(target.board(board.id),/PINTEREST_BOARD_UNAVAILABLE/);
  }
  for (const reply of [
    url=>fixtureResponse(url,{items:[board,board]}),url=>fixtureResponse(url,{items:[],bookmark:token}),
    url=>fixtureResponse(url,{items:[],bookmark}),url=>fixtureResponse(url,{items:[],extra:'x'.repeat(65536)}),
    url=>fixtureResponse(url,{items:[]},{redirected:true}),url=>fixtureResponse(url,{code:2,message:token},{status:403}),
    url=>fixtureResponse(url,'{"items":[],"items":[]}',{raw:true}),()=>{throw Error(secret);}
  ]) {
    h.provider.list=reply;
    await assert.rejects(target.boards(bookmark),/^Error: PINTEREST_BOARD_UNAVAILABLE$/);
  }
  assert.equal(h.writes.length,0);
});

test('one approved image_base64 request for the freshly verified board, with bounded Worker fallback',async t=>{
  const h=setup(t),target=await h.login();
  let approvals=0;
  const expected={state:'published',remoteId,remoteUrl:'https://www.pinterest.com/pin/'+remoteId+'/'};
  assert.deepEqual(await target.send({...approved,beforeSend:async()=>{
    assert.equal(h.calls.at(-1).url,api+'/boards/'+board.id);
    assert.equal(h.writes.length,0);
    approvals++;
    return true;
  }}),expected);
  assert.equal(approvals,1);
  assert.equal(h.writes.length,1);
  const [request]=h.writes;
  assert.equal(request.url,api+'/pins');
  assert.equal(request.redirect,'error');
  assert.equal(request.headers.get('Authorization'),'Bearer '+token);
  assert.equal(request.headers.get('Content-Type'),'application/json');
  assert.deepEqual(await request.json(),{board_id:board.id,title:pin.title,description:pin.description,alt_text:pin.alt,
    link:pin.link,media_source:{source_type:'image_base64',content_type:'image/png',data:Buffer.from(png).toString('base64')}});
  const bytes=new Uint8Array(2*1024*1024);
  bytes.set([255,216,255]);
  bytes[bytes.length-1]=254;
  Object.defineProperty(bytes,'toBase64',{value:undefined});
  h.provider.publish=url=>fixtureResponse(url,{id:remoteId,link:'https://other.example/'});
  assert.deepEqual(await target.send({...approved,bytes,pin:{...pin,type:'image/jpeg',title:'',description:'',alt:'',link:null}}),expected);
  assert.deepEqual(await h.writes[1].json(),{board_id:board.id,
    media_source:{source_type:'image_base64',content_type:'image/jpeg',data:Buffer.from(bytes).toString('base64')}});
});

test('invalid content, stale permissions and failed claims never submit a Pin',async t=>{
  const h=setup(t),target=await h.login();
  assert.equal(validPinField('🌼'.repeat(800),800),true);
  assert.equal(validPinLink(null),true);
  for (const link of ['','http://example.org/','https://me:password@example.org','https://@example.org',
    'https://bad host','https://example.org/a\\b','https://','https://x/'+ 'x'.repeat(2039),123]) {
    assert.equal(validPinLink(link),false);
  }
  for (const fields of [{title:'a'.repeat(101)},{description:'🌼'.repeat(801)},{alt:'x'.repeat(501)},
    {title:'\udffe'},{description:'a\x00b'},{type:'image/webp'},{type:'image/jpeg'},{boardId:'123?'},{link:'https://'}]) {
    await assert.rejects(target.send({...approved,pin:{...pin,...fields}}),/PINTEREST_SEND_BLOCKED/);
  }
  for (const bytes of [null,[],new Uint8Array(2*1024*1024+1),new Uint8Array([0])]) {
    await assert.rejects(target.send({...approved,bytes}),/PINTEREST_SEND_BLOCKED/);
  }
  assert.equal(h.calls.length,2);
  for (const beforeSend of [null,async()=>false,async()=>1,async()=>{throw Error(token); }]) {
    await assert.rejects(target.send({...approved,beforeSend}),/^Error: PINTEREST_SEND_BLOCKED$/);
  }
  let claims=0;
  const guarded={...approved,beforeSend:async()=>{claims++;return true;}};
  for (const changed of [{name:'Umbenannt'},{privacy:'SECRET'},{owner:{username:'other'}},{id:'123'}]) {
    h.provider.get=url=>fixtureResponse(url,{...board,...changed});
    await assert.rejects(target.send(guarded),/PINTEREST_SEND_BLOCKED/);
  }
  h.provider.get=async url=>{
    await h.action('disconnect',target);
    return fixtureResponse(url,board);
  };
  await assert.rejects(target.send(guarded),/PINTEREST_SEND_BLOCKED/);
  assert.equal(claims,0);
  assert.equal(await h.target(),null);
  h.provider.get=url=>fixtureResponse(url,board);
  const linked=await h.login();
  await assert.rejects(linked.send({...approved,beforeSend:async()=>{h.setTime(linked.expiresAtMs);return true;}}),/PINTEREST_SEND_BLOCKED/);
  assert.equal(h.writes.length,0);
});

test('only definitive API errors are rejections and ambiguous sends never retry',async t=>{
  const h=setup(t),target=await h.login();
  const denied={code:2,message:token};
  for (const [state,publish] of [
    ['rejected',url=>fixtureResponse(url,denied,{status:403})],
    ['rejected',url=>fixtureResponse(url,denied,{status:400})],
    ['unconfirmed',url=>fixtureResponse(url,denied,{status:500})],
    ['unconfirmed',url=>fixtureResponse(url,{...denied,id:remoteId},{status:400})],
    ['unconfirmed',url=>fixtureResponse(url,{id:remoteId,board_id:'123'})],
    ['unconfirmed',url=>fixtureResponse(url,{id:remoteId,is_owner:false})],
    ['unconfirmed',url=>fixtureResponse(url,{id:Number(remoteId)})],
    ['unconfirmed',url=>fixtureResponse(url,'{"id":"123","id":"456"}',{raw:true})],
    ['unconfirmed',url=>fixtureResponse(url,{id:'123',extra:'x'.repeat(65536)})],
    ['unconfirmed',()=>Response.redirect('https://other.example/',307)],
    ['unconfirmed',()=>{throw Error(token);}]
  ]) {
    h.provider.publish=publish;
    const before=h.writes.length;
    assert.deepEqual(await target.send(approved),{state});
    assert.equal(h.writes.length,before+1);
  }
});

test('a late approval cannot send and a stalled write stays unconfirmed even if Pinterest later responds',async t=>{
  const h=setup(t),target=await h.login();
  t.mock.timers.enable({apis:['setTimeout']});
  const waiting=Promise.withResolvers(),approval=Promise.withResolvers();
  const first=target.send({...approved,beforeSend:async()=>{
    waiting.resolve();
    return approval.promise;
  }});
  await waiting.promise;
  t.mock.timers.tick(15001);
  await assert.rejects(first,/PINTEREST_SEND_BLOCKED/);
  approval.resolve(true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.writes.length,0);

  const started=Promise.withResolvers(),response=Promise.withResolvers();
  h.provider.publish=()=>{started.resolve();return response.promise;};
  const second=target.send(approved);
  await started.promise;
  t.mock.timers.tick(15001);
  assert.deepEqual(await second,{state:'unconfirmed'});
  response.resolve(fixtureResponse(api+'/pins',{id:remoteId},{status:201}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.writes.length,1);
});
