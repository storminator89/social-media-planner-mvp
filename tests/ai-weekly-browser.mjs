// Run after npm run build. In-memory planner and intercepted AI transport only.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {origin,settings,weeklyFixture} from './ai/weekly-fixture.mjs';
const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import('../dist/server/index.js');
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
const original=globalThis.fetch;
let outbound=0;
globalThis.fetch=async()=>{outbound++;throw Error('Live requests disabled')};
try{
  for(const width of [320,390,1440]){
    const context=await browser.newContext({locale:'de-DE',timezoneId:settings.zone,viewport:{width,height:940},serviceWorkers:'block'});
    const fixture=await weeklyFixture();
    try{
      const {env,fetch,calls,load}=fixture;
      const errors=[];
      const page=await context.newPage();
      page.setDefaultTimeout(7500);
      page.on('pageerror',error=>errors.push(error.message));
      page.on('dialog',async dialog=>{
        if(!dialog.message().includes('kostenpflichtige Textanfrage'))errors.push('Unerwartete Bestätigung');
        await dialog.accept();
      });
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin!==origin||!(req.method()==='GET'||(req.method()==='POST'&&url.pathname==='/api/ai/weekly')||
            (req.method()==='PUT'&&url.pathname==='/api/planner/state'))){
          errors.push(req.method()+' '+url.pathname);return route.abort();
        }
        const request=new Request(url,{method:req.method(),headers:{...await req.allHeaders(),
          'oai-authenticated-user-id':'alice'},body:req.postDataBuffer()??undefined});
        const response=url.pathname==='/api/ai/weekly'?await fetch(request):await worker.fetch(request,env);
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
      });
      async function capture(tag,selector){
        const target=page.locator(selector);
        assert.equal(await target.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.getBoundingClientRect().right<=window.innerWidth+1),true,tag+' fits '+width);
        if(!screenshots)return;
        mkdirSync(screenshots,{recursive:true});
        await target.screenshot({path:join(screenshots,tag+'-'+width+'.png')});
      }
      await page.goto(origin+'/#home');
      await page.locator('#ai-plan').click();
      await page.locator('.rp-weekly summary').waitFor();
      await page.locator('.rp-brief textarea').fill(settings.prompt);
      await page.locator('[data-network=facebook]').click();
      await page.locator('[name=model]').selectOption(settings.model);
      await page.locator('.rp-slot-check span').first().waitFor();
      assert.equal(await page.locator('.rp-slot-check span').count(),3);
      await capture('weekly-options','dialog.redplan');
      await page.locator('.rp-weekly summary').click();
      await page.locator('[data-enable]').waitFor();
      await page.locator('dialog.redplan').evaluate(dialog=>{dialog.scrollTop=0});
      await capture('weekly-repeat','dialog.redplan');
      await page.locator('[data-enable]').click();
      await page.locator('dialog.redplan').waitFor({state:'detached'});
      await page.locator('#weekly-home').getByText('Vorschläge prüfen').waitFor();
      assert.equal(calls.length,1);
      assert.equal((await load()).posts.length,0);
      await page.reload();
      await page.locator('#weekly-home').getByText('Vorschläge prüfen').waitFor();
      await capture('weekly-home','#weekly-home');
      await page.locator('#weekly-home').getByRole('button',{name:'Vorschläge prüfen'}).click();
      await page.locator('.rp-results article').first().waitFor();
      assert.equal(await page.locator('.rp-results article').count(),3);
      await capture('weekly-review','dialog.redplan');
      await page.locator('.redplan [data-next]').click();
      await page.locator('body[data-planner-view=calendar]').waitFor();
      await page.locator('dialog.redplan').waitFor({state:'detached'});
      const state=await load();
      assert.equal(state.posts.length,3);
      assert.ok(state.posts.every(p=>p.stage==='draft'&&!p.scheduledAt&&p.tags[0].startsWith('Vorschlag ')));
      await page.locator('#ai-plan').click();
      await page.locator('.rp-weekly summary').waitFor();
      await page.locator('.rp-brief textarea').fill('Nächste Ausgabe');
      await page.locator('[data-network=facebook]').click();
      await page.locator('.rp-dates input[type=date]').fill(state.posts.map(p=>p.tags[0].slice(10,20)).sort()[0]);
      await page.locator('.rp-unavailable').first().waitFor();
      assert.equal(await page.locator('.rp-unavailable').count(),3);
      assert.equal(await page.locator('.redplan [data-next]').isDisabled(),true);
      assert.equal(calls.length,1);
      assert.deepEqual(errors,[]);
      console.log(width,'px · explicit opt-in, one charge, refresh, review and draft save passed');
    }finally{await context.close();fixture.close()}
  }
  assert.equal(outbound,0);
}finally{globalThis.fetch=original;await browser.close()}
