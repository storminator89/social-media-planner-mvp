import {profileRequest} from './profile-request.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {readMastodonPublishing,canStartMastodonPublishing,startMastodonPublishing} from '../../public/mastodon-account.js';
import {takeMastodonDraft,mastodonDraftHash} from '../../public/mastodon-return.js';

const asset=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
const source=asset('mastodon.js').replace(/^import .*;$/gm,'');
const origin='https://planner.example',account='atelier_nord',base='/api/providers/mastodon/';
const profilePath=base+'oauth/readiness',publishingPath=base+'publishing/readiness',startPath=base+'publishing/oauth/start';
const linked={provider:'mastodon',account,verifiedAtMs:1000,phase:'linked',canStart:false,canPublish:false,scope:'profile',instance:'https://kanoa.de'};
const available={phase:'not_connected',canStart:true,canPublish:false,account};
const granted={phase:'linked',canStart:false,canPublish:true,account};
const flush=()=>new Promise(setImmediate);
const approval=new URL('https://kanoa.de/oauth/authorize');
approval.search=new URLSearchParams({response_type:'code',client_id:'app',scope:'profile write:statuses',
  redirect_uri:origin+base+'publishing/oauth/callback',state:'a'.repeat(43),code_challenge:'b'.repeat(43),code_challenge_method:'S256'});

async function page({profile=linked,initial=available,recheck=available,authorizationUrl=approval.href}={}) {
  const calls=[],events={},nodes=new Map(),navigation=[];
  const get=id=>{
    if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:true,disabled:false,focus(){this.focused=true;}});
    return nodes.get(id);
  };
  let reads=0;
  const fetch=async(path,options)=>{
    const method=options.method??'GET';
    calls.push({path,method,signal:options.signal,body:options.body});
    if(path===profilePath)return Response.json(profile);
    if(path===publishingPath)return Response.json(await (++reads===1?initial:recheck));
    if(path===startPath)return Response.json({authorizationUrl:await authorizationUrl,expiresAtMs:Date.now()+60000});
    if(path===base+'oauth/revoke'){
      profile={...linked,phase:'revoked',canStart:true};
      return new Response(null,{status:204});
    }
    throw Error('Unexpected request');
  };
  const location={href:origin+'/mastodon.html?outcome=linked',origin,assign:url=>navigation.push(url),replace:url=>navigation.push(url)};
  runInNewContext(source,{URL,Date,AbortController,setTimeout,clearTimeout,fetch,boundedMastodonRequest:profileRequest(fetch),location,
    history:{replaceState:(_,__,url)=>{location.href=new URL(url,origin).href;}},
    window:{location,sessionStorage:{getItem(){return null;},removeItem(){}},addEventListener:(event,fn)=>{events[event]=fn;},confirm:()=>true},
    document:{getElementById:get,addEventListener(){}},setProfileLinked(value){get('profile-panel').hidden=!value;},
    takeMastodonDraft,mastodonDraftHash,readMastodonPublishing,canStartMastodonPublishing,startMastodonPublishing});
  events.pageshow({persisted:false});
  await flush();
  return {get,events,calls,navigation,location,button:get('publishing-start'),manage:get('publishing-manage')};
}

