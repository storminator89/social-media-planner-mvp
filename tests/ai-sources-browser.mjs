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
const github='https://api.github.com/repos/demo/atelier';
globalThis.fetch=async req=>{
  if(req.url===github+'/releases/latest')return Response.json({draft:false,prerelease:false,tag_name:'v1.2',body:'Neue Farben'});
  if(req.url===github+'/contents/docs/start.md?ref=main')return new Response('## Unser Atelier');
  if(req.url==='https://atelier.acme.org/')return new Response('<title>Atelier</title><main>Willkommen</main>',{headers:{'Content-Type':'text/html'}});
  outbound++;throw Error('Live requests disabled');
};
try{
  for(const width of [320,390,1440]){
    const context=await browser.newContext({locale:'de-DE',timezoneId:settings.zone,viewport:{width,height:940},serviceWorkers:'block'});
    const fixture=await weeklyFixture();
    try{
      const {env,send}=fixture;
      const directory=await (await send(undefined,'alice',{},'knowledge/brands')).json();
      const brand=await (await send({action:'create',version:directory.version,name:'Atelier'},'alice',{},'knowledge/brands')).json();
      const docs=async()=> (await (await send(undefined,'alice',{'X-Takt-Brand':brand.brandId},'knowledge')).json()).notes.documents??[];
      const errors=[];
      const page=await context.newPage();
      page.setDefaultTimeout(7500);
      page.on('pageerror',error=>errors.push(error.message));
      page.on('dialog',async dialog=>{
        errors.push('Unerwartete Bestätigung');
        await dialog.accept();
      });
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin!==origin||!(req.method()==='GET'||(req.method()==='POST'&&url.pathname.startsWith('/api/ai/knowledge')))){
          errors.push(req.method()+' '+url.pathname);return route.abort();
        }
        const request=new Request(url,{method:req.method(),headers:{...await req.allHeaders(),
          'oai-authenticated-user-id':'alice'},body:req.postDataBuffer()??undefined});
        const response=await worker.fetch(request,env);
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

      await page.locator('[data-knowledge]').first().evaluate(button=>button.click());
      const editor=page.locator('dialog.knowledge:not(.kn-web)');
      await editor.locator('[data-section=documents]').click();
      await editor.locator('[data-web]').click();
      const dialog=page.locator('dialog.kn-import');
      await dialog.locator('#kn-url').fill('github.com/demo/atelier');
      await dialog.locator('[data-release]').click();
      assert.match(await dialog.locator('#kn-url').inputValue(),/atelier\/releases\/latest$/);
      await dialog.locator('#kn-url').fill('https://atelier.acme.org/\ngithub.com/demo/atelier/blob/main/docs/start.md\nhttps://github.com/demo/atelier/releases/latest\nhttp://example.org/');
      await dialog.locator('[data-fetch]').click();
      await dialog.locator('[data-save]:enabled').waitFor();
      assert.equal(await dialog.locator('.kn-source-head').count(),3);
      assert.equal((await docs()).length,0);
      await capture('source-review','dialog.kn-import');
      await dialog.locator('article').first().locator('input[type=checkbox]').uncheck();
      await dialog.locator('[data-save]').click();
      assert.equal((await docs()).length,0);
      await editor.locator('[data-save]').click();
      await editor.getByText('Gespeichert',{exact:true}).waitFor();
      const stored=await docs();
      assert.equal(stored.length,2);
      assert.ok(stored.every(d=>!d.active));
      assert.ok(stored.some(d=>d.body==='# v1.2\n\nNeue Farben'));
      assert.ok(stored.some(d=>d.body==='## Unser Atelier'));
      await editor.locator('[data-check-sources]').click();
      await page.getByText('2 / 2 geprüft · 0 abweichend').waitFor();
      assert.deepEqual(errors,[]);
      console.log(width,'px · public source review, partial failure, selection, saving and comparison passed');
    }finally{await context.close();fixture.close()}
  }
  assert.equal(outbound,0);
}finally{globalThis.fetch=original;await browser.close()}
