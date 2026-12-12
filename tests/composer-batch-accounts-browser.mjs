// Run after npm run build. A local Worker handles the editor, OAuth and both scheduled variants.
// The only provider transport is the simulated LinkedIn grant used to seed a partially linked workspace.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {D1TestAdapter} from './data/support.mjs';
import {createProviderFixture} from './oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from './worker/oauth-landing-support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',siteId='fixture-site',timezone='Europe/Berlin';
const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
const planner='/api/planner/state',revision='/api/planner/revision',api='/api/providers/';
const linkedin=api+'linkedin/oauth/',threads=api+'threads/oauth/';
const history=api+'social/publishing/history',social=api+'social/readiness';
const base='Einladung zur offenen Werkstatt';
const copy={linkedin:'Die offene Druckwerkstatt lädt zu einem Blick hinter die Kulissen ein.',
  threads:'Blau oder Koralle? Welche Farbe sollen wir zuerst drucken?'};

async function linkProfile(env,fixture){
  // The actual OAuth callback installs an encrypted grant before the editor opens.
  const headers={'oai-authenticated-user-id':owner};
  transport=fixture.transport;
  try{
    const response=await worker.fetch(new Request(origin+linkedin+'start',{method:'POST',
      headers:{...headers,Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'},
      body:JSON.stringify({accountType:'personal'})}),env);
    assert.equal(response.status,200);
    const params=new URL((await response.json()).authorizationUrl).searchParams;
    fixture.setNonce(params.get('nonce'));
    const Cookie=response.headers.get('Set-Cookie').split(';')[0];
    const location=origin+linkedin+'callback?state='+params.get('state')+'&code=fixture-code';
    const result=await worker.fetch(new Request(location,{headers:{...headers,...landingHeaders,Cookie}}),env);
    assert.equal(result.headers.get('Location'),origin+'/?linkedin=linked#connections');
  }finally{transport=offline;}
}

async function check(browser,width,scenario){
  const linked=['partial','replaced'].includes(scenario),planned=scenario!=='draft';
  const direct=['open','partial'].includes(scenario);
  const DB=new D1TestAdapter(),fixture=await createProviderFixture();
  fixture.options.userinfo.name='Nora Winter';
  fixture.options.token.expires_in=60*86400;
  const env={DB,TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:origin,TAKT_SOCIAL_SCHEDULING_ENABLED:'true',
    TAKT_SOCIAL_KEYRING_JSON:keyring,TAKT_TOKEN_KEYRING_JSON:keyring,
    TAKT_THREADS_CLIENT_ID:'91827364',TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',TAKT_THREADS_PUBLISHING_ENABLED:'true',
    TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_LINKEDIN_CLIENT_SECRET:fixture.clientSecret,
    TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,clientId:fixture.clientId,
      redirectUri:origin+linkedin+'callback',accountType:'personal',appConfigVersion:'v1',
      expectedIssuer:fixture.issuer,reviewedSiteIdentity:true,reviewedNonceContract:true,approvedPersonalAccount:true})};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:860},serviceWorkers:'block'});
  const page=await context.newPage(),release=Promise.withResolvers();
  const errors=[],writes=[],reads=[],revisions=[];
  let saved,chosen=false,saves=0,consents=0;
  page.setDefaultTimeout(9000);
  page.on('pageerror',error=>errors.push(error.message));
  try{
    for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const repository=new PlannerRepository(DB);
    await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},posts:[],
      channels:CHANNELS.map(({id,name,color})=>({id,name,color,platform:id,postingSchedule:null}))});
    if(linked) await linkProfile(env,fixture);
    await worker.scheduled({scheduledTime:Date.now()},env);
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      if(chosen && url.origin+path==='https://threads.com/oauth/authorize'){
        consents++;
        const params=url.searchParams;
        assert.equal(params.get('redirect_uri'),origin+threads+'callback');
        assert.equal(params.get('scope'),'threads_basic,threads_content_publish');
        assert.equal(params.get('client_id'),env.TAKT_THREADS_CLIENT_ID);
        assert.match(params.get('state'),/^[a-zA-Z0-9_-]{43}$/);
        const denied=params.get('redirect_uri')+'?'+new URLSearchParams({state:params.get('state'),error:'access_denied'});
        return route.fulfill({contentType:'text/html',body:'<a id="deny" href="'+denied+'">Cancel</a>'});
      }
      if(url.origin!==origin){errors.push(url.origin);return route.abort();}
      if(path.startsWith(api)&&method!=='GET'){
        writes.push(path);
        if(!chosen||path!==threads+'start'||method!=='POST'){errors.push(method+' '+path);return route.abort();}
        assert.deepEqual(request.postDataJSON(),{});
      }
      if(saved&&method==='GET') reads.push(path);
      if(saved&&path===history) await release.promise;
      if(saved&&scenario==='stale'&&path===revision){
        const newer=await repository.load(owner);
        newer.posts[0].variants[0].body='Die offene Werkstatt fällt aus.';
        await repository.save(owner,newer);
      }
      const result=saved&&scenario==='history'&&path===history?
        Response.json({error:{code:'SOCIAL_UNAVAILABLE'}},{status:503}):
        await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
          'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(path===planner&&method==='PUT'){
        saves++;
        assert.equal(result.status,200);
        saved=await repository.load(owner);
        if(scenario==='revoked') env.TAKT_THREADS_PUBLISHING_ENABLED='false';
      }
      if(result.status===303){
        assert.equal(path,threads+'callback');
        const location=result.headers.get('Location');
        assert.equal(location,origin+'/?threads=cancelled#connections');
        return route.fulfill({contentType:'text/html',headers:{'Set-Cookie':result.headers.get('Set-Cookie')},
          body:'<script>location.replace("'+location+'")</script>'});
      }
      let body=Buffer.from(await result.arrayBuffer());
      if(saved&&path===revision) revisions.push(JSON.parse(body).revision);
      if(saved&&scenario==='replaced'&&path===linkedin+'readiness'){
        // Keep the label, scopes and expiry. Only the identity of the grant has changed.
        const data=JSON.parse(body);
        data.connection.id=crypto.randomUUID();
        body=Buffer.from(JSON.stringify(data));
      }
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body});
    });

    await page.goto(origin+'/#drafts');
    await page.locator('.create-post[data-action=new-draft]').click();
    const editor=page.locator('#composer[open]');
    const dialog=page.locator('dialog#batch-connections[open]'),joint=page.locator('dialog#batch-schedule[open]');
    for(const id of Object.keys(copy)){
      const state=linked&&id==='linkedin'?'ready':'login';
      await editor.locator('[data-composer-account='+id+'][data-account-state='+state+']').waitFor();
      await editor.locator('#composer-channels input[value='+id+']').check();
    }
    await editor.locator('#post-text').fill(base);
    for(const [id,text] of Object.entries(copy)){
      await editor.locator('#text-tab-'+id).click();
      await editor.locator('#post-text').fill(text);
    }
    let instant=null;
    if(planned){
      const day=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
      await editor.locator('#post-date').fill(day);
      await editor.locator('#post-time').fill('10:30');
      instant=await page.evaluate(day=>new Date(day+'T10:30').toISOString(),day);
    }
    assert.equal(await editor.locator('#review-delivery-label').textContent(),planned?'Planen & prüfen':'Zum Versand');
    // Keep Threads active. The ordinary review button must not behave like its dedicated login button.
    assert.ok(await editor.locator('#composer-login').isVisible());
    const waiting=page.waitForRequest(r=>saved&&r.url()===origin+history);
    const review=editor.locator('#review-delivery');
    await Promise.all([waiting,width===1440?review.press('Enter'):review.click()]);
    await page.waitForURL(origin+'/#queue');
    assert.equal(saves,1);
    assert.equal(saved.revision,2);
    assert.equal(saved.posts.length,1);
    const [post]=saved.posts,stage=planned?'planned':'draft';
    assert.deepEqual([post.body,post.stage,post.scheduledAt,post.timezone],[base,stage,instant,timezone]);
    assert.equal(post.variants.length,2);
    for(const [id,text] of Object.entries(copy)){
      const variant=post.variants.find(item=>item.channelId===id);
      assert.deepEqual([variant.body,variant.status,variant.scheduledAt,variant.timezone],[text,stage,instant,timezone]);
    }
    assert.equal(await page.locator('dialog[open]').count(),0);
    assert.deepEqual(writes,[]);
    const group=page.locator('[data-queue-delivery-post="'+post.id+'"]');
    const shortcut=group.locator('[data-queue-accounts="'+post.id+'"][data-revision="2"]');
    if(scenario==='action') await page.keyboard.press('Tab');
    const lastCheck={replaced:linkedin+'readiness',stale:revision,revoked:social,history:social}[scenario]??history;
    const complete=page.waitForResponse(origin+lastCheck);
    release.resolve();
    await (await complete).finished();
    if(direct){
      await dialog.waitFor();
      assert.equal(await dialog.locator('#batch-connections-count').innerText(),(linked?'1':'0')+' von 2 verbunden');
      assert.equal(await dialog.locator('time').getAttribute('datetime'),instant);
      assert.equal(await dialog.locator('time').getAttribute('title'),timezone);
      assert.equal(await dialog.locator('[data-batch-account]').count(),2);
      assert.equal(await dialog.locator('[data-batch-connect]').count(),linked?1:2);
      const connect=dialog.locator('[data-batch-connect=threads]');
      assert.ok(await connect.isEnabled());
      if(linked) assert.match(await dialog.locator('[data-batch-account=linkedin]').innerText(),/Verbunden/);
      else assert.ok(await dialog.locator('[data-batch-connect=linkedin]').isEnabled());
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth));
      assert.ok(await joint.isHidden());
      assert.deepEqual(revisions,[2]);
      assert.deepEqual(writes,[]);
      assert.equal(consents,0);
      if(linked){
        chosen=true;
        await connect.click();
        await page.locator('#deny').click();
        await dialog.locator('#batch-connections-status',{hasText:/abgebrochen/}).waitFor();
        assert.equal(await dialog.locator('#batch-connections-count').innerText(),'1 von 2 verbunden');
        assert.ok(await connect.isEnabled());
      }
      await dialog.locator('#batch-connections-close').click();
      await shortcut.and(page.locator(':focus')).waitFor();
    }else{
      if(scenario==='stale') await page.locator('#toast-text',{hasText:/Plan .*geändert/}).waitFor();
      if(scenario==='revoked') await group.locator('[data-queue-account][data-queue-delivery-channel=threads]').waitFor();
      if(['action','replaced'].includes(scenario)) await shortcut.waitFor();
      if(scenario==='history'){
        for(const id of Object.keys(copy)) await group.locator('[data-queue-handoff][data-queue-delivery-channel='+id+']').waitFor();
        assert.ok(await shortcut.isHidden());
      }
      if(scenario==='draft') await group.locator('[data-queue-connect][data-queue-delivery-channel=threads]').waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.equal(await page.locator('dialog[open]').count(),0);
      if(scenario==='stale') assert.deepEqual(revisions,[3]);
      if(scenario==='replaced') assert.ok(reads.includes(linkedin+'readiness'));
    }
    assert.equal(page.url(),origin+'/#queue');
    assert.equal(saves,1);
    assert.deepEqual(writes,chosen?[threads+'start']:[]);
    assert.equal(consents,Number(chosen));
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.queue.batch-login')),null);
    assert.equal(context.pages().length,1);
    assert.equal(DB.sql.prepare('SELECT count(*) n FROM social_publications').get().n,0);
    assert.deepEqual(errors,[]);
    assert.equal(outbound,0);
    console.log(width,'px editor to joint account setup',scenario,'passed without automatic authorization or posting');
  }catch(error){
    console.error(width,scenario,new URL(page.url()).pathname,{writes,revisions,errors,reads:reads.filter(path=>path.startsWith('/api/'))});
    throw error;
  }finally{
    release.resolve();
    await context.close();
    DB.sql.close();
  }
}

const nativeFetch=globalThis.fetch;
let outbound=0;
const offline=async()=>{outbound++;throw Error('offline');};
let transport=offline;
globalThis.fetch=request=>transport(request);
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  for(const width of [320,390,1440]) await check(browser,width,'open');
  for(const scenario of ['partial','replaced','revoked','stale','action','history','draft']) await check(browser,390,scenario);
}finally{
  globalThis.fetch=nativeFetch;
  await browser.close();
}
