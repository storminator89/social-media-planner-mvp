import test from 'node:test';
import assert from 'node:assert/strict';
import {createConnectionsPanel,renderConnections} from '../../public/connections.js';
import {rememberMetaAccount,rememberPost,restorePost} from '../../public/meta-handoff.js';
import {snapshot,ORIGIN,NOW,flush} from './youtube-fixtures.mjs';

const render=(filter,options={})=>renderConnections({phase:'ready',siteOrigin:ORIGIN,filter,...options});
const ids=html=>[...html.matchAll(/data-account-row="([^"]+)"/g)].map(match=>match[1]);
const stage=(value,options={})=>({phase:'ready',readiness:{stage:value,...options}});
const socialAccount=(id,value)=>({phase:'ready',accounts:{[id]:{stage:value,connection:null}}});
const facebook={schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,accountSelection:true,
  publishingEnabled:true,instagramPublishingEnabled:false,connection:{id:'df51333b-bd96-4bb5-b166-553701ac580d',
    revision:4,expiresAtMs:NOW+60000,pageId:'1234',pageName:'Atelier',instagramAccountId:null,instagramUsername:null}};
const upgrade={...facebook,instagramUpgradeEnabled:true};

test('Mastodon shows a second profile login only for a server-confirmed retry',()=>{
  const profile=(state,login={})=>({mastodon:{phase:'ready',state},mastodonLogin:login});
  const retry=profile({phase:'declined',canStart:true});
  const available=render('login',retry);
  assert.deepEqual(ids(available),['mastodon']);
  assert.match(available,/data-mastodon-start/);
  assert.doesNotMatch(available,/data-mastodon-publishing-start/);
  assert.ok(!ids(render('attention',retry)).includes('mastodon'));
  for(const unavailable of [
    profile({phase:'declined'}),profile({phase:'declined',canStart:false}),
    profile({phase:'declined',canStart:'true'}),profile({phase:'pending',canStart:true}),
    profile({phase:'declined',canStart:true},{error:true}),
    profile({phase:'exchange_outcome_unknown',canStart:true})
  ]){
    assert.ok(!ids(render('login',unavailable)).includes('mastodon'));
    assert.ok(ids(render('attention',unavailable)).includes('mastodon'));
  }
});

test('connection filters use status from the hosted site only, never URL or HTML input',()=>{
  const local=render('login',{siteOrigin:'http://localhost:3000'});
  assert.equal(ids(local).length,5);
  assert.doesNotMatch(local,/data-connection-filter/);
  const html=render('<script>run()<\/script>');
  assert.doesNotMatch(html,/run\(\)|<script/);
  assert.match(html,/data-connection-filter="all" aria-pressed="true"/);
  assert.equal(ids(html).length,10);
  assert.match(render('attention',{phase:'loading'}),/Konten werden geprüft/);
  assert.doesNotMatch(render('attention',{phase:'loading'}),/Keine offenen Prüfungen/);
});

test('only available grants appear in sign-in, even when other cards can be used manually',()=>{
  const data={
    meta:stage('ready',{canStart:true,instagramDiscoveryEnabled:true}),youtube:snapshot('ready'),
    linkedin:stage('ready'),x:stage('not_configured',{blockerCodes:[]}),mastodon:{phase:'ready',state:{phase:'not_connected'}},
    social:{...socialAccount('threads','unavailable'),instagram:socialAccount('instagram','not_configured'),
      bluesky:socialAccount('bluesky','ready')}
  };
  const login=render('login',data);
  assert.deepEqual(ids(login),['instagram','linkedin','youtube','mastodon','bluesky']);
  assert.match(login,/data-meta-instagram-start/);
  assert.match(login,/data-meta-start/);
  assert.doesNotMatch(login,/data-account-plan="x"/);
  assert.match(render('all',data),/data-account-plan="x"/);
  assert.ok(ids(render('attention',data)).includes('threads'));
  assert.doesNotMatch(render('login',{...data,meta:{...data.meta,phase:'choose'}}),/data-meta-start/);
  assert.ok(ids(render('attention',{...data,meta:{...data.meta,phase:'choose'}})).includes('instagram'));
});

