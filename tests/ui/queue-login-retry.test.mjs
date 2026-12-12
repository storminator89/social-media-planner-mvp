import test from 'node:test';
import assert from 'node:assert/strict';
import {createConnectionsPanel} from '../../public/connections.js';
import {queuedReturnProvider} from '../../public/queue-delivery.js';
import {consumeQueueLogin,createQueueLoginRetry,rememberQueueLogin} from '../../public/queue-login.js';
import {socialIds} from '../../public/social-accounts.js';
import {YOUTUBE_SCOPES} from '../../public/youtube-auth.js';
import {NOW,ORIGIN,readiness,deferred,flush} from './youtube-fixtures.mjs';

const key='takt.queue.login-post';
const deadline=NOW+300000;
const linkedinScopes=['openid','profile','w_member_social'];
const urls={
  threads:['https://threads.com/oauth/authorize','threads_basic,threads_content_publish'],
  pinterest:['https://www.pinterest.com/oauth/','user_accounts:read,boards:read,boards:write,pins:read,pins:write'],
  reddit:['https://www.reddit.com/api/v1/authorize','identity read submit flair'],
  tiktok:['https://www.tiktok.com/v2/auth/authorize/','user.info.basic,video.upload'],
  bluesky:['https://bsky.social/oauth/authorize'],
  linkedin:['https://www.linkedin.com/oauth/v2/authorization',linkedinScopes.join(' ')],
  youtube:['https://accounts.google.com/o/oauth2/v2/auth',YOUTUBE_SCOPES.join(' ')]
};
function authorization(id,now){
  const [base,scope]=urls[id];
  const params=id==='bluesky'?{client_id:ORIGIN+'/bluesky-client-metadata.json',request_uri:'urn:ietf:params:oauth:request_uri:fixture'}:
    {response_type:'code',redirect_uri:ORIGIN+'/api/providers/'+id+'/oauth/callback',scope,state:'S'.repeat(43),
      [id==='tiktok'?'client_key':'client_id']:'example123'};
  if(id==='reddit')params.duration='permanent';
  if(['linkedin','youtube'].includes(id))params.nonce='N'.repeat(43);
  if(id==='youtube')Object.assign(params,{client_id:'123-example.apps.googleusercontent.com',code_challenge:'C'.repeat(43),
    code_challenge_method:'S256',access_type:'online',include_granted_scopes:'false',prompt:'select_account'});
  return {authorizationUrl:base+'?'+new URLSearchParams(params),expiresAtMs:now+60000};
}