test('verified profile offers one deliberate write grant, with fresh account check and the exact callback',async()=>{
  const html=asset('mastodon.html');
  assert.match(html,/data-mastodon-publishing-start aria-describedby="mastodon-publishing-consent" hidden disabled/);
  assert.match(html,/id="mastodon-publishing-consent"[^\n]*separate App bei kanoa.de.*verschlüsselt.*profile write:statuses.*Erstellen, Ändern und Löschen.*bis zum Widerruf/);
  assert.match(html,/id="publishing-manage"[^>]+href="\/mastodon-publish.html"/);
  const gate=Promise.withResolvers(),h=await page({recheck:gate.promise});
  assert.equal(h.location.href,origin+'/mastodon.html');
  assert.deepEqual(h.calls.map(call=>call.path),[profilePath,publishingPath]);
  assert.equal(h.get('publishing-account').textContent,'@'+account);
  assert.equal(h.get('mastodon-publishing-consent').hidden,false);
  assert.equal(h.button.hidden,false);
  assert.equal(h.manage.hidden,true);
  const send=h.button.onclick();
  await h.button.onclick();
  assert.equal(h.button.disabled,true);
  assert.equal(h.get('revoke').disabled,true);
  assert.equal(h.get('mastodon-publishing-consent').hidden,false);
  assert.deepEqual(h.navigation,[]);
  assert.deepEqual(h.calls.map(call=>call.path),[profilePath,publishingPath,publishingPath]);
  gate.resolve(available);
  await send;
  assert.deepEqual(h.calls.filter(call=>call.method==='POST').map(({path,body})=>[path,JSON.parse(body)]),
    [[startPath,{consent:'kanoa-publishing-v1'}]]);
  assert.deepEqual(h.navigation,[approval.href]);
});

test('callback hint alone grants nothing, existing access opens the publisher without another registration',async()=>{
  for(const profile of [{...linked,phase:'not_connected',canStart:true},{...linked,account:'other@host'},
      {...linked,verifiedAtMs:null},{...linked,scope:'write:statuses'}]){
    const h=await page({profile});
    await h.button.onclick();
    assert.equal(h.button.hidden,true);
    assert.deepEqual(h.calls.map(call=>call.path),[profilePath]);
    assert.deepEqual(h.navigation,[]);
  }
  for(const initial of [granted,{...available,account:'different'},{...available,canPublish:true},{}]){
    const h=await page({initial});
    assert.equal(h.manage.hidden,false);
    assert.equal(h.button.hidden,true);
    assert.equal(h.get('mastodon-publishing-consent').hidden,true);
    assert.equal(h.get('publishing-manage-label').textContent,initial===granted?'Versand öffnen':'Versand prüfen');
    assert.deepEqual(h.calls.map(call=>call.method),['GET','GET']);
  }
});

test('changed access and invalid redirects only offer a status check and never replay the grant',async()=>{
  for(const options of [{recheck:granted},{recheck:{...available,account:'different'}},
      {recheck:{...available,canStart:false}},{authorizationUrl:'https://example.invalid/?token=private'}]){
    const h=await page(options);
    await h.button.onclick();
    await h.button.onclick();
    assert.equal(h.button.hidden,true);
    assert.equal(h.manage.hidden,false);
    assert.equal(h.get('revoke').disabled,false);
    assert.match(h.get('publishing-status').textContent,/unklar/);
    assert.doesNotMatch(h.get('publishing-status').textContent,/private|different/);
    assert.deepEqual(h.navigation,[]);
    assert.equal(h.calls.filter(call=>call.method==='POST').length,options.authorizationUrl?1:0);
  }
});

test('revocation invalidates late offers and navigation cancels an in-flight check or redirect',async()=>{
  const gate=Promise.withResolvers(),h=await page({initial:gate.promise});
  await h.get('revoke').onclick();
  gate.resolve(available);
  await flush();
  assert.equal(h.button.hidden,true);
  assert.equal(h.get('profile-panel').hidden,true);
  assert.equal(h.get('start').disabled,false);
  assert.deepEqual(h.calls.map(call=>call.path),[profilePath,publishingPath,base+'oauth/revoke',profilePath]);
  for(const key of ['recheck','authorizationUrl']){
    const late=Promise.withResolvers(),view=await page({[key]:late.promise});
    const action=view.button.onclick();
    await flush();
    view.events.pagehide();
    assert.equal(view.calls.at(-1).signal.aborted,true);
    late.resolve(key==='recheck'?available:approval.href);
    await action;
    assert.equal(view.button.hidden,true);
    assert.deepEqual(view.navigation,[]);
    assert.equal(view.calls.filter(call=>call.method==='POST').length,key==='recheck'?0:1);
  }
});
