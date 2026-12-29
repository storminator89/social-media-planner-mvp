// Run after npm run build. A real, isolated Worker handles every save and channel status read.
// No OAuth, publishing request or network access is expected from the composer.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {D1TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',owner='alice',timezone='Europe/Berlin';
const title='Siebdruck in der offenen Werkstatt';
const base='Am Samstag drucken wir eigene Motive auf Stoff. Bringt eine helle Tasche mit!';
const threads='Ein Samstag voller Farbe! Wer möchte mit uns die erste Tasche bedrucken?';
const reddit='Was hat euch beim ersten Siebdruck geholfen? Wir probieren es am Samstag aus.';
const previous='Neue Termine für den Herbstmarkt';
const appointment='2032-05-15T08:30:00.000Z';

async function seed(DB,scheduled,draft) {
  for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repository=new PlannerRepository(DB);
  const stage=scheduled?'planned':'draft';
  const earlier=scheduled?'2032-05-15T07:00:00.000Z':null;
  const posts=[{id:'market',stage,body:previous,scheduleBinding:null,timezone,scheduledAt:earlier,
    variants:[{id:'market-x',channelId:'x',inheritsBody:true,format:'post',status:stage,scheduledAt:earlier,mediaIds:[],timezone}]}];
  const scheduledAt=scheduled?appointment:null;
  if(scheduled||draft) posts.push({id:'workshop',stage,title,body:base,scheduleBinding:null,timezone,scheduledAt,
    variants:(draft?['reddit','x']:['threads','reddit','x']).map(channelId=>({id:'workshop-'+channelId,channelId,format:'post',mediaIds:[],
      body:channelId==='reddit'?reddit:base,inheritsBody:channelId!=='reddit',status:stage,timezone,scheduledAt}))});
  await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:CHANNELS.map(({id,name,color})=>({id,name,color,platform:id,postingSchedule:null})),posts});
  return repository;
}

