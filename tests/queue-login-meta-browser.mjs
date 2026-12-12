// Run after npm run build. A local Chromium talks to the compiled planner Worker.
// All provider pages, Graph responses, D1 and R2 are in memory. No real account or post is used.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',owner='alice',realFetch=globalThis.fetch;
const metaOAuth='/api/providers/meta/oauth/',instagramOAuth='/api/providers/instagram/oauth/';
const preview='/api/providers/meta/publishing/preview';
const planner='/api/planner/state',editorCaption='Samstag drucken wir die ersten Karten unserer neuen Farbserie. Wer ist dabei? 🌈\n#OffenesAtelier';
const instagramLogin={TAKT_INSTAGRAM_LOGIN_ENABLED:'true',TAKT_INSTAGRAM_CLIENT_ID:'91827364',TAKT_INSTAGRAM_CLIENT_SECRET:'fixture-instagram-secret'};
const metaConfig={siteId:'test-site',siteOrigin:origin,appId:'213456',loginConfigId:'765432',
  appConfigVersion:'1',apiVersion:'v26.0',redirectUri:origin+metaOAuth+'callback'};
const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
const studio={id:'1234',name:'Atelier Nord',tasks:['CREATE_CONTENT'],
  instagram_business_account:{id:'47890123456789012',username:'atelier.nord'}};
const pageOnly={id:studio.id,name:studio.name,tasks:studio.tasks};
const otherPage={id:'5678',name:'Galerie Süd',tasks:['CREATE_CONTENT']};
const secondStudio={id:'6789',name:'Atelier West',tasks:['CREATE_CONTENT'],
  instagram_business_account:{id:'47890123456789013',username:'atelier.west'}};
const captions={facebook:'Heute im Atelier – der erste Entwurf.',instagram:'Neue Farben im Atelier 🌈\n#Farbe'};
const permissions='instagram_business_basic,instagram_business_content_publish';
const short='fixture-short-lived-credential';
const token='fixture-user-credential',pageToken='fixture-page-credential';

async function seed({DB,BUCKET},page) {
  for (const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repo=new PlannerRepository(DB,{hasBucket:true});
  const jpeg=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=320;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#ffbccd';
    ctx.fillRect(0,0,320,320);
    ctx.fillStyle='#4162ad';
    ctx.beginPath();
    ctx.arc(160,160,110,0,Math.PI*2);
    ctx.fill();
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }),'base64');
  const key=owner+'/bild';
  await BUCKET.put(key,jpeg);
  await repo.addMedia(owner,{id:'bild',key,filename:'Kreis.jpg',mimeType:'image/jpeg',size:jpeg.length,altText:'Blauer Kreis'});
  return repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},
    channels:[{id:'facebook',name:'Facebook',platform:'facebook',postingSchedule:null},
      {id:'instagram',name:'Instagram',platform:'instagram',postingSchedule:null}],
    posts:[{id:'atelier',title:'Atelier',body:'Gemeinsamer Text',stage:'draft',scheduleBinding:null,
      variants:Object.entries(captions).map(([channelId,body])=>({id:'atelier-'+channelId,channelId,body,
        inheritsBody:false,format:'post',mediaIds:channelId==='instagram'?['bild']:[]}))}]});
}

