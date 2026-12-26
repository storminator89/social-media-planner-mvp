// Run with Node and local Chromium/Playwright. All provider endpoints are mocked.
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';

const {chromium} = await import(process.env.META_QA_PLAYWRIGHT || '/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const publicFiles = new Map([
  ['comment-alerts.js','text/javascript'],
  ['queue-batch-return.js','text/javascript'],['account-guide-addresses.js','text/javascript'],
  ['queue-return.js','text/javascript'],['schedule-feedback.js','text/javascript'],
  ['meta.html','text/html'],['meta.js','text/javascript'],['meta.css','text/css'],['takt-controls.css','text/css'],['takt-icons.svg','image/svg+xml'],
  ['takt-scenes.css','text/css'],['art/scene-connections.webp','image/webp'],
  ['mastodon-request.js','text/javascript'],['saved-images.js','text/javascript'],['meta-handoff.js','text/javascript'],
  ['meta-auth.js','text/javascript'],['data-client/planner-targets.mjs','text/javascript'],
  ['social-accounts.js','text/javascript'],['connection-card.js','text/javascript'],['provider-setup.js','text/javascript'],['takt-icons.js','text/javascript']
]);
const base = 'https://planner.example';
const screenshots = process.env.META_QA_SCREENSHOTS;
if (screenshots) await mkdir(screenshots,{recursive:true});
const browser = await chromium.launch({headless:true,executablePath:process.env.META_QA_CHROMIUM || '/usr/bin/chromium',args:['--no-sandbox']});
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=','base64');
const results = [];
try {
  for (const width of [1440,390,320]) {
    const context = await browser.newContext({viewport:{width,height:950},locale:'de-DE'});
    const page = await context.newPage();
    const errors = [], external = [], writes = [], published = new Map(), previews = new Map();
    const connection = {id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,pageId:'202',pageName:'Studio Nord Seite',
      instagramAccountId:'303',instagramUsername:'studio.nord',expiresAtMs:Date.now()+600000};
    const accounts = [
      {pageId:'208',pageName:'Atelier West',instagramAccountId:null,instagramUsername:null},
      {pageId:'202',pageName:'Studio Nord Seite',instagramAccountId:'303',instagramUsername:'studio.nord'}
    ];
    const auth = new URL('https://www.facebook.com/v26.0/dialog/oauth');
    auth.search = new URLSearchParams({client_id:'13',config_id:'42',redirect_uri:base+'/api/providers/meta/oauth/callback',response_type:'code',state:'a'.repeat(43)});
    let liveText=null, delayed=false;
    let loginIssue = null;
    let auto = false, loginResult = null, choices = [], selectionError = null;
    let upgrade = false, upgradePending = false, upgradeError = null;
    const instagram = new URL('https://www.instagram.com/oauth/authorize');
    instagram.search = new URLSearchParams({client_id:'13',redirect_uri:base+'/api/providers/instagram/oauth/callback',
      response_type:'code',state:'i'.repeat(43),scope:'instagram_business_basic,instagram_business_content_publish',enable_fb_login:'false'});
    let direct = false, igStage = 'ready', rejectLogin = false, facebookChecks = 0;
    const igAccount = {id:'2170fa4f-9f98-4988-afc7-c9417e941826',revision:7,subject:'901',label:'@direkt',expiresAtMs:Date.now()+600000};
    const media = (id,mimeType,filename) => ({id,mimeType,filename,size:image.length,altText:'Testbild',url:'/api/planner/media/'+id});
    const mediaItems = [media('jpeg','image/jpeg','Pressefoto.jpg'),media('png','image/png','Plakat.png'),
      media('webp','image/webp','WebP.webp'),{...media('external','image/jpeg','Fremdbild.jpg'),url:'https://remote.invalid/photo.jpg'}];
    let stage = 'not_configured', wrongTarget = false, rejectPublish = false, noInstagram = false, publishingEnabled = false, instagramPublishingEnabled = false;
    const plan = {scheduledAt:new Date(Date.now()+3600000).toISOString(),timezone:'Europe/Berlin'};
    let schedulingAvailable = false, wrongSchedule = false, scheduleIssue, scheduleError;
    page.on('pageerror',error => errors.push(error.message));
    await context.route('**/*',async route => {
      const request = route.request(), url = new URL(request.url());
      // Playwright routes only the first URL in an HTTP redirect chain. Keep the
      // return navigation interceptable too, without making any network calls.
      const returnToPlanner = query => route.fulfill({contentType:'text/html',
        body:`<meta http-equiv="refresh" content="0;url=${base}/meta.html?${query}${query.startsWith('instagram=') ? '#_' : '#_=_'}">`});
      if (direct && url.href === instagram.href) {
        igStage = 'linked';
        return returnToPlanner('instagram=linked');
      }
      if (loginResult && url.href === auth.href) {
        if (upgrade) {
          if (loginResult === 'linked') noInstagram = false;
        } else stage = loginResult === 'linked' ? 'linked' : 'ready';
        choices = loginResult === 'choose' ? accounts : [];
        return returnToPlanner('meta='+loginResult);
      }
      if (url.origin !== base) { external.push(url.href); return route.abort(); }
      if (!url.pathname.startsWith('/api/')) {
        const file = url.pathname.slice(1);
        if (request.method() !== 'GET' || !publicFiles.has(file)) return route.fulfill({status:404});
        return route.fulfill({body:await readFile(new URL('../public/'+file,import.meta.url)),contentType:publicFiles.get(file)});
      }
      if (request.method() === 'POST') writes.push([url.pathname,request.postDataJSON()]);
      assert.equal(request.headers()['x-planner-request'],url.pathname.includes('/planner/media/') ? undefined : '1');
      const json = (body,status=200) => route.fulfill({json:body,status,
        headers:loginIssue && url.pathname.endsWith('/oauth/readiness') ? {'X-Takt-Login-Issue':loginIssue} : {}});
      if(url.pathname==='/api/providers/meta/comments/reply'){
        assert.deepEqual(request.postDataJSON(),{provider:'facebook',postId:'202_205',commentId:'205_123',text:'Danke!',receipt:true,after:null});
        return json({state:'published',id:'205_124'});
      }
      if(url.pathname==='/api/providers/meta/comments')return json({posts:[]});
      if (url.pathname === '/api/providers/meta/comments/post') {
        if (url.searchParams.get('provider')==='instagram') return json({error:{code:'META_COMMENTS_DISABLED'}},503);
        assert.equal(url.searchParams.get('postId'),'202_205');
        if (url.searchParams.get('after')==='page2') return json({comments:[{author:'Lina',text:'Mehr dazu'}],hasMore:false});
        return json({canPublish:true,comments:[{id:'205_123',canReply:true,author:'Alex',text:'<b>Hallo</b>',time:'2026-01-01T12:00:00Z'}],hasMore:true,after:'page2'});
      }
      if (url.pathname === '/api/planner/state') return json({media:mediaItems,revision:12,channels:[{id:'facebook',platform:'facebook'},{id:'instagram',platform:'instagram'}],
        posts:[{id:'saved-post',stage:'draft',variants:[{channelId:'facebook',body:'  Text aus dem Planer\n',format:'post',mediaIds:['png']}]},
          {id:'direct-post',stage:'draft',variants:[{channelId:'instagram',body:'Instagram aus dem Planer',format:'post',mediaIds:['jpeg']}]},
          {id:'planned-post',stage:'planned',...plan,variants:[
            {channelId:'facebook',body:'Kalenderbeitrag',format:'post',mediaIds:['png'],status:'planned',...plan},
            {channelId:'instagram',body:'Ein Blick ins Atelier',format:'post',mediaIds:['jpeg'],status:'planned',...plan}
          ]}]});
      if (url.pathname === '/api/planner/media/jpeg' || url.pathname === '/api/planner/media/png') return route.fulfill({body:image,contentType:'image/png'});
      if (url.pathname === '/api/providers/instagram/oauth/readiness') return json({provider:'instagram',stage:igStage,publishingEnabled:true,
        connection:igStage === 'ready' ? null : igAccount});
      if (url.pathname === '/api/providers/instagram/oauth/start') return json({authorizationUrl:rejectLogin ? auth.href : instagram.href,expiresAtMs:Date.now()+60000});
      if (url.pathname === '/api/providers/instagram/oauth/disconnect') {
        igStage = 'ready';
        return route.fulfill({status:204});
      }
      if (url.pathname.endsWith('/oauth/readiness')) facebookChecks++;
      if (url.pathname.endsWith('/oauth/readiness')) return json({schemaVersion:1,provider:'meta',stage,publishingEnabled,
        ...auto&&{accountSelection:true},
        ...upgrade&&noInstagram&&(upgradePending ? {instagramUpgradePending:true} : {instagramUpgradeEnabled:true}),
        ...direct&&{directInstagram:true},
        instagramPublishingEnabled:publishingEnabled&&instagramPublishingEnabled&&!noInstagram,
        canStart:stage==='ready'||stage==='expired',canDisconnect:stage==='linked'||stage==='expired',
        connection:['linked','expired'].includes(stage)?{...connection,...upgrade&&!noInstagram&&{revision:connection.revision+1},
          ...noInstagram&&{instagramAccountId:null,instagramUsername:null}}:null});
      if (url.pathname.endsWith('/oauth/start') && upgradeError) return json({error:{code:upgradeError}},409);
      if (url.pathname.endsWith('/oauth/start')) return json({authorizationUrl:loginResult ? auth.href : 'https://evil.invalid/oauth',expiresAtMs:Date.now()+60000});
      if (url.pathname.endsWith('/oauth/targets')) {
        if (request.method() === 'GET') return json({targets:choices,expiresAtMs:choices.length ? Date.now()+60000 : null});
        choices = [];
        if (selectionError) return json({error:{code:selectionError}},409);
        if (!request.postDataJSON().cancel) stage = 'linked';
        return route.fulfill({status:204});
      }
      if (url.pathname.endsWith('/oauth/disconnect')) { stage = 'ready'; return route.fulfill({status:204}); }
      if (url.pathname.endsWith('/publishing/preview')) {
        const body = request.postDataJSON();
        const id = (previews.size + 1).toString(16).padStart(64,'0');
        const item = mediaItems.find(item => item.id === body.mediaId);
        const target = body.provider === 'facebook' ? {id:connection.pageId,label:connection.pageName} : direct ?
          {id:igAccount.subject,label:igAccount.label} : {id:connection.instagramAccountId,label:'@'+connection.instagramUsername};
        if (wrongTarget) target.id = '900';
        const preview = {id,provider:body.provider,text:body.text,media:item ? {id:item.id,name:item.filename} : null,
          target,expiresAtMs:Date.now()+60000,state:'review'};
        if (body.source?.postId === 'planned-post') {
          if (schedulingAvailable) preview.schedule = wrongSchedule ? {...plan,timezone:'America/Toronto'} : plan;
          if (scheduleIssue) preview.scheduleIssue = scheduleIssue;
        }
        previews.set(id,preview);
        return json(preview);
      }
      if (url.pathname.endsWith('/publishing/schedule')) {
        const body = request.postDataJSON();
        const preview = previews.get(body.id);
        assert.equal(body.confirm,true);
        assert.deepEqual(preview.schedule,plan);
        if (scheduleError) return json({error:{code:scheduleError}},409);
        const receipt = {id:body.id,provider:preview.provider,state:'scheduled',scheduled:true,...plan};
        published.set(body.id,receipt);
        return json(receipt);
      }
      if (url.pathname.endsWith('/publishing/cancel')) {
        const body = request.postDataJSON();
        assert.equal(body.confirm,true);
        const job = published.get(body.id);
        assert.ok(job.state === 'scheduled' || (job.provider === 'instagram' && job.state === 'processing'));
        const receipt = {...published.get(body.id),state:'cancelled'};
        published.set(body.id,receipt);
        return json(receipt);
      }
      if (url.pathname.endsWith('/publishing/submit')) {
        const body = request.postDataJSON();
        assert.equal(body.confirm,true);
        const preview = previews.get(body.id);
        assert.ok(preview);
        if (rejectPublish) return route.abort();
        const receipt = preview.provider === 'instagram' ? {id:preview.id,state:'processing'} : {id:preview.id,state:'published',remoteId:'202_205'};
        published.set(preview.id,receipt);
        return json(receipt);
      }
      if (url.pathname.endsWith('/publishing/advance')) {
        const body = request.postDataJSON();
        assert.equal(body.confirm,true);
        assert.equal(published.get(body.id).state,'processing');
        const receipt = {id:body.id,state:'published',remoteId:'306',warning:'CAPTION_NOT_ATTACHED'};
        published.set(body.id,receipt);
        return json(receipt);
      }
      if(url.pathname.endsWith('/publishing/current') || url.pathname.endsWith('/publishing/update')){
        const body=request.method()==='POST'?request.postDataJSON():null;
        const id=body?.id || url.searchParams.get('id');
        if(body){
          if(body.text==='Entwurf bleibt')return json({error:{code:'FACEBOOK_EDIT_UNCONFIRMED'}},502);
          assert.deepEqual(body,{id,version:'b'.repeat(64),confirm:true,text:'Geändert 🌿'});
          liveText=body.text;
        }
        if(delayed)liveText='Entwurf bleibt';
        return json({id,remoteId:published.get(id).remoteId,text:liveText??previews.get(id).text,version:'b'.repeat(64)});
      }
      if (url.pathname.endsWith('/publishing/published')) {
        const id = url.searchParams.get('id'), post = previews.get(id);
        return json({id,provider:post.provider,target:post.target.label,text:post.text,remoteId:published.get(id).remoteId,
          recordedAt:Date.now(),media:post.media && {...post.media,type:'image/png',alt:'Foto'}});
      }
      if (url.pathname.endsWith('/publishing/status')) {
        const id = url.searchParams.get('id');
        return json(published.get(id) || previews.get(id));
      }
      return route.abort();
    });
    const at = id => page.locator('#meta-'+id);
    const text = (id,message) => page.locator('#meta-'+id).filter({hasText:message}).waitFor();
    const click = async id => {
      if (['refresh','ask-disconnect'].includes(id) && !await at('accounts').evaluate(details => details.open)) {
        await at('accounts').locator('summary').click();
      }
      await at(id).click();
    };
    const sends = () => writes.filter(([path]) => /\/(submit|advance)$/.test(path));
    await page.goto(base+'/meta.html?meta=linked');
    await text('connection-status','Meta-Einrichtung fehlt');
    const refreshControl = page.getByRole('button',{name:'Status prüfen',exact:true});
    assert.equal(await refreshControl.count(),1);
    assert.equal(await refreshControl.locator('svg').getAttribute('aria-hidden'),'true');
    await page.waitForFunction(() => document.querySelector('#meta-refresh use').getBBox().width > 0);
    assert.equal(new URL(page.url()).search,'');
    assert.equal(await at('publication').isHidden(),true);
    assert.equal(await at('editor').isHidden(),true);
    assert.equal(writes.length,0);

    stage = 'ready';
    loginIssue = 'expired';
    await page.goto(base+'/meta.html?meta=failed');
    await text('return','bereits abgelaufen');
    loginIssue = null;
    await click('refresh');
    await text('ask-connect','Mit Facebook verbinden');
    assert.equal(writes.length,0);
    await click('ask-connect');
    await text('connection-status','Weiterleitung fehlgeschlagen');
    assert.deepEqual(writes.at(-1),['/api/providers/meta/oauth/start',{}]);
    assert.equal(writes.length,1);
    assert.deepEqual(external,[]);

    auto = true;
    await page.goto(base+'/meta.html?meta=no_targets');
    await text('return','Keine passende Seite');
    await page.goto(base+'/meta.html?meta=permissions');
    await text('return','Erlaube Takt');
    await page.goto(base+'/meta.html?meta=choose');
    await text('return','Auswahl abgelaufen');
    assert.equal(writes.length,1);

    choices = [...accounts,...Array.from({length:6},(_,index) => ({
      ...accounts[0],pageId:String(310+index),pageName:index === 0 ? '<b>West</b>' : 'Stadtmitte'
    }))];
    await click('refresh');
    await at('target-search').waitFor();
    assert.equal(await at('target-list').locator('button').count(),8);
    assert.equal(await at('target-list').locator('b').count(),0);
    assert.match(await at('target-list').textContent(),/Stadtmitte · 311/);
    await at('target-search').fill('nicht-vorhanden');
    await text('no-match','Keine Treffer');
    await at('target-search').fill('@Studio');
    assert.equal(await at('target-list').locator('button:visible').count(),1);
    await click('cancel-selection');
    await at('ask-connect').waitFor();
    assert.deepEqual(writes.at(-1),['/api/providers/meta/oauth/targets',{cancel:true}]);
    assert.equal(writes.length,2);
    for (const [code,message] of [['META_TARGET_MISMATCH','Seite hat sich geändert'],['META_SELECTION_EXPIRED','Auswahl abgelaufen']]) {
      selectionError = code;
      choices = accounts;
      await click('refresh');
      await at('target-list').getByRole('button',{name:/Atelier West/}).click();
      await text('return',message);
      await at('ask-connect').waitFor();
    }
    selectionError = null;
    publishingEnabled = true;
    const handoff = '#planner=saved-post&channel=facebook&revision=12';
    await page.goto(base+'/meta.html?qa=handoff' + handoff);
    loginResult = 'choose';
    await click('ask-connect');
    await text('connection-status','Facebook-Seite wählen');
    assert.deepEqual(writes.at(-1),['/api/providers/meta/oauth/start',{}]);
    assert.equal(new URL(page.url()).hash,handoff);
    assert.equal(new URL(page.url()).search,'');
    assert.equal(await at('ask-connect').isHidden(),true);
    assert.equal(await at('target-search').isHidden(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    if (screenshots) await page.screenshot({path:join(screenshots,`meta-selection-${width}.png`)});
    const beforeChoice = writes.length;
    await page.reload();
    await at('targets').waitFor();
    assert.equal(writes.length,beforeChoice);
    await at('target-list').getByRole('button',{name:/Studio Nord Seite.*@studio.nord.*Verbinden/}).click();
    await text('connection-status','Verbunden · Studio Nord Seite · @studio.nord');
    await text('publish-status','Kanalvariante übernommen');
    assert.equal(await at('text').inputValue(),'  Text aus dem Planer\n');
    assert.deepEqual(writes.at(-1),['/api/providers/meta/oauth/targets',{pageId:'202'}]);
    assert.equal(writes.length,beforeChoice+1);
    assert.equal(sends().length,0);

    stage = 'ready';
    loginResult = 'linked';
    await page.goto(base+'/meta.html?qa=stale' + handoff.replace('12','11'));
    await click('ask-connect');
    await text('publish-error','Planerstand hat sich geändert');
    assert.equal(await at('text').inputValue(),'');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.meta.login-post')),null);
    assert.equal(sends().length,0);
    assert.equal(writes.length,beforeChoice+2);
    await page.evaluate(() => sessionStorage.setItem('takt.meta.login-post',JSON.stringify({
      id:'saved-post',channelId:'facebook',revision:12,expiresAtMs:Date.now()-1
    })));
    await page.goto(base+'/meta.html?meta=linked');
    await at('editor').waitFor();
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(await at('text').inputValue(),'');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.meta.login-post')),null);
    stage = 'ready';
    await page.goto(base+'/meta.html?qa=nostorage'+handoff);
    await page.evaluate(() => Object.defineProperty(window,'sessionStorage',{get:()=>{throw Error('disabled');}}));
    await click('ask-connect');
    await at('editor').waitFor();
    assert.equal(await at('text').inputValue(),'');
    assert.equal(sends().length,0);
    assert.equal(writes.length,beforeChoice+3);

    const instagramPost = '#planner=direct-post&channel=instagram&revision=12';
    const instagramStart = ['/api/providers/meta/oauth/start',{target:'instagram'}];
    const restoredInstagram = async () => {
      await text('publish-status','Kanalvariante übernommen');
      assert.equal(new URL(page.url()).hash,instagramPost);
      assert.equal(await at('platform').inputValue(),'instagram');
      assert.equal(await at('text').inputValue(),'Instagram aus dem Planer');
      assert.equal(await at('image').inputValue(),'jpeg');
      assert.equal(await at('publish-error').isHidden(),true);
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.meta.login-post')),null);
      assert.equal(sends().length,0);
    };
    instagramPublishingEnabled = true;
    stage = 'ready';
    // An existing generic Facebook picker can contain Pages without an Instagram profile.
    choices = accounts;
    const mixed = writes.length;
    await page.goto(base+'/meta.html?qa=mixed-choice'+instagramPost);
    await text('connection-status','Instagram-Konto wählen');
    assert.equal(await at('target-list').locator('button').count(),1);
    assert.doesNotMatch(await at('target-list').textContent(),/Atelier West/);
    assert.equal(writes.length,mixed);
    await at('target-list').getByRole('button',{name:/Studio Nord Seite.*@studio.nord/}).click();
    await restoredInstagram();
    assert.deepEqual(writes.slice(mixed),[['/api/providers/meta/oauth/targets',{pageId:'202'}]]);

    stage = 'ready';
    choices = [accounts[0],{...accounts[0],pageId:'209',pageName:'Atelier Süd'}];
    const empty = writes.length;
    await page.goto(base+'/meta.html?qa=page-only-choice'+instagramPost);
    await text('return','Kein passendes Instagram-Konto');
    assert.equal(await at('target-list').locator('button').count(),0);
    assert.equal(await at('ask-connect').isHidden(),true);
    assert.equal(writes.length,empty);
    await click('cancel-selection');
    await text('ask-connect','Instagram über Facebook verbinden');
    const cancelChoice = ['/api/providers/meta/oauth/targets',{cancel:true}];
    assert.deepEqual(writes.slice(empty),[cancelChoice]);
    await click('ask-connect');
    await restoredInstagram();
    assert.deepEqual(writes.slice(empty),[cancelChoice,instagramStart]);

    // Keep the draft and requested network when replacing a previously linked Page-only grant.
    noInstagram = true;
    const pageOnly = writes.length;
    await page.goto(base+'/meta.html?qa=page-only-grant'+instagramPost);
    await text('publish-error','Instagram-Profikonto');
    assert.equal(await at('accounts').evaluate(details=>details.open),true);
    assert.equal(await at('ask-disconnect').isVisible(),true);
    assert.equal(await at('instagram-upgrade').isHidden(),true);
    assert.equal(await at('text').inputValue(),'');
    assert.equal(writes.length,pageOnly);
    await click('ask-disconnect');
    await click('disconnect');
    await text('ask-connect','Instagram über Facebook verbinden');
    const disconnectPage = ['/api/providers/meta/oauth/disconnect',{connectionId:connection.id,revision:connection.revision}];
    assert.deepEqual(writes.slice(pageOnly),[disconnectPage]);
    noInstagram = false;
    await click('ask-connect');
    await restoredInstagram();
    assert.deepEqual(writes.slice(pageOnly),[disconnectPage,instagramStart]);

    // The existing Page grant survives conflicts, missing Instagram links and declined consent.
    upgrade = noInstagram = true;
    const upgradeStart = [instagramStart[0],{target:'instagram',connectionId:connection.id,revision:connection.revision}];
    const upgradeWrites = writes.length;
    const pendingUpgrade = async () => {
      await text('instagram-upgrade','Instagram hinzufügen');
      await text('page-name',connection.pageName);
      assert.equal(await at('ask-connect').isHidden(),true);
      assert.equal(await at('ask-disconnect').isVisible(),true);
      assert.equal(await at('editor').isHidden(),true);
      assert.equal(await at('open-facebook').isVisible(),true);
      assert.equal(new URL(page.url()).hash,instagramPost);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.meta.login-post')),null);
    };
    upgradePending = true;
    await page.goto(base+'/meta.html?qa=upgrade'+instagramPost);
    await text('return','Instagram nach dem Facebook-Versand hinzufügen');
    assert.equal(await at('editor').isHidden(),true);
    assert.equal(await at('instagram-upgrade').isHidden(),true);
    assert.equal(await at('ask-connect').isHidden(),true);
    assert.equal(await at('open-facebook').isVisible(),true);
    upgradePending = false;
    await click('refresh');
    await pendingUpgrade();
    assert.equal(await at('return').isHidden(),true);
    assert.equal(writes.length,upgradeWrites);
    if (screenshots) {
      await page.mouse.move(0,0);
      await page.screenshot({path:join(screenshots,`instagram-upgrade-${width}.png`)});
    }
    for (const [code,message] of [['META_PUBLICATION_PENDING','Versand'],['META_CONNECTION_CHANGED','Verbindung geändert']]) {
      upgradeError = code;
      await click('instagram-upgrade');
      await text('return',message);
      await pendingUpgrade();
    }
    upgradeError = null;
    for (const [result,message] of [['cancelled','abgebrochen'],['failed','nicht hinzugefügt'],['no_instagram','Kein Instagram-Profikonto']]) {
      loginResult = result;
      await click('instagram-upgrade');
      await text('return',message);
      await pendingUpgrade();
    }
    loginResult = 'linked';
    await click('instagram-upgrade');
    await restoredInstagram();
    assert.equal(await at('instagram-upgrade').isHidden(),true);
    assert.deepEqual(writes.slice(upgradeWrites),Array(6).fill(upgradeStart));
    await click('prepare');
    await text('review-target','Instagram · @studio.nord');
    assert.deepEqual(writes.at(-1),['/api/providers/meta/publishing/preview',{provider:'instagram',text:'Instagram aus dem Planer',
      mediaId:'jpeg',source:{postId:'direct-post',channelId:'instagram',revision:12}}]);
    assert.equal(sends().length,0);

    // Switching to the existing Page must not copy Instagram content or discard unsaved Page edits.
    noInstagram = true;
    const beforePage = writes.length;
    await page.goto(base+'/meta.html?qa=facebook-instead'+instagramPost);
    await pendingUpgrade();
    await click('open-facebook');
    await at('editor').waitFor();
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(await at('platform').inputValue(),'facebook');
    assert.equal(await at('text').inputValue(),'');
    assert.equal(await at('image').inputValue(),'');
    await text('sender-name','Studio Nord Seite');
    await at('text').fill('Neuer Facebook-Text');
    page.once('dialog',dialog=>dialog.dismiss());
    await click('instagram-upgrade');
    assert.equal(await at('text').inputValue(),'Neuer Facebook-Text');
    await click('ask-disconnect');
    await click('cancel-disconnect');
    assert.equal(writes.length,beforePage);
    await at('text').fill('');
    await click('instagram-upgrade');
    await text('connection-status','Verbunden · Studio Nord Seite · @studio.nord');
    assert.equal(await at('platform').inputValue(),'instagram');
    assert.equal(await at('text').inputValue(),'');
    assert.deepEqual(writes.slice(beforePage),[upgradeStart]);
    upgrade = false;

    instagramPublishingEnabled = false;
    publishingEnabled = false;
    loginResult = null;
    auto = false;
    await page.goto(base+'/meta.html?meta=linked');
    const loginWrites = writes.length;
    await text('publish-status','nicht freigeschaltet');
    assert.equal(await at('accounts').evaluate(details => details.open),false);
    assert.equal(await at('editor').isHidden(),true);
    publishingEnabled = true;
    noInstagram = true;
    await click('refresh');
    await at('editor').waitFor();
    assert.equal(await at('platform').locator('option[value="instagram"]').isDisabled(),true);
    noInstagram = false;
    await click('refresh');
    await page.locator('#meta-refresh:enabled').waitFor();
    assert.equal(await at('platform').locator('option[value="instagram"]').isDisabled(),true);
    instagramPublishingEnabled = true;
    await click('refresh');
    await page.locator('#meta-refresh:enabled').waitFor();
    assert.equal(await at('platform').locator('option[value="instagram"]').isEnabled(),true);
    assert.deepEqual(await at('image').locator('option').allTextContents(),['Kein Bild','Pressefoto.jpg','Plakat.png']);
    await page.goto(base+'/meta.html?qa=handoff#planner=saved-post&channel=facebook&revision=12');
    await text('publish-status','Kanalvariante übernommen');
    assert.equal(await at('text').inputValue(),'  Text aus dem Planer\n');
    assert.equal(await at('image').inputValue(),'png');
    assert.equal(writes.length,loginWrites);
    await page.goto(base+'/meta.html?qa=reset');
    await at('editor').waitFor();
    await click('prepare');
    await text('publish-error','Ergänze einen Text oder wähle ein Medium');
    assert.equal(writes.length,loginWrites);
    await at('image').selectOption('png');
    await at('text').fill('<strong>Ein direkter Testbeitrag</strong>');
    wrongTarget = true;
    await click('prepare');
    await text('publish-error','Vorschau konnte nicht bestätigt');
    assert.equal(await at('send').isHidden(),true);
    wrongTarget = false;
    await click('prepare');
    await text('review-target','Facebook · Studio Nord Seite');
    assert.equal(await at('review-title').evaluate(el=>el===document.activeElement),true);
    assert.equal(await at('review-text').locator('strong').count(),0);
    assert.equal(sends().length,0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    if (screenshots) await page.screenshot({path:join(screenshots,`facebook-review-${width}.png`)});
    await click('edit');
    assert.equal(await at('text').evaluate(el=>el===document.activeElement),true);
    assert.equal(sends().length,0);
    await click('prepare');
    await click('send');
    await text('receipt-detail','Veröffentlicht.');
    await text('comments-list','<b>Hallo</b>');
    assert.equal(await at('comments-list').locator('b').count(),0);
    assert.equal(await at('original').getAttribute('href'),'https://www.facebook.com/202/posts/205/');
    assert.equal(sends().length,1);
    await text('published-text','<strong>Ein direkter Testbeitrag</strong>');
    assert.equal(await at('published-text').locator('strong').count(),0);
    const discussion=at('comments-list');
    await discussion.getByRole('button',{name:'Antworten',exact:true}).click();
    await discussion.locator('textarea').fill('Danke!');
    assert.equal(writes.filter(([url])=>url.endsWith('/reply')).length,0);
    await discussion.getByRole('button',{name:'Antwort veröffentlichen'}).click();
    await text('comments-list','Veröffentlicht · Danke!');
    assert.equal(writes.filter(([url])=>url.endsWith('/reply')).length,1);
    await click('comments-next');
    await text('comments-list','Mehr dazu');
    assert.equal(await at('comments-list').locator('li').count(),2);
    await page.reload();
    await text('receipt-detail','Veröffentlicht.');
    await text('published-name','Studio Nord Seite');
    await text('published-text','Ein direkter Testbeitrag');
    await at('published-image').waitFor();
    assert.equal(await at('published-image').getAttribute('src'),'/api/planner/media/png');
    await at('published-image').evaluate(img=>img.decode());
    await click('change');
    assert.equal(await at('change-send').isDisabled(),true);
    await at('change-text').fill('Verwerfen');
    await click('change-close');
    assert.equal(writes.filter(([url])=>url.endsWith('/update')).length,0);
    await click('change');
    await at('change-text').fill('Geändert 🌿');
    await click('change-send');
    await text('published-text','Geändert 🌿');
    await click('check-status');
    await text('published-text','Geändert 🌿');
    assert.equal(writes.filter(([url])=>url.endsWith('/update')).length,1);
    await click('change');
    await at('change-text').fill('Entwurf bleibt');
    await click('change-send');
    await text('change-current','Geändert 🌿');
    assert.equal(await at('change-text').inputValue(),'Entwurf bleibt');
    assert.equal(await at('change-send').isDisabled(),true);
    delayed=true;
    await click('change-check');
    await text('live-status','Dein Text ist auf Facebook sichtbar.');
    assert.equal(writes.filter(([url])=>url.endsWith('/update')).length,2);
    delayed=false;
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    if (screenshots) await at('receipt').screenshot({path:join(screenshots,`published-${width}.png`)});
    await text('comments-list','<b>Hallo</b>');
    assert.equal(await at('comments-list').locator('b').count(),0);
    assert.equal(await at('original').getAttribute('href'),'https://www.facebook.com/202/posts/205/');
    assert.equal(sends().length,1);

    await click('new-post');
    await at('platform').selectOption('instagram');
    await text('sender-name','@studio.nord');
    assert.equal(await at('editor-title').locator('use').getAttribute('href'),'./takt-icons.svg#instagram');
    assert.deepEqual(await at('image').locator('option').allTextContents(),['Bild oder Reel auswählen','Pressefoto.jpg']);
    await click('prepare');
    await text('publish-error','JPG oder ein MP4-Reel');
    await at('image').selectOption('jpeg');
    await at('text').fill('Instagram-Bildtext');
    await click('prepare');
    await text('review-target','Instagram · @studio.nord');
    const instagramSend = page.getByRole('button',{name:'An Instagram senden',exact:true});
    assert.equal(await instagramSend.locator('svg use').getAttribute('href'),'./takt-icons.svg#send');
    await text('review-filename','Pressefoto.jpg');
    assert.equal(sends().length,1);
    if (screenshots) await page.screenshot({path:join(screenshots,`instagram-review-${width}.png`)});
    await click('send');
    await text('receipt-detail','Meta verarbeitet');
    assert.equal(sends().length,2);
    await click('check-status');
    await text('receipt-detail','Meta verarbeitet');
    assert.equal(sends().length,2);
    await page.reload();
    await text('receipt-detail','Meta verarbeitet');
    assert.equal(sends().length,2);
    await click('advance');
    await text('receipt-detail','Bildunterschrift fehlt');
    assert.equal(sends().length,3);

    const visitPlan = async (provider='facebook') => {
      await page.goto(base+'/meta.html');
      await page.goto(base+'/meta.html#planner=planned-post&channel='+provider+'&revision=12');
      await page.reload();
      await text('publish-status','Kanalvariante übernommen');
    };
    const issueShown = async message => {
      await text('schedule-issue',message);
      assert.equal(await at('review-time').getAttribute('datetime'),plan.scheduledAt);
      assert.match(await at('review-time').innerText(),/Europe\/Berlin/);
      assert.equal(await at('schedule').isHidden(),true);
      assert.equal(await at('schedule').isDisabled(),true);
      assert.equal(await at('review-schedule-note').isHidden(),true);
      assert.equal(await at('schedule-queue').getAttribute('href'),'/#queue?post=planned-post');
      assert.equal(await at('review').locator('.button.primary:visible').getAttribute('id'),'meta-schedule-queue');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    };
    scheduleIssue = 'access_expires';
    await visitPlan('instagram');
    await click('prepare');
    await issueShown('Kontofreigabe');
    await text('review-target','Instagram · @studio.nord');
    await text('send','Jetzt an Instagram senden');
    if (screenshots) await page.screenshot({path:join(screenshots,`meta-schedule-feedback-${width}.png`),fullPage:true});
    const beforeCancel = writes.length;
    let question;
    page.once('dialog',dialog=>{question=dialog.message();return dialog.dismiss();});
    await click('send');
    assert.match(question,/Jetzt an Instagram/);
    assert.equal(writes.length,beforeCancel);
    assert.equal(await at('review').isVisible(),true);

    // A server claiming both availability and a problem cannot authorize either action.
    schedulingAvailable = true;
    await click('edit');
    await click('prepare');
    await text('publish-error','Vorschau konnte nicht bestätigt werden');
    assert.equal(await at('review').isHidden(),true);
    schedulingAvailable = false;
    scheduleIssue = undefined;
    await visitPlan();
    await click('prepare');
    await issueShown('Termin kann gerade nicht freigegeben werden');
    await click('edit');
    schedulingAvailable = true;
    wrongSchedule = true;
    await click('prepare');
    await issueShown('Termin kann gerade nicht freigegeben werden');
    await click('edit');
    wrongSchedule = false;
    await at('text').fill('Geänderte Fassung');
    await click('prepare');
    await at('review').waitFor();
    assert.equal(await at('schedule').isHidden(),true);
    assert.equal(await at('review-time').isHidden(),true);
    assert.equal(await at('schedule-issue').isHidden(),true);
    assert.equal(await at('schedule-queue').isHidden(),true);
    assert.equal(await at('schedule-queue').getAttribute('href'),null);
    await click('edit');

    // Advance the clock during review, without using a real timeout or issuing a write.
    await page.clock.install();
    const later = plan.scheduledAt;
    plan.scheduledAt = new Date(Date.now()+90000).toISOString();
    await visitPlan();
    await click('prepare');
    await at('schedule').waitFor();
    await at('schedule').focus();
    await page.clock.fastForward(31000);
    await issueShown('mindestens einer Minute');
    assert.equal(await at('schedule-queue').evaluate(node=>node===document.activeElement),true);
    await page.clock.setSystemTime(new Date());
    // A wall-clock jump can precede the timer. Recheck the deadline at the point of consent.
    await click('edit');
    await click('prepare');
    await at('schedule').waitFor();
    await page.clock.setSystemTime(new Date(Date.parse(plan.scheduledAt)-59000));
    await click('schedule');
    await issueShown('mindestens einer Minute');
    await page.clock.setSystemTime(new Date());
    plan.scheduledAt = later;
    await visitPlan();
    await click('prepare');
    await at('schedule').waitFor();
    assert.equal(await at('review-time').getAttribute('datetime'),plan.scheduledAt);
    assert.match(await at('review-time').textContent(),/Europe\/Berlin/);
    assert.equal(writes.filter(([path])=>path.endsWith('/schedule')).length,0);
    assert.equal(sends().length,3);
    if (screenshots) await at('review').screenshot({path:join(screenshots,`schedule-review-${width}.png`)});
    scheduleError = 'META_SCHEDULE_ACCESS_EXPIRES';
    await click('schedule');
    await text('publish-error','Kontofreigabe');
    assert.equal(await at('receipt').isHidden(),true);
    assert.equal(await at('publish-error').locator('time').getAttribute('datetime'),plan.scheduledAt);
    assert.equal(await at('publish-error').locator('a:focus').getAttribute('href'),'/#queue?post=planned-post');
    scheduleError = 'META_SCHEDULE_SOURCE_CHANGED';
    await visitPlan();
    await click('prepare');
    await click('schedule');
    await text('publish-error','Beitrag oder Termin geändert');
    assert.equal(await at('receipt').isHidden(),true);
    scheduleError = undefined;
    await visitPlan();
    await click('prepare');
    await click('schedule');
    await text('receipt-detail','Versand freigegeben');
    const scheduledId = new URL(page.url()).hash.slice('#receipt='.length);
    assert.equal(await at('receipt-time').getAttribute('datetime'),plan.scheduledAt);
    await page.reload();
    await text('receipt-detail','Versand freigegeben');
    await click('ask-cancel-schedule');
    assert.equal(await at('keep-schedule').evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('Escape');
    assert.equal(await at('ask-cancel-schedule').evaluate(el=>el===document.activeElement),true);
    assert.equal(writes.filter(([path])=>path.endsWith('/cancel')).length,0);
    const pendingSchedule = published.get(scheduledId);
    assert.equal(pendingSchedule.provider,'facebook');
    published.set(scheduledId,{...pendingSchedule,state:'processing'});
    await click('check-status');
    await text('receipt-detail','Automatischer Versand läuft');
    assert.equal(await at('advance').isHidden(),true);
    assert.equal(await at('ask-cancel-schedule').isHidden(),true);
    assert.equal(writes.filter(([path])=>path.endsWith('/cancel')).length,0);

    // Restore the pending fixture to test cancellation before Facebook starts processing.
    published.set(scheduledId,pendingSchedule);
    await page.reload();
    await text('receipt-detail','Versand freigegeben');
    await click('ask-cancel-schedule');
    await click('cancel-schedule');
    await text('receipt-detail','Versand abgebrochen');
    assert.equal(await at('ask-cancel-schedule').isHidden(),true);
    assert.equal(sends().length,3);
    assert.equal(writes.filter(([path])=>path.endsWith('/schedule')).length,3);
    assert.equal(writes.filter(([path])=>path.endsWith('/cancel')).length,1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);

    await click('new-post');
    await at('platform').selectOption('facebook');
    await at('text').fill('Unbestätigter Versuch');
    await click('prepare');
    const lastId = [...previews.keys()].at(-1);
    rejectPublish = true;
    await click('send');
    await text('publish-error','Versandstatus unklar');
    assert.equal(sends().length,4);
    assert.equal(new URL(page.url()).hash,'#receipt='+lastId);
    await page.reload();
    await text('receipt-detail','Versand noch offen');
    assert.equal(await at('send').isHidden(),true);
    assert.equal(await at('advance').isHidden(),true);
    assert.equal(sends().length,4);
    await click('ask-disconnect');
    await click('disconnect');
    await text('connection-status','Bereit zum Verbinden');
    assert.deepEqual(writes.at(-1),['/api/providers/meta/oauth/disconnect',{connectionId:connection.id,revision:4}]);

    direct = true;
    rejectPublish = false;
    stage = 'linked';
    await page.goto(base+'/meta.html?qa=split');
    await text('connection-status','Verbunden · Studio Nord Seite');
    assert.equal(await at('heading').textContent(),'Facebook');
    assert.equal(await at('platform').inputValue(),'facebook');
    assert.equal(await at('platform').isDisabled(),true);
    assert.doesNotMatch(await at('connection-status').textContent(),/@studio.nord/);
    const beforeDirect = facebookChecks;
    for (const [result,message] of [['failed','Melde dich erneut bei Instagram an'],['cancelled','Freigabe abgebrochen']]) {
      await page.goto(base+'/meta.html?instagram='+result);
      await text('return',message);
      await text('ask-connect','Mit Instagram verbinden');
      assert.equal(new URL(page.url()).search,'?channel=instagram');
    }
    rejectLogin = true;
    await click('ask-connect');
    await text('connection-status','Weiterleitung fehlgeschlagen');
    assert.equal(facebookChecks,beforeDirect);
    rejectLogin = false;
    await page.goto(base+'/meta.html'+instagramPost);
    await text('ask-connect','Mit Instagram verbinden');
    assert.equal(facebookChecks,beforeDirect+1);
    assert.equal(new URL(page.url()).search,'?channel=instagram');
    await click('ask-connect');
    await text('publish-status','Kanalvariante übernommen');
    assert.equal(new URL(page.url()).hash,instagramPost);
    assert.equal(new URL(page.url()).search,'?channel=instagram');
    assert.deepEqual(writes.at(-1),['/api/providers/instagram/oauth/start',{}]);
    assert.equal(await at('heading').textContent(),'Instagram');
    await text('connection-status','Verbunden · @direkt');
    assert.equal(await at('platform').inputValue(),'instagram');
    assert.equal(await at('platform').isDisabled(),true);
    assert.equal(await at('platform').isHidden(),true);
    assert.equal(await at('text').inputValue(),'Instagram aus dem Planer');
    assert.doesNotMatch(await page.locator('body').innerText(),/Facebook|undefined/);
    assert.equal(sends().length,4);
    if (screenshots) await page.screenshot({path:join(screenshots,`direct-instagram-${width}.png`)});
    await click('prepare');
    await text('review-target','Instagram · @direkt');
    assert.deepEqual(writes.at(-1),['/api/providers/meta/publishing/preview',{provider:'instagram',text:'Instagram aus dem Planer',mediaId:'jpeg',
      source:{postId:'direct-post',channelId:'instagram',revision:12}}]);
    await click('send');
    await text('receipt-detail','Meta verarbeitet');
    await page.reload();
    await text('receipt-detail','Meta verarbeitet');
    assert.equal(new URL(page.url()).search,'?channel=instagram');
    await click('advance');
    await text('receipt-detail','Veröffentlicht');
    await click('new-post');
    assert.equal(new URL(page.url()).search,'?channel=instagram');
    await click('ask-disconnect');
    await text('disconnect-confirm','bei Instagram');
    assert.equal(await at('page-name').isHidden(),true);
    assert.equal(await at('page-label').isHidden(),true);
    await click('disconnect');
    await text('ask-connect','Mit Instagram verbinden');
    assert.deepEqual(writes.at(-1),['/api/providers/instagram/oauth/disconnect',{connectionId:igAccount.id,revision:igAccount.revision}]);
    assert.equal(facebookChecks,beforeDirect+1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    results.push({width,mockedActions:writes.length,sends:sends().length,external:external.length,overflow:false});
    await context.close();
  }
  console.log(results);
} finally {
  await browser.close();
}
