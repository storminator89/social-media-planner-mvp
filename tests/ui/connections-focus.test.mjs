import test from 'node:test';
import assert from 'node:assert/strict';
import {createConnectionsPanel} from '../../public/connections.js';
import {NOW,ORIGIN,deferred,flush,readiness as youtube} from './youtube-fixtures.mjs';

function panelFixture(t,{direct=true,local=false,waitForYoutube,waitForPublishing,waitForInstagram}={}){
  const events=new Map(),focus=[],scroll=[],requests=[],navigations=[];
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible',activeElement:{id:'page-title'}});
  const browser=Object.assign(new EventTarget(),{document:doc,location:{href:ORIGIN+'/#connections'}});
  function control(id,tag){
    return {
      focus(options){
        focus.push({id,tag,options});
        doc.activeElement=this;
        doc.dispatchEvent(new Event('focusin'));
      },
      scrollIntoView(options){scroll.push({id,options});}
    };
  }
  const container={
    ownerDocument:doc,hidden:true,innerHTML:'',contains:()=>false,setAttribute(){},
    addEventListener(type,fn){events.set(type,fn);},removeEventListener(type){events.delete(type);},
    querySelector(selector){
      const id=/^\[data-account-row="([a-z-]+)"\]$/.exec(selector)?.[1];
      if(!id){
        if(selector==='[data-connection-refresh]')return control('refresh',selector);
        const filter=/^\[data-connection-filter="([a-z-]+)"\]$/.exec(selector)?.[1];
        return filter&&this.innerHTML.includes(selector.slice(1,-1))?control(filter,selector):null;
      }
      // Only offer the controls that actually appear in the rendered account row.
      const content=this.innerHTML.split('data-account-row="'+id+'"')[1]?.split('</article>')[0];
      if(!content)return null;
      const tags=content.split('class="account-controls">')[1].split('</div>')[0].match(/<(?:a|button)\b[^>]*>/g)??[];
      return {
        scrollIntoView(options){scroll.push({id,options});},
        querySelector(css){
          const tag=tags.find(tag=>!tag.includes('disabled')&&
            (css.includes('a[href]')?!tag.includes('data-account-plan'):tag.includes('data-account-plan')));
          return tag?control(id,tag):null;
        }
      };
    }
  };
  const host=async(path,init)=>{
    requests.push([init.method??'GET',path]);
    if(path.endsWith('/meta/oauth/readiness'))return Response.json({
      schemaVersion:1,provider:'meta',stage:'ready',canStart:true,canDisconnect:false,
      publishingEnabled:true,instagramPublishingEnabled:false,directInstagram:direct,connection:null
    });
    if(path.endsWith('/instagram/oauth/readiness')){
      await waitForInstagram?.promise;
      return Response.json({provider:'instagram',stage:direct?'ready':'not_configured',publishingEnabled:direct,connection:null});
    }
    if(path.endsWith('/bluesky/oauth/readiness'))return Response.json({
      provider:'bluesky',stage:'not_configured',publishingEnabled:false,connection:null
    });
    if(path.endsWith('/bluesky/publishing/readiness'))return Response.json({ready:false});
    if(path.endsWith('/social/readiness'))return Response.json({providers:['threads','tiktok','pinterest','reddit'].map(
      provider=>({provider,stage:'ready',connection:null})
    )});
    if(path.endsWith('/mastodon/oauth/readiness'))return Response.json({
      provider:'mastodon',instance:'https://kanoa.de',scope:'profile',phase:'linked',canStart:false,canPublish:false,account:'studio'
    });
    if(path.endsWith('/mastodon/publishing/readiness')){
      await waitForPublishing?.promise;
      return Response.json({phase:'not_connected',canPublish:false,canStart:true,account:'studio'});
    }
    throw Error('Unexpected request');
  };
  const other=id=>({load:async()=>{requests.push(['GET',id]);throw Error('offline');}});
  const panel=createConnectionsPanel({
    container,siteOrigin:local?'http://localhost':ORIGIN,windowTarget:browser,now:()=>NOW,
    client:other('local'),linkedinClient:other('linkedin'),xClient:other('x'),
    youtubeClient:{load:async()=>{requests.push(['GET','youtube']);await waitForYoutube?.promise;return youtube('ready');}},
    mastodonFetcher:host,hostedFetcher:host,navigate:url=>navigations.push(url)
  });
  t.after(()=>{
    panel.destroy();
    assert.deepEqual(navigations,[]);
    assert.ok(requests.every(([method])=>method==='GET'));
    assert.equal(browser.location.href,ORIGIN+'/#connections');
  });
  function filter(id){
    events.get('click')({target:{closest:selector=>selector==='[data-connection-filter]'?{dataset:{connectionFilter:id}}:null}});
  }
  return {panel,container,browser,doc,requests,focus,scroll,filter};
}

