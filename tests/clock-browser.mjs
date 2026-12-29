// Exercise the real clock, isolated from external services and persistent data.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example';
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});

async function check(width,mode){
  const DB=new D1TestAdapter(),env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'demo-site',TAKT_SITE_ORIGIN:origin};
  for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const context=await browser.newContext({locale:'de-DE',timezoneId:'Europe/Berlin',viewport:{width,height:900},
    reducedMotion:width<600?'reduce':'no-preference',serviceWorkers:'block'});
  try{
    const page=await context.newPage(),errors=[];
    let workers=0;
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>errors.push(err.message));
    if(mode==='local')await page.addInitScript(()=>{window.Worker=undefined});
    await page.clock.setFixedTime(new Date('2026-12-16T13:00:00Z'));
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin){errors.push(url.origin);return route.abort()}
      if(url.pathname==='/horizon-worker.js'){
        workers++;
        if(mode==='blocked')return route.abort();
      }
      const res=await worker.fetch(new Request(url,{method:req.method(),headers:{...await req.allHeaders(),
        'oai-authenticated-user-id':'editor'},body:req.postDataBuffer()}),env);
      return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
    });

    await page.goto(origin+'/#home');
    const dial=page.locator('.clock-ring'),advice=page.locator('.launch .slot-advice');
    await dial.waitFor();
    assert.equal(await dial.getAttribute('aria-valuenow'),'1080');
    // Sample a strip of sky, away from text and mountains.
    async function light(day){
      await page.waitForFunction(day=>{
        const c=document.querySelector('.landscape canvas');
        if(!c||!c.width||!c.height)return false;
        const data=c.getContext('2d').getImageData(0,0,50,5).data;
        let red=0,green=0;
        for(let i=0;i<data.length;i+=4){red+=data[i];green+=data[i+1]}
        // Noon is colder than twilight, regardless of the phone's higher sun.
        return red>0&&((green-red)/250>10)===day;
      },day);
    }
    await light(false);
    const plan=page.locator('.pad-actions [data-launch=plan]');
    // The hover style replaces the gradient. Keep an opaque base even
    // before the pointer enters so interpolation cannot start at transparent.
    const opaque=()=>plan.evaluate(el=>!getComputedStyle(el).backgroundColor.startsWith('rgba('));
    assert.ok(await opaque());
    await plan.hover();
    assert.ok(await opaque());
    const {x,y,width:w,height:h}=await dial.boundingBox();
    await page.mouse.move(x+6,y+h/2);
    await page.mouse.down();
    await page.mouse.move(x+w/2,y+h-5,{steps:10});
    assert.equal(await dial.getAttribute('aria-valuenow'),'720');
    await light(true);
    // Pause on a past time. The warning must not move the dial under the finger.
    await page.waitForTimeout(170);
    assert.ok(await advice.isHidden());
    await page.mouse.up();
    await advice.waitFor();
    assert.match(await advice.innerText(),/Vergangenheit/);
    await dial.press('Home');
    await dial.press('PageDown');
    await dial.press('End');
    await advice.waitFor({state:'hidden'});
    await light(false);
    assert.equal(await dial.getAttribute('aria-valuenow'),'1425');
    for(const [selector,value] of [['[data-hour]','23'],['[data-minute]','45']]){
      const input=page.locator(selector);
      assert.equal(await input.inputValue(),value);
      assert.ok(await input.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollLeft===0));
    }
    if(mode==='local')assert.equal(workers,0);
    else assert.ok(workers>=1);
    await page.locator((width<600?'.mobile-nav':'.main-nav')+' [data-view=calendar]').click();
    await page.locator('[data-planner-view=calendar]').waitFor();
    await page.waitForFunction(()=>document.querySelector('.panoramic .sky-landscape canvas')?.width>300);
    await page.evaluate(()=>{
      window.scenesDrawn=0;
      const observer=new MutationObserver(records=>{
        for(const record of records)for(const node of record.addedNodes){
          if(node.matches?.('canvas.sky-outgoing'))window.scenesDrawn++;
        }
      });
      observer.observe(document.querySelector('.panoramic .sky-landscape'),{childList:true});
    });
    const nav=width<600?'.mobile-nav':'.main-nav';
    await page.locator(nav+' [data-view=queue]').click();
    await page.locator('[data-planner-view=queue]').waitFor();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.equal(await page.evaluate(()=>window.scenesDrawn),width<600?0:1);
    await page.locator(nav+' [data-view=backlog]').click();
    await page.locator('[data-planner-view=backlog]').waitFor();
    await page.locator('.sky-outgoing').waitFor({state:'detached'});
    assert.equal(await page.locator('.panoramic .sky-landscape canvas').count(),1);
    // Exercise channel-specific shortening in the same Worker, without an
    // external AI account or any provider writes.
    const prompts=[];
    await page.route(origin+'/api/ai/**',route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==='/api/ai/openai')return route.fulfill({json:{connected:true,selected:{text:'demo'},choices:{text:['demo']}}});
      if(path==='/api/ai/knowledge/brands')return route.fulfill({json:{version:1,brands:[]}});
      if(path==='/api/ai/generate'){
        prompts.push(req.postDataJSON());
        return route.fulfill({json:{result:{text:'Neue Fassung für X'}}});
      }
      return route.fallback();
    });
    await page.locator(nav+' [data-view=home]').click();
    const chooser=page.locator('.pad-chooser summary');
    const shortcuts=page.locator('[data-pick-network]:visible');
    await chooser.waitFor();
    assert.equal(await shortcuts.count(),4);
    assert.equal(await page.locator('[data-pick-network][aria-pressed=true]').count(),0);
    await chooser.click();
    const more=page.locator('[data-pad-choice=reddit]');
    await more.click();
    const extra=page.locator('[data-pick-network=reddit]');
    assert.equal(await extra.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('[data-pad-choice]:visible').count(),11);
    assert.ok(await page.locator('.pad-chooser .ui-disclosure-body').evaluate(el=>
      el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth&&el.scrollWidth<=el.clientWidth+1));
    await page.keyboard.press('Escape');
    assert.equal(await more.isVisible(),false);
    assert.equal(await chooser.evaluate(el=>el===document.activeElement),true);
    await extra.click();
    assert.equal(await shortcuts.count(),4);
    const base='Gemeinsame Fassung. '.repeat(16);
    for(const id of ['facebook','x'])await page.locator('[data-pick-network='+id+']').click();
    const pad=page.locator('.write-pad textarea');
    await pad.fill(base);
    assert.match(await page.locator('[data-fix-channel]').innerText(),/X · 40 Zeichen zu lang/);
    await page.locator('[data-fix-channel]').click();
    assert.equal(await pad.evaluate(node=>node.selectionStart),280);
    assert.equal(await page.locator('[data-pad-target=x]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.locator('[data-fit-ai]').click();
    const ai=page.locator('.ai-desk[open]');
    assert.match(await ai.locator('[name=prompt]').inputValue(),/280 Zeichen/);
    assert.equal(prompts.length,0);
    await ai.locator('[data-cmd=generate]').click();
    await ai.locator('[data-cmd=draft]').click();
    assert.equal(prompts.length,1);
    assert.deepEqual(prompts[0].channels,['x']);
    const editor=page.locator('#composer[open]');
    assert.equal(await editor.locator('#post-text').inputValue(),'Neue Fassung für X');
    await editor.locator('#text-tab-base').click();
    assert.equal(await editor.locator('#post-text').inputValue(),base);
    await editor.locator('#text-tab-facebook').click();
    assert.equal(await editor.locator('#post-text').inputValue(),base);
    assert.deepEqual(errors,[]);
    console.log(width,mode,'time, uncut digits, stable drag, daylight and keyboard wrap passed');
  }finally{await context.close();DB.sql.close()}
}
try{
  await check(1440,'worker');
  await check(390,'local');
  await check(320,'blocked');
}finally{await browser.close()}
