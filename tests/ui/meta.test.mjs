import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {initMetaPage,readMetaReadiness,readMetaTargets,metaAuthorizationURL,metaSavedMedia,readMetaSchedule,readMetaReviewSchedule,readMetaReceipt,readInstagramReadiness} from '../../public/meta.js';
import {scheduleIssueMessage} from '../../public/schedule-feedback.js';
import {renderConnections} from '../../public/connections.js';
import {metaHandoffReference,metaPublicationSource,readMetaHandoff,savedMetaPost,rememberPost,restorePost,metaRetryHandoff} from '../../public/meta-handoff.js';

const origin = 'https://planner.example';
const now = 1780000000000;
const linked = () => ({schemaVersion:1,provider:'meta',stage:'linked',publishingEnabled:true,instagramPublishingEnabled:true,canStart:false,canDisconnect:true,connection:{
  id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,pageId:'202',pageName:'Studio Nord',
  instagramAccountId:'303',instagramUsername:'studio.nord',expiresAtMs:now + 60000
}});
const media = id => ({id,filename:id + '.jpg',mimeType:'image/jpeg',size:512,altText:'Vorschaubild',url:'/api/planner/media/' + id});

test('Connections displays the Meta area only on the hosted site without reusing stale Instagram status',() => {
  const state = {providers:[{provider:'instagram',status:'not_connected',accountLabel:'Legacy demo',blockerCodes:[]}]};
  const render = siteOrigin => renderConnections({phase:'ready',state,siteOrigin});
  for (const local of [null,'http://127.0.0.1:3000','https://localhost','https://preview.localhost']) assert.doesNotMatch(render(local),/href="\/meta\.html"/);
  const hosted = render(origin);
  assert.match(hosted,/href="\/meta\.html"/);
  const card = hosted.match(/<article[^>]*aria-labelledby="connection-instagram"[^>]*>[\s\S]*?<\/article>/)?.[0] ?? '';
  assert.match(card,/class="connection-status neutral"/);
  assert.doesNotMatch(hosted,/Legacy demo|Instagram-Versand nicht verfügbar/);
});

test('readiness only accepts server-confirmed account fields and consistent stage flags',() => {
  assert.equal(readMetaReadiness({...linked(),directInstagram:true}).directInstagram,true);
  assert.throws(() => readMetaReadiness({...linked(),directInstagram:1}));
  assert.equal(readMetaReadiness({...linked(),accountSelection:true}).accountSelection,true);
  assert.throws(() => readMetaReadiness({...linked(),accountSelection:'true'}));
  for (const stage of ['linked','expired']) {
    const value = {...linked(),stage,canStart:stage==='expired'};
    value.connection.raw = 'secret';
    assert.equal(readMetaReadiness(value).connection.pageName,'Studio Nord');
    assert.equal(Object.hasOwn(readMetaReadiness(value).connection,'raw'),false);
  }
  for (const stage of ['ready','not_configured']) {
    const value = {...linked(),stage,canStart:stage==='ready',canDisconnect:false,publishingEnabled:false,instagramPublishingEnabled:false,connection:null};
    assert.deepEqual(readMetaReadiness(value),{stage,canStart:stage==='ready',canDisconnect:false,publishingEnabled:false,instagramPublishingEnabled:false,connection:null});
  }
  for (const patch of [{stage:'connected'},{publishingEnabled:undefined},{connection:null},{canStart:true},{canDisconnect:false},
    {connection:{...linked().connection,instagramAccountId:null}},{connection:{...linked().connection,expiresAtMs:null}}]) {
    assert.throws(() => readMetaReadiness({...linked(),...patch}));
  }
  const pageOnly = {...linked(),instagramPublishingEnabled:false};
  pageOnly.connection.instagramAccountId = null;
  pageOnly.connection.instagramUsername = null;
  assert.equal(readMetaReadiness(pageOnly).connection.instagramAccountId,null);
});

