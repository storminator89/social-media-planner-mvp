import test from 'node:test';
import assert from 'node:assert/strict';
import {createSocialAccounts,renderSocialAccounts,renderBlueskyOAuth,renderInstagramOAuth,validateInstagramAuthorization,socialIds,socialFocusSelectors,readSocialAccounts,renewSocialPublisher} from '../../public/social-accounts.js';
import {accountPlanButton} from '../../public/connection-card.js';
import {normalizeXReadiness,renderXConnection} from '../../public/x-connection.js';

const siteOrigin = 'https://planner.example';
const now = 1796000000000;
const endpoint = id => '/api/providers/'+id+'/oauth/';
const connection = {id:'eb64d661-f732-41e6-bb58-87e0505c6319',revision:4,label:'@studio',expiresAtMs:now+60000};
const approved = {
  threads:['https://threads.com/oauth/authorize','threads_basic'],
  tiktok:['https://www.tiktok.com/v2/auth/authorize/','user.info.basic'],
  pinterest:['https://www.pinterest.com/oauth/','user_accounts:read'],
  reddit:['https://www.reddit.com/api/v1/authorize','identity']
};
function authorize(id) {
  const [base,scope] = approved[id];
  const params = new URLSearchParams({[id==='tiktok'?'client_key':'client_id']:'example123',
    scope,response_type:'code',redirect_uri:siteOrigin+endpoint(id)+'callback',state:'B'.repeat(43)});
  if (id === 'reddit') params.set('duration','temporary');
  return {authorizationUrl:base+'?'+params,expiresAtMs:now+300000};
}
const readiness = (patch = {}) => ({providers:socialIds.map(provider=>({provider,stage:'ready',connection:null,...patch[provider]}))});
const flush = () => new Promise(resolve=>setImmediate(resolve));

function harness({response=readiness(),post,bluesky,instagram,href=siteOrigin+'/#connections',origin=siteOrigin}={}) {
  const calls = [], writes = [], navigations = [], history = [], focus = [], events = [];
  const windowTarget = {
    location:{href},
    history:{replaceState:(_state,_title,href)=>history.push(href)},
    document:Object.assign(new EventTarget(),{visibilityState:'visible',querySelector:name=>({focus:()=>focus.push(name)})}),
    navigator:{clipboard:{writeText:async text=>writes.push(text)}}
  };
  let clock = now;
  const controller = createSocialAccounts({siteOrigin:origin,windowTarget,now:()=>clock,
    navigate:url=>navigations.push(url),onChange:state=>events.push(state),
    fetcher:async (url,options)=>{
      calls.push({url,...options});
      if (url === '/api/providers/social/readiness') return typeof response === 'function' ? response() : Response.json(response);
      if (bluesky && url === endpoint('bluesky')+'readiness') return Response.json(bluesky);
      if (instagram && url === endpoint('instagram')+'readiness') return Response.json(instagram);
      if (options.method === 'POST') return post ? post(url,options) : Response.json(authorize(url.split('/')[3]));
      return Response.json({},{status:404});
    }});
  const click = value => controller.click({closest:sel=>sel === '[data-social-action]' ? {dataset:{socialAction:value}} : null});
  return {controller,windowTarget,click,calls,writes,navigations,history,focus,events,advance:ms=>clock+=ms,
    visibility:state=>{
      windowTarget.document.visibilityState=state;
      windowTarget.document.dispatchEvent(new Event('visibilitychange'));
    },
    bluesky:()=>renderBlueskyOAuth(controller.snapshot,{siteOrigin:origin}),
    instagram:(expanded=[])=>renderInstagramOAuth(controller.snapshot,{siteOrigin:origin,expanded}),
    html:()=>renderSocialAccounts(controller.snapshot,{siteOrigin:origin}),posts:()=>calls.filter(c=>c.method==='POST')};
}

for (const id of Object.keys(approved)) test(id+' starts once on an explicit click at its official profile endpoint',async t=>{
  const h = harness();
  t.after(()=>h.controller.hide());
  h.click(id+'-start');
  assert.equal(h.calls.length,0);
  await h.controller.refresh();
  assert.equal(h.posts().length,0);
  assert.match(h.html(),new RegExp('data-social-action="'+id+'-start"'));
  assert.ok(socialFocusSelectors.includes('[data-social-action="'+id+'-start"]'));
  h.click(id+'-start');
  h.click(id+'-start');
  await flush();
  assert.equal(h.posts().length,1);
  const post = h.posts()[0];
  assert.equal(post.url,endpoint(id)+'start');
  assert.equal(post.body,'{}');
  assert.equal(post.redirect,'error');
  assert.equal(post.credentials,'same-origin');
  assert.equal(post.cache,'no-store');
  assert.equal(post.headers['X-Planner-Request'],'1');
  assert.equal(post.headers['Content-Type'],'application/json');
  assert.deepEqual(h.navigations,[authorize(id).authorizationUrl]);
});

test('authorization rejects lookalikes, alternate redirects, scope changes, duplicate keys and expired URLs',async()=>{
  for (const mutate of [
    url=>url.replace('threads.com','threads.com.example.net'),
    url=>url.replace('planner.example','other.example'),
    url=>url.replace('threads_basic','threads_basic+threads_content_publish'),
    url=>url.replace('/authorize?','/bad?'),
    url=>url.replace('response_type=code','response_type=token'),
    url=>url.replace('state=','extra='),
    url=>url+'&state='+'A'.repeat(43),
    url=>url+'#private',
    url=>url+'\n'
  ]) {
    const payload = authorize('threads');
    const h = harness({post:()=>Response.json({...payload,authorizationUrl:mutate(payload.authorizationUrl)})});
    await h.controller.refresh();
    h.click('threads-start');
    await flush();
    assert.deepEqual(h.navigations,[]);
    assert.match(h.html(),/Anmeldung fehlgeschlagen/);
    h.controller.hide();
  }
  const h = harness({post:()=>Response.json({...authorize('reddit'),expiresAtMs:now})});
  await h.controller.refresh();
  h.click('reddit-start');
  await flush();
  assert.deepEqual(h.navigations,[]);
});

