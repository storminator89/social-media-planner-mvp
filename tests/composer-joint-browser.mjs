// The local Worker owns the planner and revision checks. Provider reads and
// previews are simulated. No authorization, schedule or send request is allowed.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {D1TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',api='/api/providers/',owner='alice',timezone='Europe/Berlin';
const planner='/api/planner/state',revisionPath='/api/planner/revision';
const history='social/publishing/history',social='social/readiness',meta='meta/oauth/readiness',linkedin='linkedin/oauth/readiness';
const copy={
  facebook:'Am Samstag öffnen wir unser Atelier. Ab 10 Uhr könnt ihr eure eigenen Motive auf Stoff drucken.',
  threads:'Blau oder Koralle? Welche Farbe sollen wir am Samstag zuerst drucken?',
  linkedin:'Am Samstag geben wir einen Einblick in unsere Siebdruckwerkstatt.'
};
const labels={facebook:'Atelier Nord',threads:'@atelier.nord',linkedin:'Lea Neumann'};

function accounts(grant,scenario) {
  const missing=scenario==='login';
  return {
    [meta]:{schemaVersion:1,provider:'meta',stage:'linked',publishingEnabled:true,
      instagramPublishingEnabled:false,canStart:false,canDisconnect:true,
      connection:{...grant,pageId:'202',pageName:labels.facebook,instagramAccountId:null,instagramUsername:null}},
    [linkedin]:{schemaVersion:1,provider:'linkedin',stage:'linked',capabilities:{initiation:false,
      callback:true,tokenExchange:true,accountVerification:true,publishing:true},targetConfirmed:true,
      requiredScopes:['openid','profile','w_member_social'],blockerCodes:[],authorizationUrl:null,
      connection:{...grant,id:'linkedin-atelier',status:'linked',revision:scenario==='replaced'?grant.revision+1:grant.revision},canDisconnect:true},
    [social]:{providers:[
      {provider:'threads',stage:missing?'ready':'linked',publishingEnabled:scenario!=='profile',
        connection:missing?null:{...grant,id:'aa97051e-34ad-41ef-9e03-145a19a1c844',label:labels.threads}},
      ...['pinterest','reddit','tiktok'].map(provider=>({provider,stage:'not_configured',connection:null}))
    ]},
    [history]:{readyProviders:missing?['linkedin']:['linkedin','threads'],receipts:[],hasMore:false},
    'meta/publishing/history':{receipts:[],hasMore:false},
    'meta/publishing/schedule':{enabled:true,runnerReady:true,jobs:[],hasMore:false}
  };
}