test('direct Instagram accepts only the confirmed handle and numeric account ID without a Facebook Page', () => {
  const {id,revision,expiresAtMs} = linked().connection;
  const connection = {id,revision,expiresAtMs,label:'@studio.nord',subject:'1234567890123456789',secret:'hidden'};
  const data = {stage:'linked',provider:'instagram',connection,publishingEnabled:true};
  assert.deepEqual(readInstagramReadiness(data),{stage:'linked',publishingEnabled:true,instagramPublishingEnabled:true,canDisconnect:true,canStart:false,
    connection:{id,revision,expiresAtMs,instagramAccountId:connection.subject,instagramUsername:'studio.nord'}});
  assert.equal(readInstagramReadiness({...data,stage:'expired'}).canStart,true);
  assert.equal(readInstagramReadiness({...data,stage:'ready',connection:null}).canStart,true);
  assert.equal(readInstagramReadiness({...data,stage:'not_configured',connection:null,publishingEnabled:false}).canStart,false);
  assert.equal(readInstagramReadiness({stage:'not_configured',provider:'instagram',connection:null,canPublish:false}).canStart,false);
  for (const patch of [{stage:'ready'},{provider:'meta'},{publishingEnabled:'true'},{connection:null}]) {
    assert.throws(() => readInstagramReadiness({...data,...patch}));
  }
  for (const patch of [{id:'malformed'},{revision:0},{expiresAtMs:null},{label:'studio.nord'},{subject:'-1'},{subject:123}]) {
    assert.throws(() => readInstagramReadiness({...data,connection:{...connection,...patch}}));
  }
});

test('Meta picker accepts only unique page pairs, no implicit single choice or private fields', () => {
  const first = {pageId:'202',pageName:'Studio Nord',instagramAccountId:'303',instagramUsername:'studio.nord'};
  const second = {pageId:'205',pageName:'Studio West',instagramAccountId:null,instagramUsername:null};
  const empty = {targets:[],expiresAtMs:null};
  assert.deepEqual(readMetaTargets(empty),empty);
  const expected = {targets:[first,second],expiresAtMs:now+60000};
  assert.deepEqual(readMetaTargets({...expected,targets:[{...first,token:'secret'},second],private:'value'}),expected);
  for (const patch of [{targets:null},{targets:[]},{targets:[first]},{targets:[first,first]},{expiresAtMs:null},
    {targets:[first,{...second,pageId:'bad'}]},{targets:[first,{...second,instagramAccountId:'404'}]},
    {targets:[first,{...second,instagramUsername:'bogus'}]},{targets:[first,{...second,pageName:''}]}]) {
    assert.throws(() => readMetaTargets({...expected,...patch}));
  }
});

test('planner handoff carries the exact saved revision, channel text and at most one media reference', () => {
  const href = metaHandoffReference('post-1','facebook-studio',12);
  assert.equal(href,'/meta.html#planner=post-1&channel=facebook-studio&revision=12');
  const reference = readMetaHandoff(href.slice(href.indexOf('#')));
  const variant = {channelId:'facebook-studio',body:'  Eigener Kanaltext\n',format:'post',mediaIds:['owned-image']};
  const state = {revision:12,channels:[{id:'facebook-studio',platform:'facebook'}],posts:[{id:'post-1',stage:'planned',variants:[variant]}]};
  const saved = savedMetaPost(state,reference);
  assert.deepEqual(saved,{provider:'facebook',text:variant.body,mediaId:'owned-image'});
  assert.deepEqual(metaPublicationSource(saved,reference,{...saved}),{postId:'post-1',channelId:'facebook-studio',revision:12});
  for (const change of [{text:saved.text.trim()},{provider:'instagram'},{mediaId:null},{mediaId:'other-image'}]) {
    assert.equal(metaPublicationSource(saved,reference,{...saved,...change}),null);
  }
  assert.throws(() => savedMetaPost({...state,revision:13},reference),/Planerstand/);
  assert.throws(() => savedMetaPost({...state,channels:[{...state.channels[0],enabled:false}]},reference),/nicht verfügbar/);
  assert.throws(() => savedMetaPost({...state,channels:[{id:'facebook',platform:'instagram'}],
    posts:[{...state.posts[0],variants:[{...variant,channelId:'facebook'}]}]},{...reference,channelId:'facebook'}),/nicht verfügbar/);
  variant.mediaIds.push('second-image');
  assert.throws(() => savedMetaPost(state,reference),/mehrere Medien/);
  assert.throws(() => readMetaHandoff('#planner=a&channel=b&revision=1&revision=2'),/ungültig/);
});

function tab() {
  const values = new Map();
  return {values,location:{origin},sessionStorage:{
    getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)
  }};
}

