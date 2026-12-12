// Run after npm run build. A fresh planner Worker, D1 and R2 serve each page.
// Browser requests for provider APIs stop at the strict local fixture below.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',owner='alice',api='/api/providers/',nativeFetch=globalThis.fetch;
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const postId='atelier',title='Tag des offenen Ateliers',timezone='Europe/Berlin';
const targets={
  facebook:{name:'Facebook',text:'Morgen ab 10 Uhr öffnen wir unser Atelier.',label:'Atelier Nord',id:'a'.repeat(64)},
  instagram:{name:'Instagram',text:'Frisch gedruckt im Atelier 🌿 #Linolschnitt',label:'@atelier.nord',id:'b'.repeat(64)},
  linkedin:{name:'LinkedIn',text:'Ein Blick hinter die Kulissen unserer Druckwerkstatt.',label:'Lea Neumann',id:'L'.repeat(43)},
  threads:{name:'Threads',text:'Welche Farbe sollen wir zuerst drucken?',label:'@druckwerkstatt',id:'T'.repeat(43)}
};
const providers=Object.keys(targets);
const meta=provider=>provider==='facebook'||provider==='instagram';
const publisher=provider=>(meta(provider)?'meta':provider)+'/publishing/';
const receiptLink=provider=>(meta(provider)?'/meta.html':'/social-publish.html?provider='+provider)+'#receipt='+targets[provider].id;

async function seed(page,{DB,BUCKET}) {
  for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repo=new PlannerRepository(DB,{hasBucket:true});
  const jpeg=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=480;
    const c=canvas.getContext('2d');
    c.fillStyle='#ffead8';
    c.fillRect(0,0,480,480);
    c.fillStyle='#df633e';
    c.beginPath(); c.arc(328,145,86,0,2*Math.PI); c.fill();
    c.fillStyle='#254d47';
    for(let i=0;i<4;i++){
      c.beginPath(); c.ellipse(70+i*81,300+i*30,62,132,-0.75,0,2*Math.PI); c.fill();
    }
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }),'base64');
  const media={id:'druck',name:'Linolschnitt.jpg'};
  await BUCKET.put('alice/druck',jpeg);
  await repo.addMedia(owner,{id:media.id,key:'alice/druck',filename:media.name,mimeType:'image/jpeg',size:jpeg.length,altText:'Blätter und Sonne'});
  const date=new Date();
  date.setUTCDate(date.getUTCDate()+1);
  date.setUTCHours(9,30,0,0);
  const slot={scheduledAt:date.toISOString(),timezone};
  const {revision}=await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:providers.map(id=>({id,platform:id,name:targets[id].name,postingSchedule:null})),
    posts:[{id:postId,title,body:'Gemeinsamer Entwurf',stage:'planned',scheduleBinding:null,...slot,
      variants:providers.map(channelId=>({id:postId+'-'+channelId,channelId,body:targets[channelId].text,
        inheritsBody:false,format:'post',status:'planned',...slot,mediaIds:channelId==='instagram'?[media.id]:[]}))}]});
  return {slot,revision,media};
}