async function setup(t,provider='threads',{outcome='cancelled',posting=true,fail,delay}={}){
  const ref={provider,postId:'draft',channelId:'saved-channel',revision:4};
  const state={revision:4,channels:[{id:ref.channelId,platform:provider}],posts:[{id:ref.postId,status:'draft',channels:[ref.channelId]}]};
  let time=NOW+60000,cleared=0;
  const now=()=>time;
  const storage=new Map(),events=new Map(),moves=[],starts=[];
  const document=Object.assign(new EventTarget(),{hidden:false,visibilityState:'visible'});
  const browser=Object.assign(new EventTarget(),{document,location:{origin:ORIGIN,href:ORIGIN+'/?'+provider+'='+outcome+'#connections'},
    history:{replaceState(_state,_title,path){browser.location.href=ORIGIN+path;}},
    sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
  rememberQueueLogin(browser,ref,NOW);
  let queueReturn;
  assert.equal(consumeQueueLogin(browser,ORIGIN,now(),selection=>{
    queueReturn=createQueueLoginRetry(browser,selection,{now,onClear:()=>cleared++,
      current:value=>queuedReturnProvider(state,value)===provider});
  }),null);
  const container={ownerDocument:document,contains:()=>false,querySelector:()=>null,setAttribute(){},
    addEventListener:(type,fn)=>events.set(type,fn),removeEventListener(){}};
  const offline=async()=>{throw Error('offline');};
  const start=async id=>{
    starts.push(id);
    if(delay)await delay.promise;
    if(fail==='url')return {authorizationUrl:'https://invalid.example/',expiresAtMs:now()+60000};
    return authorization(id,now());
  };
  const linkedin={schemaVersion:1,provider:'linkedin',stage:'ready',targetConfirmed:true,connection:null,canDisconnect:false,
    capabilities:{initiation:true,callback:true,tokenExchange:true,accountVerification:true,publishing:false},
    requiredScopes:linkedinScopes,authorizationUrl:null,blockerCodes:posting?[]:['PUBLISHING_DISABLED']};
  const youtube=readiness('ready');
  if(posting)youtube.blockerCodes=youtube.blockerCodes.filter(code=>code!=='PRIVATE_UPLOAD_DISABLED');
  const account=id=>({provider:id,stage:'ready',connection:null,publishingEnabled:posting,
    ...(!posting&&['pinterest','tiktok'].includes(id)?{mediaUnavailable:true}:{})});
  const panel=createConnectionsPanel({
    siteOrigin:ORIGIN,windowTarget:browser,container,now,queueReturn,mastodonFetcher:offline,xClient:{load:offline},
    linkedinClient:{load:async()=>linkedin,start:()=>start('linkedin')},youtubeClient:{load:async()=>youtube,start:()=>start('youtube')},
    hostedFetcher:async(path,{method})=>{
      if(path==='/api/providers/social/readiness')return Response.json({providers:socialIds.map(account)});
      if(path==='/api/providers/bluesky/oauth/readiness')return Response.json(account('bluesky'));
      if(method==='POST'&&path.endsWith('/oauth/start'))return Response.json(await start(path.split('/')[3]));
      return offline();
    },
    navigate:url=>{moves.push(url);if(fail==='navigation')throw Error('blocked');}
  });
  t.after(()=>panel.destroy());
  panel.show();
  await flush();
  assert.equal(browser.location.href,ORIGIN+'/#connections');
  assert.deepEqual(queueReturn.ref,ref);
  assert.equal(storage.size,0);
  assert.deepEqual(starts,[]);
  assert.deepEqual(moves,[]);
  function click(id=provider){
    const row={dataset:{accountRow:id}};
    const card={querySelector:()=>row};
    const video=['linkedin','youtube'].includes(id);
    const selector=video?'[data-'+id+'-start]':'[data-social-action]';
    const control={dataset:video?{}:{socialAction:id+'-start'}};
    events.get('click')({target:{closest:s=>s==='.connection-card'?card:s===selector?control:null}});
  }
  return {ref,state,storage,starts,moves,browser,panel,click,queueReturn,now,setTime:value=>time=value,get cleared(){return cleared;}};
}

for(const provider of Object.keys(urls))test(provider+' resumes the exact queue variant only after a second explicit login',async t=>{
  for(const outcome of ['cancelled','failed']){
    const h=await setup(t,provider,{outcome});
    h.setTime(deadline-2);
    h.click();
    assert.equal(h.storage.size,0);
    await flush();
    assert.deepEqual(h.starts,[provider]);
    assert.deepEqual(h.moves,[authorization(provider,h.now()).authorizationUrl]);
    assert.equal(h.cleared,1);
    assert.equal(h.queueReturn.ref,null);
    assert.deepEqual(JSON.parse(h.storage.get(key)),{...h.ref,expiresAtMs:deadline});
    h.browser.location.href=ORIGIN+'/?'+provider+'=linked#connections';
    assert.deepEqual(consumeQueueLogin(h.browser,ORIGIN,deadline-1),h.ref);
    assert.equal(consumeQueueLogin(h.browser,ORIGIN,deadline-1),null);
    assert.equal(h.storage.size,0);
  }
});

test('retry does not reset the deadline, including after another cancellation',async t=>{
  const h=await setup(t);
  h.click();
  await flush();
  h.browser.location.href=ORIGIN+'/?threads=failed#connections';
  let retry;
  consumeQueueLogin(h.browser,ORIGIN,deadline-2,ref=>{
    retry=createQueueLoginRetry(h.browser,ref,{current:()=>true,now:()=>deadline-1});
  });
  h.browser.location.href=ORIGIN+'/#connections';
  const prepare=retry.select('threads');
  prepare(true);
  assert.throws(()=>prepare(true));
  assert.deepEqual(JSON.parse(h.storage.get(key)),{...h.ref,expiresAtMs:deadline});
  h.browser.location.href=ORIGIN+'/?threads=linked#connections';
  assert.equal(consumeQueueLogin(h.browser,ORIGIN,deadline),null);
});

test('a late response cannot restore a stale or hidden variant, different tab, view or account',async t=>{
  for(const change of [
    h=>h.state.revision++,h=>h.state.posts[0].status='archived',h=>h.state.channels[0].platform='linkedin',
    h=>h.setTime(deadline),h=>h.setTime(NOW-1),h=>h.browser.opener={},h=>h.browser.location.href=ORIGIN+'/#queue',
    h=>{const doc=h.browser.document;doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));doc.visibilityState='visible';},
    h=>h.panel.hide(),h=>h.click('reddit')
  ]){
    const delay=deferred();
    const h=await setup(t,'threads',{delay});
    h.click();
    assert.deepEqual(h.starts,['threads']);
    change(h);
    delay.resolve();
    await flush();
    assert.equal(h.storage.size,0,String(change));
    assert.deepEqual(h.moves,[],String(change));
    assert.equal(h.queueReturn.ref,null);
  }
});