test('only an explicit Facebook grant upgrade immediately restores the handoff after cancelled or failed consent',() => {
  const browser = tab();
  const {values} = browser;
  const hash = '#planner=atelier&channel=instagram&revision=12';
  for (const outcome of ['cancelled','failed']) {
    for (const [direct,upgrade] of [[false,false],[true,false],[true,true],[false,true]]) {
      const url = new URL('/meta.html?'+(direct?'instagram':'meta')+'='+outcome,origin);
      rememberPost(browser,hash,direct,upgrade);
      const saved = JSON.parse([...values.values()][0]);
      const retry = !direct && upgrade;
      assert.deepEqual(saved,{id:'atelier',channelId:'instagram',revision:12,expiresAtMs:saved.expiresAtMs,...retry&&{upgrade:true}});
      const returns = [];
      restorePost(browser,url,outcome,direct,id=>returns.push(id));
      assert.equal(url.hash,retry?hash:'');
      assert.deepEqual(returns,retry?[]:['atelier']);
      assert.equal(values.size,0);
      url.hash = '';
      restorePost(browser,url,outcome,direct,id=>returns.push(id));
      assert.deepEqual(returns,retry?[]:['atelier']);
      assert.equal(url.hash,'');
    }
  }
  const url = new URL('/meta.html?meta=cancelled#receipt='+'a'.repeat(64),origin);
  rememberPost(browser,hash,false,true);
  restorePost(browser,url,'cancelled',false);
  assert.equal(url.hash,'#receipt='+'a'.repeat(64));
  assert.equal(values.size,0);
});

test('Meta failures offer a link without restoring the editor while successful login and Instagram upgrade keep their handoff',() => {
  const browser = tab(), returns = [];
  for (const [outcome,direct,channelId,link] of [
    ['failed',false,'page-1',true],['cancelled',true,'photo-feed',true],
    ['permissions',false,'facebook',true],['no_targets',false,'facebook',true],
    ['linked',true,'photo-feed',false],['linked',false,'page-1',false],
    ['choose',false,'facebook',false],['no_instagram',false,'instagram',false]
  ]) {
    const url = new URL('/meta.html?'+(direct?'instagram':'meta')+'='+outcome,origin);
    const hash = '#planner=atelier-1&channel='+channelId+'&revision=0';
    rememberPost(browser,hash,direct);
    restorePost(browser,url,outcome,direct,id=>returns.push(id));
    assert.deepEqual(returns.splice(0),link?['atelier-1']:[]);
    assert.equal(url.hash,link?'':hash);
    assert.equal(browser.values.size,0);
  }
});

test('a second explicit Facebook or Instagram login can reuse the saved variant within the original time limit',t=>{
  let time=now;
  t.mock.method(Date,'now',()=>time);
  for (const [channelId,direct] of [['facebook',false],['instagram',true],['instagram',false]]) {
    const field=direct?'instagram':'meta';
    const browser=tab();
    const hash='#planner=atelier&channel='+channelId+'&revision=12';
    const ready=direct ? readInstagramReadiness({stage:'ready',provider:'instagram',connection:null,publishingEnabled:true}) :
      readMetaReadiness({schemaVersion:1,provider:'meta',stage:'ready',canStart:true,canDisconnect:false,connection:null,
        publishingEnabled:true,instagramPublishingEnabled:false,accountSelection:true,instagramDiscoveryEnabled:true});
    time=now;
    rememberPost(browser,hash,direct);
    const original=browser.values.get('takt.'+field+'.login-post');
    let retry;
    for (const outcome of ['cancelled','failed']) {
      time+=60000;
      const url=new URL('/meta.html?'+field+'='+outcome,origin);
      retry=null;
      restorePost(browser,url,outcome,direct,(id,value)=>{assert.equal(id,'atelier');retry=value;});
      assert.equal(url.hash,'');
      assert.equal(browser.values.size,0);
      assert.deepEqual(retry,{id:'atelier',channelId,revision:12,expiresAtMs:now+300000,direct});
      const next=metaRetryHandoff(retry,ready,direct);
      assert.equal(next,hash);
      rememberPost(browser,next,direct,false,retry.expiresAtMs);
      assert.equal(browser.values.get('takt.'+field+'.login-post'),original);
    }
    const linked=new URL('/meta.html?'+field+'=linked',origin);
    restorePost(browser,linked,'linked',direct);
    assert.equal(linked.hash,hash);
    assert.equal(browser.values.size,0);
    time=now+299999;
    const before=metaRetryHandoff(retry,ready,direct);
    assert.equal(before,hash);
    time++;
    assert.equal(metaRetryHandoff(retry,ready,direct),null);
    rememberPost(browser,before,direct,false,retry.expiresAtMs);
    assert.equal(browser.values.size,0,'a late start response cannot refresh an expired reference');
  }
});

