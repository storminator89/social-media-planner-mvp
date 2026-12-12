// Run after npm run build. A real Chromium tab and the local Worker share only
// in-memory planner data. The X destination is intercepted before any network IO.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {D1TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',timezone='Europe/Berlin';
const planner='/api/planner/state',revision='/api/planner/revision';
const base='Einladung zur offenen Werkstatt';
const tweet='Papier + Farbe = Lieblingskarte 🩵\nSamstag ab 10 Uhr bei uns. #Siebdruck\nhttps://example.net/?a=1&b=2';

async function seed(DB){
  for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repo=new PlannerRepository(DB);
  await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:CHANNELS.map(({id,name,color})=>({id,name,color,platform:id,postingSchedule:null})),
    posts:[{id:'market',stage:'draft',body:'Herbstmarkt',timezone,scheduledAt:null,scheduleBinding:null,
      variants:[{id:'market-x',channelId:'x',inheritsBody:true,format:'post',status:'draft',timezone,scheduledAt:null,mediaIds:[]}]}]});
  return repo;
}

async function check(browser,width,scenario){
  const DB=new D1TestAdapter(),env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:890},
    hasTouch:width===390,serviceWorkers:'block'});
  context.setDefaultTimeout(9500);
  const errors=[],order=[],intents=[],gate=Promise.withResolvers();
  const delayed=scenario==='keyboard'||scenario==='expired';
  context.on('page',tab=>tab.on('pageerror',error=>errors.push(error.message)));
  const page=await context.newPage();
  try{
    const repo=await seed(DB);
    await context.route('**/*',async route=>{
      const request=route.request(),method=request.method(),url=new URL(request.url()),path=url.pathname;
      if(url.origin==='https://x.com'&&path==='/intent/tweet'&&method==='GET'){
        order.push('intent');
        intents.push({fields:[...url.searchParams],referrer:request.headers().referer,hash:url.hash});
        return route.fulfill({contentType:'text/html',body:'<p>Local X editor</p>'});
      }
      if(url.origin!==origin||path.startsWith('/api/providers/x/')&&path!=='/api/providers/x/oauth/readiness'||
          method!=='GET'&&path.startsWith('/api/providers/')){
        errors.push(method+' '+url.origin+path);
        return route.abort();
      }
      const response=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      const body=Buffer.from(await response.arrayBuffer());
      if(path===planner&&method==='PUT'){
        assert.equal(response.status,200);
        order.push('saved');
        if(scenario==='changed'){
          const current=await repo.load(owner);
          current.posts.find(post=>post.id!=='market').variants[0].body='Die Werkstatt bleibt geschlossen.';
          await repo.save(owner,current);
        }
      }
      if(path===revision&&order.includes('saved')){
        assert.equal(method,'GET');
        assert.equal(response.status,200);
        if(delayed)await gate.promise;
        order.push(JSON.parse(body).revision);
        if(scenario==='invalid')return route.fulfill({json:{revision:'2'}});
      }
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    // Let Chromium's own transient activation expire. No script evaluation or
    // simulated clock changes while waiting, since either can distort this test.
    if(scenario==='expired')await page.addInitScript(()=>{
      document.addEventListener('click',event=>{
        if(!event.isTrusted||!event.target.closest('#composer-login')||!navigator.userActivation.isActive)return;
        const timer=setInterval(()=>{
          if(!navigator.userActivation.isActive){
            clearInterval(timer);
            console.log('X activation expired');
          }
        },50);
      },true);
    });
    await page.goto(origin+'/#drafts');
    await page.locator('body[data-planner-view=drafts] .create-post[data-action=new-draft]').click();
    const composer=page.locator('#composer[open]');
    const open=composer.locator('#composer-login'),note=composer.locator('#composer-x-note');
    const text=composer.locator('#post-text'),review=composer.locator('#review-delivery');
    const hidden=async()=>{
      assert.ok(await open.isHidden());
      assert.ok(await note.isHidden());
    };
    await composer.locator('#composer-channels input[value=x]').check();
    await hidden();
    await text.fill('   ');
    await hidden();
    await text.fill(base);
    await composer.locator('#text-tab-x').click();
    await text.fill(tweet);
    await open.waitFor();
    const other=composer.locator('#composer-channels input[value=threads]');
    await other.check();
    await hidden();
    await other.uncheck();
    await open.waitFor();
    await note.waitFor();
    assert.equal(await open.getAttribute('type'),'button');
    assert.equal(await open.innerText(),'Speichern & Text in X öffnen');
    assert.match(await note.innerText(),/X .*Text .*URL/);
    assert.equal(await open.getAttribute('aria-describedby'),'composer-x-note');
    assert.ok(await review.isVisible());
    assert.equal(await composer.locator('#review-delivery-label').textContent(),'Zum Versand');
    assert.ok(await composer.evaluate(dialog=>[document.documentElement,dialog,...dialog.querySelectorAll('#composer-login,#composer-x-note')]
      .every(el=>el.scrollWidth<=el.clientWidth+1)));
    assert.equal(await page.locator('a[href*="x.com/intent/tweet"]').count(),0);
    assert.deepEqual([errors,order,intents],[[],[],[]]);
    if(scenario==='planned'){
      const day=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
      await composer.locator('#post-date').fill(day);
      await composer.locator('#post-time').fill('10:30');
      assert.equal(await composer.locator('#review-delivery-label').textContent(),'Planen & prüfen');
      await hidden();
      assert.deepEqual([errors,order,intents],[[],[],[]]);
      console.log(width,'planned post has no X shortcut');
      return;
    }
    const dir=process.env.SOCIAL_QA_SCREENSHOTS;
    if(dir&&width===390&&scenario==='draft'){
      mkdirSync(dir,{recursive:true});
      await text.blur();
      await note.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await page.mouse.move(0,0);
      await page.screenshot({path:join(dir,'takt-editor-x-390.png'),animations:'disabled'});
    }

    const action=scenario==='ordinary'?review:open;
    const reading=delayed?page.waitForRequest(origin+revision):null;
    const popup=scenario==='draft'?context.waitForEvent('page'):null;
    const expiry=scenario==='expired'?page.waitForEvent('console',message=>message.text()==='X activation expired'):null;
    const [save]=await Promise.all([
      page.waitForResponse(r=>r.url()===origin+planner&&r.request().method()==='PUT'),
      width===1440?action.press('Enter'):width===390?action.tap():action.click()
    ]);
    assert.equal(save.status(),200);
    if(delayed){
      const request=await reading;
      if(expiry)await expiry;
      else await page.keyboard.press('Tab');
      assert.deepEqual(order,['saved']);
      gate.resolve();
      const result=await request.response();
      if(result)await result.finished();
    }
    if(popup){
      const tab=await popup;
      await tab.getByText('Local X editor').waitFor();
      assert.equal(await tab.evaluate(()=>window.opener===null),true);
      assert.equal(context.pages().length,2);
      await tab.close();
    }
    await page.waitForURL(origin+'/#queue');
    if(scenario==='changed')await page.locator('#toast-text',{hasText:/Plan .*geändert/}).waitFor();
    if(scenario==='invalid')await page.locator('#toast-text',{hasText:/Plan .*nicht geprüft/}).waitFor();
    if(scenario==='expired')await page.locator('#toast-text',{hasText:/Text in X öffnen.*Queue/}).waitFor();
    const current=await repo.load(owner);
    assert.equal(current.posts.length,2);
    assert.equal(current.revision,scenario==='changed'?3:2);
    const post=current.posts.find(item=>item.id!=='market');
    assert.equal(post.stage,'draft');
    assert.equal(post.body,base);
    assert.deepEqual(post.variants.map(item=>[item.channelId,item.body,item.status,item.scheduledAt,item.mediaIds]),
      [['x',scenario==='changed'?'Die Werkstatt bleibt geschlossen.':tweet,'draft',null,[]]]);
    await page.locator('[data-queue-x="'+post.id+'"][data-queue-delivery-channel=x]').waitFor();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.deepEqual(order,scenario==='draft'?['saved',2,'intent']:scenario==='ordinary'?['saved']:['saved',scenario==='changed'?3:2]);
    assert.deepEqual(intents,popup?[{fields:[['text',tweet]],referrer:undefined,hash:''}]:[]);
    assert.equal(context.pages().length,1);
    assert.deepEqual(errors,[]);
    console.log(width,'X editor',scenario,'passed without publishing');
  }catch(error){
    console.error(width,scenario,{order,errors,intents});
    throw error;
  }finally{
    gate.resolve();
    await context.close();
    DB.sql.close();
  }
}

const nativeFetch=globalThis.fetch;
const outgoing=[];
globalThis.fetch=async()=>{outgoing.push('unexpected provider request');throw Error('offline');};
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  for(const width of [390,320,1440])await check(browser,width,'draft');
  for(const scenario of ['planned','ordinary','changed','invalid','keyboard','expired'])await check(browser,390,scenario);
  assert.deepEqual(outgoing,[]);
}finally{globalThis.fetch=nativeFetch;await browser.close();}
