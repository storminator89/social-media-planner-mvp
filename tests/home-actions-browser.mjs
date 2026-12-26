// Build the Worker first. Planner data is persisted locally and all provider evidence is simulated.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const siteOrigin='https://planner.example',api='/api/providers/',timezone='Europe/Berlin';
const receiptId='q'.repeat(43),receiptStatus=api+'linkedin/publishing/status?id='+receiptId;
const receiptUrl=siteOrigin+'/social-publish.html?provider=linkedin#receipt='+receiptId;
const homeReads=['linkedin/oauth/readiness','meta/oauth/readiness','meta/publishing/history',
  'meta/publishing/schedule','social/publishing/history','social/readiness'].map(path=>api+path);

async function seed(DB){
  for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const now=Math.floor(Date.now()/60000)*60000;
  const instant=minutes=>new Date(now+minutes*60000).toISOString();
  function planned(id,title,body,channels,scheduledAt){
    return {id,title,body,stage:'planned',timezone,scheduledAt,scheduleBinding:null,
      variants:channels.map(channelId=>({id:id+'-'+channelId,channelId,body,inheritsBody:false,
        format:'post',status:'planned',scheduledAt,timezone,mediaIds:[]}))};
  }
  await new PlannerRepository(DB).save('alice',{schemaVersion:3,revision:0,settings:{timezone},
    channels:['Facebook','LinkedIn','Threads'].map(name=>({id:name.toLowerCase(),platform:name.toLowerCase(),name,postingSchedule:null})),
    posts:[
      planned('atelier','Einblicke ins Atelier','Wir zeigen euch unsere neue Druckwerkstatt.',['facebook','linkedin'],instant(-15)),
      planned('workshop','Workshop für Siebdruck','Für Samstag sind noch Plätze frei.',['linkedin'],instant(-75)),
      planned('papier','Unsere neuen Papiere','Vom ersten Muster zum fertigen Druck.',['threads'],instant(180))
    ]});
  const grant=()=>({id:randomUUID(),revision:1,expiresAtMs:now+3600000});
  const receipt={id:receiptId,provider:'linkedin',postId:'workshop',channelId:'linkedin',state:'unconfirmed',
    sourceMatches:true,recordedAt:instant(-60),scheduledAt:null,timezone:null,targetLabel:'Nora Winter',remoteUrl:null};
  return new Map([
    [api+'social/publishing/history',{readyProviders:['linkedin'],receipts:[receipt],hasMore:false}],
    [receiptStatus,receipt],
    [api+'meta/publishing/history',{receipts:[{id:'a'.repeat(64),provider:'facebook',postId:'atelier',
      variantId:'atelier-facebook',channelId:'facebook',state:'published',sourceMatches:true,recordedAt:instant(-10),
      remoteId:'8765_777',targetLabel:'Atelier Nord'}],hasMore:false}],
    [api+'meta/oauth/readiness',{schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,
      publishingEnabled:true,instagramPublishingEnabled:false,directInstagram:false,
      connection:{...grant(),pageId:'8765',pageName:'Atelier Nord',instagramAccountId:null,instagramUsername:null}}],
    [api+'linkedin/oauth/readiness',{schemaVersion:1,provider:'linkedin',stage:'linked',targetConfirmed:true,
      requiredScopes:['openid','profile','w_member_social'],blockerCodes:[],authorizationUrl:null,canDisconnect:true,
      capabilities:{initiation:false,callback:true,tokenExchange:true,accountVerification:true,publishing:true},
      connection:{...grant(),status:'linked'}}],
    [api+'social/readiness',{providers:[
      {provider:'threads',stage:'expired',publishingEnabled:true,
        connection:{...grant(),label:'@atelier.nord',expiresAtMs:now-60000}},
      ...['tiktok','pinterest','reddit'].map(provider=>({provider,stage:'not_configured',connection:null}))
    ]}]
  ]);
}