test('a retry cannot transfer a different channel, login mode, absent permission or invalid reference',t=>{
  t.mock.method(Date,'now',()=>now);
  const ready={canStart:true,publishingEnabled:true,instagramPublishingEnabled:true};
  const retry={id:'atelier',channelId:'instagram',revision:4,direct:false,expiresAtMs:now+300000};
  for (const patch of [{canStart:false},{publishingEnabled:false},{instagramPublishingEnabled:false},
      {directInstagram:true},{instagramMediaUnavailable:true}]) {
    assert.equal(metaRetryHandoff(retry,{...ready,...patch},false),null);
  }
  for (const patch of [{id:'../elsewhere'},{channelId:'photo-feed'},{channelId:'linkedin'},{revision:-1},
      {direct:true},{expiresAtMs:now+300001},{expiresAtMs:now}]) {
    assert.equal(metaRetryHandoff({...retry,...patch},ready,false),null);
  }
  assert.equal(metaRetryHandoff(retry,ready,true),null);
  assert.equal(metaRetryHandoff({...retry,channelId:'facebook',direct:true},ready,true),null);
  for (const outcome of ['permissions','no_targets']) {
    const browser=tab(),url=new URL('/meta.html?meta='+outcome,origin),returned=[];
    rememberPost(browser,'#planner=atelier&channel=instagram&revision=4');
    restorePost(browser,url,outcome,false,(id,hint)=>returned.push([id,hint]));
    assert.deepEqual(returned,[['atelier',null]]);
    assert.equal(browser.values.size,0);
    assert.equal(url.hash,'');
  }
});

test('a blocked redirect and both browser Back paths clear the hint without another login or planner request',async t=>{
  let time=now,blocked=true;
  t.mock.method(Date,'now',()=>time);
  const browser=tab(),events={},attempts=[];
  const location=new URL('/meta.html?meta=cancelled',origin);
  const authorization=new URL('https://www.facebook.com/v26.0/dialog/oauth');
  authorization.search=new URLSearchParams({client_id:'13',config_id:'42',redirect_uri:origin+'/api/providers/meta/oauth/callback',
    response_type:'code',state:'a'.repeat(43)});
  Object.assign(browser,{location,history:{replaceState(_data,_title,path){location.href=new URL(path,origin).href;}},
    addEventListener(name,fn){events[name]=fn;},top:{location:{set href(value){
      attempts.push(value);
      if (blocked) throw Error('Navigation blocked');
    }}}});
  const requests=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    requests.push(options.method+' '+path);
    if (path.endsWith('/readiness')) return Response.json({schemaVersion:1,provider:'meta',stage:'ready',canStart:true,
      canDisconnect:false,publishingEnabled:true,instagramPublishingEnabled:false,connection:null});
    return Response.json({authorizationUrl:authorization.href,expiresAtMs:time+60000});
  });
  const html=readFileSync(new URL('../../public/meta.html',import.meta.url),'utf8');
  const controls=Object.fromEntries([...html.matchAll(/id="(meta-[\w-]+)"/g)].map(([,id])=>[id,{
    id,dataset:{},options:[{},{}],addEventListener(){},replaceChildren(){},querySelector(){return {setAttribute(){}};},
    removeAttribute(){},hasAttribute(){return false;}
  }]));
  const page={querySelectorAll:()=>Object.values(controls),createElement:()=>({})};
  const wait=()=>new Promise(resolve=>setImmediate(resolve));
  const hash='#planner=atelier&channel=facebook&revision=4';
  rememberPost(browser,hash);
  initMetaPage(page,browser);
  await wait();
  assert.equal(browser.values.size,0);
  assert.equal(attempts.length,0);
  const connect=controls['meta-ask-connect'];
  await connect.onclick();
  assert.equal(browser.values.size,0);
  assert.equal(connect.disabled,false);
  blocked=false;
  time+=60000;
  await connect.onclick();
  assert.equal(JSON.parse(browser.values.get('takt.meta.login-post')).expiresAtMs,now+300000);
  events.pagehide();
  events.pageshow({persisted:true});
  await wait();
  assert.equal(browser.values.size,0);
  rememberPost(browser,hash);
  initMetaPage(page,browser);
  await wait();
  assert.equal(browser.values.size,0);
  assert.deepEqual(attempts,[authorization.href,authorization.href]);
  const read='GET /api/providers/meta/oauth/readiness',start='POST /api/providers/meta/oauth/start';
  assert.deepEqual(requests,[read,start,start,read,read]);
});