test('direct Instagram waits for its own row and Facebook stays on the Meta row',async t=>{
  const waitForInstagram=deferred();
  const h=panelFixture(t,{waitForInstagram});
  h.panel.show();
  h.panel.focusAccount('instagram-direct');
  await flush();
  assert.deepEqual(h.focus,[]);
  waitForInstagram.resolve();
  await flush();
  assert.deepEqual(h.focus.map(item=>item.id),['instagram-direct']);
  assert.match(h.focus[0].tag,/data-social-action="instagram-start"/);
  assert.deepEqual(h.focus[0].options,{preventScroll:true});
  assert.deepEqual(h.scroll,[{id:'instagram-direct',options:{block:'center',behavior:'instant'}}]);
  const reads=h.requests.length;
  h.panel.show();
  await flush();
  assert.equal(h.scroll.length,1);
  h.panel.focusAccount('instagram');
  assert.match(h.focus.at(-1).tag,/data-meta-start/);
  h.panel.focusAccount('instagram',{channel:true});
  assert.equal(h.focus.at(-1).id,'instagram-direct');
  h.panel.focusAccount('facebook',{channel:true});
  assert.match(h.focus.at(-1).tag,/data-meta-start/);
  assert.equal(h.requests.length,reads);
  assert.equal(h.requests.filter(([,path])=>path.includes('/instagram/oauth/')).length,1);
});

test('the last request wins and waits for independent profile and grant reads',async t=>{
  const waitForPublishing=deferred(),waitForYoutube=deferred();
  const h=panelFixture(t,{waitForPublishing,waitForYoutube});
  h.panel.show();
  h.panel.focusAccount('instagram');
  h.panel.focusAccount('mastodon');
  await flush();
  waitForYoutube.resolve();
  await flush();
  assert.deepEqual(h.focus,[]);
  waitForPublishing.resolve();
  await flush();
  assert.deepEqual(h.focus.map(item=>item.id),['mastodon']);
  assert.match(h.focus[0].tag,/data-mastodon-publishing-start/);
  assert.equal(h.requests.filter(([,path])=>path.includes('/mastodon/')).length,2);
  assert.equal(h.scroll.length,1);
});

test('a late standalone controller cannot replace the requested login with a setup toggle',async t=>{
  const waitForYoutube=deferred();
  const h=panelFixture(t,{waitForYoutube});
  h.panel.show();
  h.panel.focusAccount('youtube');
  await flush();
  assert.deepEqual(h.focus,[]);
  waitForYoutube.resolve();
  await flush();
  assert.match(h.focus[0].tag,/data-youtube-start/);
  assert.equal(h.focus.length,1);
});

test('focus restores all accounts and uses a link when the account has no primary button',async t=>{
  const h=panelFixture(t);
  h.panel.show();
  await flush();
  h.filter('linked');
  assert.match(h.container.innerHTML,/data-connection-filter="linked" aria-pressed="true"/);
  const reads=h.requests.length;
  h.panel.focusAccount('bluesky');
  assert.match(h.container.innerHTML,/data-connection-filter="all" aria-pressed="true"/);
  assert.match(h.focus.at(-1).tag,/href="\/bluesky-publish.html"/);
  assert.equal(h.requests.length,reads);
});

test('missing, unknown and non-string targets fall back to the overview, including local mode',async t=>{
  const h=panelFixture(t,{direct:false});
  h.panel.show();
  await flush();
  for(const id of ['instagram-direct','["] iframe','https://other.example',null,{toString(){throw Error();}}]){
    h.panel.focusAccount(id);
    assert.equal(h.focus.at(-1).id,'all');
    assert.equal(h.scroll.at(-1).id,'all');
  }
  const local=panelFixture(t,{local:true});
  local.panel.show();
  local.panel.focusAccount('threads');
  await flush();
  assert.deepEqual(local.focus.map(item=>item.id),['refresh']);
});

test('interacting with the page or switching away while loading cancels the request',async t=>{
  for(const action of ['pointerdown','keydown','wheel','touchstart','focusin','click','blur','hidden','hide','destroy']){
    const waitForYoutube=deferred();
    const h=panelFixture(t,{waitForYoutube});
    h.panel.show();
    h.panel.focusAccount('youtube');
    await flush();
    if(action==='hide')h.panel.hide();
    else if(action==='destroy')h.panel.destroy();
    else if(action==='blur')h.browser.dispatchEvent(new Event('blur'));
    else if(action==='hidden'){
      h.doc.visibilityState='hidden';
      h.doc.dispatchEvent(new Event('visibilitychange'));
      h.doc.visibilityState='visible';
    }else h.doc.dispatchEvent(new Event(action));
    waitForYoutube.resolve();
    await flush();
    h.panel.show();
    await flush();
    assert.deepEqual(h.focus,[],action);
    assert.deepEqual(h.scroll,[],action);
  }
});

test('changing the account filter while the login control is loading keeps focus on the user selection',async t=>{
  const waitForInstagram=deferred();
  const h=panelFixture(t,{waitForInstagram});
  h.panel.show();
  h.panel.focusAccount('instagram-direct');
  h.filter('linked');
  waitForInstagram.resolve();
  await flush();
  assert.match(h.container.innerHTML,/data-connection-filter="linked" aria-pressed="true"/);
  assert.deepEqual(h.focus.map(item=>item.id),['linked']);
  assert.deepEqual(h.scroll,[]);
});

test('a dialog opened during loading owns focus and the old request is consumed',async t=>{
  const waitForYoutube=deferred();
  const h=panelFixture(t,{waitForYoutube});
  h.panel.show();
  h.panel.focusAccount('youtube');
  h.doc.querySelector=selector=>selector==='dialog[open]'?{}:null;
  waitForYoutube.resolve();
  await flush();
  h.doc.querySelector=()=>null;
  h.panel.show();
  assert.deepEqual(h.focus,[]);
  assert.deepEqual(h.scroll,[]);
});
