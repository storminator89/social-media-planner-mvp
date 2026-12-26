// Run after npm run build. In-memory planner and intercepted comment reads only.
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
globalThis.fetch=async()=>{throw Error('Live requests disabled');};
try{
  for(const width of [480,320,1440]){
    const context=await browser.newContext({locale:'de-DE',timezoneId:settings.zone,viewport:{width,height:910},serviceWorkers:'block'});
    const fixture=await weeklyFixture();
    try{
      const page=await context.newPage(),errors=[];
      const channels=['instagram','facebook','linkedin'];
      const now=Date.now();
      const comment=(id,offset)=>({id,author:'Ada',text:'Antwort '+id,canReply:true,time:new Date(now+offset).toISOString()});
      const data=Object.fromEntries(channels.map(provider=>[provider,[comment('alt',-300000)]]));
      const saved=provider=>page.evaluate(p=>localStorage.getItem('takt.'+p+'.alerts.v1'),provider);
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(12000);
      await page.addInitScript(()=>{
        window.notifications=[];
        window.Notification=class{
          static permission='granted';
          constructor(title){window.notifications.push(title);}
        };
      });
      let failed;
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin!==origin||req.method()!=='GET'){
          errors.push(req.method()+' '+url.pathname);return route.abort();
        }
        if(url.pathname.startsWith('/api/providers/')){
          const provider=url.searchParams.get('provider');
          assert.ok(channels.includes(provider));
          assert.equal(url.pathname,'/api/providers/'+(provider==='linkedin'?'linkedin':'meta')+'/comments');
          if(provider===failed)return route.fulfill({status:503,json:{error:{code:'UNAVAILABLE'}}});
          return route.fulfill({json:{provider,canPublish:true,pages:['Atelier'],
            posts:[{id:'p',title:'Hinter den Kulissen',comments:data[provider]}]}});
        }
        const response=await worker.fetch(new Request(url,{headers:{...await req.allHeaders(),'oai-authenticated-user-id':'alice'}}),fixture.env);
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
      });
      const poll=()=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await page.goto(origin+'/comments.html?provider=facebook');
      const picker=page.locator('#inbox-provider'), toggle=page.locator('[data-comment-alerts]');
      const rows=page.locator('.inbox-comment:visible');
      const select=async provider=>{
        await picker.selectOption(provider);
        await rows.first().waitFor();
        await page.locator('#inbox-refresh:enabled').waitFor();
      };
      for(const provider of channels){
        await select(provider);
        assert.equal(await toggle.getAttribute('aria-pressed'),'false');
        await toggle.click();
        assert.equal(await toggle.getAttribute('aria-pressed'),'true');
      }
      await page.locator('[data-reply]').first().click();
      await page.locator('#inbox-draft').fill('Antwort in Arbeit');
      for(const provider of channels)data[provider].unshift(comment('eins',60000),comment('zwei',60000));
      const baseline=await saved('instagram');
      failed='instagram';
      await poll();
      await page.waitForFunction(()=>window.notifications.length===2);
      assert.equal(await saved('instagram'),baseline);
      failed=null;
      await poll();
      await page.waitForFunction(()=>window.notifications.length===3);
      assert.equal(await page.locator('#comment-notice a').count(),2);
      assert.equal(await page.locator('#inbox-draft').inputValue(),'Antwort in Arbeit');
      assert.equal(await rows.count(),1);
      await page.locator('#inbox-close').click();
      await page.locator('#inbox-only').click();
      assert.equal(await rows.count(),2);
      await page.locator('#comment-notice button').click();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      const overlaps=await page.locator('.inbox-toolbar > :visible').evaluateAll(nodes=>{
        const boxes=nodes.map(node=>node.getBoundingClientRect());
        return boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top));
      });
      assert.equal(overlaps,false,'Toolbar controls overlap at '+width+'px');
      if(screenshots){
        mkdirSync(screenshots,{recursive:true});
        await page.screenshot({path:join(screenshots,'alerts-'+width+'.png')});
      }
      await page.locator('#inbox-query').fill('eins');
      await page.locator('#inbox-read').click();
      await page.getByText('Nur neue · 1',{exact:true}).waitFor();
      await page.locator('#inbox-query').clear();
      assert.equal(await rows.count(),1);
      assert.match(await rows.innerText(),/zwei/);
      await select('facebook');
      await page.locator('#inbox-only').click();
      assert.equal(await rows.count(),2);
      await toggle.click();
      assert.equal(await saved('facebook'),null);
      await select('linkedin');
      await page.reload();
      await select('linkedin');
      await page.locator('#inbox-only').click();
      assert.equal(await rows.count(),1);
      assert.doesNotMatch(await saved('linkedin'),/Ada|eins|zwei|Antwort/);
      assert.deepEqual(errors,[]);
      console.log(width,'px · opt-in, recovery, deduplication, reply draft, filtering and per-channel read status passed');
    }finally{await context.close();fixture.close();}
  }
}finally{globalThis.fetch=original;await browser.close();}