function fixture({slot,revision,media},partial) {
  const grant={id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,expiresAtMs:Date.now()+7*86400000};
  const connection={...grant,pageId:'202',pageName:targets.facebook.label,instagramAccountId:'303',instagramUsername:'atelier.nord'};
  const empty={receipts:[],hasMore:false};
  const jobs=[],receipts=[],reads=[],previews=[],approvals=[];
  const gate=Promise.withResolvers();
  let selected=null;
  const responses={
    'meta/oauth/readiness':{schemaVersion:1,provider:'meta',stage:'linked',publishingEnabled:true,
      instagramPublishingEnabled:true,canStart:false,canDisconnect:true,connection},
    'instagram/oauth/readiness':{provider:'instagram',stage:'not_configured',publishingEnabled:false,connection:null},
    'linkedin/publishing/readiness':{ready:true,targetLabel:targets.linkedin.label},
    'threads/publishing/readiness':{ready:true,targetLabel:targets.threads.label},
    'linkedin/oauth/readiness':{schemaVersion:1,provider:'linkedin',stage:'linked',capabilities:{initiation:false,
      callback:true,tokenExchange:true,accountVerification:true,publishing:true},targetConfirmed:true,
      requiredScopes:['openid','profile','w_member_social'],blockerCodes:[],authorizationUrl:null,
      connection:{...grant,status:'linked'},canDisconnect:true},
    'social/readiness':{providers:[{provider:'threads',stage:'linked',publishingEnabled:true,
      connection:{...grant,label:targets.threads.label}},
      ...['pinterest','reddit','tiktok'].map(provider=>({provider,stage:'not_configured',connection:null}))]},
    'meta/publishing/history':empty,
    'meta/publishing/schedule':{enabled:true,runnerReady:true,jobs,hasMore:false},
    'social/publishing/history':{readyProviders:['linkedin','threads'],receipts,hasMore:false},
    'bluesky/publishing/history':empty,'mastodon/publishing/history':empty,
    'youtube/planner/receipts':{schemaVersion:1,...empty}
  };
  async function handle(route,path) {
    const request=route.request(),headers=request.headers();
    assert.equal(headers['x-planner-request'],'1');
    assert.equal(headers['oai-authenticated-user-id'],undefined);
    if(request.method()==='GET'){
      assert.ok(Object.hasOwn(responses,path),'Unexpected provider read '+path);
      reads.push(path);
      return route.fulfill({json:responses[path]});
    }
    assert.equal(request.method(),'POST');
    assert.match(headers['content-type'],/^application\/json/);
    const body=request.postDataJSON();
    if(path.endsWith('/preview')){
      const provider=body.source?.channelId;
      assert.ok(providers.includes(provider));
      assert.equal(path,publisher(provider)+'preview');
      assert.equal(previews.includes(provider),false,'Duplicate preview for '+provider);
      const source={postId,channelId:provider,revision};
      const {id,text,label}=targets[provider],image=provider==='instagram'?media:null;
      assert.deepEqual(body,meta(provider)?{source,provider,text,mediaId:image?.id??null}:{source});
      previews.push(provider);
      const targetId=provider==='instagram'?connection.instagramAccountId:connection.pageId;
      return route.fulfill({json:{id,provider,text,state:'review',expiresAtMs:Date.now()+300000,...(meta(provider)?
        {media:image,target:{id:targetId,label},schedule:slot}:{targetLabel:label,canSchedule:true,...slot})}});
    }
    const provider=providers.find(key=>targets[key].id===body.id);
    assert.ok(provider&&selected?.includes(provider),'Only explicitly selected accounts can be scheduled');
    assert.equal(path,publisher(provider)+'schedule');
    assert.deepEqual(body,{id:targets[provider].id,confirm:true});
    assert.ok(previews.includes(provider)&&!approvals.includes(provider),'Only one approval per reviewed variant');
    approvals.push(provider);
    await gate.promise;
    if(partial&&provider==='linkedin')return route.fulfill({status:409,json:{error:{code:'SOCIAL_SCHEDULE_UNAVAILABLE'}}});
    const result={id:body.id,provider,state:'scheduled',...slot};
    const details={postId,channelId:provider,targetLabel:targets[provider].label,recordedAt:new Date().toISOString()};
    if(meta(provider)){
      const job={...result,...details,scheduled:true,variantId:postId+'-'+provider};
      jobs.push(job);
      // This write succeeded. Lose only the response and let the next history read recover the receipt.
      if(partial&&provider==='instagram')return route.abort('connectionreset');
      return route.fulfill({json:job});
    }
    const receipt={...result,...details,remoteUrl:null};
    receipts.push({...receipt,sourceMatches:true});
    return route.fulfill({json:receipt});
  }
  return {handle,reads,previews,approvals,gate,allow:providers=>{selected=providers;}};
}