test('return links require an exact provider URL, tab and one unexpired, well-formed navigation hint',t => {
  t.mock.method(Date,'now',()=>now);
  for (const direct of [false,true]) {
    const field = direct?'instagram':'meta';
    const landing = origin+'/meta.html?'+field+'=failed';
    const record = {id:'atelier',channelId:'photo-feed',revision:4,expiresAtMs:now+300000};
    function read({href=landing,hint=record,mutate}={}) {
      const browser = tab(), returns = [];
      const key = 'takt.'+field+'.login-post';
      browser.sessionStorage.setItem(key,typeof hint==='string'?hint:JSON.stringify(hint));
      mutate?.(browser);
      const url = new URL(href);
      restorePost(browser,url,'failed',direct,id=>returns.push(id));
      assert.equal(url.href,href);
      if (!mutate) assert.equal(browser.values.size,0);
      return returns;
    }
    assert.deepEqual(read(),['atelier']);
    for (const href of [landing+'&next=elsewhere',landing+'&'+field+'=failed',landing+'#planner=injected',
      landing+'#receipt='+'a'.repeat(64),landing.replace('failed','cancelled'),landing.replace('failed','%66ailed'),
      landing.replace(field+'=',direct?'meta=':'instagram='),landing.replace('/meta.html','/other'),
      landing.replace(origin,'https://elsewhere.example')]) assert.deepEqual(read({href}),[]);
    for (const hint of ['{','a'.repeat(513),null,{target:'instagram',expiresAtMs:now+1000},
      ...[{id:'../elsewhere'},{id:'a&next=evil'},{channelId:''},{revision:-1},{revision:'4'},
        {expiresAtMs:now},{expiresAtMs:now+300001},{upgrade:'yes'},{href:'https://elsewhere.example'}]
        .map(patch=>({...record,...patch}))]) assert.deepEqual(read({hint}),[]);
    for (const mutate of [b=>{b.opener={};},b=>{b.sessionStorage.removeItem=()=>{throw Error('disabled');};},
      b=>{b.sessionStorage.getItem=()=>{throw Error('disabled');};}]) assert.deepEqual(read({mutate}),[]);
  }
});

test('only the exact unexpired Facebook OAuth redirect for the same site is usable',() => {
  const url = new URL('https://www.facebook.com/v26.0/dialog/oauth');
  url.search = new URLSearchParams({client_id:'13',config_id:'42',redirect_uri:origin+'/api/providers/meta/oauth/callback',response_type:'code',state:'a'.repeat(43)});
  const dto = {authorizationUrl:url.href,expiresAtMs:now + 60000};
  assert.equal(metaAuthorizationURL(dto,origin,now),url.href);
  assert.throws(() => metaAuthorizationURL({...dto,expiresAtMs:now},origin,now));
  for (const mutation of [next => next.hostname = 'evil.example', next => next.username = 'bad', next => next.hash = 'unexpected',
    next => next.pathname = '/dialog/oauth',next => next.searchParams.set('redirect_uri','https://evil.example/'),
    next => next.searchParams.append('state','another'),next => next.searchParams.set('response_type','token')]) {
    const next = new URL(url);
    mutation(next);
    assert.throws(() => metaAuthorizationURL({...dto,authorizationUrl:next.href},origin,now));
  }
});

test('saved media selection rejects external and duplicated references, inline data, WebM and oversized files',() => {
  const records = [media('valid'),media('dupe'),{...media('dupe'),filename:'changed.jpg'},
    {...media('data'),dataUrl:'data:image/jpeg;base64,AAAA'},
    {...media('external'),url:'https://remote.example/photo.jpg'},
    {...media('escaped'),url:'/api/planner/media/elsewhere'},
    {...media('video'),filename:'reel.mp4',mimeType:'video/mp4'},
    {...media('webm'),mimeType:'video/webm'},
    {...media('big-reel'),mimeType:'video/mp4',size:8 * 1024 * 1024 + 1},
    {...media('oversized'),size:8 * 1024 * 1024 + 1}];
  const result = metaSavedMedia(records);
  assert.deepEqual([...result.values()],[{id:'valid',name:'valid.jpg',type:'image/jpeg',alt:'Vorschaubild',url:'/api/planner/media/valid'},
    {id:'video',name:'reel.mp4',type:'video/mp4',alt:'Vorschaubild',url:'/api/planner/media/video'}]);
});


