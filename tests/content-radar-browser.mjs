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
    const pages=[];
    const fixture=await weeklyFixture({publicTransport:async request=>{
      pages.push(request.url);
      return Response.json({tag_name:'v2.1',body:'Gemeinsam lernen mit dem neuen Kurseditor für Teams.',draft:false,prerelease:false});
    }});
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
        if(url.origin!==origin||!(req.method()==='GET'||(req.method()==='POST'&&['/api/ai/weekly','/api/ai/radar','/api/ai/generate'].includes(url.pathname))||
            (req.method()==='PUT'&&url.pathname==='/api/planner/state'))){
          errors.push(req.method()+' '+url.pathname);return route.abort();
        }
        const request=new Request(url,{method:req.method(),headers:{...await req.allHeaders(),
          'oai-authenticated-user-id':'alice'},body:req.postDataBuffer()??undefined});
        const response=['/api/ai/weekly','/api/ai/radar','/api/ai/generate'].includes(url.pathname)?await fetch(request):await worker.fetch(request,env);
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
      const ui=page.locator('dialog.ed-dialog');
      const home=page.locator('#radar-home');
      await home.getByText('Ziel & Quellen').click();
      await ui.locator('[name=goal]').fill('Kleine Teams für unsere Lernplattform gewinnen');
      await ui.locator('[name=topics]').fill('Kurseditor, Teamwork');
      await ui.locator('[name=audience]').fill('Personalentwicklung');
      await ui.getByRole('button',{name:'Quelle',exact:true}).click();
      await ui.locator('.ed-row select').first().selectOption('release');
      await ui.locator('[name=url]').fill('https://github.com/acme/academy');
      await ui.getByRole('checkbox',{name:'Beim Öffnen der Übersicht täglich prüfen'}).check();
      await capture('radar-config','dialog.ed-dialog');
      await ui.getByRole('button',{name:'Speichern'}).click();
      await ui.locator('.ed-story summary').click();
      assert.equal(pages.length,1);
      assert.equal(calls.length,0);
      await capture('radar-topics','dialog.ed-dialog');
      await ui.getByRole('button',{name:'Ausblenden',exact:true}).click();
      await ui.locator('.ed-empty').waitFor();
      await ui.getByRole('button',{name:'Ausgeblendete Themen'}).click();
      await ui.getByRole('button',{name:'Wiederherstellen'}).click();
      await ui.locator('.ed-empty').waitFor();
      await ui.getByRole('button',{name:'Schließen'}).click();
      await page.reload();
      await home.locator('.ed-highlight').waitFor();
      await capture('radar-briefing','#radar-home');
      assert.equal(pages.length,1);
      await home.getByText('1 Thema').click();
      await ui.getByRole('button',{name:'Wöchentlich vorbereiten'}).click();
      await page.locator('.rp-weekly summary').waitFor();
      await page.locator('[data-network=facebook]').click();
      await page.locator('[name=model]').selectOption(settings.model);
      await page.locator('[data-enable]').click();
      await page.locator('dialog.redplan').waitFor({state:'detached'});
      await page.locator('#weekly-home').getByRole('button',{name:'Vorschläge prüfen'}).click();
      const evidence=page.locator('.rp-results article .rp-evidence').first();
      await evidence.locator('summary').click();
      assert.equal(await evidence.locator('a').getAttribute('href'),'https://github.com/acme/academy/releases/latest');
      await capture('radar-review','dialog.redplan');
      await page.locator('.redplan [data-next]').click();
      await page.locator('body[data-planner-view=calendar]').waitFor();
      await page.locator('dialog.redplan').waitFor({state:'detached'});
      const state=await load();
      assert.equal(state.posts.length,3);
      assert.ok(state.posts.every(p=>p.stage==='draft'&&!p.scheduledAt&&p.tags[0].startsWith('Vorschlag ')));
      assert.equal(calls.length,1);
      assert.deepEqual(errors,[]);
      console.log(width,'px · source, radar, hide, restore, autopilot, evidence, review and draft save passed');
    }finally{await context.close();fixture.close()}
  }
  assert.equal(outbound,0);
}finally{globalThis.fetch=original;await browser.close()}