async function check(browser,width,partial=false) {
  const DB=new D1TestAdapter(),env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:width<500?860:960},serviceWorkers:'block'});
  const errors=[];
  try {
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    page.on('pageerror',error=>errors.push(error.message));
    const saved=await seed(page,env),mock=fixture(saved,partial);
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin||url.username||url.password||url.search||request.headers().authorization||request.headers().cookie){
        errors.push('Unexpected request outside the isolated planner fixture');
        return route.abort();
      }
      if(url.pathname.startsWith(api)){
        try { return await mock.handle(route,url.pathname.slice(api.length)); }
        catch(error){ errors.push(error.message); return route.abort(); }
      }
      if(request.method()!=='GET'){
        errors.push('Unexpected planner mutation '+url.pathname);
        return route.abort();
      }
      const response=await worker.fetch(new Request(url,{headers:{
        ...await request.allHeaders(),'oai-authenticated-user-id':owner}}),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });

    const dialog=page.locator('dialog#batch-schedule[open]');
    const open=page.locator('button[data-queue-batch="'+postId+'"]');
    const row=(id,state)=>dialog.locator('[data-batch-row="'+id+'"][data-state="'+state+'"]');
    const checkbox=id=>dialog.locator('input[data-batch-choice="'+id+'"]');
    const approve=dialog.locator('#batch-approve');
    async function inspect(name){
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Queue overflow');
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Dialog overflow');
      assert.deepEqual(errors,[]);
      if(!screenshots||width===320||partial&&name==='preview')return;
      mkdirSync(screenshots,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.mouse.move(1,1);
      await page.screenshot({path:join(screenshots,'takt-queue-batch-'+name+'-'+width+'.png'),animations:'disabled'});
    }

    await page.goto(origin+'/#queue');
    await open.filter({hasText:'4 Kanäle'}).waitFor();
    assert.equal(await open.count(),1);
    assert.equal(await open.getAttribute('data-revision'),String(saved.revision));
    assert.deepEqual(mock.previews,[]);
    await open.click();
    await dialog.locator('#batch-approve:enabled').waitFor();
    assert.equal(await dialog.locator('time').getAttribute('datetime'),saved.slot.scheduledAt);
    assert.equal(await dialog.locator('time').getAttribute('title'),timezone);
    await dialog.locator('#batch-title').focus();
    await page.keyboard.press('n');
    assert.deepEqual(await page.locator('dialog[open]').evaluateAll(nodes=>nodes.map(node=>node.id)),['batch-schedule']);
    for(const id of providers){
      const ready=row(id,'ready');
      await ready.waitFor();
      assert.equal(await checkbox(id).isChecked(),true);
      assert.equal(await checkbox(id).isEnabled(),true);
      assert.equal(await ready.locator('[data-target]').innerText(),targets[id].label);
      assert.equal(await ready.locator('.batch-copy').innerText(),targets[id].text);
    }
    const picture=row('instagram','ready').locator('details.batch-media');
    await picture.locator('summary').click();
    const img=picture.locator('img');
    assert.equal(await img.getAttribute('alt'),'Blätter und Sonne');
    assert.equal(await img.getAttribute('src'),'/api/planner/media/druck');
    await img.evaluate(node=>node.decode());
    await picture.locator('summary').click();
    assert.deepEqual([...mock.previews].sort(),providers);
    assert.deepEqual(mock.approvals,[]);
    assert.equal(await approve.isEnabled(),true);
    await inspect('preview');
    const selected=providers.filter(id=>!partial||id!=='threads');
    if(partial){
      for(const id of providers)await checkbox(id).uncheck();
      assert.equal(await approve.isDisabled(),true);
      for(const id of selected)await checkbox(id).check();
      assert.equal(await checkbox('threads').isChecked(),false);
      assert.deepEqual(mock.approvals,[]);
    }
    mock.allow(selected);
    try {
      await Promise.all([
        page.waitForRequest(request=>request.method()==='POST'&&request.url().endsWith('/publishing/schedule')),
        partial?approve.dblclick():approve.click()
      ]);
      assert.equal(await approve.isDisabled(),true);
      assert.equal(await dialog.locator('#batch-close').isDisabled(),true);
      await page.keyboard.press('Escape');
      assert.equal(await dialog.isVisible(),true,'An in-flight batch cannot be dismissed');
    } finally { mock.gate.resolve(); }

    await dialog.locator('#batch-finish').waitFor();
    assert.equal(await dialog.locator('#batch-count').innerText(),partial?'1 von 3 bestätigt · 1 offen':'4 von 4 geplant');
    for(const id of providers){
      const state=partial?{facebook:'scheduled',instagram:'unconfirmed',linkedin:'blocked',threads:'skipped'}[id]:'scheduled';
      const result=row(id,state);
      await result.waitFor();
      if(state==='unconfirmed')assert.match(await result.innerText(),/Ausgang offen/);
      if(state==='scheduled'||state==='unconfirmed'){
        assert.equal(await result.locator('a[href="'+receiptLink(id)+'"]').isVisible(),true);
      }else assert.equal(await result.locator('a[href]').count(),0);
    }
    assert.deepEqual([...mock.approvals].sort(),selected);
    await inspect(partial?'partial':'result');
    const beforeClose=mock.reads.length;
    await dialog.locator('#batch-close').click();
    await dialog.waitFor({state:'hidden'});
    const active=partial?['facebook','instagram']:providers;
    const delivery=page.locator('[data-queue-delivery-post="'+postId+'"]');
    for(const id of active)await delivery.locator('a.queue-delivery-scheduled[data-queue-delivery-channel="'+id+'"][href="'+receiptLink(id)+'"]').waitFor();
    assert.equal(await delivery.locator('a.queue-delivery-scheduled').count(),active.length);
    if(!partial)assert.equal(await open.count(),0,'Already scheduled variants cannot be approved a second time');
    for(const path of ['meta/publishing/schedule','social/publishing/history']){
      assert.ok(mock.reads.slice(beforeClose).includes(path),'Missing updated '+path);
    }
    await page.locator('[data-queue-mode=journal]').click();
    await page.locator('.publication-journal[aria-busy=false]').waitFor();
    assert.equal(await page.locator('.journal-state-scheduled').count(),active.length);
    for(const id of active){
      const entry=page.locator('.journal-row:has(a[href="'+receiptLink(id)+'"])');
      assert.equal(await entry.locator('time').getAttribute('datetime'),saved.slot.scheduledAt);
      assert.ok((await entry.innerText()).includes(targets[id].label));
    }
    assert.deepEqual([...mock.approvals].sort(),selected);
    assert.deepEqual([...mock.previews].sort(),providers);
    assert.equal(context.pages().length,1);
    assert.equal(page.url(),origin+'/#queue');
    assert.deepEqual(errors,[]);
    console.log(width,'px, scheduled batch',partial?'partial approval, conflict, lost response and double click':'all four variants','passed');
  } finally { await context.close(); DB.sql.close(); }
}

const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
let external=0;
try {
  globalThis.fetch=async()=>{external++;throw Error('Live provider requests are disabled');};
  for(const width of [320,390,1440])await check(browser,width);
  await check(browser,390,true);
  assert.equal(external,0);
} finally { globalThis.fetch=nativeFetch; await browser.close(); }
