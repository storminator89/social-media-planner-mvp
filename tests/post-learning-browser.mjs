// Run after npm run build. In-memory planner with simulated read-only Meta metrics.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {origin} from './ai/weekly-fixture.mjs';
import {learningFixture} from './ai/learning-fixture.mjs';
const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import('../dist/server/index.js');
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
const original=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Live requests disabled')};
try{
  for(const width of [1440,320,480]){
    const context=await browser.newContext({locale:'de-DE',viewport:{width,height:950},serviceWorkers:'block'});
    const fixture=await learningFixture();
    try{
      const page=await context.newPage(),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(7500);
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin!==origin||req.method()!=='GET'&&url.pathname!=='/api/ai/knowledge/learning'){
          errors.push(req.method()+' '+url.pathname);return route.abort();
        }
        const request=new Request(url,{headers:{...await req.allHeaders(),'oai-authenticated-user-id':'alice'},
          method:req.method(),body:req.postDataBuffer()});
        const response=await fixture.route(request)||await worker.fetch(request,fixture.env);
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
      });
      await page.goto(origin+'/performance.html?provider=facebook');
      const goal=page.locator('[data-goal]'),brands=page.locator('.learn-options select'),panel=page.locator('#performance-learning');
      await goal.selectOption('comments');
      await brands.selectOption(fixture.brand);
      await page.locator('[data-enable]').click();
      await page.locator('[data-remove]:visible').waitFor();
      assert.match(await panel.innerText(),/Mit Frage · 16/);
      assert.match(await panel.innerText(),/Aktiv · Kommentare · 30 Tage/);
      if(screenshots){
        mkdirSync(screenshots,{recursive:true});
        await page.screenshot({path:join(screenshots,'learning-'+width+'.png')});
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await page.locator('[data-sort=comments]').click();
      assert.match(await panel.innerText(),/Welche Farben/);
      await brands.selectOption(fixture.other);
      await page.locator('[data-enable]:enabled').waitFor();
      assert.equal(await page.locator('[data-remove]').isVisible(),false);
      await page.locator('#performance-provider').selectOption('instagram');
      await goal.waitFor();
      assert.equal(await goal.locator('option').count(),3);
      await goal.selectOption('reactions');
      assert.match(await panel.innerText(),/Kein Beitrag liegt/);
      await page.locator('#performance-provider').selectOption('facebook');
      await brands.selectOption(fixture.brand);
      await page.locator('[data-remove]:visible').click();
      await page.locator('[data-enable]:enabled').waitFor();
      assert.deepEqual((await (await fixture.request()).json()).rules,{});
      await goal.selectOption('comments');
      await page.locator('[data-enable]').click();
      await page.locator('[data-remove]:visible').waitFor();
      await page.locator('.aid-launch').click();
      await page.locator('.ai-desk [data-knowledge=""]').click();
      await page.locator('.knowledge[open] [data-section=history]:visible').click();
      await page.locator('.knowledge[open] .kn-learning button').click();
      await page.getByText('Noch keine Auswertung für diese Marke aktiviert.').waitFor();
      assert.deepEqual((await (await fixture.request()).json()).rules,{});
      assert.deepEqual(errors,[]);
      console.log(width,'px OK');
    }finally{await context.close();fixture.close()}
  }
}finally{globalThis.fetch=original;await browser.close()}