test('one connected Page also appears in sign-in while Instagram can be added',()=>{
  for (const phase of ['ready','starting']){
    const data={meta:{phase,readiness:upgrade}};
    for (const filter of ['linked','login']) assert.deepEqual(ids(render(filter,data)),['instagram']);
    const html=render('all',data);
    assert.equal(ids(html).filter(id=>id==='instagram').length,1);
    assert.match(html,/Verbunden<span>1<\/span>/);
    assert.match(html,/Anmelden<span>1<\/span>/);
    assert.match(html,/data-meta-instagram-upgrade/);
    assert.ok(!ids(render('attention',data)).includes('instagram'));
  }
  for (const readiness of [facebook,{...facebook,instagramUpgradePending:true}]){
    const data={meta:{phase:'ready',readiness}};
    assert.deepEqual(ids(render('linked',data)),['instagram']);
    assert.deepEqual(ids(render('login',data)),[]);
    assert.match(render('all',data),/Anmelden<span>0<\/span>/);
  }
});

test('an unsuccessful Instagram addition stays visible in the correct filter without a second login',async t=>{
  for (const [result,filter,copy] of [
    ['META_PUBLICATION_PENDING','linked','Instagram nach dem Facebook-Versand hinzufügen'],
    ['META_CONNECTION_CHANGED','linked','Facebook-Verbindung hat sich geändert'],
    ['offline','login','Instagram-Anmeldung fehlgeschlagen'],
    ['expired','attention','Erneut verbinden']
  ]){
    const events=new Map(),posts=[],visits=[];
    const container={ownerDocument:new EventTarget(),contains:()=>false,setAttribute(){},removeEventListener(){},
      addEventListener:(type,fn)=>events.set(type,fn)};
    const browser=Object.assign(new EventTarget(),{location:{href:ORIGIN+'/#connections'}});
    const offline=async()=>{throw Error('offline');},client={load:offline};
    let now=NOW;
    const panel=createConnectionsPanel({
      siteOrigin:ORIGIN,container,windowTarget:browser,now:()=>now,navigate:url=>visits.push(url),
      client,linkedinClient:client,xClient:client,youtubeClient:client,mastodonFetcher:offline,
      hostedFetcher:async(path,options)=>{
        if(path==='/api/providers/meta/oauth/readiness')return Response.json(upgrade);
        if(path!=='/api/providers/meta/oauth/start')return offline();
        posts.push(JSON.parse(options.body));
        if(result==='offline')return offline();
        return Response.json({error:{code:result}},{status:409});
      }
    });
    t.after(()=>panel.destroy());
    panel.show();
    await flush();
    const click=(selector,dataset={})=>events.get('click')({target:{closest:key=>key===selector?{dataset}:null}});
    click('[data-connection-filter]',{connectionFilter:'login'});
    assert.deepEqual(ids(container.innerHTML),['instagram']);
    if(result==='expired')now=upgrade.connection.expiresAtMs;
    click('[data-meta-instagram-upgrade]');
    await flush();
    assert.ok(container.innerHTML.includes('data-connection-filter="'+filter+'" aria-pressed="true"'));
    assert.ok(container.innerHTML.includes(copy));
    assert.ok(ids(container.innerHTML).includes('instagram'));
    assert.equal(posts.length,result==='expired'?0:1);
    assert.deepEqual(visits,[]);
  }
});

test('confirmed profile, missing write access and expired access have distinct actions',()=>{
  const mastodon={phase:'ready',state:{phase:'linked',account:'studio'}};
  const data={mastodon,mastodonLogin:{publishing:{phase:'available',account:'studio'}},
    x:stage('linked',{canDisconnect:true,canRefresh:false,connected:true,profileOnly:true,blockerCodes:[]}),
    youtube:snapshot('expired'),linkedin:{phase:'error'}};
  const html=render('linked',data);
  assert.deepEqual(ids(html),['x','mastodon']);
  assert.match(html,/data-mastodon-publishing-start/);
  assert.doesNotMatch(html,/data-mastodon-start|data-youtube-upload/);
  assert.deepEqual(ids(render('attention',data)),['linkedin','youtube']);
  const login=render('login',data);
  assert.deepEqual(ids(login),['mastodon']);
  assert.match(login,/data-mastodon-publishing-start/);
  assert.match(login,/Anmelden<span>1<\/span>/);
  assert.equal(ids(render('all',data)).filter(id=>id==='mastodon').length,1);
  for(const mastodonLogin of [
    {},{error:true,...data.mastodonLogin},{publishing:{phase:'available',account:'anderes'}},
    ...['linked','blocked','error'].map(phase=>({publishing:{phase,account:'studio'}}))
  ])assert.deepEqual(ids(render('login',{...data,mastodonLogin})),[]);
  for(const phase of ['error','blocked']){
    const check=render('attention',{...data,mastodonLogin:{publishing:{phase}}});
    assert.ok(ids(check).includes('mastodon'));
    assert.doesNotMatch(check,/data-mastodon-publishing-start/);
  }
  assert.doesNotMatch(render('login',{youtube:snapshot('disconnected')}),/connection-youtube/);
});

