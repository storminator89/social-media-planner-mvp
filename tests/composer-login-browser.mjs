// Run after npm run build. Real planner, OAuth and preview routes, isolated D1 and a local Threads consent page.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {D1TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',timezone='Europe/Berlin';
const planner='/api/planner/state',revision='/api/planner/revision',api='/api/providers/threads/';
const start=api+'oauth/start',callback=api+'oauth/callback',preview=api+'publishing/preview';
const account='17841405793187219',scope=['threads_basic','threads_content_publish'];
const caption='Am Samstag öffnen wir unsere Werkstatt. Kommt ab 10 Uhr zum Siebdruck vorbei!\n\nWelche Farbe mischen wir zuerst an?';

async function seed(DB){
  for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repository=new PlannerRepository(DB);
  await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:CHANNELS.map(({id,name,color})=>({id,name,color,platform:id,postingSchedule:null})),
    posts:[{id:'market',stage:'draft',body:'Herbstmarkt',timezone,scheduledAt:null,scheduleBinding:null,
      variants:[{id:'market-x',channelId:'x',inheritsBody:true,format:'post',status:'draft',timezone,scheduledAt:null,mediaIds:[]}]}]});
  return repository;
}

async function changeSavedPost(repository){
  const latest=await repository.load(owner);
  const post=latest.posts.find(item=>item.id!=='market');
  post.body=post.variants[0].body='Die Werkstatt bleibt am Samstag geschlossen.';
  await repository.save(owner,latest);
}

function consent(route,url,env){
  assert.equal(url.pathname,'/oauth/authorize');
  assert.equal(url.searchParams.get('scope'),scope.join(','));
  assert.equal(url.searchParams.get('redirect_uri'),origin+callback);
  assert.equal(url.searchParams.get('client_id'),env.TAKT_THREADS_CLIENT_ID);
  assert.equal(url.searchParams.get('response_type'),'code');
  assert.equal(url.searchParams.size,5);
  const state=url.searchParams.get('state');
  assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
  const target=result=>origin+callback+'?'+new URLSearchParams({state,...result});
  return route.fulfill({status:200,contentType:'text/html',body:
    '<a id="grant" href="'+target({code:'fixture-code'})+'">Allow</a><a id="deny" href="'+target({error:'access_denied'})+'">Cancel</a>'});
}