async function check(browser,width,scenario='direct') {
  const manual=scenario==='manual',direct=scenario==='direct';
  const three=['login','offline','profile','replaced'].includes(scenario)||direct&&width===1440;
  const channels=['facebook','threads',...(three?['linkedin']:[]),...(manual?['x']:[])];
  const DB=new D1TestAdapter(),env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:860},serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],saves=[],reads=[],previews=[],revisions=[];
  const grant={id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,expiresAtMs:Date.now()+7*86400000};
  const before=accounts(grant),after=accounts(grant,scenario),saveGate=Promise.withResolvers(),historyGate=Promise.withResolvers();
  let saved,slot,manualReview=false;
  try {
    page.setDefaultTimeout(9000);
    page.on('pageerror',error=>errors.push(error.stack||error.message));
    for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const repo=new PlannerRepository(DB);
    await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone},posts:[],
      channels:CHANNELS.map(({id,name,color})=>({id,platform:id,name,color,postingSchedule:null}))});
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      try {
        assert.equal(url.origin,origin);
        if(path.startsWith(api)){
          const endpoint=path.slice(api.length)+url.search;
          if(method!=='GET'){
            assert.equal(method,'POST');
            assert.ok(saved && (direct||manualReview),'Unexpected provider action '+endpoint);
            assert.ok(manualReview||revisions.includes(saved.revision),'Preview before checking the saved revision');
            const body=request.postDataJSON(),provider=body.source?.channelId;
            assert.ok(channels.includes(provider)&&provider!=='x');
            const facebook=provider==='facebook';
            assert.equal(endpoint,(facebook?'meta':provider)+'/publishing/preview');
            const source={postId:saved.posts[0].id,channelId:provider,revision:saved.revision};
            const text=copy[provider],label=labels[provider];
            assert.deepEqual(body,facebook?{source,provider,text,mediaId:null}:{source});
            previews.push(provider);
            const id=facebook?'a'.repeat(64):provider==='threads'?'T'.repeat(43):'L'.repeat(43);
            return route.fulfill({json:{id,provider,text,state:'review',expiresAtMs:Date.now()+300000,...(facebook?
              {media:null,target:{id:'202',label},schedule:slot}:{targetLabel:label,canSchedule:true,...slot})}});
          }
          if(saved)reads.push(endpoint);
          if(saved&&endpoint===history)await historyGate.promise;
          if(saved&&endpoint===meta&&scenario==='offline')return route.fulfill({status:503,json:{error:'unavailable'}});
          if(Object.hasOwn(before,endpoint))return route.fulfill({json:(saved?after:before)[endpoint]});
        }
        if(path===planner&&method==='PUT'){
          saves.push(request.postDataJSON());
          await saveGate.promise;
        }
        if(path===revisionPath&&saved&&scenario==='revision'&&!revisions.length){
          const newer=structuredClone(saved);
          newer.posts[0].variants.find(item=>item.channelId==='threads').body='Der Workshop ist ausgebucht.';
          await repo.save(owner,newer);
        }
        const response=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
          'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
        if(path===planner&&method==='PUT'){
          assert.equal(response.status,200);
          saved=await repo.load(owner);
        }
        const body=Buffer.from(await response.arrayBuffer());
        if(path===revisionPath&&saved){
          assert.equal(method,'GET');
          assert.equal(response.status,200);
          const value=JSON.parse(body);
          assert.deepEqual(Object.keys(value),['revision']);
          revisions.push(value.revision);
        }
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
      } catch(error) {
        errors.push(error.stack||error.message);
        return route.abort();
      }
    });

    await page.goto(origin+'/#drafts');
    await page.locator('body[data-planner-view=drafts] .create-post[data-action=new-draft]').click();
    const composer=page.locator('#composer[open]'),review=composer.locator('#review-delivery');
    const dialog=page.locator('#batch-schedule[open]');
    for(const id of channels){
      await composer.locator('[data-composer-account='+id+'][data-account-state='+(id==='x'?'manual':'ready')+']').waitFor();
      await composer.locator('#composer-channels input[value='+id+']').check();
    }
    await composer.locator('#post-text').fill(copy.facebook);
    for(const id of channels.filter(id=>id==='linkedin'||id==='threads')){
      await composer.locator('#text-tab-'+id).click();
      await composer.locator('#post-text').fill(copy[id]);
    }
    const day=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
    slot={scheduledAt:await page.evaluate(day=>new Date(day+'T10:30').toISOString(),day),timezone};
    await composer.locator('#post-date').fill(day);
    await composer.locator('#post-time').fill('10:30');
    assert.equal(await composer.locator('#review-delivery-label').textContent(),'Planen & prüfen');
    // Hold the save to ensure that the hints in the editor cannot open a
    // preview before D1 has committed the post.
    const [save]=await Promise.all([page.waitForRequest(req=>req.url()===origin+planner&&req.method()==='PUT'),review.click()]);
    assert.ok(await review.isDisabled());
    assert.equal(saves.length,1);
    assert.ok(await dialog.isHidden());
    assert.deepEqual(previews,[]);
    assert.equal((await repo.load(owner)).revision,1);
    const loading=page.waitForRequest(origin+api+history);
    saveGate.resolve();
    assert.equal((await save.response()).status(),200);
    await loading;
    await page.waitForURL(origin+'/#queue');
    assert.ok(await composer.isHidden());
    assert.equal(saved.revision,2);
    assert.equal(saved.posts.length,1);
    const [post]=saved.posts;
    assert.equal(post.body,copy.facebook);
    assert.equal(post.stage,'planned');
    assert.deepEqual(post.variants.map(item=>item.channelId).sort(),[...channels].sort());
    for(const item of post.variants){
      assert.equal(item.body,copy[item.channelId]??copy.facebook);
      assert.equal(item.status,'planned');
      assert.equal(item.scheduledAt,slot.scheduledAt);
      assert.equal(item.timezone,slot.timezone);
    }
    const group=page.locator('[data-queue-delivery-post="'+post.id+'"]');
    const shortcut=group.locator('button[data-queue-batch="'+post.id+'"]');
    assert.ok(await dialog.isHidden());
    assert.deepEqual(previews,[]);
    if(scenario==='interaction')await page.keyboard.press('Tab');
    const lastCheck={profile:api+social,replaced:api+linkedin,revision:revisionPath}[scenario];
    const checked=lastCheck?page.waitForResponse(origin+lastCheck):null;
    const loaded=page.waitForResponse(origin+api+history);
    historyGate.resolve();
    await loaded;
    if(checked)await (await checked).finished();

    async function inspect(ids){
      await dialog.locator('#batch-approve:enabled').waitFor();
      assert.equal(await page.locator('dialog[open]').count(),1);
      assert.equal(await dialog.locator('time').getAttribute('datetime'),slot.scheduledAt);
      assert.equal(await dialog.locator('time').getAttribute('title'),timezone);
      assert.deepEqual(await dialog.locator('[data-batch-row]').evaluateAll(rows=>rows.map(row=>row.dataset.batchRow)),
        ['facebook','linkedin','threads'].filter(id=>ids.includes(id)));
      assert.equal(await dialog.locator('#batch-count').innerText(),ids.length+' von '+ids.length+' ausgewählt');
      for(const id of ids){
        const row=dialog.locator('[data-batch-row='+id+'][data-state=ready]');
        assert.equal(await row.locator('[data-target]').innerText(),labels[id]);
        assert.equal(await row.locator('.batch-copy').innerText(),copy[id]);
        assert.ok(await row.locator('input[data-batch-choice='+id+']').isChecked());
      }
      assert.deepEqual([...previews].sort(),[...ids].sort());
      assert.deepEqual(errors,[]);
      assert.ok(await page.evaluate(()=>[document.documentElement,document.querySelector('#batch-schedule'),
        document.querySelector('#batch-schedule ul')].every(node=>node.scrollWidth<=node.clientWidth+1)),'horizontal overflow');
      if(width===390&&direct&&process.env.SOCIAL_QA_SCREENSHOTS){
        mkdirSync(process.env.SOCIAL_QA_SCREENSHOTS,{recursive:true});
        await page.evaluate(()=>document.fonts.ready);
        await page.locator('#toast').waitFor({state:'hidden'});
        await page.mouse.move(1,1);
        await page.screenshot({path:join(process.env.SOCIAL_QA_SCREENSHOTS,'takt-direct-batch-390.png'),animations:'disabled'});
      }
      await dialog.locator('#batch-close').click();
      await dialog.waitFor({state:'hidden'});
      await shortcut.and(page.locator(':focus')).waitFor();
    }

    if(direct){
      await inspect(channels);
      for(const path of [history,meta,social,...(three?[linkedin]:[])])assert.ok(reads.includes(path),'Missing fresh '+path);
      assert.deepEqual(revisions,[saved.revision]);
    }else{
      await shortcut.waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(page.url(),origin+'/#queue');
      assert.ok(await dialog.isHidden());
      assert.deepEqual(previews,[]);
      if(scenario==='revision')assert.deepEqual(revisions,[saved.revision+1]);
      if(scenario==='profile')assert.ok(reads.includes(social),'A ready history alone does not grant posting rights');
      if(scenario==='replaced')assert.ok(reads.includes(linkedin),'A new account revision must invalidate the captured grant');
      if(scenario==='login')await group.locator('[data-queue-connect][data-queue-delivery-channel=threads]').waitFor();
      if(scenario==='offline')assert.ok(reads.includes(meta));
      if(manual){
        // A manual destination prevents automatic selection. The two eligible
        // accounts can still be reviewed together by an explicit Queue click.
        await group.locator('[data-queue-x]').waitFor();
        await shortcut.filter({hasText:'2 Kanäle'}).waitFor();
        manualReview=true;
        await shortcut.click();
        await inspect(['facebook','threads']);
      }
    }
    assert.equal(saves.length,1);
    assert.equal(context.pages().length,1);
    assert.deepEqual(errors,[]);
    console.log(width,'px, composer to joint review:',scenario,'passed without authorization, scheduling or sending');
  }catch(error){
    console.error(width,scenario,{reads,revisions,previews,errors});
    throw error;
  }finally{
    saveGate.resolve();
    historyGate.resolve();
    await context.close();
    DB.sql.close();
  }
}

const nativeFetch=globalThis.fetch;
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
let external=0;
try{
  globalThis.fetch=async()=>{external++;throw Error('Live provider requests are disabled');};
  for(const width of [320,390,1440])await check(browser,width);
  for(const scenario of ['manual','login','offline','profile','replaced','revision','interaction'])await check(browser,390,scenario);
  assert.equal(external,0);
}finally{ globalThis.fetch=nativeFetch; await browser.close(); }