test('direct Instagram stays visible on errors and cannot inherit an old Page credential',()=>{
  const meta=stage('linked',{directInstagram:true,publishingEnabled:true,connection:{pageName:'Atelier'}});
  for(const state of ['not_configured','unavailable']){
    const data={meta,social:{instagram:socialAccount('instagram',state)}};
    assert.deepEqual(ids(render('linked',data)),['instagram']);
    const attention=render('attention',data);
    assert.deepEqual(ids(attention),['instagram-direct']);
    assert.match(attention,/href="\/meta.html\?channel=instagram"/);
    assert.doesNotMatch(attention,/data-social-action|data-account-plan/);
  }
});

test('Bluesky can only fall back to a pinned handle after a confirmed disabled OAuth status',()=>{
  const bluesky={phase:'ready',handle:'atelier.bsky.social'};
  const view=(filter,value)=>render(filter,{bluesky,social:{bluesky:socialAccount('bluesky',value)}});
  assert.deepEqual(ids(view('linked','not_configured')),['bluesky']);
  assert.match(view('linked','not_configured'),/@atelier\.bsky\.social/);
  assert.doesNotMatch(view('all','unavailable'),/atelier\.bsky\.social|data-account-plan="bluesky"/);
  assert.deepEqual(ids(view('attention','unavailable')),['bluesky']);
  assert.deepEqual(ids(view('login','ready')),['bluesky']);
});

test('Instagram hint is short lived and consumed once, with no draft or login secrets',()=>{
  const values=new Map();
  const browser={location:{origin:ORIGIN},sessionStorage:{getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)}};
  const url=new URL(ORIGIN+'/meta.html?meta=linked');
  rememberPost(browser,'#planner=old&channel=facebook&revision=3',false);
  rememberMetaAccount(browser,'instagram');
  assert.equal(values.size,1);
  assert.deepEqual(Object.keys(JSON.parse([...values.values()][0])).sort(),['expiresAtMs','target']);
  assert.equal(restorePost(browser,url,'linked',false),'instagram');
  assert.equal(url.hash,'');
  assert.equal(restorePost(browser,url,'linked',false),undefined);
  for(const expiresAtMs of [0,Date.now()-1,Date.now()+3600000]){
    values.set('takt.meta.login-post',JSON.stringify({target:'instagram',expiresAtMs}));
    assert.equal(restorePost(browser,url,'linked',false),undefined);
  }
  rememberPost(browser,'#planner=old&channel=facebook&revision=3',false);
  restorePost(browser,url,'no_instagram',false);
  assert.equal(url.hash,'');
  assert.equal(values.size,0);
});

test('connected cards come first and company setup remains a separate shortcut',()=>{
  const data={meta:{phase:'ready',readiness:facebook},linkedin:stage('linked',{capabilities:{publishing:true}}),
    youtube:snapshot('not_configured'),mastodon:{phase:'ready',state:{phase:'linked',account:'studio'}}};
  const all=render('all',data);
  assert.deepEqual(ids(all).slice(0,3),['instagram','linkedin','mastodon']);
  assert.match(all,/class="company-link" href="\/linkedin.html"/);
  assert.match(all,/data-connection-filter="login" aria-pressed="false" hidden/);
  assert.ok(ids(render('setup',data)).includes('youtube'));
  assert.ok(!ids(render('setup',data)).includes('linkedin'));
});

test('manual Instagram planning is independent of page publishing and never duplicates an Instagram login',()=>{
  const data={meta:{phase:'ready',readiness:facebook},x:stage('not_configured',{canStart:false,blockerCodes:[]}),
    social:{phase:'ready',accounts:{threads:{stage:'not_configured'},reddit:{stage:'not_configured'},tiktok:{stage:'not_configured'}}}};
  const manual=render('manual',data);
  assert.deepEqual(ids(manual),['x','instagram-manual','tiktok','reddit']);
  assert.match(manual,/data-account-plan="instagram"/);
  assert.doesNotMatch(manual,/Versand öffnen|data-meta-start/);
  assert.deepEqual(ids(render('setup',data)),['threads']);
  assert.deepEqual(ids(render('linked',data)),['instagram']);
  for(const readiness of [upgrade,{...facebook,directInstagram:true},{...facebook,connection:{...facebook.connection,instagramAccountId:'42',instagramUsername:'atelier'}}]){
    assert.doesNotMatch(render('all',{...data,meta:{phase:'ready',readiness}}),/instagram-manual/);
  }
});