async function check(browser,width,scenario){
  const planned=scenario==='planned',success=planned||scenario==='draft';
  const authorize=success||['denied','scope','changed'].includes(scenario);
  const DB=new D1TestAdapter();
  const env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin,
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
    TAKT_THREADS_CLIENT_ID:'91827364',TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',
    TAKT_THREADS_PUBLISHING_ENABLED:scenario==='profile'?'false':'true',TAKT_SOCIAL_SCHEDULING_ENABLED:'true'};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:860},
    hasTouch:width===390,serviceWorkers:'block'});
  const errors=[],order=[],calls=[],writes=[],redirects=[],release=Promise.withResolvers();
  let saved=false;
  const page=await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const repository=await seed(DB);
    transport=async request=>{
      const url=new URL(request.url);
      calls.push(request.method+' '+url.pathname);
      const data={
        '/oauth/access_token':{access_token:'fixture-short',user_id:account,token_type:'bearer'},
        '/access_token':{access_token:'fixture-long',expires_in:5183944,token_type:'bearer'},
        '/v1.0/me':{id:account,username:'studio.nord'},
        '/v1.0/debug_token':{data:{type:'USER',is_valid:true,user_id:account,app_id:env.TAKT_THREADS_CLIENT_ID,
          scopes:scenario==='scope'?[scope[0]]:scope,expires_at:Math.floor(Date.now()/1000)+5183944}}
      }[url.pathname];
      if(url.origin!=='https://graph.threads.com'||!data){
        errors.push('Unexpected provider request');
        throw Error('offline');
      }
      return fixtureResponse(request.url,data);
    };
    if(planned) await worker.scheduled({scheduledTime:Date.now()},env);
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      if(url.origin==='https://threads.com'){
        order.push('consent');
        return consent(route,url,env);
      }
      if(url.origin!==origin){ errors.push(url.origin); return route.abort(); }
      if(method!=='GET' && path.startsWith('/api/providers/')){
        if(method!=='POST'||![start,preview].includes(path)){ errors.push(method+' '+path); return route.abort(); }
        writes.push({path,body:request.postDataJSON()});
        order.push(path===start?'start':'preview');
      }
      const response=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(response.status===303){
        assert.equal(path,callback);
        const outcome=scenario==='denied'?'cancelled':scenario==='scope'?'failed':'linked';
        const location=response.headers.get('Location');
        assert.equal(location,origin+'/?threads='+outcome+'#connections');
        redirects.push(outcome);
        // Keep the landing navigation under Playwright interception.
        return route.fulfill({status:200,contentType:'text/html',headers:{'Set-Cookie':response.headers.get('Set-Cookie')},
          body:'<script>location.replace("'+location+'")</script>'});
      }
      const body=Buffer.from(await response.arrayBuffer());
      if(path===planner && method==='PUT'){
        assert.equal(response.status,200);
        order.push('saved');
        saved=true;
        if(scenario==='before') await changeSavedPost(repository);
        if(scenario==='revoked') env.TAKT_THREADS_PUBLISHING_ENABLED='false';
      }
      if(path===revision && saved){
        order.push(JSON.parse(body).revision);
        if(scenario==='keyboard') await release.promise;
      }
      if(path===start && scenario==='during') await changeSavedPost(repository);
      if(path.startsWith('/api/')) for(const secret of ['fixture-short','fixture-long',env.TAKT_THREADS_CLIENT_SECRET]){
        assert.ok(!body.includes(secret));
      }
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    await page.goto(origin+'/#drafts');
    await page.locator('.create-post[data-action=new-draft]').click();
    const composer=page.locator('#composer[open]');
    const login=composer.locator('#composer-login'),review=composer.locator('#review-delivery');
    await composer.locator('[data-composer-account=threads][data-account-state=login]').waitFor({state:'attached'});
    assert.ok(await login.isHidden());
    await composer.locator('#composer-channels input[value=threads]').check();
    await composer.locator('#post-text').fill(caption);
    let instant=null;
    if(planned){
      const day=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
      await composer.locator('#post-date').fill(day);
      await composer.locator('#post-time').fill('10:30');
      instant=await page.evaluate(day=>new Date(day+'T10:30').toISOString(),day);
    }
    assert.equal(await composer.locator('#review-delivery-label').textContent(),planned?'Planen & prüfen':'Zum Versand');
    if(scenario==='profile') assert.ok(await login.isHidden());
    else{
      await login.waitFor();
      assert.equal(await login.getAttribute('type'),'button');
      assert.equal(await composer.locator('#composer-login-label').textContent(),(planned?'Planen':'Speichern')+' & mit Threads verbinden');
      assert.ok(await login.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth));
      if(scenario==='draft'){
        const second=composer.locator('#composer-channels input[value=x]');
        await second.check();
        assert.ok(await login.isHidden());
        await second.uncheck();
        await login.waitFor();
      }
    }
    const dir=process.env.SOCIAL_QA_SCREENSHOTS;
    if(dir && width===390 && scenario==='draft'){
      mkdirSync(dir,{recursive:true});
      await composer.locator('#post-text').blur();
      await page.mouse.move(0,0);
      await page.screenshot({path:join(dir,'takt-editor-login-390.png'),animations:'disabled'});
    }
    assert.deepEqual([writes,calls,order],[[],[],[]]);
    const reading=scenario==='keyboard'?page.waitForRequest(r=>saved && r.url()===origin+revision):null;
    const action=['ordinary','profile'].includes(scenario)?review:login;
    await Promise.all([page.waitForResponse(r=>r.url()===origin+planner && r.request().method()==='PUT'),
      width===1440?action.press('Enter'):width===390?action.tap():action.click()]);
    if(authorize) await page.locator('#grant').waitFor();
    else{
      await page.waitForURL(origin+'/#queue');
      if(reading){
        const delayed=await reading;
        await page.keyboard.press('Tab');
        release.resolve();
        const result=await delayed.response();
        if(result) await result.finished();
      }else if(['before','during'].includes(scenario)){
        await page.locator('#toast-text',{hasText:/Plan .*geändert/}).waitFor();
      }else{
        const attribute=scenario==='ordinary'?'data-queue-connect':'data-queue-account';
        await page.locator('['+attribute+'][data-queue-delivery-channel=threads]').waitFor();
      }
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.equal(page.url(),origin+'/#queue');
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.queue.login-post')),null);
      const expected={before:[3],during:[2,'start',3],keyboard:[2]};
      assert.deepEqual(order,['saved',...(expected[scenario]??[])]);
    }
    const current=await repository.load(owner);
    assert.equal(current.posts.length,2);
    const post=current.posts.find(item=>item.id!=='market');
    const changed=['before','during'].includes(scenario);
    assert.equal(current.revision,changed?3:2);
    assert.equal(post.stage,planned?'planned':'draft');
    assert.equal(post.body,changed?'Die Werkstatt bleibt am Samstag geschlossen.':caption);
    assert.deepEqual(post.variants.map(item=>[item.channelId,item.body,item.status,item.scheduledAt,item.timezone]),
      [['threads',post.body,post.stage,instant,timezone]]);
    if(authorize){
      assert.deepEqual(order,['saved',2,'start',2,'consent']);
      assert.deepEqual(calls,[]);
      if(scenario==='changed') await changeSavedPost(repository);
      await page.locator(scenario==='denied'?'#deny':'#grant').click();
      if(success){
        await page.locator('#review').waitFor();
        assert.equal(page.url(),origin+'/social-publish.html?provider=threads#planner='+post.id+'&channel=threads&revision=2');
        assert.equal(await page.locator('#target').textContent(),'@studio.nord');
        assert.equal(await page.locator('#body').textContent(),caption);
        assert.ok(await page.locator('#publish').isEnabled());
        assert.equal(await page.locator('#schedule').isVisible(),planned);
        if(planned) assert.equal(await page.locator('#slot time').getAttribute('datetime'),instant);
      }else if(scenario==='changed'){
        await page.locator('#toast-text',{hasText:'Beitrag oder Plan geändert'}).waitFor();
        assert.equal(page.url(),origin+'/#queue');
      }else{
        await page.locator('#queue-login-return').waitFor();
        assert.equal(page.url(),origin+'/#connections');
        assert.equal(DB.sql.prepare('SELECT count(*) n FROM planner_social_credentials').get().n,0);
      }
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.queue.login-post')),null);
    }
    const expectedWrites=authorize||scenario==='during'?[{path:start,body:{}}]:[];
    if(success) expectedWrites.push({path:preview,body:{source:{postId:post.id,channelId:'threads',revision:2}}});
    assert.deepEqual(writes,expectedWrites);
    assert.deepEqual(redirects,authorize?[scenario==='denied'?'cancelled':scenario==='scope'?'failed':'linked']:[]);
    assert.deepEqual(calls.sort(),authorize&&scenario!=='denied'?
      ['GET /access_token','GET /v1.0/debug_token','GET /v1.0/me','POST /oauth/access_token']:[]);
    assert.equal(context.pages().length,1);
    assert.deepEqual(DB.sql.prepare('SELECT state FROM social_publications').all().map(row=>row.state),success?['review']:[]);
    assert.deepEqual(errors,[]);
    console.log(width,'px Threads editor login',scenario,'passed');
  }catch(error){
    console.error(width,scenario,new URL(page.url()).pathname,{order,errors,calls,redirects});
    throw error;
  }finally{
    release.resolve();
    await context.close();
    DB.sql.close();
  }
}

const nativeFetch=globalThis.fetch;
let transport=async()=>{throw Error('offline');};
globalThis.fetch=request=>transport(request);
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  for(const width of [320,390,1440]) await check(browser,width,'draft');
  for(const scenario of ['planned','ordinary','profile','revoked','keyboard','before','during','changed','denied','scope']){
    await check(browser,390,scenario);
  }
}finally{
  globalThis.fetch=nativeFetch;
  await browser.close();
}
