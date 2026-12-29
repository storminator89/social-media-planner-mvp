// Run after npm run build. All requests use an isolated Worker, SQLite and in-memory storage.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',owner='editor',timezone='Europe/Berlin';
const scheduledAt='2030-01-16T10:30:00.000Z';
const ids=CHANNELS.map(channel=>channel.id);
const symbols=ids.map(id=>'./takt-icons.svg#'+(id==='x'?'x-brand':id)).sort();
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});

async function check(width) {
  const DB=new D1TestAdapter(),env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'demo-site',TAKT_SITE_ORIGIN:origin};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:900},serviceWorkers:'block'});
  const errors=[];
  try {
    for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    await new PlannerRepository(DB).save(owner,{schemaVersion:3,revision:0,settings:{timezone},
      channels:CHANNELS.map(({id,name,color})=>({id,name,color,platform:id,postingSchedule:null})),
      posts:[{id:'one',title:'Atelier',body:'Einladung zum offenen Atelier',stage:'planned',scheduleBinding:null,timezone,scheduledAt,
        variants:ids.map(channelId=>({id:'var-'+channelId,channelId,body:'',inheritsBody:true,
          format:'post',status:'planned',scheduledAt,timezone,mediaIds:[]}))}]});
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',err=>errors.push(err.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin) {errors.push(url.origin); return route.abort();}
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });
    const logos=async locator=>assert.deepEqual(await locator.evaluateAll(uses=>uses.map(use=>use.getAttribute('href')).sort()),symbols);
    const fits=async selector=>{
      const overflow=await page.evaluate(selector=>[document.documentElement,...document.querySelectorAll(selector)]
        .filter(el=>el.offsetWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.className||el.tagName),selector);
      assert.deepEqual(overflow,[],width+'px '+selector);
    };
    const toolbarMenu=async (name,anchor)=>{
      const menu=page.locator('details[data-ui-actions='+name+']');
      const toggle=menu.locator('summary');
      const row=page.locator(anchor).first();
      await row.waitFor();
      await page.waitForLoadState('networkidle');
      // Measure layout independently of the page entrance animation.
      const position=()=>row.evaluate(el=>{
        let y=0;
        for(let node=el;node;node=node.offsetParent)y+=node.offsetTop;
        return y;
      });
      const before=await position();
      await toggle.click();
      await menu.locator('button').first().waitFor();
      await fits('details[data-ui-actions][open] .ui-disclosure-body');
      const after=await position();
      assert.ok(Math.abs(before-after)<2,width+'px '+name+' changed layout from '+before+' to '+after);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Escape');
      assert.equal(await menu.evaluate(el=>el.open),false);
      assert.equal(await toggle.evaluate(el=>document.activeElement===el),true);
    };

    await page.goto(origin+'/#calendar');
    await page.locator('#sidebar-channels [data-channel=youtube]').waitFor({state:'attached'});
    // The global new-post shortcut must never stack another window on a
    // dialog, including dynamically created ones whose focus is on a button.
    await page.keyboard.press('Control+Shift+k');
    await page.locator('.ai-desk[open]').waitFor();
    await page.locator('.ai-desk button:visible').first().focus();
    await page.keyboard.press('n');
    assert.equal(await page.locator('dialog[open]').count(),1);
    assert.equal(await page.locator('#composer').isVisible(),false);
    await page.keyboard.press('Escape');
    await page.locator('.ai-desk[open]').waitFor({state:'hidden'});
    if (width>760) {
      await page.locator('#nav-library > summary').click();
      await page.locator('#planning-goals-title').click();
      await page.locator('#sidebar-channels [data-channel=youtube]').waitFor();
      await page.locator('#nav-library > summary').click();
    }
    await logos(page.locator('#sidebar-channels use'));
    const filter=page.locator('#channel-filter');
    assert.deepEqual(await filter.locator('option').evaluateAll(options=>options.map(o=>o.value)),['all',...ids]);
    const rail=page.locator('#network-lens');
    const track=rail.locator('.lens-track');
    await logos(track.locator('use'));
    const filters=page.locator('#planning-filters > summary');
    assert.equal(await rail.isVisible(),false);
    await filters.click();
    assert.equal(await rail.isVisible(),true);
    await fits('#planning-filters .ui-disclosure-body,.lens-track,.lens-track button');
    await track.locator('button').first().press('ArrowDown');
    assert.equal(await page.evaluate(()=>document.activeElement.value),ids[1]);
    await track.locator('button').first().press('End');
    await page.keyboard.press('Enter');
    assert.equal(await filter.inputValue(),ids.at(-1));
    await track.locator('button').last().press('Home');
    await page.keyboard.press('Enter');
    assert.equal(await filter.inputValue(),'all');
    await page.keyboard.press('Escape');
    assert.equal(await filters.evaluate(el=>document.activeElement===el),true);
    await page.locator('#calendar-date > summary').click();
    await page.locator('#jump-date').fill(scheduledAt.slice(0,10));
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#calendar-date > summary').evaluate(el=>document.activeElement===el),true);
    await page.locator('#calendar-display > summary').click();
    await page.locator('[data-range=week]').click();
    assert.equal(await page.locator('#calendar-display').evaluate(el=>el.open),false);
    await fits('#calendar-toolbar,.view-toolbar,.filter-actions');
    const display=page.locator('#calendar-display > summary');
    await display.click();
    await page.locator('.view-tabs [data-view=list]').click();
    await page.waitForURL(/#list$/);
    assert.ok((await display.textContent()).includes('Liste'));
    await display.click();
    await page.locator('.view-tabs [data-view=calendar]').click();
    await page.waitForURL(/#calendar$/);
    await fits('#calendar-toolbar,.view-toolbar,.filter-actions');
    const post=page.locator('[data-post-id=one]:visible').first();
    await post.waitFor();
    await logos(post.locator('.platform-stack use'));
    await fits('.post-card-head,.platform-stack,.post-card,.sidebar');
    await post.click();
    await page.locator('#composer[open]').waitFor();
    assert.equal(await page.locator('#composer-channels input:checked').count(),ids.length);
    await logos(page.locator('#composer-channels use'));
    await logos(page.locator('#variant-tabs .platform-icon use'));
    assert.equal(await page.locator('[data-action=close-composer] use').getAttribute('href'),'./takt-icons.svg#x');
    await fits('#composer,.composer-body,.channel-choice,#post-title-field,#variant-tabs,.composer-rail');
    const title=page.locator('#post-title');
    assert.ok(await title.isVisible());
    assert.equal(await title.inputValue(),'Atelier');
    for (const id of ['reddit','pinterest','youtube']) {
      await page.locator('#composer-channels input[value='+id+']').uncheck();
    }
    assert.ok(await title.isHidden());
    await page.locator('#composer-channels input[value=youtube]').check();
    assert.ok(await title.isVisible());
    assert.equal(await title.inputValue(),'Atelier');
    await title.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'post-text');
    await page.locator('#text-tab-youtube').click();
    assert.equal(await page.locator('#preview-name').textContent(),'YouTube');
    await page.locator('[data-action=close-composer]').click();
    const discard=page.locator('[data-action=discard-composer]');
    if(await discard.isVisible())await discard.click();
    await page.locator('#composer').waitFor({state:'hidden'});

    await page.locator('#planning-filters > summary').click();
    await track.locator('button[value=youtube]').click();
    assert.equal(await filter.inputValue(),'youtube');
    await post.waitFor();
    await page.keyboard.press('Control+k');
    await page.locator('#planner-search-input').fill('Twitter');
    const result=page.locator('#planner-search-results [aria-selected=true]');
    assert.equal(await result.locator('use').getAttribute('href'),'./takt-icons.svg#x-brand');
    await fits('#planner-search-dialog,#planner-search-results li');
    await page.keyboard.press('Enter');
    await page.waitForURL(/#queue$/);
    assert.equal(await filter.inputValue(),'x');
    await fits('.channel-queue,.agenda-post,.queue-delivery-action');
    await toolbarMenu('queue','.agenda-post');

    // A title entered in the editor must survive a real planner save and re-opening.
    await page.goto(origin+'/#connections');
    await page.locator('[data-account-plan=reddit]').click();
    await title.fill('Öffnungszeiten im Atelier');
    await page.locator('#post-text').fill('Hier findest du uns am Sonntag.');
    await page.locator('#save-draft').click();
    await page.locator('#composer').waitFor({state:'hidden'});
    const saved=(await new PlannerRepository(DB).load(owner)).posts.find(item=>item.stage==='draft');
    assert.equal(saved.title,'Öffnungszeiten im Atelier');
    assert.deepEqual(saved.variants.map(item=>item.channelId),['reddit']);
    await page.waitForURL(/#queue$/);
    assert.equal(await filter.inputValue(),'reddit');
    await page.locator('[data-queue-handoff="'+saved.id+'"][data-queue-delivery-channel="reddit"]').waitFor();
    await page.goto('about:blank');
    await page.goto(origin+'/#drafts');
    await toolbarMenu('drafts','.draft-tile');
    await page.locator('[data-post-id="'+saved.id+'"]:visible').first().click();
    assert.equal(await title.inputValue(),saved.title);
    await page.locator('[data-action=close-composer]').click();

    await page.goto(origin+'/#backlog');
    await page.locator('.backlog-toolbar').waitFor();
    const status=page.locator('#backlog-status');
    assert.equal(await status.isVisible(),width<=760);
    if(width<=760) {
      await status.selectOption('scheduled');
      assert.equal(await status.evaluate(el=>el===document.activeElement),true);
    } else await page.locator('[data-backlog-stage=scheduled]').click();
    assert.equal(await status.inputValue(),'scheduled');
    assert.equal(await page.locator('.backlog-items > li').count(),1);
    await page.locator('[data-backlog-layout=grid]').click();
    await page.locator('.backlog-grid').waitFor();
    assert.equal(await status.inputValue(),'scheduled');
    await fits('.backlog-toolbar,.backlog-layout,.backlog-grid');

    await page.goto(origin+'/studio.html');
    await page.locator('.studio-channel input[value=x]').waitFor({state:'attached'});
    await logos(page.locator('.studio-channel use'));
    await fits('#studio-channels,.studio-channel');
    assert.deepEqual(errors,[]);
    console.log(width,'px calendar, composer, channel filters, search, queue, backlog and Studio passed');
  } finally {await context.close(); DB.sql.close();}
}

const realFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Provider requests are disabled');};
try {for(const width of [1440,1024,768,390,320])await check(width);}
finally {globalThis.fetch=realFetch; await browser.close();}
