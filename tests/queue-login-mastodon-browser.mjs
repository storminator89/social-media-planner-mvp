// Run after npm run build. In-memory planner and simulated kanoa.de, including both
// app registrations and PKCE exchanges. Neither Chromium nor the Worker uses the network.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',owner='alice',instance='https://kanoa.de',realFetch=globalThis.fetch;
const base='/api/providers/mastodon/',publisher='/mastodon-publish.html';
const caption='Heute im Atelier 🌈\n#Farbe';
const grants=[
  {name:'profile',appName:'Takt – Profil',scope:'profile',oauth:base+'oauth/',landing:'/mastodon.html'},
  {name:'publishing',appName:'Takt – Beiträge',scope:'profile write:statuses',oauth:base+'publishing/oauth/',landing:publisher}
];

function provider(mismatch) {
  const calls=[],challenges=new Map(),states=new Set();
  let verified=0;
  async function send(request) {
    assert.equal(request.headers.get('Cookie'),null);
    assert.equal(request.headers.get('oai-authenticated-user-id'),null);
    const url=new URL(request.url);
    assert.equal(url.origin,instance);
    const grant=grants[verified];
    assert.ok(grant,'Unexpected request after authorisation');
    const {name,scope,oauth}=grant,callback=origin+oauth+'callback';
    const reply=payload=>fixtureResponse(request.url,payload);
    const path=request.method+' '+url.pathname;
    calls.push(path);
    switch (path) {
      case 'GET /.well-known/oauth-authorization-server':
        return reply({issuer:instance,authorization_endpoint:instance+'/oauth/authorize',token_endpoint:instance+'/oauth/token',
          app_registration_endpoint:instance+'/api/v1/apps',scopes_supported:['profile','write:statuses'],code_challenge_methods_supported:['S256']});
      case 'POST /api/v1/apps': {
        const form=await request.formData();
        assert.deepEqual(form.getAll('client_name'),[grant.appName]);
        assert.equal(form.get('scopes'),scope);
        assert.equal(form.get('redirect_uris'),callback);
        assert.equal(form.get('website'),origin);
        return reply({client_id:'client-'+name,client_secret:'private-'+name,client_secret_expires_at:0,
          scopes:scope.split(' '),redirect_uris:[callback]});
      }
      case 'POST /oauth/token': {
        const form=await request.formData();
        assert.equal(form.get('code'),'code-'+name);
        assert.equal(form.get('grant_type'),'authorization_code');
        assert.equal(form.get('client_id'),'client-'+name);
        assert.equal(form.get('client_secret'),'private-'+name);
        assert.equal(form.get('redirect_uri'),callback);
        assert.equal(createHash('sha256').update(form.get('code_verifier')).digest('base64url'),challenges.get(name));
        return reply({token_type:'bearer',access_token:'token-'+name,scope});
      }
      case 'GET /api/v1/accounts/verify_credentials':
        assert.equal(request.headers.get('authorization'),'Bearer token-'+name);
        verified++;
        return reply(mismatch && name==='publishing'?{id:'99874',acct:'atelier_sued'}:{id:'47890123456789012',acct:'atelier_nord'});
      default:assert.fail('Unexpected Mastodon request '+path);
    }
  }
  async function authorize(route,url) {
    const {name,scope,oauth}=grants[verified];
    const params=url.searchParams,state=params.get('state'),challenge=params.get('code_challenge');
    assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
    assert.match(challenge,/^[a-zA-Z0-9_-]{43}$/);
    assert.ok(!states.has(state),'Each attempt needs fresh OAuth state');
    assert.notEqual(challenges.get(name),challenge,'A retry needs a new PKCE verifier');
    states.add(state);
    const expected={response_type:'code',client_id:'client-'+name,
      redirect_uri:origin+oauth+'callback',scope,state,code_challenge:challenge,code_challenge_method:'S256'};
    // Publishing may reuse the Mastodon session, but still requires the separate approval below.
    if (name==='profile') expected.force_login='true';
    assert.equal(params.size,Object.keys(expected).length);
    assert.deepEqual(Object.fromEntries(params),expected);
    challenges.set(name,challenge);
    const callback=origin+oauth+'callback?';
    const target=callback+new URLSearchParams({state,code:'code-'+name});
    const denied=callback+new URLSearchParams({state,error:'access_denied'});
    return route.fulfill({contentType:'text/html',body:'<a href="'+target+'" id="allow-'+name+'">Zulassen</a>'+
      '<a href="'+denied+'" id="decline-'+name+'">Ablehnen</a>'});
  }
  return {calls,send,authorize};
}