async function check(context,DB,width){
  const fixtures=await seed(DB);
  const env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:siteOrigin};
  const errors=[],reads=[];
  let allowSave=false,writes=0;
  const page=await context.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror',error=>errors.push(error.message));
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    const save=allowSave&&request.method()==='PUT'&&url.pathname==='/api/planner/state';
    if(url.origin!==siteOrigin||(!save&&request.method()!=='GET')){
      errors.push(request.method()+' '+url.href);
      return route.abort();
    }
    const path=url.pathname+url.search;
    if(path.startsWith(api))reads.push(path);
    if(fixtures.has(path))return route.fulfill({json:fixtures.get(path)});
    if(save)writes++;
    const response=await worker.fetch(new Request(url,{...(save?{method:'PUT',body:request.postDataBuffer()}:{}),headers:{
      ...await request.allHeaders(),'oai-authenticated-user-id':'alice'}}),env);
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });

  const actions=page.locator('#home-actions');
  const task=kind=>actions.locator('[data-home-task="'+kind+'"]');
  const rows=actions.locator('[data-home-task]:visible');
  const refresh=actions.locator('[data-home-refresh]');
  const focused=locator=>locator.evaluate(element=>element===document.activeElement);
  async function checkLayout(){
    assert.equal(await actions.evaluate(section=>document.documentElement.scrollWidth<=innerWidth&&
      [section,...section.querySelectorAll('button,a')].every(element=>{
        const box=element.getBoundingClientRect();
        return box.left>=0&&box.right<=innerWidth&&element.scrollWidth<=element.clientWidth;
      })),true,'All home actions fit within the screen');
  }
  async function checkHome(navigate,total=3){
    const before=reads.length;
    await navigate();
    await page.waitForURL(siteOrigin+'/#home');
    await task('account').waitFor();
    await task('attention').waitFor();
    await task('waiting').waitFor();
    assert.equal(await rows.count(),3);
    assert.equal(await actions.locator('#home-actions-title span').textContent(),String(total));
    assert.equal(await actions.locator('[data-home-incomplete]').count(),0);
    assert.match(await task('account').innerText(),/Threads/);
    assert.match(await task('attention').innerText(),/Workshop für Siebdruck/);
    assert.match(await task('waiting').innerText(),/Einblicke ins Atelier/);
    if(total===3)assert.match(await task('waiting').innerText(),/LinkedIn/);
    assert.deepEqual(reads.slice(before).sort(),homeReads,'Home reads only relevant account and history groups once');
    assert.deepEqual(errors,[]);
    await checkLayout();
  }
  const returnHome=()=>checkHome(()=>page.locator('[data-view="home"]:visible').first().click());
  await checkHome(()=>page.goto(siteOrigin+'/#home'));
  if(screenshots&&width!==320){
    mkdirSync(screenshots,{recursive:true});
    await page.screenshot({path:join(screenshots,'takt-home-actions-'+width+'.png'),animations:'disabled',fullPage:true});
  }
  const reload=()=>Promise.all([page.waitForResponse(siteOrigin+api+'social/readiness'),refresh.click()]);
  await checkHome(reload);
  assert.ok(await focused(refresh));

  await task('waiting').click();
  await page.waitForURL(siteOrigin+'/#queue');
  const group=page.locator('[data-queue-delivery-post="atelier"]');
  await group.locator('.queue-delivery-published[data-queue-delivery-channel="facebook"]').waitFor();
  await group.locator('.queue-delivery-action[data-queue-delivery-channel="linkedin"]:focus').waitFor();
  assert.equal(await group.locator('.queue-delivery-action:visible').count(),2);
  await returnHome();

  await task('account').click();
  await page.waitForURL(siteOrigin+'/#connections');
  await page.locator('#connections-panel[aria-busy=false] [data-social-action="threads-start"]:focus').waitFor();
  await returnHome();

  const recap=actions.locator('.recap');
  const pastState=page.locator('.home-section-overdue [data-post-id="atelier"] .home-post-status');
  assert.equal(await pastState.innerText(),'1 von 2 veröffentlicht');
  const filterDay=recap.locator('.recap-days button:enabled');
  assert.equal(await filterDay.count(),1);
  const historyRequests=reads.length;
  await filterDay.click();
  assert.ok(await focused(filterDay));
  assert.equal(await filterDay.getAttribute('aria-pressed'),'true');
  await recap.locator('summary').click();
  assert.equal(await recap.locator('a').getAttribute('href'),'/meta.html#receipt='+'a'.repeat(64));
  assert.equal(await recap.locator('.recap-content p').textContent(),'Wir zeigen euch unsere neue Druckwerkstatt.');
  await checkLayout();
  assert.equal(historyRequests,reads.length,'Inspecting the week never contacts a provider');
  if(screenshots){
    mkdirSync(screenshots,{recursive:true});
    await actions.screenshot({path:join(screenshots,'recap-'+width+'.png'),animations:'disabled'});
  }
  await recap.locator('[data-reuse-publication]').click();
  const composer=page.locator('#composer[open]');
  await composer.waitFor();
  assert.equal(await composer.locator('#post-text').inputValue(),'Wir zeigen euch unsere neue Druckwerkstatt.');
  assert.deepEqual(await composer.locator('#composer-channels input:checked').evaluateAll(nodes=>nodes.map(el=>el.value)),['facebook']);
  for(const field of ['date','time'])assert.equal(await composer.locator('#post-'+field).inputValue(),'');
  assert.equal(await composer.locator('#edit-actions').isHidden(),true);
  await composer.locator('[data-action="close-composer"]').click();
  await composer.waitFor({state:'hidden'});
  assert.equal(writes,0,'Reusing a post only opens a draft');

  // An older Facebook receipt cannot cover the current version. Both Atelier variants are now due.
  fixtures.get(api+'meta/publishing/history').receipts[0].sourceMatches=false;
  await checkHome(reload,4);
  assert.match(await recap.innerText(),/Frühere Fassung/);
  assert.equal(await pastState.innerText(),'Termin vergangen');
  assert.equal(await recap.locator('[data-reuse-publication]').count(),0);
  const filter=id=>actions.locator('[data-home-filter="'+id+'"]');
  const more=actions.locator('[data-home-more]');
  const afterRefresh=reads.length;
  for(const [id,count] of Object.entries({waiting:2,account:1,attention:1,all:4})){
    const button=filter(id);
    assert.equal(await button.locator('span').textContent(),String(count));
    await button.click();
    assert.ok(await focused(button),'Filter retains focus after changing to '+id);
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    assert.equal(await actions.locator('[data-home-filter][aria-pressed=true]').count(),1);
    assert.equal(await rows.count(),Math.min(count,3));
    if(id!=='all')assert.equal(await task(id).count(),count);
    if(id==='waiting'){
      const channels=await task(id).allInnerTexts();
      assert.equal(channels.filter(text=>text.includes('Facebook')).length,1);
      assert.equal(channels.filter(text=>text.includes('LinkedIn')).length,1);
    }
    await checkLayout();
  }
  await more.click();
  assert.equal(await more.getAttribute('aria-expanded'),'true');
  assert.equal(await rows.count(),4);
  assert.ok(await focused(rows.nth(3)),'Focus moves to the first newly shown task');
  await checkLayout();
  await more.click();
  assert.equal(await more.getAttribute('aria-expanded'),'false');
  assert.equal(await rows.count(),3);
  assert.ok(await focused(rows.first()),'Focus returns to the first task after collapsing');
  assert.equal(reads.length,afterRefresh,'Filtering and expanding reuse the displayed snapshot');

  const before=reads.length;
  await task('attention').click();
  await page.waitForURL(receiptUrl);
  await page.locator('#result').waitFor();
  await page.locator('#warning').waitFor();
  assert.equal(await page.locator('#publish').isVisible(),false);
  assert.deepEqual(reads.slice(before),[receiptStatus],'Receipt navigation reads only the selected operation');
  assert.deepEqual(errors,[]);
  assert.equal(writes,0);
  await page.goto(siteOrigin+'/#home');
  const open=actions.locator('[data-home-delete="atelier"]');
  const past=page.locator('.home-posts [data-home-delete="atelier"]');
  await open.waitFor();
  allowSave=true;
  page.once('dialog',dialog=>dialog.dismiss());
  await past.click();
  assert.equal(writes,0);
  page.once('dialog',dialog=>dialog.accept());
  await open.click();
  await past.waitFor({state:'detached'});
  await page.locator('#toast-undo').click();
  await open.waitFor();
  await past.waitFor();
  page.once('dialog',dialog=>dialog.accept());
  await past.click();
  await past.waitFor({state:'detached'});
  await page.reload();
  await task('attention').waitFor();
  assert.equal(await open.count()+await past.count(),0);
  assert.equal(writes,3);
  assert.deepEqual(errors,[]);
  console.log(width,'px home navigation, cancel, delete, undo and reload');
}

const nativeFetch=globalThis.fetch;
let blockedRequests=0;
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  globalThis.fetch=async()=>{blockedRequests++;throw Error('Live provider requests are disabled');};
  for(const width of [320,390,1440]){
    const DB=new D1TestAdapter();
    const height=screenshots&&width!==320?(width===390?1110:990):850;
    const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height},serviceWorkers:'block'});
    try{await check(context,DB,width);}
    finally{await context.close();DB.sql.close();}
  }
  assert.equal(blockedRequests,0);
}finally{globalThis.fetch=nativeFetch;await browser.close();}