async function check(browser,width,{conflict=false,scheduled=false,autosave=false,plan=''}={}) {
  const draft=plan==='existing',calendar=plan==='hour'||plan==='day';
  const stage=scheduled||plan?'planned':'draft';
  let instant=scheduled?appointment:null,zone=timezone;
  const DB=new D1TestAdapter();
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:900},serviceWorkers:'block'});
  const page=await context.newPage();
  const errors=[],saves=[],release=Promise.withResolvers();
  const releaseWorkspace=Promise.withResolvers(),order=[];
  const delayedWorkspace=request=>autosave && request.method()==='PUT' &&
    request.url().startsWith(origin+'/api/planner/workspaces/') && request.postDataJSON().payload.variantTexts.threads===threads;
  const configured=width!==320;
  const env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin};
  if(configured) Object.assign(env,{
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
    TAKT_THREADS_CLIENT_ID:'91827364',TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',TAKT_THREADS_PUBLISHING_ENABLED:'true',
    TAKT_REDDIT_CLIENT_ID:'32817364',TAKT_REDDIT_CLIENT_SECRET:'fixture-reddit-secret',TAKT_REDDIT_PUBLISHING_ENABLED:'true',
    TAKT_REDDIT_USER_AGENT:'web:takt.test:v1.0 (by /u/tester)'});
  page.setDefaultTimeout(7500);
  page.on('pageerror',error=>errors.push(error.message));
  try {
    const repository=await seed(DB,scheduled,draft);
    globalThis.fetch=async()=>{errors.push('Unexpected Worker provider call'); throw Error('offline');};
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin) { errors.push(url.origin); return route.abort(); }
      if(url.pathname.startsWith('/api/providers/') && request.method()!=='GET') {
        errors.push(request.method()+' '+url.pathname);
        return route.abort();
      }
      if(delayedWorkspace(request)) {
        order.push('autosave');
        await releaseWorkspace.promise;
      }
      if(url.pathname==='/api/planner/state' && request.method()==='PUT') {
        order.push('planner');
        saves.push(request.postDataJSON());
        await release.promise;
      }
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(delayedWorkspace(request) && response.ok) order.push('confirmed');
      if(url.pathname.endsWith('/discard') && request.method()==='POST' && response.ok) order.push('closed');
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });

    const capture=async step=>{
      if(plan) {
        const directory=process.env.SOCIAL_QA_PLAN_SCREENSHOTS||process.env.SOCIAL_QA_SCREENSHOTS;
        if(directory && plan==='manual' && !autosave && step==='editor' && width!==320) {
          await page.locator('#post-text').blur();
          await page.locator('#composer-appointment').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
          await page.mouse.move(0,0);
          await page.screenshot({path:join(directory,'takt-plan-review-'+width+'.png'),animations:'disabled'});
        }
        return;
      }
      if(!autosave && !conflict && process.env.SOCIAL_QA_SCREENSHOTS) await page.screenshot({
        path:join(process.env.SOCIAL_QA_SCREENSHOTS,'takt-compose-'+width+'-'+(scheduled?'planned-':'')+step+'.png'),animations:'disabled'});
    };
    const fits=async selector=>{
      const overflow=await page.evaluate(selector=>[document.documentElement,...document.querySelectorAll(selector)]
        .filter(el=>el.offsetWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.className),selector);
      assert.deepEqual(overflow,[],width+'px '+selector);
    };
    const initialView=scheduled?'queue':calendar?'calendar':width===390&&!draft?'home':'drafts';
    const initial=origin+'/#'+initialView;
    await page.goto(initial);
    await page.locator('body[data-planner-view='+initialView+']').waitFor();
    const composer=page.locator('#composer[open]');
    const review=composer.locator('#review-delivery');
    const date=composer.locator('#post-date'),time=composer.locator('#post-time');
    const checkLabel=async planned=>assert.equal(await composer.locator('#review-delivery-label').textContent(),
      planned?'Planen & prüfen':'Zum Versand');
    const berlinInstant=local=>page.evaluate(value=>new Date(value).toISOString(),local);
    if(scheduled) {
      await page.locator('#queue-status').selectOption('all');
      await page.locator('.agenda-post[data-post-id=workshop]').click();
      assert.equal(await composer.locator('#post-date').inputValue(),appointment.slice(0,10));
      assert.equal(await composer.locator('#post-time').inputValue(),'10:30');
      await composer.locator('#composer-actions > summary').click();
      await composer.locator('#continue-composer').check();
      await composer.locator('#composer-actions > summary').click();
    } else if(draft) {
      await page.locator('.post-card[data-post-id=workshop]').click();
      await checkLabel(false);
      // Add a new variant to an existing draft and only change its suggested hour.
      const channel=composer.locator('#composer-channels input[value=threads]');
      assert.equal(await channel.isChecked(),false);
      await channel.check();
      await checkLabel(false);
      const day=await date.inputValue();
      await time.fill('13:45');
      await checkLabel(true);
      instant=await berlinInstant(day+'T13:45');
    } else {
      if(calendar) {
        const hourly=plan==='hour';
        await page.locator('#calendar-display > summary').click();
        await page.locator(hourly?'[data-range=day]':'[data-range=week]').click();
        await page.locator('#next').click();
        const slot=page.locator(hourly?'[data-calendar-hour="13:00"]':'.day-create[data-new-date]:visible').first();
        const day=await slot.getAttribute(hourly?'data-calendar-day':'data-new-date');
        const localTime=hourly?'13:00':'10:00';
        await slot.click();
        assert.equal(await date.inputValue(),day);
        assert.equal(await time.inputValue(),localTime);
        instant=await berlinInstant(day+'T'+localTime);
        if(!hourly) {
          // A calendar appointment must not carry over to an unrelated new post.
          await checkLabel(true);
          await composer.locator('[data-action=close-composer]').click();
          await composer.waitFor({state:'hidden'});
          await page.locator('.create-post').click();
          await checkLabel(false);
          await composer.locator('[data-action=close-composer]').click();
          await composer.waitFor({state:'hidden'});
          await slot.click();
        }
      } else {
        if(width===1440) await page.locator('#search').fill('Herbstmarkt');
        await page.locator('.create-post').click();
      }
      await composer.waitFor();
      await checkLabel(calendar);
      if(initialView!=='drafts') await composer.locator('#composer-channels input[value=instagram]').uncheck();
      assert.ok(await review.isHidden() || await review.isDisabled(),'No delivery action without a channel');
      for(const channel of ['threads','reddit','x']) await composer.locator('#composer-channels input[value='+channel+']').check();
      await checkLabel(calendar);
      await composer.locator('#post-title').fill(title);
      await composer.locator('#post-text').fill(base);
      await composer.locator('#text-tab-reddit').click();
      await composer.locator('#post-text').fill(reddit);
      if(plan==='manual') {
        await date.fill('2032-05-15');
        await checkLabel(true);
        await time.fill('10:30');
        instant=appointment;
        if(autosave) {
          zone='America/New_York';
          await composer.locator('#post-zone').selectOption(zone);
          instant='2032-05-15T14:30:00.000Z';
        }
      }
    }
    await composer.locator('#text-tab-threads').click();
    await Promise.all([autosave?page.waitForRequest(delayedWorkspace):null,composer.locator('#post-text').fill(threads)]);
    await review.waitFor();
    assert.equal(await review.getAttribute('type'),'button');
    assert.equal(await review.isEnabled(),true);
    await checkLabel(stage==='planned');
    if(plan==='manual' && width===320) {
      // In Berlin this local hour does not exist. Keep the editor open for correction.
      await date.fill('2032-03-28');
      await time.fill('02:30');
      await review.click();
      await composer.locator('#form-errors',{hasText:/Zeitumstellung/}).waitFor();
      assert.equal(page.url(),initial);
      assert.equal(saves.length,0);
      assert.equal((await repository.load(owner)).revision,1);
      assert.equal(await composer.locator('#post-text').inputValue(),threads);
      await date.fill('2032-05-15');
      await time.fill('10:30');
      await checkLabel(true);
    }
    if(width<=390) {
      // The appointment and review stay on one row above the two save buttons.
      const {appointmentTop,reviewTop,labelLines}=await review.evaluate(button=>{
        const range=document.createRange();
        range.selectNodeContents(button.querySelector('#review-delivery-label'));
        return {appointmentTop:document.querySelector('#edit-composer-schedule').offsetTop,
          reviewTop:button.offsetTop,labelLines:range.getClientRects().length};
      });
      assert.equal(appointmentTop,reviewTop,width+'px footer wraps to a third row');
      assert.equal(labelLines,1,width+'px review label wraps');
    }
    await fits('#composer,.composer-footer,.save-actions,#review-delivery');
    await capture('editor');

    // Hold the first write until both clicks land. A late save must not close the editor early.
    const saveRequest=request=>request.url()===origin+'/api/planner/state' && request.method()==='PUT';
    if(autosave) {
      // The separate working copy is still being written when the user asks for delivery.
      await review.dblclick();
      assert.ok(await review.isDisabled());
      assert.deepEqual(order,['autosave']);
      assert.equal(saves.length,0);
      assert.equal((await repository.load(owner)).revision,1);
    }
    const [request]=await Promise.all([page.waitForRequest(saveRequest),
      autosave?releaseWorkspace.resolve():review.dblclick()]);
    assert.ok(await review.isDisabled());
    assert.equal(saves.length,1);
    assert.equal(page.url(),initial);
    const before=await repository.load(owner);
    assert.equal(before.posts.length,scheduled||draft?2:1);
    assert.equal(before.revision,1);
    if(conflict) {
      // A second tab changes the planner before the first tab's save reaches D1.
      before.posts[0].body='Der Herbstmarkt beginnt eine Stunde früher.';
      await repository.save(owner,before);
    }
    release.resolve();
    const response=await request.response();
    if(conflict) {
      assert.equal(response.status(),409);
      await composer.locator('#form-errors').waitFor();
      assert.equal(page.url(),initial);
      assert.equal(await composer.locator('#post-text').inputValue(),threads);
      assert.equal(await composer.locator('#post-title').inputValue(),title);
      assert.equal(await page.locator('[data-queue-delivery-post]').count(),0);
      const after=await repository.load(owner);
      assert.equal(after.posts.length,1);
      assert.equal(after.posts[0].body,before.posts[0].body);
      assert.equal(saves.length,1);
      assert.deepEqual(errors,[]);
      console.log(width,'px concurrent save rejected, editor and input preserved');
      return;
    }
    assert.equal(response.status(),200);
    await composer.waitFor({state:'hidden'});
    await page.waitForURL(origin+'/#queue');
    assert.equal(await page.locator('#queue-status').inputValue(),stage);
    assert.equal(await page.locator('#search').inputValue(),'');
    const added=saves[0].posts.find(post=>post.id!=='market');
    assert.ok(added);
    const postId=added.id;
    if(scheduled||draft) assert.equal(postId,'workshop');
    const group=page.locator('[data-queue-delivery-post="'+postId+'"]');
    const checkSaved=async(revision,text)=>{
      const state=await repository.load(owner);
      assert.equal(state.revision,revision);
      assert.equal(state.posts.length,2);
      assert.equal(state.posts.find(item=>item.id==='market').body,previous);
      const post=state.posts.find(item=>item.id===postId);
      assert.equal(post.title,title);
      assert.equal(post.body,base);
      assert.equal(post.stage,stage);
      assert.equal(post.scheduledAt,instant);
      assert.equal(post.timezone,zone);
      assert.equal(post.variants.length,3);
      assert.deepEqual(Object.fromEntries(post.variants.map(item=>[item.channelId,[item.body,item.inheritsBody]])),
        {threads:[text,false],reddit:[reddit,false],x:[base,true]});
      assert.ok(post.variants.every(item=>item.status===stage && item.scheduledAt===instant && item.timezone===zone));
      for(const provider of ['threads','reddit']) {
        const attribute=configured?'data-queue-connect':'data-queue-handoff';
        const button=group.locator('['+attribute+'="'+postId+'"][data-queue-delivery-channel='+provider+']');
        await button.waitFor();
        if(configured) assert.equal(await button.getAttribute('data-revision'),String(revision));
      }
      await group.locator('[data-queue-x="'+postId+'"]').waitFor();
      // The async journal and login status reads may replace the focused button.
      await page.waitForFunction(id=>document.activeElement?.matches('[data-queue-delivery-channel]') &&
        document.activeElement.closest('[data-queue-delivery-post]')?.dataset.queueDeliveryPost===id,postId);
      assert.ok(await group.evaluate(el=>{
        const {top,bottom}=el.ownerDocument.activeElement.getBoundingClientRect();
        return top>=0 && bottom<=innerHeight;
      }));
      assert.equal(context.pages().length,1);
      assert.equal(saves.length,revision-1);
      await fits('.channel-queue,.queue-draft-row,.queue-delivery-actions,.queue-delivery-action');
    };
    await checkSaved(2,threads);
    if(autosave) assert.deepEqual(order,['autosave','confirmed','planner','closed']);
    if(process.env.SOCIAL_QA_SCREENSHOTS) {
      if(await page.locator('#toast').isVisible()) await page.locator('#toast-close').click();
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    }
    await capture('queue');
    if(width===1440 && stage==='draft') {
      // Opening the exact saved draft and editing its variant must update that same row.
      await page.locator('.queue-post-title[data-post-id="'+postId+'"]').click();
      await composer.locator('#text-tab-threads').click();
      const edited=threads+' Wir starten um zehn.';
      await composer.locator('#post-text').fill(edited);
      await review.press('Enter');
      await composer.waitFor({state:'hidden'});
      await checkSaved(3,edited);
    }
    assert.deepEqual(errors,[]);
    console.log(width,'px',plan||'default','composer into '+stage+' Queue, exact row focused, no OAuth or publish',
      autosave?'(autosave in flight)':configured?'(login available)':'(manual fallback)');
  } finally { releaseWorkspace.resolve(); release.resolve(); await context.close(); DB.sql.close(); }
}

const nativeFetch=globalThis.fetch;
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  for(const width of [320,390,1440]) await check(browser,width,{plan:'manual'});
  await check(browser,390,{plan:'manual',autosave:true});
  await check(browser,390,{plan:'existing'});
  await check(browser,390,{plan:'hour'});
  await check(browser,1440,{plan:'day'});
  for(const width of [320,390,1440]) await check(browser,width);
  await check(browser,1440,{scheduled:true});
  await check(browser,390,{conflict:true});
  await check(browser,390,{autosave:true});
} finally { globalThis.fetch=nativeFetch; await browser.close(); }