async function check(browser,width,{editor,mismatch=false,connections=false,profilePage=false,disableBeforeClick=false,changed=false,edit,decline,retry=[],expired=false}={}) {
  const DB=new D1TestAdapter(),context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],writes=[],remote=provider(mismatch);
  const publishingReadiness=base+'publishing/readiness',checks=[],documents=[],deadlines=[];
  const plannerPath='/api/planner/state',plannerWrites=[];
  let holdCheck=null,holdPlanner=null,plannerReads=0,profilePublishingReads=0;
  context.setDefaultTimeout(9000);
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin,
    TAKT_MASTODON_ENABLED:'true',TAKT_MASTODON_PUBLISHING_ENABLED:'true',TAKT_MASTODON_OWNER_ID:owner,
    TAKT_MASTODON_CONFIGURATION:JSON.stringify({siteId:'test-site',siteOrigin:origin,instance}),
    TAKT_MASTODON_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}})};
  try {
    for (const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const repo=new PlannerRepository(DB);
    const saved=await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},
      channels:[{id:'mastodon',name:'Mastodon',platform:'mastodon',postingSchedule:null}],
      posts:profilePage?[]:[{id:'atelier',title:'Atelier',body:'Gemeinsamer Text',stage:'draft',scheduleBinding:null,variants:[
        {id:'atelier-mastodon',channelId:'mastodon',body:editor?'Vorheriger Beitrag':caption,inheritsBody:false,format:'post',mediaIds:[]}]}]});
    let href=publisher+'#planner=atelier&revision='+saved.revision;
    const saveNewVersion=async()=>{
      const newer=structuredClone(saved);
      newer.posts[0].variants[0].body='Neue Fassung';
      await repo.save(owner,newer);
    };
    globalThis.fetch=async request=>{
      try { return await remote.send(request); }
      catch (error) { errors.push(error.message); throw error; }
    };
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if (request.resourceType()==='document') documents.push(url.origin+url.pathname);
      if (url.pathname===publishingReadiness&&new URL(page.url()).pathname==='/mastodon.html') profilePublishingReads++;
      if (url.origin+url.pathname===instance+'/oauth/authorize') return remote.authorize(route,url);
      if (url.origin!==origin) { errors.push(url.origin); return route.abort(); }
      if (request.method()!=='GET'){
        if(editor && url.pathname===plannerPath) plannerWrites.push(request.method());
        else if(!editor || !url.pathname.startsWith('/api/planner/workspaces/')) writes.push([url.pathname,request.postDataJSON()]);
      }
      const transferRead=url.pathname===plannerPath&&new URL(page.url()).pathname===publisher;
      if (transferRead) {
        assert.equal(request.method(),'GET');
        plannerReads++;
      }
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if (response.status===303) {
        const grant=grants.find(item=>url.pathname===item.oauth+'callback');
        assert.ok(grant);
        const location=response.headers.get('Location');
        const outcome=url.searchParams.get('error')==='access_denied'?'cancelled':'linked';
        assert.equal(location,origin+grant.landing+'?outcome='+outcome,errors.join('\n')||'Unexpected callback result');
        // Keep the landing navigation interceptable by Playwright.
        return route.fulfill({status:200,contentType:'text/html',headers:{'set-cookie':response.headers.get('set-cookie')},
          body:'<script>location.replace("'+location+'")</script>'});
      }
      const body=Buffer.from(await response.arrayBuffer());
      if (url.pathname.startsWith(base)) assert.doesNotMatch(body.toString(),/(?:token|private)-(?:profile|publishing)/);
      if (grants.some(grant=>url.pathname===grant.oauth+'start')) {
        assert.equal(response.status,200,errors.join('\n')||'Unexpected Mastodon registration result');
        const {expiresAtMs}=JSON.parse(body);
        assert.ok(Number.isSafeInteger(expiresAtMs));
        deadlines.push(expiresAtMs);
      }
      if (transferRead&&holdPlanner)await holdPlanner.promise;
      if ((connections||profilePage) && url.pathname===publishingReadiness) {
        assert.equal(request.method(),'GET');
        assert.equal(response.status,200);
        const {account,canStart,canPublish}=JSON.parse(body);
        checks.push({account,canStart,canPublish});
        if (holdCheck) await holdCheck.promise;
      }
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
    const transfer=page.locator('#planner-transfer-load'),text=page.locator('#text');
    const expected=grants.flatMap(({oauth,name})=>{
      const start=[oauth+'start',{consent:'kanoa-'+name+'-v1'}];
      return retry.includes(name)?[start,start]:[start];
    });
    if (connections||profilePage) {
      const accounts=origin+'/#connections';
      const location=profilePage?origin+'/mastodon.html':accounts;
      const profile=page.locator('[data-mastodon-start]');
      const publishing=page.locator('[data-mastodon-publishing-start]');
      const disclosure=page.locator('#mastodon-publishing-consent');
      const manage=page.locator('#publishing-manage[href="/mastodon-publish.html"]');
      const row=page.locator('[data-account-row="mastodon"]');
      const loginFilter=page.locator('button[data-connection-filter="login"]');
      const available={account:'atelier_nord',canStart:true,canPublish:false};
      await page.goto(accounts);
      await profile.waitFor();
      assert.equal(await publishing.isVisible(),false);
      assert.deepEqual(writes,[]);
      assert.deepEqual(remote.calls,[]);
      await profile.click();
      await page.locator('#allow-profile').click();
      await page.locator('#status',{hasText:'Profil verbunden'}).waitFor();
      if(!profilePage) await page.goto(accounts);
      await publishing.waitFor();
      assert.equal(page.url(),location);
      if(!profilePage&&width===390){
        assert.match(await loginFilter.innerText(),/Anmelden/);
        await loginFilter.click();
        assert.equal(await loginFilter.getAttribute('aria-pressed'),'true');
        assert.equal(await row.locator('[data-mastodon-publishing-start]').isEnabled(),true);
      }
      assert.equal(await profile.isVisible(),false);
      assert.equal(await publishing.getAttribute('aria-describedby'),'mastodon-publishing-consent');
      assert.equal(await disclosure.isVisible(),true);
      assert.match(await disclosure.innerText(),/profile write:statuses/);
      if(profilePage) {
        assert.match(await publishing.innerText(),/Schreibzugriff einrichten/);
        assert.match(await disclosure.innerText(),/@atelier_nord/);
        assert.ok(!documents.includes(origin+publisher));
        assert.equal(profilePublishingReads,1);
        if(width===390&&!disableBeforeClick&&process.env.SOCIAL_QA_SCREENSHOTS) await page.screenshot({
          path:join(process.env.SOCIAL_QA_SCREENSHOTS,'takt-return-mastodon-390.png'),animations:'disabled'});
      } else assert.match(await row.innerText(),/Profil verbunden · @atelier_nord/);
      assert.deepEqual(checks.at(-1),available);
      assert.deepEqual(writes,expected.slice(0,1));
      assert.equal(remote.calls.length,4);
      await fits();

      // Keep the new readiness response pending. Neither rendering nor the click alone may register the writing app.
      const before=checks.length,documentCount=documents.length;
      if (disableBeforeClick) env.TAKT_MASTODON_PUBLISHING_ENABLED='false';
      holdCheck=Promise.withResolvers();
      try {
        await Promise.all([page.waitForRequest(origin+publishingReadiness),publishing.click()]);
        assert.equal(await publishing.isEnabled(),false);
        assert.equal(await disclosure.isVisible(),true);
        assert.equal(page.url(),location);
        assert.deepEqual(writes,expected.slice(0,1));
        assert.equal(remote.calls.length,4);
      } finally {
        holdCheck.resolve();
        holdCheck=null;
      }
      if (disableBeforeClick) {
        if(profilePage) {
          await page.locator('#publishing-status',{hasText:'Schreibzugriff unklar'}).waitFor();
          assert.match(await manage.innerText(),/Versand prüfen/);
          assert.ok(await manage.isVisible());
          assert.equal(documents.length,documentCount);
        } else await page.locator('.connection-card:has([data-account-row="mastodon"]) [role="alert"]').waitFor();
        assert.equal(page.url(),location);
        assert.deepEqual(checks.slice(before),[{...available,canStart:false}]);
        assert.equal(await publishing.isVisible(),false);
        assert.deepEqual(writes,expected.slice(0,1));
        assert.equal(remote.calls.length,4);
        assert.deepEqual(errors,[]);
        console.log(width,'Mastodon',profilePage?'profile':'connections','changed readiness blocks writing app registration');
        return;
      }
      await page.locator('#allow-publishing').waitFor();
      assert.deepEqual(documents.slice(documentCount),[instance+'/oauth/authorize']);
      assert.deepEqual(checks.slice(before),[available]);
      assert.deepEqual(writes,expected);
      assert.equal(remote.calls.length,6);
      await page.locator('#allow-publishing').click();
      await page.locator('#status',{hasText:'Schreibzugriff · @atelier_nord'}).waitFor();
      assert.equal(page.url(),origin+publisher);
      assert.equal(await text.inputValue(),'');
      assert.equal(plannerReads,0);
      assert.ok(await page.locator('#publish').isDisabled());
      assert.ok(await page.locator('#review').isHidden());
      const confirmed=checks.length;
      await page.goto(location);
      if(profilePage) {
        await page.locator('#publishing-status',{hasText:'Freigegeben für @atelier_nord'}).waitFor();
        await manage.waitFor();
        assert.match(await manage.innerText(),/Versand öffnen/);
      } else await row.locator('.connection-status',{hasText:'Schreibzugriff · @atelier_nord'}).waitFor();
      assert.ok(checks.length>confirmed);
      assert.deepEqual(checks.at(-1),{account:'atelier_nord',canStart:false,canPublish:true});
      assert.equal(await publishing.isVisible(),false);
      assert.equal(await disclosure.isVisible(),false);
      if(!profilePage) assert.equal(await row.locator('a[href="/mastodon-publish.html"]').isVisible(),true);
      if(!profilePage&&width===390){
        assert.equal(await loginFilter.locator('span').innerText(),'0');
        assert.ok(await loginFilter.isHidden());
        const linkedFilter=page.locator('button[data-connection-filter="linked"]');
        await linkedFilter.click();
        assert.equal(await linkedFilter.getAttribute('aria-pressed'),'true');
        assert.ok(await row.locator('a[href="/mastodon-publish.html"]').isVisible());
        await page.locator('button[data-connection-filter="setup"]').click();
        assert.equal(await row.count(),0);
      }
      assert.equal(context.pages().length,1);
      await fits();
      assert.deepEqual(writes,expected);
      assert.equal(remote.calls.length,8);
      assert.deepEqual(errors,[]);
      console.log(width,'Mastodon',profilePage?'profile':'connections','separate write consent, fresh readiness and existing access passed');
      return;
    }
    const delivery=page.locator('a[data-queue-delivery-channel="mastodon"]');
    const profileAttempts=retry.includes('profile')?2:1;
    // One discovery per attempt, a single app registration, exchange and verification.
    const profileCalls=profileAttempts+3;
    const began=Date.now()-60000;
    async function declineGrant(name) {
      const profile=name==='profile';
      const landing=origin+grants.find(grant=>grant.name===name).landing;
      const attempts=profile?1:profileAttempts+1;
      const before=(profile?0:profileCalls)+2;
      const back=page.getByRole('link',{name:'Zurück zum Beitrag',exact:true});
      await page.locator('#decline-'+name).click();
      await back.waitFor();
      assert.equal(page.url(),landing);
      assert.equal(await back.getAttribute('href'),'/#queue?post=atelier');
      assert.equal(plannerReads,0);
      assert.deepEqual(writes,expected.slice(0,attempts));
      assert.equal(remote.calls.length,before,'Denied grant must not exchange a token');
      await fits();
      if(retry.includes(name)) {
        await page.locator('#status',{hasText:profile?'Profilzugriff abgelehnt':'Schreibzugriff abgelehnt'}).waitFor();
        if(expired&&profile)await page.clock.setFixedTime(new Date(began+60000));
        await page.locator('#start').click();
        const confirm=page.locator(profile?'#confirm':'#confirm-connect');
        await confirm.waitFor();
        assert.deepEqual(writes,expected.slice(0,attempts));
        assert.equal(remote.calls.length,before);
        await fits();
        await confirm.click();
        await page.locator('#allow-'+name).waitFor();
        assert.equal(context.pages().length,1);
        assert.deepEqual(writes,expected.slice(0,attempts+1));
        assert.equal(deadlines[attempts],deadlines[attempts-1],'Retry must not renew the original authorization deadline');
        assert.deepEqual(remote.calls.slice(before),['GET /.well-known/oauth-authorization-server']);
        assert.equal(plannerReads,0);
        return;
      }
      await back.click();
      await page.locator('#content [data-post-id="atelier"]:focus').waitFor();
      await delivery.waitFor();
      assert.equal(page.url(),origin+'/#queue');
      assert.equal(await page.locator('#queue-status').inputValue(),'draft');
      assert.equal(await delivery.getAttribute('href'),href);
      assert.equal(await page.locator('dialog[open]').count(),0);
      assert.equal(context.pages().length,1);
      await fits();
      // Replaying the public outcome without the one-time tab hint cannot reveal a post.
      await page.goto(landing+'?outcome=cancelled');
      await page.waitForURL(landing);
      assert.equal(await back.count(),0);
      assert.equal(plannerReads,0);
      assert.deepEqual(writes,expected.slice(0,attempts));
      assert.equal(remote.calls.length,before);
      assert.deepEqual(errors,[]);
      console.log(width,'Mastodon',decline,'denial returns to the focused draft once without a new login or post');
    }
    if(editor){
      const linked=editor==='profile';
      if(linked){
        // Establish profile access only. The writing application has not been registered.
        await page.goto(origin+'/#connections');
        await page.locator('[data-mastodon-start]').click();
        await page.locator('#allow-profile').click();
        await page.locator('[data-mastodon-publishing-start]:enabled').waitFor();
        assert.deepEqual(writes,expected.slice(0,1));
        assert.equal(remote.calls.length,profileCalls);
      }
      await page.goto(origin+'/#drafts');
      await page.locator('.create-post[data-action=new-draft]').click();
      const composer=page.locator('#composer[open]');
      const hint='[data-composer-account=mastodon][data-account-state='+(linked?'profile':'login')+']';
      await composer.locator(hint).waitFor({state:'attached'});
      await composer.locator('#composer-channels input[value=mastodon]').check();
      await composer.locator('#post-text').fill(caption);
      assert.equal(await composer.locator('#composer-channels input:checked').count(),1);
      const login=composer.locator('#composer-login');
      await login.waitFor();
      assert.equal(await composer.locator('#composer-login-label').textContent(),linked?'Speichern & Mastodon-Schreibzugriff prüfen':'Speichern & Mastodon einrichten');
      assert.ok(await login.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await fits();
      const before=documents.length;
      const [response]=await Promise.all([page.waitForResponse(r=>r.url()===origin+plannerPath && r.request().method()==='PUT'),login.click()]);
      assert.equal(response.status(),200);
      const current=await repo.load(owner);
      const post=current.posts.find(post=>post.id!=='atelier');
      assert.equal(current.posts.length,2);
      assert.equal(current.revision,saved.revision+1);
      assert.equal(post.stage,'draft');
      assert.deepEqual(post.variants.map(v=>[v.channelId,v.body]),[['mastodon',caption]]);
      href=publisher+'#planner='+post.id+'&revision='+current.revision;
      await page.waitForURL(origin+href);
      await page.locator(linked?'#start:enabled':'#connect-profile:enabled').waitFor();
      assert.deepEqual(documents.slice(before),[origin+publisher]);
      assert.deepEqual(plannerWrites,['PUT']);
      assert.deepEqual(writes,expected.slice(0,linked?1:0));
      assert.equal(remote.calls.length,linked?profileCalls:0);
      assert.equal(plannerReads,0);
      assert.equal(await text.inputValue(),'');
      if(linked) assert.ok(await page.locator('#connect-profile').isHidden());
    }else{
      await page.goto(origin+'/#queue');
      await page.locator('#queue-status').selectOption('draft');
      await delivery.waitFor();
      assert.equal(await delivery.getAttribute('href'),href);
      await delivery.click();
    }
    if(editor!=='profile'){
      await page.locator('#connect-profile:enabled').waitFor();
      assert.equal(page.url(),origin+href);
      assert.deepEqual(writes,[]);
      assert.deepEqual(remote.calls,[]);
      await fits();
      if(expired)await page.clock.setFixedTime(new Date(began));
      await page.locator('#connect-profile').click();
      if(decline==='profile') return await declineGrant('profile');
      if(retry.includes('profile')) await declineGrant('profile');
      await page.locator('#allow-profile').click();
      await page.waitForURL(origin+href);
      assert.equal(profilePublishingReads,0,'A pending draft must return directly to the composer');
    }
    await page.locator('#start:enabled').waitFor();
    assert.equal(page.url(),origin+href);
    await page.locator('#status',{hasText:'@atelier_nord'}).waitFor();
    assert.equal(await transfer.isEnabled(),false);
    await page.locator('#start').click();
    await page.locator('#confirm-connect').waitFor();
    await fits();
    await page.locator('#cancel-connect').click();
    assert.deepEqual(writes,expected.slice(0,profileAttempts));
    assert.equal(remote.calls.length,profileCalls);
    await page.locator('#start').click();
    await page.locator('#confirm-connect').click();
    if(decline==='publishing') return await declineGrant('publishing');
    if(retry.includes('publishing')) await declineGrant('publishing');
    const allow=page.locator('#allow-publishing');
    await allow.waitFor();
    assert.equal(plannerReads,0);
    if(expired) {
      // The Worker still approves this second grant. Only the original tab hint
      // for transferring the planner text has reached its five-minute limit.
      await page.clock.setFixedTime(new Date(began+5*60000));
      await allow.click();
      await page.locator('#status',{hasText:'Schreibzugriff · @atelier_nord'}).waitFor();
      assert.equal(page.url(),origin+publisher);
      assert.equal(context.pages().length,1);
      assert.equal(await text.inputValue(),'');
      assert.ok(await transfer.isHidden());
      assert.ok(await page.locator('#publish').isDisabled());
      assert.ok(await page.locator('#review').isHidden());
      assert.equal(plannerReads,0);
      assert.deepEqual(writes,expected);
      assert.equal(remote.calls.length,8+retry.length);
      assert.deepEqual(errors,[]);
      console.log(width,'Mastodon retries across both grants do not extend the planner deadline');
      return;
    }
    if(changed)await saveNewVersion();
    const localInput='Meine aktuelle Eingabe';
    if(edit){
      // Hold the real Worker response while the user changes the editor. Even
      // typing and deleting the input is a decision to leave the editor empty.
      holdPlanner=Promise.withResolvers();
      try{
        await Promise.all([page.waitForRequest(origin+plannerPath),allow.click()]);
        assert.equal(await text.isEditable(),true);
        assert.equal(await page.locator('#preview').isDisabled(),true);
        assert.equal(await transfer.isDisabled(),true);
        if(edit==='visibility')await page.locator('#visibility').selectOption('unlisted');
        else {
          await text.fill(localInput);
          if(edit==='erase')await text.fill('');
        }
      }finally{
        holdPlanner.resolve();
        holdPlanner=null;
      }
    }else await allow.click();
    if (mismatch) {
      // Both callbacks succeeded, but these grants belong to different people.
      await page.locator('#status',{hasText:/ander.*Konto/}).waitFor();
      assert.equal(await page.locator('#composer').isVisible(),false);
      assert.equal(await page.locator('#planner-transfer-load:enabled').isVisible(),false);
      assert.equal(await text.inputValue(),'');
      assert.equal(plannerReads,0);
      assert.deepEqual(writes,expected);
      assert.equal(remote.calls.length,8);
      assert.deepEqual(errors,[]);
      console.log(width,'Mastodon refuses transfer when the second grant belongs to another account');
      return;
    }
    const message=changed?'Planerstand hat sich geändert':edit?'Eigene Eingaben bleiben erhalten':'Kanaltext übernommen';
    await page.locator('#planner-transfer-status',{hasText:message}).waitFor();
    assert.equal(page.url(),origin+href);
    assert.equal(context.pages().length,1);
    assert.equal(plannerReads,1);
    assert.equal(await text.inputValue(),edit==='text'?localInput:edit||changed?'':caption);
    assert.equal(await page.locator('#visibility').inputValue(),edit==='visibility'?'unlisted':'private');
    assert.equal(await page.locator('#sensitive').isChecked(),false);
    assert.equal(await page.locator('#spoiler').inputValue(),'');
    assert.equal(await page.locator('#publish').isEnabled(),false);
    assert.equal(await page.locator('#review').isVisible(),false);
    assert.deepEqual(writes,expected);
    assert.equal(remote.calls.length,8+retry.length);
    await fits();
    if(editor){
      assert.deepEqual(plannerWrites,['PUT']);
      assert.deepEqual(errors,[]);
      console.log(width,'Mastodon editor',editor,'saved once, separate consent, exact draft, no preview or send');
      return;
    }
    if(edit||changed){
      assert.deepEqual(errors,[]);
      console.log(width,'Mastodon preserved the editor after',edit??'a newer planner revision during login');
      return;
    }

    // The OAuth hint was consumed once. Neither a repeated landing URL nor
    // opening the saved planner link by itself can silently read the draft.
    await page.goto(origin+publisher+'?outcome=linked');
    await page.locator('#status',{hasText:'Schreibzugriff · @atelier_nord'}).waitFor();
    assert.equal(page.url(),origin+publisher);
    assert.equal(await text.inputValue(),'');
    assert.equal(await transfer.isVisible(),false);
    assert.equal(plannerReads,1);
    await page.goto('about:blank');
    await page.goto(origin+href);
    await page.locator('#planner-transfer-load:enabled').waitFor();
    assert.equal(await text.inputValue(),'');
    assert.equal(plannerReads,1);
    await transfer.click();
    await page.locator('#planner-transfer-status',{hasText:'Kanaltext übernommen'}).waitFor();
    assert.equal(plannerReads,2);
    assert.equal(await text.inputValue(),caption);
    assert.equal(await page.locator('#visibility').inputValue(),'private');
    assert.equal(await page.locator('#publish').isEnabled(),false);
    assert.equal(await page.locator('#review').isVisible(),false);
    await fits();
    if(width===390){
      await saveNewVersion();
      await text.fill('');
      await transfer.click();
      await page.locator('#planner-transfer-status',{hasText:'Planerstand hat sich geändert'}).waitFor();
      assert.equal(await text.inputValue(),'');
    }
    assert.deepEqual(writes,expected);
    assert.equal(remote.calls.length,8+retry.length);
    assert.deepEqual(errors,[]);
    console.log(width,'Mastodon',retry.length?'retry '+retry.join('+'):'login','imports once after consent, requires a click for a direct link and never previews or sends');
  } finally { await context.close(); DB.sql.close(); }
}

const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  for(const width of [320,390,1440]) await check(browser,width,{editor:'new'});
  await check(browser,390,{editor:'profile'});
  for(const decline of ['profile','publishing']) await check(browser,390,{decline});
  await check(browser,320,{retry:['profile']});
  await check(browser,1440,{retry:['publishing']});
  await check(browser,390,{retry:['profile','publishing']});
  await check(browser,390,{retry:['profile','publishing'],expired:true});
  await check(browser,390,{retry:['publishing'],changed:true});
  for (const width of [320,390,1440]) await check(browser,width,{profilePage:true});
  await check(browser,390,{profilePage:true,disableBeforeClick:true});
  for (const width of [320,390,1440]) await check(browser,width);
  await check(browser,390,{mismatch:true});
  await check(browser,390,{changed:true});
  for(const edit of ['text','erase','visibility'])await check(browser,390,{edit});
  for (const width of [320,390,1440]) await check(browser,width,{connections:true});
  await check(browser,390,{connections:true,disableBeforeClick:true});
} finally { globalThis.fetch=realFetch; await browser.close(); }