async function graph(request,env,direct,pages,selected,code) {
  const url=new URL(request.url),auth=request.headers.get('authorization'),params=url.searchParams;
  const reply=payload=>fixtureResponse(url.href,payload);
  assert.equal(request.headers.get('Cookie'),null);
  assert.equal(request.headers.get('oai-authenticated-user-id'),null);
  if (direct) {
    if (url.href==='https://api.instagram.com/oauth/access_token') {
      assert.equal(request.method,'POST');
      const form=await request.formData();
      assert.equal(form.get('code'),code);
      assert.equal(form.get('client_secret'),env.TAKT_INSTAGRAM_CLIENT_SECRET);
      assert.equal(form.get('redirect_uri'),origin+instagramOAuth+'callback');
      return reply({data:[{access_token:short,user_id:'17841405793187219',permissions}]});
    }
    assert.equal(request.method,'GET');
    assert.equal(url.origin,'https://graph.instagram.com');
    if (url.pathname==='/access_token') {
      assert.equal(params.get('access_token'),short);
      return reply({access_token:token,token_type:'bearer',expires_in:5183944});
    }
    assert.equal(url.pathname,'/v27.0/me');
    assert.equal(auth,'Bearer '+token);
    return reply({user_id:'17841405793187219',username:'direkt.nord'});
  }
  assert.equal(request.method,'GET');
  assert.equal(url.origin,'https://graph.facebook.com');
  switch(url.pathname) {
    case '/v26.0/oauth/access_token':
      assert.equal(params.get('client_secret'),env.TAKT_META_APP_SECRET);
      if (params.has('code')) {
        assert.equal(params.get('code'),code);
        assert.equal(params.get('redirect_uri'),metaConfig.redirectUri);
        return reply({token_type:'bearer',access_token:short,expires_in:3600});
      }
      assert.equal(params.get('fb_exchange_token'),short);
      return reply({token_type:'bearer',access_token:token,expires_in:3600});
    case '/v26.0/debug_token': {
      assert.equal(auth,'Bearer '+metaConfig.appId+'|'+env.TAKT_META_APP_SECRET);
      const data={app_id:metaConfig.appId,is_valid:true};
      if (params.get('input_token')===token) return reply({data:{...data,type:'USER',user_id:'8765',
        expires_at:Math.floor(Date.now()/1000)+3600,scopes:['pages_show_list','pages_read_engagement',
          'pages_manage_posts',...(selected===pageOnly?[]:['instagram_basic','instagram_content_publish'])]}});
      assert.equal(params.get('input_token'),pageToken);
      return reply({data:{...data,type:'PAGE',profile_id:selected.id,expires_at:0}});
    }
    case '/v26.0/me/accounts':
      assert.equal(auth,'Bearer '+token);
      return reply({data:pages});
    case '/v26.0/'+selected.id:
      assert.equal(auth,'Bearer '+token);
      assert.ok(pages.includes(selected));
      return reply({...selected,access_token:pageToken});
    case '/v26.0/me':
      assert.equal(auth,'Bearer '+pageToken);
      return reply({id:selected.id});
    default:assert.fail('Unexpected Graph request '+url.pathname);
  }
}

async function compose(page,width,provider,direct,editor) {
  await page.goto(origin+'/#drafts');
  await page.locator('body[data-planner-view=drafts] .create-post[data-action=new-draft]').click();
  const composer=page.locator('#composer[open]');
  const login=composer.locator('#composer-login'),review=composer.locator('#review-delivery');
  await composer.locator('[data-composer-account='+provider+'][data-account-state=login]').waitFor({state:'attached'});
  assert.ok(await login.isHidden());
  await composer.locator('#composer-channels input[value='+provider+']').check();
  await composer.locator('#post-text').fill('Gemeinsamer Text für die Druckwerkstatt.');
  await composer.locator('#text-tab-'+provider).click();
  await composer.locator('#post-text').fill(editorCaption);
  if(provider==='instagram'){
    assert.ok(await login.isHidden(),'Instagram needs a supported image or video');
    await composer.locator('#choose-saved-image').click();
    const picker=page.locator('#saved-image-picker[open]');
    await picker.locator('[data-saved-image-id=bild]').click();
    await picker.locator('[data-saved-image-action=apply]').click();
    await picker.waitFor({state:'hidden'});
  }
  await login.waitFor();
  const other=composer.locator('#composer-channels input[value='+(provider==='instagram'?'facebook':'instagram')+']');
  await other.check();
  assert.ok(await login.isHidden(),'A second channel must remove the single-login offer');
  await other.uncheck();
  await login.waitFor();
  assert.equal(await login.getAttribute('type'),'button');
  assert.equal(await login.innerText(),provider==='facebook'?'Speichern & mit Facebook verbinden':
    direct?'Speichern & mit Instagram verbinden':'Speichern & Instagram über Facebook verbinden');
  assert.ok(await review.isVisible());
  assert.equal(await composer.locator('#review-delivery-label').textContent(),'Zum Versand');
  assert.ok(await login.evaluate(el=>[document.documentElement,el.closest('dialog'),el].every(node=>node.scrollWidth<=node.clientWidth+1)));
  if(screenshots&&width===390&&direct&&editor==='login'){
    mkdirSync(screenshots,{recursive:true});
    await composer.locator('#post-text').blur();
    await login.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.mouse.move(0,0);
    await page.screenshot({path:join(screenshots,'takt-editor-instagram-390.png'),animations:'disabled'});
  }
  return editor==='ordinary'?review:login;
}

