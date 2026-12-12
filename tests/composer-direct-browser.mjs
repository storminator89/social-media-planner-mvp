// Run after npm run build. A local Worker handles the editor, planner, account reads and preview.
// Only the fixture setup has a simulated Threads transport. No request may leave the test.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {handleSocialOAuth} from '../modules/oauth/social-http.mjs';
import {D1TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from './worker/oauth-landing-support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',owner='alice',timezone='Europe/Berlin';
const planner='/api/planner/state',revision='/api/planner/revision';
const readiness='/api/providers/social/readiness',history='/api/providers/social/publishing/history';
const preview='/api/providers/threads/publishing/preview';
const caption='Am Samstag öffnen wir unsere Werkstatt. Schaut zwischen 10 und 16 Uhr vorbei und probiert den Siebdruck aus!\n\nWelche Farbe sollen wir zuerst anmischen?';

// Seed an already linked account through the regular OAuth handler before opening the browser.
async function linkThreads(env){
  const account='17841405793187219',lifetime=5183944;
  const replies={
    '/oauth/access_token':{access_token:'fixture-short-token',token_type:'bearer',user_id:account},
    '/access_token':{access_token:'fixture-long-token',token_type:'bearer',expires_in:lifetime},
    '/v1.0/me':{id:account,username:'studio.nord'},
    '/v1.0/debug_token':{data:{type:'USER',is_valid:true,user_id:account,scopes:['threads_basic','threads_content_publish'],
      expires_at:Math.floor(Date.now()/1000)+lifetime}}
  };
  const transport=async request=>{
    const url=new URL(request.url);
    assert.equal(url.origin,'https://graph.threads.com');
    assert.ok(Object.hasOwn(replies,url.pathname));
    return fixtureResponse(request.url,replies[url.pathname]);
  };
  const auth=origin+'/api/providers/threads/oauth/',headers={'oai-authenticated-user-id':owner};
  const start=await handleSocialOAuth(new Request(auth+'start',{method:'POST',body:'{}',
    headers:{...headers,Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'}}),env,{transport});
  assert.equal(start.status,200);
  const state=new URL((await start.json()).authorizationUrl).searchParams.get('state');
  const Cookie=start.headers.get('Set-Cookie').split(';')[0];
  const returned=await handleSocialOAuth(new Request(auth+'callback?state='+state+'&code=fixture-code',
    {headers:{...headers,...landingHeaders,Cookie}}),env,{transport});
  assert.equal(returned.headers.get('Location'),origin+'/?threads=linked#connections');
}

async function seed(env,linked){
  const {DB}=env;
  for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repository=new PlannerRepository(DB);
  await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:CHANNELS.map(({id,name,color})=>({id,name,color,platform:id,postingSchedule:null})),
    posts:[{id:'market',stage:'draft',body:'Termine für den Herbstmarkt',timezone,scheduledAt:null,scheduleBinding:null,
      variants:[{id:'market-x',channelId:'x',inheritsBody:true,format:'post',status:'draft',timezone,scheduledAt:null,mediaIds:[]}]}]});
  if(linked) await linkThreads(env);
  // A fresh heartbeat allows scheduling. There are no jobs in this database.
  await worker.scheduled({scheduledTime:Date.now()},env);
  return repository;
}

async function check(browser,width,scenario){
  const planned=scenario==='planned',direct=planned||scenario==='draft';
  const DB=new D1TestAdapter();
  const env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin,
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
    TAKT_THREADS_CLIENT_ID:'91827364',TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',
    TAKT_THREADS_PUBLISHING_ENABLED:'true',TAKT_SOCIAL_SCHEDULING_ENABLED:'true'};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:860},serviceWorkers:'block'});
  const page=await context.newPage();
  const errors=[],documents=[],previews=[],afterSave=[],saves=[],release=Promise.withResolvers();
  const delayed=scenario==='action'||scenario==='keyboard';
  const startup=width===390 && scenario==='draft'?Promise.withResolvers():null;
  let saved=false;
  const replacement=crypto.randomUUID();
  page.setDefaultTimeout(9000);
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const repository=await seed(env,scenario!=='unlinked');
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      if(url.origin!==origin) { errors.push(url.origin); return route.abort(); }
      if(request.resourceType()==='document') documents.push(path);
      if(path.startsWith('/api/providers/') && method!=='GET'){
        if(path!==preview || method!=='POST'){ errors.push(method+' '+path); return route.abort(); }
        if(!direct || !afterSave.includes(revision)){ errors.push('Unexpected or premature preview'); return route.abort(); }
        previews.push(request.postDataJSON());
      }
      const saving=path===planner && method==='PUT';
      if(saving){
        saves.push(request.postDataJSON());
        if(scenario==='conflict'){
          const newer=await repository.load(owner);
          newer.posts[0].body='Der Herbstmarkt beginnt eine Stunde früher.';
          await repository.save(owner,newer);
        }
      }
      if(saved && method==='GET') afterSave.push(path);
      const checking=saved && path===readiness;
      // The journal still reports a connected provider, but its latest grant no longer permits writes.
      const runtime=checking && scenario==='permission'?{...env,TAKT_THREADS_PUBLISHING_ENABLED:'false'}:env;
      const response=saved && path===history && scenario==='history'
        ?Response.json({error:{code:'SOCIAL_UNAVAILABLE'}},{status:503})
        :await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},
          body:request.postDataBuffer()}),runtime);
      let body=Buffer.from(await response.arrayBuffer());
      if(checking && scenario==='changed'){
        // A new connection can have exactly the same display name. Isolate the ID check.
        const status=JSON.parse(body);
        const {connection}=status.providers.find(provider=>provider.provider==='threads');
        assert.notEqual(connection.id,replacement);
        connection.id=replacement;
        body=Buffer.from(JSON.stringify(status));
      }
      if(saving && response.ok){
        saved=true;
        if(scenario==='edited'){
          // A second tab changes this exact post before the first tab receives its save response.
          const newer=await repository.load(owner);
          const fresh=newer.posts.find(post=>post.id!=='market');
          fresh.body=fresh.variants[0].body='Die Werkstatt bleibt am Samstag geschlossen.';
          await repository.save(owner,newer);
        }
      }
      if(startup && path===planner && method==='GET' && !saved) await startup.promise;
      if(checking && delayed) await release.promise;
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    const awaitingPlan=startup&&page.waitForRequest(request=>request.url()===origin+planner);
    await page.goto(origin+'/#drafts',{waitUntil:'domcontentloaded'});
    if(startup){
      await awaitingPlan;
      assert.equal(await page.locator('.app-shell[inert]').count(),1);
      assert.equal(await page.locator('#planner-loading').isVisible(),true);
      await page.keyboard.press('n');
      assert.equal(await page.locator('dialog[open]').count(),0);
      startup.resolve();
    }
    await page.locator('body[data-planner-view=drafts]').waitFor();
    assert.equal(await page.locator('.app-shell[inert],#planner-loading').count(),0);
    await page.locator('.create-post').click();
    const composer=page.locator('#composer[open]');
    const state=scenario==='unlinked'?'login':'ready';
    const hint=composer.locator('[data-composer-account=threads][data-account-state='+state+']');
    await hint.waitFor({state:'attached'});
    if(state==='ready') assert.equal(await hint.textContent(),'@studio.nord');
    await composer.locator('#composer-channels input[value=threads]').check();
    assert.equal(await composer.locator('#composer-channels input:checked').count(),1);
    await composer.locator('#post-text').fill(caption);
    let instant=null;
    if(planned){
      const day=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
      await composer.locator('#post-date').fill(day);
      await composer.locator('#post-time').fill('10:30');
      instant=await page.evaluate(day=>new Date(day+'T10:30').toISOString(),day);
    }
    assert.equal(await composer.locator('#review-delivery-label').textContent(),planned?'Planen & prüfen':'Zum Versand');
    assert.deepEqual([saves,previews],[[],[]]);
    const waiting=delayed?page.waitForRequest(request=>saved && request.url()===origin+readiness):null;
    const lastCheck={permission:readiness,changed:readiness,history,edited:revision}[scenario];
    const checked=lastCheck?page.waitForResponse(response=>saved && response.url()===origin+lastCheck):null;
    const [response]=await Promise.all([page.waitForResponse(r=>r.url()===origin+planner && r.request().method()==='PUT'),
      composer.locator('#review-delivery').click()]);
    if(scenario==='conflict'){
      assert.equal(response.status(),409);
      await composer.locator('#form-errors').waitFor();
      assert.equal(page.url(),origin+'/#drafts');
      assert.equal(await composer.locator('#post-text').inputValue(),caption);
      assert.equal((await repository.load(owner)).posts.length,1);
    }else{
      assert.equal(response.status(),200);
      await composer.waitFor({state:'hidden'});
      const {id}=saves[0].posts.find(post=>post.id!=='market');
      const current=await repository.load(owner);
      assert.equal(current.revision,scenario==='edited'?3:2);
      assert.equal(current.posts.length,2);
      const post=current.posts.find(post=>post.id===id);
      assert.equal(post.body,scenario==='edited'?'Die Werkstatt bleibt am Samstag geschlossen.':caption);
      assert.equal(post.stage,planned?'planned':'draft');
      assert.deepEqual([post.scheduledAt,post.timezone],[instant,timezone]);
      assert.deepEqual(post.variants.map(v=>[v.channelId,v.status,v.body,v.scheduledAt,v.timezone]),
        [['threads',post.stage,post.body,instant,timezone]]);
      if(direct){
        await page.locator('#review').waitFor();
        assert.equal(page.url(),origin+'/social-publish.html?provider=threads#planner='+id+'&channel=threads&revision=2');
        assert.equal(await page.locator('#target').textContent(),'@studio.nord');
        assert.equal(await page.locator('#body').textContent(),caption);
        assert.ok(await page.locator('#publish').isEnabled());
        assert.equal(await page.locator('#schedule').isVisible(),planned);
        if(planned){
          assert.ok(await page.locator('#schedule').isEnabled());
          assert.equal(await page.locator('#slot time').getAttribute('datetime'),instant);
          assert.match(await page.locator('#slot').textContent(),/Europe\/Berlin/);
        }
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert.deepEqual(previews,[{source:{postId:id,channelId:'threads',revision:2}}]);
        for(const path of [history,readiness,revision]) assert.ok(afterSave.includes(path),'Expected fresh '+path);
        const dir=process.env.SOCIAL_QA_SCREENSHOTS;
        if(!planned && width===390 && dir){
          mkdirSync(dir,{recursive:true});
          await page.mouse.move(0,0);
          await page.screenshot({path:join(dir,'takt-direct-threads-390.png'),animations:'disabled'});
        }
      }else{
        const group=page.locator('[data-queue-delivery-post="'+id+'"]');
        await group.waitFor();
        if(waiting){
          const delayedRequest=await waiting;
          if(scenario==='keyboard') await page.keyboard.press('Tab');
          else{
            await page.locator('[data-view="drafts"]:visible').first().click();
            await page.waitForURL(origin+'/#drafts');
          }
          release.resolve();
          // A cancelled fetch can finish without a response. In either case wait for the late read.
          const result=await delayedRequest.response();
          if(result) await result.finished();
        }
        if(checked){
          const result=await checked;
          assert.equal(result.status(),scenario==='history'?503:200);
          await result.finished();
          if(scenario==='edited'){
            assert.deepEqual(await result.json(),{revision:3});
            await page.locator('#toast-text').filter({hasText:'Der Plan wurde inzwischen geändert.'}).waitFor();
          }
        }
        if(scenario==='unlinked') await group.locator('[data-queue-connect][data-queue-delivery-channel=threads]').waitFor();
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        assert.equal(page.url(),origin+(scenario==='action'?'/#drafts':'/#queue'));
        if(scenario!=='action') assert.ok(await group.isVisible());
        if(scenario!=='edited') assert.ok(!afterSave.includes(revision));
      }
    }
    assert.equal(saves.length,1);
    if(!direct) assert.deepEqual(previews,[]);
    assert.deepEqual(documents,direct?['/','/social-publish.html']:['/']);
    assert.equal(context.pages().length,1);
    assert.deepEqual(DB.sql.prepare('SELECT state FROM social_publications').all().map(row=>row.state),direct?['review']:[]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(outbound,[]);
    console.log(width,'px Threads',scenario,'passed');
  }catch(error){
    console.error(width,scenario,page.url(),{errors,outbound,documents,afterSave:afterSave.filter(path=>path.startsWith('/api/'))});
    throw error;
  }finally{
    startup?.resolve();
    release.resolve();
    await context.close();
    DB.sql.close();
  }
}

const nativeFetch=globalThis.fetch,outbound=[];
globalThis.fetch=async()=>{outbound.push('Unexpected Worker provider call');throw Error('offline');};
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  for(const width of [320,390,1440]) for(const scenario of ['draft','planned']) await check(browser,width,scenario);
  for(const scenario of ['unlinked','permission','changed','history','edited','action','keyboard','conflict']) await check(browser,scenario==='action'?1440:390,scenario);
}finally{
  globalThis.fetch=nativeFetch;
  await browser.close();
}
