// Run after npm run build. Each viewport gets its own in-memory Worker bindings.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',owner='editor',account='synthetic-fixture';
const profilePath='/api/providers/mastodon/oauth/readiness';
const publishingPath='/api/providers/mastodon/publishing/readiness';
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});

async function check(width) {
  const DB=new D1TestAdapter();
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'demo-site',TAKT_SITE_ORIGIN:origin};
  const context=await browser.newContext({locale:'de-DE',viewport:{width,height:900},serviceWorkers:'block'});
  const errors=[],reads=[];
  let mode='linked';
  try {
    for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',err=>errors.push(err.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin) {errors.push(url.origin); return route.abort();}
      if(url.pathname.startsWith('/api/providers/mastodon/')) {
        // The calendar reads past deliveries when opening or updating a post.
        if(request.method()==='GET'&&!url.search&&url.pathname==='/api/providers/mastodon/publishing/history')
          return route.fulfill({json:{receipts:[],hasMore:false}});
        if(request.method()!=='GET'||url.search||![profilePath,publishingPath].includes(url.pathname)) {
          errors.push(request.method()+' '+url.pathname);
          return route.abort();
        }
        reads.push(url.pathname);
        if(mode==='unavailable') return route.fulfill({status:503,json:{error:'fixture'}});
        return route.fulfill({json:url.pathname===profilePath ?
          {provider:'mastodon',instance:'https://kanoa.de',scope:'profile',canPublish:false,phase:'linked',account} :
          {phase:'linked',canStart:false,canPublish:mode==='linked',account,expired:mode==='expired'}});
      }
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });

    await page.goto(origin+'/#calendar');
    const filter=page.locator('#channel-filter');
    await filter.locator('option[value=mastodon]').waitFor({state:'attached'});
    assert.equal(await page.locator('#planning-channel-count').textContent(),String(CHANNELS.length));
    assert.deepEqual(await filter.locator('option').evaluateAll(options=>options.map(o=>o.value)),['all',...CHANNELS.map(c=>c.id)]);
    await page.locator('#planning-filters > summary').click();
    await page.locator('#network-lens button[value=mastodon]').click();
    await page.keyboard.press('Escape');
    assert.equal(await filter.inputValue(),'mastodon');
    const composer=page.locator('#composer'),draft='Synthetic Mastodon draft '+width;
    async function verifyStatus(summary,detail) {
      const notice=composer.locator('[data-mastodon-summary]');
      await notice.filter({hasText:summary}).waitFor();
      assert.equal(await notice.textContent(),summary);
      assert.deepEqual(reads.splice(0).sort(),[profilePath,publishingPath]);
      assert.deepEqual(await composer.locator('#composer-channels input:checked').evaluateAll(nodes=>nodes.map(node=>node.value)),['mastodon']);
      await composer.locator('#composer-actions > summary').click();
      const status=composer.locator('[data-mastodon-status]');
      await status.waitFor();
      assert.match(await status.textContent(),detail);
      assert.equal(await composer.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
      await composer.locator('#composer-actions > summary').click();
    }
    await page.locator('.create-post').click();
    await page.locator('#post-text').fill(draft);
    await verifyStatus('Versandzugriff bestätigt · separat senden',/Profilzugriff bestätigt.*@synthetic-fixture.*Versandzugriff bestätigt.*Versand separat bestätigen/);
    await page.locator('#save-draft').click();
    await composer.waitFor({state:'hidden'});
    const repo=new PlannerRepository(DB);
    const saved=(await repo.load(owner)).posts;
    assert.equal(saved.length,1);
    assert.equal(saved[0].stage,'draft');
    assert.equal(saved[0].body,draft);
    assert.deepEqual(saved[0].variants.map(item=>item.channelId),['mastodon']);

    // Reopen the persisted post from a fresh page to exercise the actual planner projection.
    await page.goto('about:blank');
    await page.goto(origin+'/#drafts');
    const open=page.locator('[data-post-id="'+saved[0].id+'"]:visible').first();
    for(const [phase,summary,detail] of [
      ['expired','Versandzugriff abgelaufen',/Profilzugriff bestätigt.*Versandzugriff abgelaufen/],
      ['unavailable','Status nicht verfügbar',/Profilstatus nicht verfügbar.*Veröffentlichungsstatus nicht verfügbar/]
    ]) {
      mode=phase;
      await open.click();
      assert.equal(await page.locator('#post-text').inputValue(),draft);
      await verifyStatus(summary,detail);
      await composer.locator('[data-action=close-composer]').click();
      await composer.waitFor({state:'hidden'});
    }
    assert.deepEqual((await repo.load(owner)).posts,saved);
    assert.deepEqual(errors,[]);
    console.log(width,'px Mastodon filter, draft persistence, linked, expired and unavailable status passed');
  } finally {await context.close(); DB.sql.close();}
}

const realFetch=globalThis.fetch;
let providerRequests=0;
globalThis.fetch=async()=>{providerRequests++; throw Error('Provider requests are disabled');};
try {
  for(const width of [320,390,1440])await check(width);
  assert.equal(providerRequests,0);
}
finally {globalThis.fetch=realFetch; await browser.close();}