test('Meta review keeps the original slot without allowing a conflicting or unconfirmed schedule', () => {
  const slot = {scheduledAt:'2026-12-22T09:00:00.000Z',timezone:'Europe/Berlin'};
  assert.deepEqual(readMetaReviewSchedule({},null),{planned:null,schedule:null,scheduleMessage:''});
  assert.deepEqual(readMetaReviewSchedule({schedule:slot},slot),{planned:slot,schedule:slot,scheduleMessage:''});
  for (const code of ['disabled','offline','too_soon','too_late','access_expires','unavailable']) {
    const feedback = readMetaReviewSchedule({scheduleIssue:code},slot);
    assert.deepEqual(feedback,{planned:slot,schedule:null,scheduleMessage:scheduleIssueMessage(code)});
    assert.throws(()=>readMetaReviewSchedule({scheduleIssue:code,schedule:slot},slot));
    assert.throws(()=>readMetaReviewSchedule({scheduleIssue:code},null));
  }
  for (const response of [{},{schedule:{...slot,timezone:'America/Toronto'}},{schedule:{...slot,scheduledAt:'2026-12-22T08:00:00.000Z'}}]) {
    assert.deepEqual(readMetaReviewSchedule(response,slot),{planned:slot,schedule:null,scheduleMessage:scheduleIssueMessage('unavailable')});
  }
  for (const scheduleIssue of ['unknown','constructor','<script>',false,{},null]) {
    assert.throws(()=>readMetaReviewSchedule({scheduleIssue},slot));
  }
  assert.throws(()=>readMetaReviewSchedule({schedule:slot},null));
  assert.throws(()=>readMetaReviewSchedule({scheduleIssue:'too_soon'},{...slot,timezone:'Invalid'}));
});

test('scheduled receipts retain exact calendar time and distinguish automatic processing from manual', () => {
  const id = 'a'.repeat(64);
  const planned = {scheduledAt:'2026-12-22T09:00:00.000Z',timezone:'Europe/Berlin'};
  const receipt = {id,provider:'facebook',scheduled:true,state:'scheduled',...planned};
  assert.deepEqual(readMetaSchedule(planned),planned);
  for (const state of ['scheduled','processing','unconfirmed','rejected','cancelled','expired','blocked','published']) {
    const result = readMetaReceipt({...receipt,state,...state==='published'&&{remoteId:'202_205'}},id,{expectedSchedule:{...planned,provider:'facebook'}});
    assert.equal(result.state,state);
    assert.deepEqual(result.schedule,{...planned,provider:'facebook'});
  }
  assert.equal(readMetaReceipt({id,state:'processing'},id).schedule,null);
  assert.throws(() => readMetaReceipt({...receipt,scheduled:false},id));
  assert.throws(() => readMetaReceipt({...receipt,provider:'instagram'},id,{expectedSchedule:{...planned,provider:'facebook'}}));
  assert.throws(() => readMetaReceipt({...receipt,timezone:'America/Toronto'},id,{expectedSchedule:{...planned,provider:'facebook'}}));
  assert.throws(() => readMetaReceipt({...receipt,reason:'raw server content'},id));
  for (const patch of [{scheduledAt:'2026-02-31T12:15:00.000Z'},{scheduledAt:'2026-12-22T09:00:00+01:00'},
    {timezone:'invalid-zone'},{timezone:'+01:00'},{timezone:undefined}]) assert.throws(() => readMetaSchedule({...planned,...patch}));
});

test('Facebook post URL preserves both large IDs and rejects unrelated inputs',async()=>{
  const {facebookPostUrl}=await import('../../public/data-client/planner-targets.mjs');
  assert.equal(facebookPostUrl('257764080761694_122311583522267228'),
    'https://www.facebook.com/257764080761694/posts/122311583522267228/');
  for (const id of ['123','123_45/redirect','123_45_67','0_1',null]) assert.equal(facebookPostUrl(id),null);
});