test('configuration stays folded, callbacks are exact, clipboard actions do not start an authorization',async()=>{
  const h = harness({response:readiness(Object.fromEntries(socialIds.map(id=>[id,{stage:'not_configured'}])))});
  await h.controller.refresh();
  assert.equal((h.html().match(/aria-expanded="false"/g)||[]).length,4);
  assert.equal((h.html().match(/rel="noopener noreferrer"/g)||[]).length,4);
  assert.doesNotMatch(h.html(),/type="password"|-start"/);
  for (const id of socialIds) {
    h.click(id+'-start');
    h.click(id+'-copy');
    await flush();
    assert.equal(h.writes.at(-1),siteOrigin+endpoint(id)+'callback');
    assert.ok(h.html().includes('value="'+h.writes.at(-1)+'"'));
  }
  assert.equal(h.posts().length,0);
  const local = harness({origin:'http://127.0.0.1:8080'});
  await local.controller.refresh();
  assert.equal(local.html(),'');
  assert.equal(local.calls.length,0);
});

test('callback hints only clear exact returns, and linked hints cannot grant access',async()=>{
  const h = harness({href:siteOrigin+'/?threads=linked#connections'});
  assert.deepEqual(h.history,['/#connections']);
  await h.controller.refresh();
  assert.match(h.html(),/Verbindung nicht bestätigt/);
  assert.doesNotMatch(h.html(),/Verbunden ·/);
  assert.equal(h.posts().length,0);
  for (const query of ['x=failed','reddit=linked&x=failed','threads=failed&threads=linked','pinterest=untrusted']) {
    assert.deepEqual(harness({href:siteOrigin+'/?'+query+'#connections'}).history,[]);
  }
});

test('readiness rejects duplicate identities, invalid revisions and malformed stages',async()=>{
  for (const response of [
    readiness({reddit:{provider:'tiktok'}}),
    readiness({tiktok:{stage:'linked'}}),
    readiness({threads:{stage:'linked',connection:{...connection,revision:0}}}),
    readiness({pinterest:{stage:'linked',connection:{...connection,canRefresh:'yes'}}}),
    readiness({pinterest:{stage:'linked',publishingEnabled:true,connection:{...connection,canRefresh:true}}}),
    readiness({reddit:{stage:'ready',connection}}),
    readiness({reddit:{stage:'expired',connection:{...connection,canRefresh:true}}})
  ]) {
    const h = harness({response});
    await h.controller.refresh();
    h.click('threads-start');
    assert.equal(h.controller.snapshot.phase,'error');
    assert.doesNotMatch(h.html(),/data-social-action|@studio/);
    assert.deepEqual(h.posts(),[]);
  }
});

test('disconnect is confirmed for one account and revision and then reconciled from the server',async()=>{
  const response = readiness({threads:{stage:'linked',connection:{...connection,label:'<b>Studio</b>',secret:'hidden-value'}}});
  const h = harness({response,post:()=>{
    response.providers = readiness().providers;
    return new Response(null,{status:204});
  }});
  await h.controller.refresh();
  assert.match(h.html(),/Verbunden · &lt;b&gt;Studio&lt;\/b&gt; · Manueller Versand/);
  assert.doesNotMatch(JSON.stringify(h.controller.snapshot),/hidden-value/);
  h.click('threads-confirm');
  h.click('threads-disconnect');
  assert.equal(h.focus.at(-1),'[data-social-action="threads-cancel"]');
  assert.equal(h.controller.cancelDisconnect(),true);
  assert.equal(h.focus.at(-1),'[data-social-action="threads-disconnect"]');
  h.click('threads-disconnect');
  h.click('reddit-confirm');
  assert.equal(h.posts().length,0);
  h.click('threads-confirm');
  h.click('threads-confirm');
  await flush();
  assert.equal(h.posts().length,1);
  assert.equal(h.posts()[0].url,endpoint('threads')+'disconnect');
  assert.deepEqual(JSON.parse(h.posts()[0].body),{connectionId:connection.id,revision:4});
  assert.equal(h.controller.snapshot.accounts.threads.stage,'ready');
  assert.equal(h.focus.at(-1),'[data-social-action="threads-start"]');
});

test('expired access can be renewed once by click, failure falls back to fresh login',async()=>{
  for (const success of [true,false]) {
    const response = readiness({tiktok:{stage:'linked',connection:{...connection,canRefresh:true}}});
    const h = harness({response,post:()=>{
      if (!success) return Response.json({reason:'PRIVATE'},{status:502});
      response.providers.find(p=>p.provider==='tiktok').connection = {...connection,revision:5,expiresAtMs:now+120000};
      return new Response(null,{status:204});
    }});
    await h.controller.refresh();
    h.advance(61000);
    response.providers.find(p=>p.provider==='tiktok').stage = success ? 'linked' : 'expired';
    assert.equal(h.controller.checkExpiry(),true);
    h.click('tiktok-start');
    assert.equal(h.posts().length,0);
    assert.match(h.html(),/Zugriff erneuern/);
    h.click('tiktok-refresh');
    await flush();
    assert.equal(h.posts().length,1);
    assert.equal(h.posts()[0].url,endpoint('tiktok')+'refresh');
    assert.deepEqual(JSON.parse(h.posts()[0].body),{connectionId:connection.id,revision:4});
    assert.match(h.html(),success?/Verbunden · @studio/:/Erneut verbinden/);
    assert.doesNotMatch(h.html(),/PRIVATE/);
    h.controller.hide();
  }
});

test('late responses after hiding cannot restore data or navigate, even when fetch ignores abort',async()=>{
  let finish;
  const hold = () => new Promise(resolve=>finish=resolve);
  const h = harness({response:hold});
  const load = h.controller.refresh();
  const emitted = h.events.length;
  h.controller.hide();
  finish(Response.json(readiness()));
  await load;
  assert.equal(h.controller.snapshot.phase,'idle');
  assert.equal(h.events.length,emitted);
  const second = harness({post:hold});
  await second.controller.refresh();
  second.click('tiktok-start');
  second.controller.hide();
  assert.equal(second.posts()[0].signal.aborted,true);
  finish(Response.json(authorize('tiktok')));
  await flush();
  assert.deepEqual(second.navigations,[]);
  assert.equal(second.controller.snapshot.phase,'idle');
});

test('one unavailable provider does not block the rest, expiry checks for refresh rights without writing',async()=>{
  const response = readiness({threads:{stage:'unavailable'},pinterest:{stage:'linked',connection}});
  const h = harness({response});
  await h.controller.refresh();
  assert.equal(h.controller.snapshot.accounts.threads.stage,'unavailable');
  assert.match(h.html(),/reddit-start/);
  assert.doesNotMatch(h.html(),/threads-start/);
  h.advance(61000);
  Object.assign(response.providers.find(p=>p.provider==='pinterest'),{stage:'expired',connection:{...connection,canRefresh:true}});
  h.controller.checkExpiry();
  await flush();
  assert.equal(h.posts().length,0);
  assert.match(h.html(),/pinterest-refresh/);
  h.controller.hide();
});

const blueskyReady = {provider:'bluesky',stage:'ready',connection:null,publishingEnabled:true};
function pushedAuthorization(client=siteOrigin+'/bluesky-client-metadata.json',requestUri='urn:ietf:params:oauth:request_uri:request_1') {
  const params = new URLSearchParams({client_id:client,request_uri:requestUri});
  return {authorizationUrl:'https://bsky.social/oauth/authorize?'+params,expiresAtMs:now+60000};
}

test('Bluesky authorizes via its fixed PAR endpoint even when the profile-only service is unavailable',async()=>{
  for (const origin of [siteOrigin,'https://api.example']) {
    const data = pushedAuthorization(origin+'/bluesky-client-metadata.json');
    const h = harness({response:{},bluesky:blueskyReady,post:()=>Response.json(data)});
    await h.controller.refresh();
    assert.equal(h.controller.snapshot.phase,'error');
    assert.match(h.bluesky(),/Mit Bluesky verbinden/);
    h.click('bluesky-start');
    await flush();
    assert.deepEqual(h.navigations,[data.authorizationUrl]);
    assert.equal(h.posts()[0].url,endpoint('bluesky')+'start');
    assert.equal(h.posts()[0].body,'{}');
    h.controller.hide();
  }
});

test('Bluesky rejects non-PAR requests, alternate hosts, unsafe client identifiers and extra parameters',async()=>{
  const {authorizationUrl} = pushedAuthorization();
  for (const payload of [
    pushedAuthorization('https://user:pass@planner.example/bluesky-client-metadata.json'),
    pushedAuthorization('https://127.0.0.1/bluesky-client-metadata.json'),
    pushedAuthorization(siteOrigin+'/bluesky-client-metadata.json?next=x'),
    pushedAuthorization(siteOrigin+'/other.json'),
    pushedAuthorization(undefined,'https://api.example/request'),
    {...pushedAuthorization(),authorizationUrl:authorizationUrl+'&scope=anything'},
    {...pushedAuthorization(),authorizationUrl:authorizationUrl.replace('bsky.social','bsky.social.example.net')}
  ]) {
    const h = harness({bluesky:blueskyReady,post:()=>Response.json(payload)});
    await h.controller.refresh();
    h.click('bluesky-start');
    await flush();
    assert.equal(h.navigations.length,0);
    h.controller.hide();
  }
});

test('Bluesky publisher remains separate from profile-only login, with fallback for preconfigured direct publishing',async()=>{
  const bluesky = {...blueskyReady,stage:'linked',connection:{...connection,label:'@studio.bsky.social'}};
  const h = harness({bluesky,post:()=>{
    Object.assign(bluesky,blueskyReady);
    return new Response(null,{status:204});
  }});
  await h.controller.refresh();
  assert.match(h.bluesky(),/href="\/bluesky-publish.html"/);
  assert.match(h.bluesky(),/@studio.bsky.social/);
  bluesky.publishingEnabled = false;
  await h.controller.refresh();
  assert.doesNotMatch(h.bluesky(),/bluesky-publish.html/);
  h.click('bluesky-disconnect');
  h.click('bluesky-confirm');
  await flush();
  assert.equal(h.posts()[0].url,endpoint('bluesky')+'disconnect');
  assert.deepEqual(JSON.parse(h.posts()[0].body),{connectionId:connection.id,revision:4});
  assert.match(h.bluesky(),/bluesky-start/);
  bluesky.stage = 'not_configured';
  await h.controller.refresh();
  assert.equal(h.bluesky(),'');
  h.controller.hide();
});

const instagramReady = {provider:'instagram',stage:'ready',connection:null,publishingEnabled:true};
const instagramLabel = {...connection,label:'@studio.nord',subject:'12345678901234567'};

function instagramAuthorization(changes={}) {
  const params = new URLSearchParams({
    client_id:'823910',response_type:'code',redirect_uri:siteOrigin+endpoint('instagram')+'callback',
    state:'z'.repeat(43),scope:'instagram_business_basic,instagram_business_content_publish',enable_fb_login:'false',...changes
  });
  return {authorizationUrl:'https://www.instagram.com/oauth/authorize?'+params,expiresAtMs:now+300000};
}

test('direct Instagram login uses one click and stays independent of Meta, Bluesky and profile status',async()=>{
  const data = instagramAuthorization();
  const h = harness({response:{},instagram:instagramReady,post:()=>Response.json(data),href:siteOrigin+'/?instagram=linked#connections'});
  const removed=[];
  h.windowTarget.sessionStorage={removeItem:key=>removed.push(key)};
  assert.deepEqual(h.history,[]);
  await h.controller.refresh();
  assert.equal(h.controller.snapshot.phase,'error');
  assert.match(h.instagram(),/data-account-row="instagram-direct"/);
  assert.match(h.instagram(),/takt-icons.svg#instagram/);
  assert.match(h.instagram(),/Mit Instagram verbinden/);
  assert.doesNotMatch(h.instagram(),/Facebook|Verbunden ·/);
  assert.equal(h.posts().length,0);
  h.click('instagram-start');
  h.click('instagram-start');
  await flush();
  assert.deepEqual(h.posts().map(p=>[p.url,p.body]),[[endpoint('instagram')+'start','{}']]);
  assert.deepEqual(removed,['takt.instagram.login-post']);
  assert.deepEqual(h.navigations,[data.authorizationUrl]);
  h.controller.hide();
});

test('direct Instagram validation permits only the agreed account, scopes, HTTPS callback and login mode',()=>{
  const valid = instagramAuthorization();
  assert.equal(validateInstagramAuthorization(valid,siteOrigin,now),valid.authorizationUrl);
  const replace = (before,after)=>({...valid,authorizationUrl:valid.authorizationUrl.replace(before,after)});
  for (const payload of [
    replace('instagram.com','instagram.com.invalid'),replace('www.instagram.com','www.facebook.com'),
    replace('/authorize?','/authorize/?'),replace('enable_fb_login=false','enable_fb_login=false&enable_fb_login=true'),
    instagramAuthorization({client_id:'ABC'}),instagramAuthorization({client_id:'0123456'}),
    instagramAuthorization({state:'invalid'}),instagramAuthorization({scope:'instagram_business_basic'}),
    instagramAuthorization({enable_fb_login:true}),instagramAuthorization({response_type:'token'}),
    instagramAuthorization({redirect_uri:siteOrigin+endpoint('meta')+'callback'}),instagramAuthorization({force_reauth:true}),
    instagramAuthorization({scope:'instagram_business_basic,instagram_business_content_publish,instagram_business_manage_comments'}),
    {...valid,expiresAtMs:now}
  ]) assert.throws(()=>validateInstagramAuthorization(payload,siteOrigin,now));
  const local = 'http://localhost:3000';
  assert.throws(()=>validateInstagramAuthorization(instagramAuthorization({redirect_uri:local+endpoint('instagram')+'callback'}),local,now));
});

test('Instagram login stays hidden without positive readiness, including the legacy status contract',async()=>{
  for (const instagram of [
    undefined,
    {schemaVersion:1,provider:'instagram',stage:'not_configured',canPublish:false,connection:null},
    {...instagramReady,stage:'not_configured'},
    {...instagramReady,stage:'unavailable'},
    {...instagramReady,stage:'linked',connection:{...instagramLabel,subject:'bad'}},
    {...instagramReady,stage:'linked',connection:{...instagramLabel,label:'invalid'}},
    {...instagramReady,provider:'bluesky'}
  ]) {
    const h = harness({instagram});
    await h.controller.refresh();
    assert.equal(h.instagram(),'');
    h.click('instagram-start');
    assert.equal(h.posts().length,0);
    assert.match(h.html(),/threads-start/);
    h.controller.hide();
  }
});

test('direct Instagram shows the dedicated composer only when enabled and disconnects its own grant',async()=>{
  const instagram = {...instagramReady,stage:'linked',connection:instagramLabel};
  const h = harness({instagram,post:()=>{
    Object.assign(instagram,instagramReady);
    return new Response(null,{status:204});
  }});
  await h.controller.refresh();
  assert.match(h.instagram(),/href="\/meta\.html\?channel=instagram"/);
  assert.match(h.instagram(),/@studio.nord/);
  assert.match(h.instagram(['instagram-direct']),/data-account-toggle="instagram-direct"[^>]+aria-expanded="true"/);
  assert.doesNotMatch(h.instagram(),/12345678901234567|Manueller Versand/);
  instagram.publishingEnabled = false;
  await h.controller.refresh();
  assert.doesNotMatch(h.instagram(),/meta\.html/);
  assert.match(h.instagram(),/Versand deaktiviert/);
  h.advance(61000);
  h.controller.checkExpiry();
  assert.match(h.instagram(),/Erneut verbinden/);
  assert.equal(h.posts().length,0);
  h.click('instagram-disconnect');
  h.click('instagram-confirm');
  await flush();
  assert.equal(h.posts()[0].url,endpoint('instagram')+'disconnect');
  assert.deepEqual(JSON.parse(h.posts()[0].body),{connectionId:connection.id,revision:4});
  assert.match(h.instagram(),/instagram-start/);
  h.controller.hide();
});

for (const [id,scope,label,extra,separator=','] of [
  ['threads','threads_basic,threads_content_publish','Profil und Beiträge','threads_manage_replies'],
  ['tiktok','user.info.basic,video.upload','Profil und Upload ins TikTok-Postfach','video.publish'],
  ['pinterest','user_accounts:read,boards:read,boards:write,pins:read,pins:write','Profil und Pins','ads:read'],
  ['reddit','identity read submit flair','Profil und Textbeiträge','edit',' ']
]) test(id+' requests exactly the operator-approved scope when posting is enabled, including reconnect',async()=>{
  const profile=approved[id][1];
  const scopes=scope.split(separator);
  for(const [enabled,requested,accept,duration=enabled?'permanent':'temporary'] of [
    [true,scope,true],[true,profile,false],[false,scope,false],[false,profile,true],
    [true,scope+separator+extra,false],[true,scopes.toReversed().join(separator),false],
    ...scopes.map((_,i)=>[true,scopes.toSpliced(i,1).join(separator),false]),
    ...id==='reddit'?[[true,scope,false,'temporary'],[false,profile,false,'permanent']]:[]
  ]){
    for(const expired of [false,true]){
      const payload=authorize(id);
      const url=new URL(payload.authorizationUrl);
      url.searchParams.set('scope',requested);
      if(id==='reddit')url.searchParams.set('duration',duration);
      const h=harness({
        response:readiness({[id]:{publishingEnabled:enabled,...expired&&{stage:'expired',connection}}}),
        post:()=>Response.json({...payload,authorizationUrl:url.href})
      });
      await h.controller.refresh();
      if(enabled&&!expired)assert.ok(h.html().includes(label));
      assert.doesNotMatch(h.html(),/(?:social|pinterest|reddit)-publish\.html|tiktok-upload\.html/);
      h.click(id+'-start');
      await flush();
      assert.equal(h.posts().length,1);
      assert.deepEqual(h.navigations,accept?[url.href]:[]);
      if(!accept)assert.match(h.html(),/Anmeldung fehlgeschlagen/);
      h.controller.hide();
    }
  }
});

test('Reddit uses manual planning until a writable account is confirmed, even after a linked return',async()=>{
  const linked={...connection,label:'u/studio'};
  for(const [status,manual] of [
    [{stage:'not_configured'},true],
    [{stage:'not_configured',publishingEnabled:true},true],
    [{stage:'ready',publishingEnabled:true},false],
    [{stage:'linked',connection:linked},true],
    [{stage:'linked',connection:{...linked,expiresAtMs:now},publishingEnabled:true},false],
    [{stage:'expired',connection:linked,publishingEnabled:true},false]
  ]){
    const h=harness({href:siteOrigin+'/?reddit=linked#connections',response:readiness({reddit:status})});
    await h.controller.refresh();
    assert.doesNotMatch(h.html(),/reddit-publish/);
    assert.equal(h.html().includes('data-account-plan="reddit"'),manual);
    if(manual)assert.match(h.html(),status.stage==='not_configured'?/Beitrag planen/:/Beitrag erstellen/);
    assert.deepEqual(h.posts(),[]);
    h.controller.hide();
  }
});

test('Reddit expiry hides publishing, then offers one verified renewal and keeps disconnect accessible',async t=>{
  const linked={...connection,label:'u/studio'};
  const response=readiness({reddit:{stage:'linked',connection:linked,publishingEnabled:true}});
  const account=response.providers.find(p=>p.provider==='reddit');
  const h=harness({response,post:()=>{
    Object.assign(account,{stage:'linked',connection:{...linked,revision:5,expiresAtMs:now+120000}});
    return new Response(null,{status:204});
  }});
  t.after(()=>h.controller.hide());
  await h.controller.refresh();
  const link='[href="/reddit-publish.html"]';
  assert.ok(socialFocusSelectors.includes(link));
  assert.match(h.html(),/href="\/reddit-publish\.html".*Versand öffnen/);
  assert.match(h.html(),/data-account-plan="reddit"/);
  h.advance(61000);
  Object.assign(account,{stage:'expired',connection:{...linked,canRefresh:true}});
  assert.equal(h.controller.checkExpiry(),true);
  assert.doesNotMatch(h.html(),/reddit-publish|data-account-plan="reddit"/);
  await flush();
  assert.equal(h.posts().length,0);
  assert.match(h.html(),/reddit-refresh/);
  assert.match(h.html(),/Erneuern &amp; öffnen/);
  h.click('reddit-refresh');
  h.click('reddit-refresh');
  await flush();
  assert.equal(h.posts().length,1);
  assert.equal(h.posts()[0].url,endpoint('reddit')+'refresh');
  assert.deepEqual(JSON.parse(h.posts()[0].body),{connectionId:linked.id,revision:4});
  assert.deepEqual(h.navigations,['/reddit-publish.html']);
  assert.equal(h.focus.at(-1),link);
  assert.match(h.html(),/reddit-publish/);
  h.click('reddit-disconnect');
  assert.doesNotMatch(h.html(),/reddit-publish/);
  assert.match(h.html(),/reddit-confirm/);
  h.click('reddit-cancel');
  assert.match(h.html(),/reddit-publish/);
});

const pinterestLink='[href="/pinterest-publish.html"]';
const pinterestCard=h=>h.html().split('</article>').find(card=>card.includes('data-account-row="pinterest"'));
const missingStorage = {publishingEnabled:false,mediaUnavailable:true};

test('only media-dependent services may flag a missing store alongside disabled publishing',async()=>{
  for (const mediaUnavailable of [false,null,1,'true',{},[]]) {
    const invalid = {publishingEnabled:false,mediaUnavailable};
    assert.throws(()=>readSocialAccounts(readiness({pinterest:invalid})));
    const h = harness({instagram:{...instagramReady,...invalid}});
    await h.controller.refresh();
    assert.equal(h.controller.snapshot.instagram.phase,'error');
    assert.equal(h.instagram(),'');
    assert.match(h.html(),/threads-start/);
    h.controller.hide();
  }
  for (const response of [
    readiness({pinterest:{mediaUnavailable:true}}),
    readiness({pinterest:{publishingEnabled:true,mediaUnavailable:true}}),
    readiness({pinterest:{...missingStorage,stage:'linked',connection:{...connection,canRefresh:true}}}),
    ...['threads','reddit'].map(id=>readiness({[id]:missingStorage}))
  ]) assert.throws(()=>readSocialAccounts(response));
  const h = harness({instagram:{...instagramReady,mediaUnavailable:true},bluesky:{...blueskyReady,...missingStorage}});
  await h.controller.refresh();
  assert.equal(h.controller.snapshot.instagram.phase,'error');
  assert.equal(h.controller.snapshot.bluesky.phase,'error');
  assert.deepEqual(h.posts(),[]);
  h.controller.hide();
  for (const stage of ['not_configured','unavailable']) {
    const accounts = readSocialAccounts(readiness({pinterest:{stage,...missingStorage},tiktok:{stage,...missingStorage}}));
    for (const id of ['pinterest','tiktok']) assert.deepEqual(accounts[id],{stage,connection:null,...missingStorage});
    assert.equal(accounts.threads.stage,'ready');
  }
});

for (const [id,full] of [
  ['pinterest','user_accounts:read,boards:read,boards:write,pins:read,pins:write'],
  ['tiktok','user.info.basic,video.upload'],
  ['instagram','instagram_business_basic,instagram_business_content_publish']
]) {
  const direct = id === 'instagram';
  const grant = direct ? instagramLabel : connection;
  const card = h => direct ? h.instagram() : h.html().split('</article>').find(row=>row.includes('data-account-row="'+id+'"'));
  const setup = status => direct ? {instagram:{...instagramReady,...status}} : {response:readiness({[id]:status})};
  test(id+' still requires its exact writable scopes when media storage is missing',async()=>{
    const profile = full.split(',')[0], scopes = [full,profile,full+',extra'];
    if (id === 'tiktok') scopes.push(profile+',video.publish');
    for (const stage of ['ready','expired']) for (const scope of scopes) {
      const payload = direct ? instagramAuthorization() : authorize(id);
      const url = new URL(payload.authorizationUrl);
      url.searchParams.set('scope',scope);
      const h = harness({...setup({...missingStorage,stage,connection:stage==='ready'?null:grant}),
        post:()=>Response.json({...payload,authorizationUrl:url.href})});
      await h.controller.refresh();
      assert.match(card(h),/connection-status setup[^<]*Medienspeicher fehlt/);
      assert.doesNotMatch(card(h),/Nur Profil|Versand|<a /);
      assert.ok(card(h).includes('data-social-action="'+id+'-start"'));
      assert.deepEqual(h.posts(),[]);
      h.click(id+'-start');
      await flush();
      assert.deepEqual(h.posts().map(p=>[p.url,p.body]),[[endpoint(id)+'start','{}']]);
      assert.deepEqual(h.navigations,scope===full?[url.href]:[]);
      h.controller.hide();
    }
  });

  test(id+' keeps planning and disconnect available after login without storage but never offers delivery',async t=>{
    const data = setup({...missingStorage,stage:'linked',connection:grant});
    const h = harness({...data,href:siteOrigin+'/?'+id+'=linked#connections',post:()=>{
      const row = direct ? data.instagram : data.response.providers.find(p=>p.provider===id);
      Object.assign(row,{stage:'ready',connection:null});
      return new Response(null,{status:204});
    }});
    t.after(()=>h.controller.hide());
    await h.controller.refresh();
    const state = h.controller.snapshot;
    const account = (direct ? state.instagram : state).accounts[id];
    assert.equal(account.mediaUnavailable,true);
    assert.equal(account.publishingEnabled,false);
    assert.match(card(h),/connection-status setup/);
    assert.ok(card(h).includes('Verbunden · '+grant.label+' · Medienspeicher fehlt'));
    assert.ok(card(h).includes('data-account-plan="'+id+'"'));
    assert.ok(card(h).includes('data-social-action="'+id+'-disconnect"'));
    assert.doesNotMatch(card(h),/Nur Profil|Versand|<a /);
    assert.deepEqual(h.posts(),[]);
    h.click(id+'-disconnect');
    h.click(id+'-confirm');
    await flush();
    assert.deepEqual(h.posts().map(p=>[p.url,JSON.parse(p.body)]),
      [[endpoint(id)+'disconnect',{connectionId:grant.id,revision:grant.revision}]]);
    assert.ok(card(h).includes('data-social-action="'+id+'-start"'));
    assert.deepEqual(h.navigations,[]);
  });
}

test('Pinterest callback alone cannot activate the publisher, including on an expired or profile-only return',async()=>{
  for(const status of [
    {stage:'ready',publishingEnabled:true},
    {stage:'unavailable',publishingEnabled:true},
    {stage:'not_configured',publishingEnabled:true},
    {stage:'expired',connection,publishingEnabled:true},
    {stage:'linked',connection:{...connection,expiresAtMs:now},publishingEnabled:true},
    {stage:'linked',connection}
  ]){
    const h=harness({href:siteOrigin+'/?pinterest=linked#connections',response:readiness({pinterest:status})});
    assert.deepEqual(h.history,['/#connections']);
    await h.controller.refresh();
    const card=pinterestCard(h);
    assert.doesNotMatch(card,/Versand|pinterest-publish/);
    if(!status.publishingEnabled)assert.match(card,/Verbunden · @studio · Nur Profilzugriff/);
    if(status.stage==='ready')assert.match(card,/Verbindung nicht bestätigt/);
    assert.deepEqual(h.posts(),[]);
    h.controller.hide();
  }
});

test('Pinterest refresh checks current access again before exposing the publisher',async()=>{
  for(const enabled of [false,true]){
    const response=readiness({pinterest:{stage:'linked',connection,publishingEnabled:true}});
    const account=response.providers.find(p=>p.provider==='pinterest');
    const h=harness({response,post:()=>{
      Object.assign(account,{stage:'linked',publishingEnabled:enabled,connection:{...connection,revision:5,expiresAtMs:now+120000}});
      return new Response(null,{status:204});
    }});
    await h.controller.refresh();
    assert.match(pinterestCard(h),/Versand öffnen/);
    h.advance(61000);
    Object.assign(account,{stage:'expired',connection:{...connection,canRefresh:true}});
    assert.equal(h.controller.checkExpiry(),true);
    assert.doesNotMatch(pinterestCard(h),/Versand|pinterest-publish/);
    await flush();
    assert.match(pinterestCard(h),/Erneuern &amp; öffnen/);
    h.click('pinterest-start');
    h.click('pinterest-refresh');
    h.click('pinterest-refresh');
    assert.doesNotMatch(pinterestCard(h),/Versand|pinterest-publish/);
    await flush();
    assert.equal(h.posts().length,1);
    assert.equal(h.posts()[0].url,endpoint('pinterest')+'refresh');
    assert.deepEqual(JSON.parse(h.posts()[0].body),{connectionId:connection.id,revision:4});
    assert.deepEqual(h.navigations,enabled?['/pinterest-publish.html']:[]);
    assert.equal(pinterestCard(h).includes('href="/pinterest-publish.html"'),enabled);
    assert.equal(h.focus.at(-1),enabled?pinterestLink:'[data-account-plan="pinterest"]');
    if(!enabled)assert.doesNotMatch(pinterestCard(h),/Versand/);
    h.controller.hide();
  }
});

const expiredWriter = {stage:'expired',publishingEnabled:true,connection:{...connection,expiresAtMs:now-1,canRefresh:true}};
const renewedWriter = {stage:'linked',publishingEnabled:true,connection:{...connection,revision:5}};
const previous = {connectionId:connection.id,revision:connection.revision};

for (const id of ['pinterest','tiktok']) test(id+' renews access without opening a publisher when storage is missing',async()=>{
  for (const restored of [false,true]) {
    const response = readiness({[id]:{...expiredWriter,...missingStorage}});
    const h = harness({response,post:()=>{
      response.providers = readiness({[id]:restored ? renewedWriter : {...renewedWriter,...missingStorage}}).providers;
      return new Response(null,{status:204});
    }});
    await h.controller.refresh();
    assert.match(h.html(),/Zugriff erneuern/);
    assert.doesNotMatch(h.html(),/Erneuern &amp; öffnen/);
    h.click(id+'-refresh');
    await flush();
    assert.deepEqual(h.posts().map(p=>[p.url,JSON.parse(p.body)]),[[endpoint(id)+'refresh',previous]]);
    assert.deepEqual(h.navigations,[]);
    assert.ok(h.html().includes('data-account-plan="'+id+'"'));
    assert.equal(h.html().includes('Medienspeicher fehlt'),!restored);
    assert.equal(/pinterest-publish|tiktok-upload/.test(h.html()),restored);
    h.controller.hide();
  }
});

test('TikTok inbox access offers a draft upload only after a linked response with the right grant',async()=>{
  const uploaded='/tiktok-upload.html';
  assert.ok(socialFocusSelectors.includes('[href="'+uploaded+'"]'));
  for (const [tiktok,manual,active] of [
    [{stage:'not_configured',publishingEnabled:true},true,false],
    [{stage:'ready',publishingEnabled:true},false,false],
    [{stage:'linked',connection},true,false],
    [expiredWriter,false,false],
    [renewedWriter,false,true]
  ]) {
    const h=harness({href:siteOrigin+'/?tiktok=linked#connections',response:readiness({tiktok})});
    await h.controller.refresh();
    assert.equal(h.html().includes('data-account-plan="tiktok"'),manual||active);
    assert.equal(h.html().includes('href="'+uploaded+'"'),active);
    assert.equal(h.html().includes('Upload öffnen'),active);
    assert.deepEqual(h.posts(),[]);
    if (active) {
      h.click('tiktok-disconnect');
      assert.doesNotMatch(h.html(),/tiktok-upload\.html/);
      h.click('tiktok-cancel');
      assert.match(h.html(),/tiktok-upload\.html/);
    }
    h.controller.hide();
  }
});

test('TikTok renews once and opens only a confirmed inbox editor, with manual planning retained on downgrade',async()=>{
  for (const enabled of [false,true]) {
    const response=readiness({tiktok:expiredWriter});
    const h=harness({response,post:()=>{
      response.providers=readiness({tiktok:{...renewedWriter,publishingEnabled:enabled}}).providers;
      return new Response(null,{status:204});
    }});
    await h.controller.refresh();
    assert.match(h.html(),/Erneuern &amp; öffnen/);
    h.click('tiktok-refresh');
    h.click('tiktok-refresh');
    await flush();
    assert.equal(h.posts().length,1);
    assert.equal(h.posts()[0].url,endpoint('tiktok')+'refresh');
    assert.deepEqual(JSON.parse(h.posts()[0].body),previous);
    assert.deepEqual(h.navigations,enabled?['/tiktok-upload.html']:[]);
    assert.match(h.html(),/data-account-plan="tiktok"/);
    assert.equal(h.html().includes('tiktok-upload.html'),enabled);
    h.controller.hide();
  }
});

test('renewal requires a confirmed write and exactly the next active revision for the original account',async()=>{
  const result = post => async (_url,options) => options.method === 'POST' ? post() :
    Response.json(readiness({pinterest:{...renewedWriter,publisher:'https://example.net/'}}));
  for (const status of [204,200,409,503,null]) {
    const fetcher = result(()=>{
      if (!status) throw Error('lost response');
      return new Response(null,{status});
    });
    const {accounts,publisher} = await renewSocialPublisher('pinterest',previous,{fetcher,now:()=>now});
    assert.equal(publisher,status===204?'/pinterest-publish.html':null);
    assert.deepEqual(accounts,readSocialAccounts(readiness({pinterest:renewedWriter})));
  }
  for (const patch of [
    {revision:4},{revision:6},{id:'a7224fc9-5140-4b79-a46e-da18cb800e02'},{expiresAtMs:now}
  ]) {
    const response=readiness({reddit:expiredWriter});
    const h=harness({response,post:()=>{
      response.providers=readiness({reddit:{...renewedWriter,connection:{...renewedWriter.connection,...patch}}}).providers;
      return new Response(null,{status:204});
    }});
    await h.controller.refresh();
    h.click('reddit-refresh');
    await flush();
    assert.equal(h.posts().length,1);
    assert.deepEqual(h.navigations,[]);
    assert.match(h.html(),/Erneuerung nicht bestätigt/);
    h.controller.hide();
  }
});

test('the shared renewal action accepts only valid writable targets and sends no other fields',async()=>{
  const calls=[];
  const fetcher=async (url,options)=>{
    calls.push({url,...options});
    return options.method === 'POST' ? new Response(null,{status:204}) : Response.json(readiness({reddit:renewedWriter}));
  };
  for (const [id,input] of [['threads',previous],['youtube',previous],['../reddit',previous],['reddit',{...previous,revision:0}],
    ['reddit',{...previous,connectionId:'bad'}],['reddit',{...previous,revision:Number.MAX_SAFE_INTEGER}]]) {
    await assert.rejects(renewSocialPublisher(id,input,{fetcher}));
  }
  await assert.rejects(renewSocialPublisher('reddit',previous,{fetcher,signal:AbortSignal.abort()}));
  assert.deepEqual(calls,[]);
  const {publisher}=await renewSocialPublisher('reddit',{...previous,other:'omit'},{fetcher,now:()=>now});
  assert.equal(publisher,'/reddit-publish.html');
  assert.deepEqual(calls.map(c=>[c.method,c.url]),[['POST',endpoint('reddit')+'refresh'],['GET','/api/providers/social/readiness']]);
  assert.deepEqual(JSON.parse(calls[0].body),previous);
  assert.equal(calls[0].headers['X-Planner-Request'],'1');
  assert.equal(calls[0].redirect,'error');
  assert.equal(calls[1].cache,'no-store');
});

test('a late renewal after leaving the view or changing tabs cannot open an editor',async()=>{
  for (const mode of ['post','readiness','tab']) {
    let finish,reads=0;
    const hold=()=>new Promise(resolve=>finish=resolve);
    const ready=()=>Response.json(readiness({pinterest:renewedWriter}));
    const h=harness({response:()=>{
      if (++reads===1) return Response.json(readiness({pinterest:expiredWriter}));
      return reads===2 && mode==='readiness' ? hold() : ready();
    },post:()=>mode==='readiness'?new Response(null,{status:204}):hold()});
    await h.controller.refresh();
    h.visibility('hidden');
    h.click('pinterest-refresh');
    h.visibility('visible');
    assert.deepEqual(h.posts(),[]);
    h.click('pinterest-refresh');
    await flush();
    if (mode==='tab') {
      h.visibility('hidden');
      h.visibility('visible');
    } else {
      h.controller.hide();
      assert.equal(h.posts()[0].signal.aborted,true);
    }
    finish(mode==='readiness'?ready():new Response(null,{status:204}));
    await flush();
    assert.equal(h.posts().length,1);
    assert.deepEqual(h.navigations,[]);
    assert.equal(h.controller.snapshot.phase,mode==='tab'?'ready':'idle');
    assert.equal(reads,mode==='post'?1:2);
    h.controller.hide();
  }
});

test('failed reconciliation reveals no private error and a read-only retry never navigates',async t=>{
  let reads=0;
  const h=harness({response:()=>{
    if (++reads===2) throw Error('PRIVATE');
    return Response.json(readiness({reddit:reads===1?expiredWriter:renewedWriter}));
  },post:()=>new Response(null,{status:204})});
  t.after(()=>h.controller.hide());
  await h.controller.refresh();
  h.click('reddit-refresh');
  await flush();
  assert.equal(h.controller.snapshot.phase,'error');
  assert.match(h.html(),/Kontostatus nicht verfügbar/);
  assert.doesNotMatch(h.html(),/reddit-publish|PRIVATE/);
  await h.controller.refresh();
  assert.match(h.html(),/reddit-publish/);
  assert.equal(h.posts().length,1);
  assert.deepEqual(h.navigations,[]);
});

test('Pinterest profile-only refresh stays on the account even if publishing becomes available later',async t=>{
  const response=readiness({pinterest:{...expiredWriter,publishingEnabled:false}});
  const h=harness({response,post:()=>{
    response.providers=readiness({pinterest:renewedWriter}).providers;
    return new Response(null,{status:204});
  }});
  t.after(()=>h.controller.hide());
  await h.controller.refresh();
  assert.match(pinterestCard(h),/Zugriff erneuern/);
  h.click('pinterest-refresh');
  await flush();
  assert.equal(h.posts().length,1);
  assert.deepEqual(h.navigations,[]);
});

test('Pinterest writable return opens its own publisher and disconnect needs explicit confirmation',async t=>{
  const response=readiness({pinterest:{stage:'linked',connection,publishingEnabled:true}});
  const h=harness({response,href:siteOrigin+'/?pinterest=linked#connections',post:()=>{
    response.providers=readiness({pinterest:{publishingEnabled:true}}).providers;
    return new Response(null,{status:204});
  }});
  t.after(()=>h.controller.hide());
  await h.controller.refresh();
  assert.deepEqual(h.history,['/#connections']);
  assert.ok(socialFocusSelectors.includes(pinterestLink));
  assert.match(pinterestCard(h),/href="\/pinterest-publish\.html".*Versand öffnen/);
  assert.doesNotMatch(pinterestCard(h),/Manueller Versand|Nur Profilzugriff/);
  h.click('pinterest-confirm');
  h.click('pinterest-disconnect');
  assert.equal(h.focus.at(-1),'[data-social-action="pinterest-cancel"]');
  assert.doesNotMatch(pinterestCard(h),/Versand|pinterest-publish/);
  h.click('threads-confirm');
  h.click('pinterest-cancel');
  assert.deepEqual(h.posts(),[]);
  assert.equal(h.focus.at(-1),'[data-social-action="pinterest-disconnect"]');
  assert.match(pinterestCard(h),/Versand öffnen/);
  h.click('pinterest-disconnect');
  h.click('pinterest-confirm');
  h.click('pinterest-confirm');
  await flush();
  assert.equal(h.posts().length,1);
  assert.equal(h.posts()[0].url,endpoint('pinterest')+'disconnect');
  assert.deepEqual(JSON.parse(h.posts()[0].body),{connectionId:connection.id,revision:4});
  assert.doesNotMatch(pinterestCard(h),/Versand|pinterest-publish/);
  assert.equal(h.focus.at(-1),'[data-social-action="pinterest-start"]');
});

test('Threads review is linked only to the active writable account, with access management kept available',async t=>{
  const response=readiness({threads:{stage:'linked',connection,publishingEnabled:true}});
  const h=harness({response});
  t.after(()=>h.controller.hide());
  const card=()=>h.html().split('</article>')[0];
  const link='[href="/social-publish.html?provider=threads"]';
  await h.controller.refresh();
  assert.match(card(),/href="\/social-publish\.html\?provider=threads"/);
  assert.match(card(),/Versand öffnen/);
  assert.match(card(),/Verbunden · @studio/);
  assert.match(card(),/data-social-action="threads-disconnect"/);
  assert.doesNotMatch(card(),/Manueller Versand/);
  assert.ok(socialFocusSelectors.includes(link));
  h.click('threads-disconnect');
  assert.doesNotMatch(card(),/social-publish\.html/);
  h.click('threads-cancel');
  assert.match(card(),/Versand öffnen/);
  h.advance(61000);
  assert.equal(h.controller.checkExpiry(),true);
  assert.match(card(),/Erneut verbinden/);
  assert.doesNotMatch(card(),/social-publish\.html/);
  assert.deepEqual(h.posts(),[]);
  h.advance(-61000);
  delete response.providers[0].publishingEnabled;
  await h.controller.refresh();
  assert.match(card(),/Manueller Versand/);
  assert.doesNotMatch(card(),/social-publish\.html/);
});

test('a malformed or misplaced posting flag cannot create a publisher link or request broader access',async()=>{
  for(const [id,publishingEnabled] of [['threads','true'],['reddit','true'],['pinterest','true'],['tiktok','true']]){
    const h=harness({response:readiness({[id]:{publishingEnabled}})});
    await h.controller.refresh();
    h.click('threads-start');
    assert.equal(h.controller.snapshot.phase,'error');
    assert.doesNotMatch(h.html(),/(?:social|pinterest|reddit)-publish\.html|tiktok-upload\.html/);
    assert.equal(h.posts().length,0);
    h.controller.hide();
  }
});

test('shared composer buttons use the planner channel, never an account label or provider operation',()=>{
  assert.equal(accountPlanButton('instagram-direct'),'');
  assert.equal(accountPlanButton('x" onclick="x'),'');
  for(const [id,name] of [['facebook','Facebook'],['instagram','Instagram']]){
    const button=accountPlanButton(id,{compact:true,icon:id});
    assert.ok(button.includes('aria-label="Beitrag erstellen · '+name+'"'));
    assert.ok(button.includes('title="Beitrag erstellen · '+name+'"'));
    assert.ok(button.includes('takt-icons.svg#'+id+'"'));
    assert.doesNotMatch(button,/data-social-action|data-action|data-meta-start|<a /);
  }
});

for(const provider of [...socialIds,'instagram','bluesky']) test(provider+' offers one local draft from a connected card with or without publishing rights',async()=>{
  for(const publishingEnabled of [true,false]){
    const grant=provider==='instagram'?instagramLabel:provider==='bluesky'?{...connection,label:'@studio.bsky.social'}:connection;
    const linked={provider,stage:'linked',connection:grant,publishingEnabled};
    const h=harness({response:readiness({[provider]:linked}),[provider]:linked});
    const card=()=>provider==='instagram'?h.instagram():provider==='bluesky'?h.bluesky():
      h.html().split('</article>').find(row=>row.includes('data-account-row="'+provider+'"'));
    const control='data-account-plan="'+provider+'"';
    await h.controller.refresh();
    assert.equal(card().split(control).length-1,1);
    const primary=card().split('data-account-toggle=')[0];
    assert.ok(primary.includes(control));
    assert.match(primary,/<button type="button" class="[^"]*account-plan"[^>]+aria-label="Beitrag erstellen · /);
    assert.equal(primary.includes('<a '),publishingEnabled);
    assert.equal(primary.includes('icon-button account-plan'),publishingEnabled);
    assert.match(primary,/connection-status linked/);
    assert.ok(card().includes('data-social-action="'+provider+'-disconnect"'));
    h.click(provider+'-disconnect');
    assert.doesNotMatch(card(),/data-account-plan|<a /);
    h.click(provider+'-cancel');
    assert.ok(card().includes(control));
    h.advance(61000);
    h.controller.checkExpiry();
    assert.ok(!card()?.includes(control));
    await flush();
    assert.deepEqual(h.posts(),[]);
    assert.deepEqual(h.navigations,[]);
    h.controller.hide();
  }
});

test('X draft is available for linked profiles with or without a handle, and unavailable during a change',()=>{
  const base={schemaVersion:1,provider:'x',stage:'linked',connected:true,canPublish:false,canStart:false,
    canRefresh:false,canDisconnect:true,connection:{id:'local-x',revision:2,expiresAtMs:now+60000},
    blockerCodes:['PUBLISHING_DISABLED']};
  const profile={...base,profileOnly:true,offlineAccess:false};
  for(const status of [base,profile,{...profile,connection:{...profile.connection,username:'studio'}}]){
    const snapshot={phase:'ready',readiness:normalizeXReadiness(status)};
    const card=renderXConnection(snapshot);
    assert.equal(card.split('data-account-plan="x"').length-1,1);
    assert.match(card,/Beitrag erstellen · X/);
    assert.match(card,/data-x-action="disconnect"/);
    assert.doesNotMatch(card,/data-x-action="start"|tweet\.write|x\.com\/intent/);
    for(const operation of ['confirmdisconnect','disconnecting','renewing','navigating']){
      assert.doesNotMatch(renderXConnection({...snapshot,operation}),/data-account-plan/);
    }
    assert.doesNotMatch(renderXConnection({...snapshot,phase:'loading'}),/data-account-plan/);
  }
  const manual=normalizeXReadiness({...base,stage:'not_configured',connected:false,canDisconnect:false,connection:null});
  assert.match(renderXConnection({phase:'ready',readiness:manual}),/data-account-plan="x".*Beitrag planen/);
});
