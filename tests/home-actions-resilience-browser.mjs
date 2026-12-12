// Run after npm run build. A fresh Worker database serves each tab. Interrupt
// only the history response under test, never a request to a real provider.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',timezone='Europe/Berlin';
const history='/api/providers/social/publishing/history',linkedin='/api/providers/linkedin/oauth/readiness';
const title='Neues aus dem Atelier';

async function seed(DB) {
  const scheduledAt=new Date(Math.floor(Date.now()/60000)*60000-3600000).toISOString();
  await new PlannerRepository(DB).save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:'linkedin',platform:'linkedin',name:'LinkedIn',postingSchedule:null}],
    posts:[{id:'atelier',title,body:'Rundgang durch das Atelier',stage:'planned',scheduledAt,timezone,scheduleBinding:null,
      variants:[{id:'atelier-li',channelId:'linkedin',body:'Heute im Atelier',inheritsBody:false,
        status:'planned',format:'post',scheduledAt,timezone,mediaIds:[]}]}]});
}

async function check(browser,width,scenario) {
  const DB=new D1TestAdapter(),env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin};
  const context=await browser.newContext({viewport:{width,height:850},locale:'de-DE',timezoneId:timezone,serviceWorkers:'block'});
  const errors=[],reads=[],release=Promise.withResolvers();
  const page=await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror',error=>errors.push(error.message));
  const historyReads=()=>reads.filter(path=>path===history).length;
  try {
    for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    if(scenario!=='empty') await seed(DB);
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin||request.method()!=='GET'){
        errors.push(request.method()+' '+url.origin+url.pathname);
        return route.abort();
      }
      if(url.pathname.startsWith('/api/')) reads.push(url.pathname);
      const response=await worker.fetch(new Request(url,{headers:{
        ...await request.allHeaders(),'oai-authenticated-user-id':owner
      }}),env);
      const body=Buffer.from(await response.arrayBuffer());
      if(url.pathname===history){
        assert.equal(response.status,200);
        const snapshot=JSON.parse(body);
        assert.deepEqual(snapshot.receipts,[]);
        assert.equal(snapshot.hasMore,false);
        if(historyReads()===1){
          if(scenario==='partial') return route.fulfill({json:{...snapshot,hasMore:true}});
          return route.abort('connectionreset');
        }
        if(scenario==='navigate') await release.promise;
      }
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    await page.goto(origin+'/#home');
    const actions=page.locator('#home-actions');
    const incomplete=actions.locator('[data-home-incomplete]');
    const waiting=actions.locator('[data-home-task="waiting"]');
    if(scenario==='empty'){
      await page.locator('#home-next-post').waitFor();
      await page.waitForLoadState('networkidle');
      assert.ok(reads.includes('/api/planner/state'));
      assert.deepEqual(reads.filter(path=>path.startsWith('/api/providers/')),[]);
      assert.equal(await actions.isVisible(),false);
      assert.equal(await actions.locator('[data-home-task]').count(),0);
      assert.equal(await incomplete.count(),0);
    } else {
      await incomplete.waitFor();
      assert.equal(historyReads(),1);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.equal(await waiting.count(),0);
      const [retry]=await Promise.all([
        page.waitForRequest(origin+history),actions.locator('[data-home-refresh]').click()
      ]);
      if(scenario==='navigate'){
        assert.equal(await actions.getAttribute('aria-busy'),'true');
        assert.equal(await waiting.count(),0);
        // Keep the tab and JS heap alive: a reload would hide a stale render or focus bug.
        await page.evaluate(()=>{location.hash='drafts';});
        const create=page.locator('.create-post[data-action="new-draft"]');
        await create.waitFor();
        await create.focus();
        const content=await page.locator('#content').evaluateHandle(node=>node.firstElementChild);
        const focus=await page.evaluateHandle(()=>document.activeElement);
        release.resolve();
        const response=await retry.response();
        if(response) await response.finished(); // Leaving Home may also abort the pending read.
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.equal(page.url(),origin+'/#drafts');
        assert.equal(await page.locator('#page-title').textContent(),'Entwürfe');
        assert.equal(await actions.count(),0);
        assert.equal(await content.evaluate(node=>node?.isConnected),true);
        assert.equal(await focus.evaluate(node=>node===document.activeElement&&node.matches('[data-action="new-draft"]')),true);
      } else {
        const response=await retry.response();
        assert.equal(response?.status(),200);
        await waiting.waitFor();
        assert.equal(await incomplete.isVisible(),false);
        assert.equal(await waiting.count(),1);
        assert.match(await waiting.innerText(),/LinkedIn/);
        assert.ok((await waiting.innerText()).includes(title));
        assert.equal(page.url(),origin+'/#home');
      }
      assert.equal(historyReads(),2);
      assert.ok(reads.includes('/api/planner/publications/manual'));
      assert.deepEqual(reads.filter(path=>path.startsWith('/api/providers/')&&![history,linkedin].includes(path)),[]);
    }
    assert.equal(context.pages().length,1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    console.log(width,'Home',scenario,'passed');
  } finally {
    release.resolve();
    await context.close();
    DB.sql.close();
  }
}

const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
const realFetch=globalThis.fetch,external=[];
globalThis.fetch=async()=>{external.push('Unexpected Worker network call');throw Error('Offline');};
try {
  for(const width of [320,390,1440]) {
    for(const scenario of ['empty','retry','navigate']) await check(browser,width,scenario);
  }
  await check(browser,390,'partial');
  assert.deepEqual(external,[]);
} finally { globalThis.fetch=realFetch; await browser.close(); }