async function check(browser,width,provider,{direct=false,choose=false,retry=false,fromAccounts=false,upgrade=false,cancelUpgrade=false,cancelLogin=false,retryLogin=false,editor=false}={}) {
  const DB=new D1TestAdapter(),context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],writes=[];
  context.setDefaultTimeout(9000);
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:metaConfig.siteId,TAKT_SITE_ORIGIN:origin,
    TAKT_META_ENABLED:'true',TAKT_META_PUBLISHING_ENABLED:'true',TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED:'true',
    TAKT_META_CONFIGURATION:JSON.stringify(metaConfig),TAKT_META_APP_SECRET:'fixture-facebook-secret',
    TAKT_META_KEYRING_JSON:keyring,TAKT_SOCIAL_KEYRING_JSON:keyring,
    ...(direct&&instagramLogin)};
  const oauth=direct?instagramOAuth:metaOAuth;
  const login=direct?'https://www.instagram.com/oauth/authorize':'https://www.facebook.com/v26.0/dialog/oauth';
  const prefix=direct?'instagram=':'meta=';
  const outcome=prefix+(cancelLogin?'cancelled':choose?'choose':'linked');
  const instagramViaFacebook=provider==='instagram'&&!direct;
  const selected=choose&&provider==='facebook'?otherPage:studio;
  const available=(choose||upgrade)&&instagramViaFacebook?[otherPage,secondStudio,studio]:choose||retry?[otherPage,studio]:[studio];
  const states=new Set(),callbacks=[],expected=[],metaChecks=[];
  const expectedCallbacks=retryLogin?[prefix+'cancelled',outcome]:cancelUpgrade?['meta=linked','meta=cancelled',outcome]:
    upgrade?['meta=linked',outcome]:retry?['meta=no_instagram',outcome]:[outcome];
  const authorizationCode=()=> 'fixture-authorisation-code-'+states.size;
  const saveGate=Promise.withResolvers(),order=[];
  let saved=null,postId='atelier';
  const text=editor?editorCaption:captions[provider];
  try {
    let {revision}=await seed(env,page);
    const began=Date.now()-60000,expiresAtMs=began+5*60000;
    const hintKey=direct?'takt.instagram.login-post':'takt.meta.login-post';
    const expectedHint={id:'atelier',channelId:provider,revision,expiresAtMs};
    if(retryLogin){
      await page.clock.setFixedTime(new Date(began));
      // Observe the real tab hint before meta.html consumes it. The test only reads storage.
      await page.addInitScript(({origin,key})=>{
        if(location.origin===origin&&location.pathname==='/meta.html')
          window.incomingHint=JSON.parse(sessionStorage.getItem(key));
      },{origin,key:hintKey});
    }
    async function checkHint(){
      assert.deepEqual(await page.evaluate(()=>window.incomingHint),expectedHint);
      assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),hintKey),null);
    }
    globalThis.fetch=async request=>{
      // A genuine first login grants Facebook only. During the upgrade another eligible
      // Instagram Page precedes the original one, which must stay selected.
      if (cancelLogin||(retryLogin&&states.size===1)||(cancelUpgrade&&states.size===2)) errors.push('Graph called after denying access');
      const first=upgrade&&states.size===1;
      const pages=first?[pageOnly]:retry&&states.size===1?[otherPage]:available;
      try { return await graph(request,env,direct,pages,first?pageOnly:selected,authorizationCode()); }
      catch (error) { errors.push(error.message); throw error; }
    };
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if (url.origin+url.pathname===login) {
        const params=url.searchParams,state=params.get('state');
        assert.equal(params.get('redirect_uri'),origin+oauth+'callback');
        assert.equal(params.get('client_id'),direct?env.TAKT_INSTAGRAM_CLIENT_ID:metaConfig.appId);
        assert.equal(params.get('response_type'),'code');
        assert.equal(params.get(direct?'scope':'config_id'),direct?permissions:metaConfig.loginConfigId);
        if (direct) assert.equal(params.get('enable_fb_login'),'false');
        assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
        assert.equal(params.size,direct?6:5);
        assert.ok(!states.has(state),'Each login must use fresh OAuth state');
        states.add(state);
        const target=origin+oauth+'callback?'+new URLSearchParams({state,code:authorizationCode()});
        const cancel=origin+oauth+'callback?'+new URLSearchParams({state,error:'access_denied'});
        return route.fulfill({contentType:'text/html',body:'<a href="'+target+'" id="allow">Zulassen</a>'+
          '<a href="'+cancel+'" id="deny">Abbrechen</a>'});
      }
      if (url.origin!==origin) { errors.push(url.origin); return route.abort(); }
      const saving=editor&&url.pathname===planner&&request.method()==='PUT';
      if(saving) await saveGate.promise;
      if(editor&&saved&&request.method()==='GET'&&url.pathname===metaOAuth+'readiness')order.push('readiness');
      if (request.method()!=='GET'&&(!editor||url.pathname.startsWith('/api/providers/'))) {
        writes.push([url.pathname,request.postDataJSON()]);
        if(editor&&url.pathname.endsWith('/start'))order.push('start');
      }
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(saving&&response.ok){
        saved=await new PlannerRepository(DB,{hasBucket:true}).load(owner);
        order.push('save');
        // Change the available Instagram route after the editor click but before Queue's fresh read.
        if(editor==='change')Object.assign(env,direct?{TAKT_INSTAGRAM_LOGIN_ENABLED:'false'}:instagramLogin);
      }
      if (response.status===303) {
        assert.equal(url.pathname,oauth+'callback');
        const location=response.headers.get('Location');
        const result=expectedCallbacks[callbacks.length];
        assert.equal(location,origin+'/meta.html?'+result,errors.join('\n')||'Unexpected callback result');
        callbacks.push(result);
        // Route each hop locally. Retain the Worker's cookie for a pending page choice.
        return route.fulfill({status:200,contentType:'text/html',
          headers:{'set-cookie':response.headers.getSetCookie().join('\n')},
          body:'<script>location.replace("'+location+(direct?'#_':'#_=_')+'")</script>'});
      }
      const body=Buffer.from(await response.arrayBuffer());
      if (upgrade&&url.pathname===metaOAuth+'readiness') metaChecks.push(JSON.parse(body));
      if (url.pathname.startsWith('/api/')) {
        for (const value of [env.TAKT_META_APP_SECRET,env.TAKT_INSTAGRAM_CLIENT_SECRET,short,token,pageToken].filter(Boolean))
          assert.equal(body.includes(value),false,'Private data exposed via '+url.pathname);
      }
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
    async function authorize(button,body=instagramViaFacebook?{target:'instagram'}:{},deny=false) {
      if(button)await button.click();
      await page.locator('#allow').waitFor();
      expected.push([oauth+'start',body]);
      assert.deepEqual(writes,expected);
      assert.equal(context.pages().length,1);
      if(retryLogin==='expired'&&!deny) await page.clock.setFixedTime(new Date(expiresAtMs));
      await page.locator(deny?'#deny':'#allow').click();
    }
    const row=page.locator('[data-account-row="instagram"]');
    let prior;
    if (upgrade) {
      await page.goto(origin+'/#connections');
      const facebook=row.locator('[data-meta-start]');
      await facebook.waitFor();
      assert.equal(await row.locator('[data-meta-instagram-upgrade]').count(),0);
      assert.deepEqual(writes,[]);
      await authorize(facebook,{});
      await page.locator('#meta-editor').waitFor();
      assert.equal(await page.locator('#meta-platform').inputValue(),'facebook');
      assert.deepEqual(callbacks,['meta=linked']);
      const readiness=metaChecks.at(-1);
      prior=readiness.connection;
      assert.equal(readiness.stage,'linked');
      assert.equal(readiness.canStart,false);
      assert.equal(readiness.accountSelection,true);
      assert.equal(readiness.publishingEnabled,true);
      assert.equal(readiness.instagramPublishingEnabled,false);
      assert.equal(readiness.instagramUpgradeEnabled,true);
      assert.ok(!readiness.directInstagram);
      assert.equal(prior.pageId,studio.id);
      assert.equal(prior.instagramAccountId,null);
    }

    let connect;
    if(editor){
      const action=await compose(page,width,provider,direct,editor);
      const [save]=await Promise.all([page.waitForRequest(req=>req.url()===origin+planner&&req.method()==='PUT'),action.click()]);
      assert.deepEqual(writes,[]);
      assert.equal(states.size,0);
      saveGate.resolve();
      assert.equal((await save.response()).status(),200);
      assert.equal(saved.revision,revision+1);
      revision=saved.revision;
      assert.equal(saved.posts.length,2);
      const post=saved.posts.find(item=>item.id!=='atelier');
      postId=post.id;
      assert.equal(post.stage,'draft');
      assert.deepEqual(post.variants.map(item=>[item.channelId,item.body,item.mediaIds]),[[provider,text,provider==='instagram'?['bild']:[]]]);
      if(editor!=='login'){
        const fresh=page.locator('[data-queue-connect="'+postId+'"][data-queue-delivery-channel="'+provider+'"]');
        await fresh.waitFor();
        if(editor==='change')assert.match(await fresh.innerText(),direct?/Über Facebook verbinden/:/Mit Instagram verbinden/);
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        assert.equal(page.url(),origin+'/#queue');
        assert.deepEqual([errors,writes,callbacks,states.size],[[],[],[],0]);
        assert.equal(order[0],'save');
        assert.ok(order.includes('readiness'));
        assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.meta.login-post')||sessionStorage.getItem('takt.instagram.login-post')),null);
        console.log(width,provider,editor,'composer retained the saved draft in Queue without starting OAuth');
        return;
      }
      await page.locator('#allow').waitFor();
      assert.equal(order[0],'save');
      assert.ok(order.includes('readiness')&&order.indexOf('readiness')<order.indexOf('start'));
    }else{
      await page.goto(origin+(fromAccounts?'/#connections':'/#queue'));
      if (fromAccounts) await page.locator(upgrade?'[data-connection-filter="linked"]':'[data-connection-filter="login"]').click();
      else await page.locator('#queue-status').selectOption('draft');
      connect=fromAccounts ? row.locator(upgrade?'[data-meta-instagram-upgrade]':'[data-meta-instagram-start]') :
        page.locator('[data-queue-connect="atelier"][data-queue-delivery-channel="'+provider+'"]');
      await connect.waitFor();
      assert.deepEqual(writes,expected);
      await fits();
    }
    if (cancelLogin||retryLogin) {
      await authorize(connect,undefined,true);
      const again=page.locator('#meta-ask-connect:enabled');
      await again.waitFor();
      await page.locator('#meta-return',{hasText:'Freigabe abgebrochen'}).waitFor();
      const back=page.getByRole('link',{name:'Zurück zum Beitrag',exact:true});
      await back.waitFor();
      assert.equal(await back.getAttribute('href'),'/#queue?post=atelier');
      assert.equal(await page.locator('#meta-editor:visible,#meta-review:visible').count(),0);
      assert.deepEqual(callbacks,[prefix+'cancelled']);
      assert.equal(states.size,1);
      assert.deepEqual(writes,expected);
      await fits();
      if(cancelLogin){
        if (screenshots && direct && width===390) {
          mkdirSync(screenshots,{recursive:true});
          await page.mouse.move(0,0);
          await page.screenshot({path:join(screenshots,'takt-return-instagram-390.png'),animations:'disabled'});
        }
        await back.click();
        await connect.waitFor();
        assert.equal(page.url(),origin+'/#queue');
        assert.equal(await page.locator('#queue-status').inputValue(),'draft');
        assert.equal(await page.locator('#content [data-post-id="atelier"]:focus').count(),1);
        assert.equal(await page.locator('dialog[open]').count(),0);
        assert.equal(context.pages().length,1);
        assert.equal(states.size,1);
        assert.deepEqual(writes,[[oauth+'start',{}]]);
        assert.deepEqual(errors,[]);
        await fits();
        console.log(width,provider,'cancelled login returned to the saved draft without authorizing again or sending');
        return;
      }
      assert.equal(new URL(page.url()).hash,'');
      assert.equal(await page.locator('#meta-text').inputValue(),'');
      await checkHint();
      const label=instagramViaFacebook?'Instagram über Facebook verbinden':direct?'Mit Instagram verbinden':'Mit Facebook verbinden';
      assert.equal(await page.locator('#meta-connect-label').textContent(),label);
      // A new OAuth state may be created only on the explicit second click.
      // Waiting a minute must not extend the five-minute Queue handoff.
      await page.clock.setFixedTime(new Date(began+60000));
      await authorize(again);
      await page.locator('#meta-editor').waitFor();
      assert.deepEqual(callbacks,expectedCallbacks);
      assert.equal(states.size,2);
      assert.deepEqual(writes,expected);
      await checkHint();
      if(retryLogin==='expired'){
        assert.equal(new URL(page.url()).hash,'');
        assert.equal(await page.locator('#meta-text').inputValue(),'');
        assert.equal(await page.locator('#meta-image').inputValue(),'');
        assert.ok(await page.locator('#meta-review').isHidden());
        assert.ok(await back.isHidden());
        assert.deepEqual(errors,[]);
        await fits();
        console.log(width,provider,prefix,'retry linked the account without reviving an expired Queue handoff');
        return;
      }
    }
    if (upgrade) {
      assert.equal(metaChecks.at(-1).connection.id,prior.id);
      if (fromAccounts) {
        assert.match(await row.innerText(),/Facebook/);
        assert.ok((await row.innerText()).includes(studio.name));
        assert.equal(await row.locator('[data-meta-start],[data-meta-instagram-start]').count(),0);
        await page.locator('#connections-panel[aria-busy="false"]').waitFor();
        if (screenshots) {
          mkdirSync(screenshots,{recursive:true});
          await page.mouse.move(0,0);
          await page.screenshot({path:join(screenshots,'takt-instagram-upgrade-'+width+'.png'),animations:'disabled'});
        }
      } else {
        assert.match(await connect.innerText(),/Instagram hinzufügen/);
        assert.equal(await page.locator('[data-queue-connect="atelier"][data-queue-delivery-channel="facebook"]').count(),0);
      }
      const upgradeBody={target:'instagram',connectionId:prior.id,revision:prior.revision};
      await authorize(connect,upgradeBody,cancelUpgrade);
      if (cancelUpgrade) {
        const again=page.locator('#meta-instagram-upgrade:enabled');
        await again.waitFor();
        await page.locator('#meta-return',{hasText:'Freigabe abgebrochen'}).waitFor();
        assert.equal(new URL(page.url()).hash,'#planner=atelier&channel=instagram&revision='+revision);
        assert.deepEqual(metaChecks.at(-1).connection,prior);
        assert.deepEqual(callbacks,['meta=linked','meta=cancelled']);
        assert.deepEqual(writes,expected);
        assert.equal(await page.locator('#meta-text').inputValue(),'');
        assert.equal(await page.locator('#meta-review').isVisible(),false);
        await authorize(again,upgradeBody);
      }
      await page.locator('#meta-connection-status',{hasText:'@atelier.nord'}).waitFor();
      const upgraded=metaChecks.at(-1);
      assert.equal(upgraded.stage,'linked');
      assert.equal(upgraded.connection.pageId,prior.pageId);
      assert.equal(upgraded.connection.revision,prior.revision+1);
      assert.equal(upgraded.connection.instagramAccountId,studio.instagram_business_account.id);
      assert.equal(upgraded.instagramPublishingEnabled,true);
      assert.ok(!upgraded.instagramUpgradeEnabled);
      assert.equal(await page.locator('#meta-target-list button').count(),0);
      assert.deepEqual(callbacks,expectedCallbacks);
      assert.deepEqual(writes,expected);
    } else if(!retryLogin) await authorize(connect);
    if (retry) {
      const notice=page.locator('#meta-return',{hasText:'Kein passendes Instagram-Konto'});
      const again=page.locator('#meta-ask-connect:enabled');
      await notice.waitFor();
      await again.waitFor();
      assert.equal(await notice.isVisible(),true);
      assert.equal(await page.locator('#meta-editor').isVisible(),false);
      assert.equal(await page.locator('#meta-target-list button').count(),0);
      assert.equal(DB.sql.prepare('SELECT count(*) AS n FROM planner_meta_credentials WHERE page_id IS NOT NULL').get().n,0);
      assert.equal(DB.sql.prepare('SELECT count(*) AS n FROM planner_meta_oauth_targets').get().n,0);
      assert.deepEqual(callbacks,['meta=no_instagram']);
      assert.deepEqual(writes,expected);
      await fits();
      await authorize(again);
    }
    if (choose) {
      const choices=page.locator('#meta-target-list');
      const target=choices.getByRole('button',{name:new RegExp(selected.name)});
      await target.waitFor();
      assert.equal(await choices.locator('button').count(),2);
      if (instagramViaFacebook) {
        assert.doesNotMatch(await choices.innerText(),/Galerie Süd/);
        assert.match(await choices.innerText(),/@atelier\.west/);
        assert.match(await target.innerText(),/@atelier\.nord/);
      }
      assert.equal(await page.locator('#meta-editor').isVisible(),false);
      await fits();
      await target.click();
      expected.push([oauth+'targets',{pageId:selected.id}]);
    }
    if(fromAccounts){
      await page.locator('#meta-editor').waitFor();
      assert.equal(await page.locator('#meta-platform').inputValue(),'instagram');
      assert.equal(await page.locator('#meta-text').inputValue(),'');
      assert.equal(new URL(page.url()).hash,'');
      assert.deepEqual(writes,expected);
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.meta.login-post')),null);
      assert.deepEqual(errors,[]);
      await fits();
      if (upgrade) {
        await page.goto(origin+'/#connections');
        await row.locator('[data-account-plan="instagram"]').waitFor();
        assert.equal(await row.locator('[data-meta-instagram-upgrade]').count(),0);
        assert.ok((await row.innerText()).includes('@atelier.nord'));
        assert.deepEqual(writes,expected);
        assert.deepEqual(errors,[]);
      }
      console.log(width,upgrade?'Instagram upgrade':'Instagram via Facebook','from Connections selected a verified profile without a draft or send');
      return;
    }
    await page.locator('#meta-publish-status',{hasText:'Kanalvariante übernommen'}).waitFor();
    assert.equal(await page.locator('#meta-platform').inputValue(),provider);
    assert.equal(await page.locator('#meta-text').inputValue(),text);
    const mediaId=provider==='instagram'?'bild':null;
    assert.equal(await page.locator('#meta-image').inputValue(),mediaId??'');
    assert.equal(new URL(page.url()).hash,'#planner='+postId+'&channel='+provider+'&revision='+revision);
    assert.deepEqual(callbacks,expectedCallbacks);
    assert.equal(states.size,callbacks.length);
    assert.deepEqual(writes,expected);
    assert.ok(await page.locator('#meta-review').isHidden());
    await page.locator('#meta-prepare').click();
    await page.locator('#meta-review').waitFor();
    const target=provider==='facebook'?'Facebook · '+selected.name:direct?'Instagram · @direkt.nord':'Instagram · @atelier.nord';
    assert.equal(await page.locator('#meta-review-target').textContent(),target);
    assert.equal(await page.locator('#meta-review-text').textContent(),text);
    assert.equal(await page.locator('#meta-send').isEnabled(),true);
    assert.deepEqual(writes,[...expected,[preview,{provider,text,mediaId,source:{postId,channelId:provider,revision}}]]);
    await fits();
    assert.deepEqual(errors,[]);
    console.log(width,provider,callbacks.join(' → '),editor?'Composer':'Queue','login, saved variant and review passed without sending');
  } finally { saveGate.resolve();await context.close(); DB.sql.close(); }
}

