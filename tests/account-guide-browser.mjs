// Run after npm run build. A local Worker with no provider credentials serves the entire page.
// Clipboard calls are intercepted in the browser. OAuth, writes and external traffic are forbidden.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {D1TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',api='/api/providers/',screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const providers=['instagram','facebook','linkedin','youtube','x','mastodon','bluesky','threads','tiktok','pinterest','reddit'];
const callback=id=>origin+api+(id==='facebook'?'meta':id)+'/oauth/callback';

async function check(browser,width){
  const DB=new D1TestAdapter(),env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin};
  const context=await browser.newContext({locale:'de-DE',viewport:{width,height:width===1440?980:860},serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],reads=[],copies=[];
  page.setDefaultTimeout(7500);
  page.on('pageerror',error=>errors.push(error.message));
  try{
    for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    await page.addInitScript(()=>{
      window.clipboardAttempts=[];
      window.denyClipboard=false;
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{
        window.clipboardAttempts.push(text);
        if(window.denyClipboard) throw new DOMException('Clipboard blocked','NotAllowedError');
      }}});
    });
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname;
      if(url.origin!==origin || request.method()!=='GET' || /\/(start|callback|disconnect|refresh|publish|submit)$/.test(path)){
        errors.push(request.method()+' '+url.origin+path);
        return route.abort();
      }
      if(path.startsWith(api)) reads.push(path);
      const response=await worker.fetch(new Request(url,{headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':'alice'}}),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });

    const ready=page.locator('#connections-panel[aria-busy=false] [data-connection-refresh][aria-disabled=false]');
    const trigger=page.locator('[data-account-guide]');
    const dialog=page.locator('dialog#account-guide[open]');
    const provider=id=>dialog.locator('button[data-guide-provider="'+id+'"]');
    const address=index=>dialog.locator('textarea[data-guide-address="'+index+'"]');
    const copy=index=>dialog.locator('[data-guide-copy="'+index+'"]');
    const technical=dialog.locator('[data-guide-technical]');
    const reveal=async()=>{
      if(!await technical.evaluate(node=>node.open)) await technical.locator('summary').press('Enter');
      assert.ok(await technical.evaluate(node=>node.open));
      await address(0).waitFor();
    };
    const focused=element=>element.evaluate(node=>document.activeElement===node);
    const fits=async label=>{
      const overflow=await dialog.evaluate(root=>{
        const nodes=[document.documentElement,root,...root.querySelectorAll('button,summary,details,[data-guide-address]')];
        return nodes.filter(node=>{
          const rect=node.getBoundingClientRect();
          // Both public URLs must wrap fully, including the longer Mastodon writing callback.
          return rect.width && (rect.left<-.5 || rect.right>innerWidth+.5 ||
            node.scrollWidth>node.clientWidth+1 || node instanceof HTMLTextAreaElement && node.scrollHeight>node.clientHeight+1);
        }).map(node=>node.id||node.tagName+' '+node.textContent.trim().slice(0,55));
      });
      assert.deepEqual(overflow,[],width+'px '+label);
      assert.ok(await dialog.evaluate(node=>node.contains(document.activeElement)),'Keyboard focus left the modal');
    };
    const capture=async name=>{
      if(!screenshots) return;
      mkdirSync(screenshots,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.mouse.move(0,0);
      await page.screenshot({path:join(screenshots,'takt-guide-'+name+'-'+width+'.png'),animations:'disabled'});
    };
    const copyAddress=async(index,value,{denied=false}={})=>{
      const field=address(index);
      assert.equal(await field.inputValue(),value);
      assert.equal(await field.evaluate(node=>node.readOnly),true);
      // The DOM is not the source of truth, even for the manual fallback.
      await field.evaluate(node=>{node.value='https://wrong.example/not-a-callback';});
      await page.evaluate(blocked=>{window.denyClipboard=blocked;},denied);
      copies.push(value);
      await copy(index).click();
      await page.waitForFunction(count=>window.clipboardAttempts.length>=count,copies.length);
      assert.deepEqual(await page.evaluate(()=>window.clipboardAttempts),copies);
      const feedback=dialog.locator('[data-guide-feedback="'+index+'"]');
      await feedback.filter({hasText:denied?'Adresse markiert':'Adresse kopiert'}).waitFor();
      assert.equal(await field.inputValue(),value);
      if(denied){
        await page.waitForFunction(value=>{
          const input=document.activeElement;
          return input instanceof HTMLTextAreaElement && input.value===value &&
            input.selectionStart===0 && input.selectionEnd===value.length;
        },value);
        assert.ok(await focused(field));
      }
    };
    const open=async(keyboard=true)=>{
      if(keyboard) await trigger.press('Enter');
      else await trigger.click();
      await dialog.waitFor();
      await dialog.locator('button[data-guide-state=loading]').first().waitFor({state:'hidden'});
      const ids=await dialog.locator('button[data-guide-provider]').evaluateAll(nodes=>nodes.map(node=>node.dataset.guideProvider));
      assert.deepEqual(ids.sort(),[...providers].sort());
      for(const id of providers) assert.equal(await provider(id).getAttribute('data-guide-state'),id==='x'?'manual':'setup',id);
      assert.ok(await focused(provider('instagram')));
      assert.ok(!await technical.evaluate(node=>node.open));
      await fits('list');
    };

    await page.goto(origin+'/#connections');
    await ready.waitFor();
    assert.ok(reads.includes(api+'social/readiness'));
    const baseline=reads.length;
    await open(false);
    if(width===390) await capture('list');
    for(const id of providers){
      if(id==='instagram'||id==='mastodon') await provider(id).click();
      else await provider(id).press('Enter');
      await dialog.locator('[data-guide-detail="'+id+'"] #guide-name:focus').waitFor();
      const back=dialog.locator('[data-guide-back]');
      assert.equal(await back.isVisible(),width<=760);
      await fits(id);
      if(id==='instagram' && width===390) await capture('instagram');
      if(id==='mastodon' && width===1440) await capture('mastodon');
      await reveal();
      await fits(id+' technical details');
      assert.equal(await dialog.locator('textarea[data-guide-address]').count(),id==='mastodon'?2:1);
      assert.equal(await address(0).inputValue(),callback(id));
      const prefix=id==='facebook'?'META':id.toUpperCase();
      assert.ok((await technical.textContent()).includes('TAKT_'+prefix+'_'));
      if(id==='instagram'){
        assert.equal(await dialog.locator('[data-guide-route=direct]').getAttribute('aria-pressed'),'true');
        await copyAddress(0,callback(id));
        await dialog.locator('[data-guide-route=facebook]').click();
        assert.equal(await dialog.locator('[data-guide-route=facebook]').getAttribute('aria-pressed'),'true');
        await reveal();
        assert.match(await technical.textContent(),/TAKT_META_CONFIGURATION/);
        assert.doesNotMatch(await technical.textContent(),/TAKT_INSTAGRAM_CLIENT_ID/);
        await copyAddress(0,callback('facebook'),{denied:true});
        await dialog.locator('[data-guide-route=direct]').press('Enter');
        await reveal();
        assert.equal(await address(0).inputValue(),callback('instagram'));
        await fits('Instagram direct');
      }
      if(id==='mastodon'){
        await copyAddress(0,callback(id));
        await copyAddress(1,origin+api+'mastodon/publishing/oauth/callback',{denied:true});
      }
      if(await back.isVisible()){
        await back.press('Enter');
        await provider(id).waitFor();
        assert.ok(await focused(provider(id)),'Missing return focus for '+id);
      }
    }
    assert.equal(reads.length,baseline,'Viewing instructions and copying must not re-read account data');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.ok(await focused(trigger));

    await open();
    await provider('threads').click();
    const [response]=await Promise.all([page.waitForResponse(origin+api+'social/readiness'),
      dialog.locator('[data-guide-refresh]').click()]);
    assert.equal(response.status(),200);
    await ready.waitFor();
    assert.ok(reads.length>baseline);
    await dialog.locator('[data-guide-account]').waitFor();
    await reveal();
    assert.equal(await address(0).inputValue(),callback('threads'));
    await fits('refreshed account');
    await dialog.locator('[data-guide-account]').click();
    await dialog.waitFor({state:'hidden'});
    await page.locator('[data-account-row=threads] :focus').waitFor();
    await open();
    await dialog.locator('[data-guide-close]').click();
    await dialog.waitFor({state:'hidden'});
    assert.ok(await focused(trigger));
    assert.equal(page.url(),origin+'/#connections');
    assert.equal(context.pages().length,1);
    assert.deepEqual(await page.evaluate(()=>window.clipboardAttempts),copies);
    assert.deepEqual(errors,[]);
    assert.deepEqual(outbound,[]);
    console.log(width,'px account guide, all 11 providers, copy and fallback, keyboard, refresh and focus passed');
  }catch(error){
    console.error(width,page.url(),{errors,outbound,reads});
    throw error;
  }finally{
    await context.close();
    DB.sql.close();
  }
}

const nativeFetch=globalThis.fetch,outbound=[];
globalThis.fetch=async()=>{outbound.push('Unexpected Worker provider request'); throw Error('offline');};
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  for(const width of [320,390,1440]) await check(browser,width);
}finally{
  globalThis.fetch=nativeFetch;
  await browser.close();
}