test('a different provider cancels the link even when that login fails',async t=>{
  const h=await setup(t,'threads',{fail:'url'});
  h.click('bluesky');
  await flush();
  assert.deepEqual(h.starts,['bluesky']);
  assert.deepEqual(h.moves,[]);
  assert.equal(h.queueReturn.ref,null);
  assert.equal(h.storage.size,0);
});

test('profile-only access or missing media storage allows ordinary login without the Queue hint',async t=>{
  for(const id of ['linkedin','youtube','pinterest','tiktok','bluesky']){
    const h=await setup(t,id,{posting:false});
    h.click();
    await flush();
    assert.deepEqual(h.moves,[authorization(id,h.now()).authorizationUrl]);
    assert.equal(h.storage.size,0);
  }
});

test('an invalid URL, blocked navigation or a restored page leaves no retry hint',async t=>{
  for(const fail of ['url','navigation','back']){
    const h=await setup(t,'threads',{fail});
    h.click();
    await flush();
    if(fail==='back'){
      assert.ok(h.storage.has(key));
      h.browser.dispatchEvent(new Event('pagehide'));
      h.browser.dispatchEvent(new Event('pageshow'));
      await flush();
    }
    assert.equal(h.queueReturn.ref,null);
    assert.equal(h.storage.size,0);
    assert.equal(h.moves.length,fail==='url'?0:1);
    assert.deepEqual(h.starts,['threads']);
  }
});

test('a retry cannot be forged, overwrite newer logins or be prepared without a click',async t=>{
  const h=await setup(t);
  assert.equal(createQueueLoginRetry(h.browser,{...h.ref},{current:()=>true}),null);
  assert.equal(createQueueLoginRetry({},h.queueReturn.ref,{current:()=>true}),null);
  assert.equal(h.queueReturn.select('reddit'),undefined);
  assert.equal(h.queueReturn.select('threads'),undefined);
  assert.equal(h.storage.size,0);
  const next=await setup(t);
  next.storage.set(key,'newer');
  next.click();
  await flush();
  assert.equal(next.storage.get(key),'newer');
  assert.equal(next.moves.length,1);
});