const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  for(const direct of [true,false])await check(browser,390,'instagram',{editor:'change',direct});
  await check(browser,390,'facebook',{editor:'ordinary'});
  for (const width of [390,320,1440]) {
    await check(browser,width,'instagram',{editor:'login',direct:true});
    await check(browser,width,'instagram',{editor:'login'});
    await check(browser,width,'facebook',{editor:'login'});
  }
  await check(browser,320,'facebook',{retryLogin:true});
  await check(browser,390,'facebook',{retryLogin:'expired'});
  for(const direct of [true,false]){
    await check(browser,390,'instagram',{direct,retryLogin:true});
    await check(browser,1440,'instagram',{direct,retryLogin:'expired'});
  }
  for (const width of [390,1440]) {
    await check(browser,width,'instagram',{upgrade:true,fromAccounts:true});
    await check(browser,width,'instagram',{upgrade:true});
  }
  await check(browser,390,'instagram',{upgrade:true,cancelUpgrade:true});
  for (const width of [320,390,1440]) {
    await check(browser,width,'facebook',{cancelLogin:true});
    await check(browser,width,'instagram',{direct:true,cancelLogin:true});
    await check(browser,width,'facebook',{choose:width===390});
    await check(browser,width,'instagram',{direct:true});
    await check(browser,width,'instagram',{choose:width===1440});
  }
  await check(browser,390,'instagram',{retry:true});
  await check(browser,320,'instagram',{fromAccounts:true});
  await check(browser,1440,'instagram',{fromAccounts:true,choose:true});
} finally { globalThis.fetch=realFetch; await browser.close(); }
