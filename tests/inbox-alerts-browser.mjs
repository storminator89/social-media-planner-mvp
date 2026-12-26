// Run after npm run build. In-memory planner and simulated provider reads, AI drafts and replies.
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
      let failed,combined=false,writes=0,ai=0,replyAccess=false;
      const all=['facebook','instagram','linkedin','youtube','threads','bluesky','mastodon','reddit','x'];
      const messages=[
        ['Nora Becker','Gibt es dafür schon einen Workshop?','Unser neues Programm für den Sommer'],
        ['Lea','Der Blick hinter die Kulissen gefällt mir!','Ein Tag in der Werkstatt'],
        ['Jonas Berg','Wie lange dauert die Einrichtung?','Einfacher planen im Team'],
        ['Ada','Wann kommt der zweite Teil?','Vom Entwurf zum fertigen Reel']
      ];
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(combined&&url.origin===origin){
          if(url.pathname==='/api/ai/status')return route.fulfill({json:{enabled:true,choices:{text:['test']},selected:{text:'test'}}});
          if(url.pathname==='/api/ai/generate'){
            ai++;
            assert.equal(req.postDataJSON().kind,'reply');
            assert.match(req.postDataJSON().prompt,/Locker/);
            assert.match(req.postDataJSON().source,/zweite/);
            return route.fulfill({json:{result:{text:'Morgen geht es weiter!'}}});
          }
          if(url.pathname==='/api/providers/community/comments/reply'){
            assert.equal(replyAccess,true);
            assert.deepEqual(req.postDataJSON(),{provider:'youtube',postId:'p',commentId:'same',text:'Danke!',replyTag:'fresh'});
            writes++;
            return route.fulfill({json:{state:'published'}});
          }
          if(url.pathname==='/api/providers/meta/comments/reply'){
            writes++;
            assert.deepEqual(req.postDataJSON(),{provider:'facebook',postId:'p',commentId:'same',text:'Danke!'});
            return route.fulfill({json:{state:'published'}});
          }
          if(url.pathname.endsWith('/comments')&&req.method()==='GET'){
            const provider=url.searchParams.get('provider'),i=all.indexOf(provider);
            if(i>=4)return route.fulfill({status:409,json:{error:{code:'CHANNEL_CONNECTION_REQUIRED'}}});
            const [author,text,title]=messages[i];
            return route.fulfill({json:{provider,canPublish:i<3||replyAccess,
              posts:[{id:'p',title,link:i===3?'https://www.youtube.com/watch?v=12345678100':null,
              comments:[{...comment('same',-120000*(i+1)),author,text,...(i===3&&replyAccess?{replyTag:'fresh'}:{})}]}]}});
          }
        }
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
      combined=true;
      await page.goto(origin+'/comments.html');
      await page.locator('#inbox-refresh:enabled').waitFor();
      assert.equal(await picker.inputValue(),'all');
      assert.equal(await rows.count(),4);
      assert.match(await rows.first().innerText(),/Nora/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(screenshots){
        await page.waitForTimeout(380);
        await page.screenshot({path:join(screenshots,'combined-'+width+'.png')});
      }
      await rows.nth(3).locator('[data-reply]').click();
      assert.equal(await page.locator('#inbox-send').isVisible(),false);
      assert.equal(await page.locator('#inbox-original').getAttribute('href'),'https://www.youtube.com/watch?v=12345678100');
      await page.locator('#inbox-tone').selectOption({label:'Locker'});
      await page.locator('#inbox-ai').click();
      await page.waitForFunction(()=>document.querySelector('#inbox-draft').value.startsWith('Morgen'));
      await page.locator('#inbox-close').click();
      await rows.nth(3).locator('[data-reply]').click();
      assert.equal(await page.locator('#inbox-draft').inputValue(),'Morgen geht es weiter!');
      await page.locator('#inbox-close').click();
      await rows.first().locator('[data-reply]').click();
      assert.equal(await page.locator('#inbox-draft').inputValue(),'');
      await page.locator('#inbox-draft').fill('Danke!');
      assert.equal(writes,0);
      await page.locator('#inbox-send').click();
      await page.getByText('Antwort veröffentlicht.',{exact:true}).waitFor();
      await page.locator('#inbox-close').click();
      assert.equal(writes,1);
      assert.equal(ai,1);
      await page.reload();
      await page.locator('#inbox-refresh:enabled').waitFor();
      await page.locator('[data-view=done]').click();
      assert.equal(await rows.count(),1);
      assert.match(await rows.first().innerText(),/Nora/);
      await rows.first().locator('[data-done]').click();
      await page.locator('[data-view=open]').click();
      assert.equal(await rows.count(),4);
      replyAccess=true;
      await select('youtube');
      await rows.first().locator('[data-reply]').click();
      await page.locator('#inbox-draft').fill('Danke!');
      assert.equal(await page.locator('#inbox-send').isVisible(),true);
      assert.equal(await page.locator('#inbox-copy').isVisible(),false);
      assert.match(await page.locator('#inbox-target').innerText(),/YouTube.*Öffentlich/);
      if(screenshots)await page.screenshot({animations:'disabled',path:join(screenshots,'direct-'+width+'.png')});
      await page.locator('#inbox-send').click();
      await page.getByText('Antwort veröffentlicht.',{exact:true}).waitFor();
      assert.equal(writes,2);
      assert.deepEqual(errors,[]);
      console.log(width,'px · opt-in, recovery, deduplication, reply draft, filtering and per-channel read status passed');
    }finally{await context.close();fixture.close();}
  }
}finally{globalThis.fetch=original;await browser.close();}
