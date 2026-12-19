// Run against a built Worker. Only the linked account summaries are simulated.
// No media bucket, user credentials, provider traffic or browser writes are needed.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter} from './data/support.mjs';
import {readiness as youtubeReadiness} from './ui/youtube-fixtures.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',api='/api/providers/',nativeFetch=globalThis.fetch;
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const captions={facebook:'Heute im Atelier',instagram:'Neue Farben 🌈',pinterest:'Ideen zum Drucken'};

async function seedDraft(DB) {
  // Metadata for an existing image survives the loss of the media bucket.
  // Without that reference Instagram would never qualify for native review.
  const repo=new PlannerRepository(DB);
  await repo.addMedia('alice',{id:'bild',key:'alice/bild',filename:'Atelier.jpg',mimeType:'image/jpeg',size:1024,altText:'Farben'});
  return repo.save('alice',{schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},
    channels:CHANNELS.map(({id,name})=>({id,name,platform:id,postingSchedule:null})),
    posts:[{id:'atelier',title:'Atelier',body:'Gemeinsamer Text',stage:'draft',scheduleBinding:null,
      variants:Object.entries(captions).map(([channelId,body])=>({id:'atelier-'+channelId,channelId,body,
        inheritsBody:false,format:'post',mediaIds:channelId==='facebook'?[]:['bild']}))}]});
}

async function openFromQueue(page,revision,direct) {
  await page.goto(origin+'/#queue?post=atelier');
  const actions=page.locator('[data-queue-delivery-post=atelier]');
  const blocked=actions.locator('button[data-queue-account=atelier][data-queue-delivery-channel=instagram]');
  await blocked.waitFor();
  assert.equal(await page.locator('#queue-status').inputValue(),'draft');
  assert.equal(await blocked.getAttribute('data-revision'),String(revision));
  assert.match(await blocked.innerText(),/Speicher fehlt/);
  assert.match(await blocked.getAttribute('aria-label'),/Konto prüfen/);
  assert.equal(await actions.locator('a[data-queue-delivery-channel=instagram]').count(),0);
  const facebook='/meta.html#planner=atelier&channel=facebook&revision='+revision;
  assert.equal(await actions.locator('a[data-queue-delivery-channel=facebook]').getAttribute('href'),facebook);
  const manual=actions.locator('button[data-queue-manual][data-queue-delivery-channel=instagram]');
  await manual.click();
  const dialog=page.locator('#info-dialog[open]'),select=dialog.locator('#handoff-channel');
  // The dialog checks the manual history before offering native review.
  await dialog.getByRole('button',{name:'Veröffentlichung erfassen'}).waitFor();
  assert.equal(await dialog.locator('#handoff-text').inputValue(),captions.instagram);
  assert.equal(await dialog.getByRole('link',{name:'Instagram öffnen'}).isVisible(),true);
  const native=dialog.locator('a.button.primary[href]');
  assert.equal(await native.count(),0);
  await select.selectOption({label:'Facebook'});
  assert.equal(await native.getAttribute('href'),facebook);
  for(const [label,caption] of [['Instagram',captions.instagram],['Pinterest',captions.pinterest]]){
    await select.selectOption({label});
    assert.equal(await dialog.locator('#handoff-text').inputValue(),caption);
    assert.equal(await native.count(),0,label+' must clear the Facebook review link');
    assert.equal(await dialog.getByRole('button',{name:'Text kopieren'}).isEnabled(),true);
  }
  await dialog.locator('[data-action=close-info]').click();
  await blocked.click();
  await page.waitForURL(origin+'/#connections');
  const row=direct?'instagram-direct':'instagram';
  const target=page.locator('#connections-panel[aria-busy=false] [data-account-row="'+row+'"] :focus');
  await target.waitFor();
  assert.ok(await target.evaluate(node=>{
    const box=node.getBoundingClientRect();
    return node.matches('a[href],button:enabled') && box.top>=0 && box.bottom<=innerHeight && box.left>=0 && box.right<=innerWidth;
  }),'Queue must focus the correct linked account in view');
}

function accounts(direct) {
  const grant=()=>({id:randomUUID(),revision:1,expiresAtMs:Date.now()+3600000});
  const subject='17841405793187219';
  const unavailable={stage:'linked',publishingEnabled:false,mediaUnavailable:true};
  const youtube=youtubeReadiness('linked',false);
  youtube.mediaUnavailable=true;
  youtube.connection.expiresAtMs=Date.now()+3600000;
  return new Map([
    [api+'meta/oauth/readiness',{schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,
      publishingEnabled:true,instagramPublishingEnabled:false,directInstagram:direct,
      ...(!direct?{instagramMediaUnavailable:true}:{}),
      connection:{...grant(),pageId:'8765',pageName:'Atelier Nord',instagramAccountId:direct?null:subject,
        instagramUsername:direct?null:'studio.nord'}}],
    [api+'instagram/oauth/readiness',direct?
      {provider:'instagram',...unavailable,connection:{...grant(),label:'@studio.direkt',subject}}:
      {provider:'instagram',stage:'not_configured',publishingEnabled:false,connection:null}],
    [api+'youtube/oauth/readiness',youtube],
    [api+'social/readiness',{providers:[
      {provider:'pinterest',...unavailable,connection:{...grant(),label:'@atelier'}},
      {provider:'tiktok',...unavailable,connection:{...grant(),label:'Atelier Nord Videos'}},
      ...['threads','reddit'].map(provider=>({provider,stage:'not_configured',connection:null}))
    ]}]
  ]);
}

async function check(browser,width,direct) {
  const DB=new D1TestAdapter(),env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin};
  const capture=screenshots&&direct&&width!==320;
  const context=await browser.newContext({locale:'de-DE',viewport:{width,height:880},serviceWorkers:'block'});
  const data=accounts(direct),errors=[];
  try {
    for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin||request.method()!=='GET'){
        errors.push(request.method()+' '+url.pathname);
        return route.abort();
      }
      if(data.has(url.pathname))return route.fulfill({json:data.get(url.pathname)});
      const response=await worker.fetch(new Request(url,{headers:{
        ...await request.allHeaders(),'oai-authenticated-user-id':'alice'}}),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });

    const {revision}=await seedDraft(DB);
    // A saved link can outlive a deployment change. Never copy Instagram text
    // into the working Facebook editor if the image store has disappeared.
    await page.goto(origin+'/meta.html#planner=atelier&channel=instagram&revision='+revision);
    await page.locator('#meta-publish-status').filter({hasText:'Medienspeicher fehlt'}).waitFor();
    assert.equal(await page.locator('#meta-editor').isVisible(),false);
    assert.equal(await page.locator('#meta-text').inputValue(),'');
    assert.equal(await page.locator('#meta-publish-error').isVisible(),false);
    await page.goto('about:blank');
    await page.goto(origin+'/meta.html#planner=atelier&channel=facebook&revision='+revision);
    await page.locator('#meta-publish-status').filter({hasText:'Kanalvariante übernommen'}).waitFor();
    assert.equal(await page.locator('#meta-text').inputValue(),captions.facebook);
    assert.equal(await page.locator('#meta-platform').inputValue(),'facebook');
    await openFromQueue(page,revision,direct);
    const panel=page.locator('#connections-panel[aria-busy=false]');
    const card=id=>panel.locator('.connection-card:has([data-account-row="'+id+'"])');
    const facebook=card('instagram'),instagram=direct?'instagram-direct':'instagram';
    await facebook.locator('[data-account-plan=facebook]').waitFor();
    await panel.locator('[data-connection-refresh][aria-disabled=false]').waitFor();
    assert.equal(await facebook.locator('a[href="/meta.html"]').isVisible(),true,'Facebook text remains available');
    assert.match(await facebook.innerText(),/Atelier Nord/);
    if(direct)assert.doesNotMatch(await facebook.innerText(),/Medienspeicher fehlt/);
    const affected=[
      ['instagram',instagram,direct?'@studio.direkt':'@studio.nord'],
      ['pinterest','pinterest','@atelier'],['tiktok','tiktok','Atelier Nord Videos'],['youtube','youtube']
    ];
    for(const [id,row,label] of affected){
      const account=card(row);
      const text=await account.innerText();
      if(label)assert.ok(text.includes(label),id+' keeps its linked account');
      assert.match(text,/Medienspeicher fehlt/);
      assert.doesNotMatch(text,/Versand freigegeben/);
      assert.equal(await account.locator('[data-account-plan="'+id+'"]').isVisible(),true,id+' still supports planning');
    }
    assert.equal(await panel.locator('a[href="/meta.html?channel=instagram"],a[href="/pinterest-publish.html"],'+
      'a[href="/tiktok-upload.html"],[data-youtube-upload]').count(),0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

    const attention=panel.locator('[data-connection-filter=attention]');
    assert.match(await attention.innerText(),/Prüfen/);
    await attention.click();
    assert.equal(await attention.getAttribute('aria-pressed'),'true');
    assert.equal(await attention.locator('span').textContent(),String(affected.length));
    const visible=await panel.locator('[data-account-row]:visible').evaluateAll(nodes=>nodes.map(node=>node.dataset.accountRow).sort());
    assert.deepEqual(visible,affected.map(([,row])=>row).sort());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(capture){
      mkdirSync(screenshots,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
      await page.mouse.move(1,1);
      await page.screenshot({path:join(screenshots,'takt-media-readiness-'+width+'.png'),animations:'disabled'});
    }
    await panel.locator('[data-connection-filter=all]').click();
    await facebook.locator('[data-account-plan=facebook]').click();
    const editor=page.locator('#composer[open]');
    const hint=id=>editor.locator('[data-composer-account="'+id+'"]');
    const checked=()=>editor.locator('#composer-channels input:checked').evaluateAll(nodes=>nodes.map(node=>node.value).sort());
    await hint('facebook').filter({hasText:'Atelier Nord'}).waitFor();
    assert.equal(await hint('facebook').getAttribute('data-account-state'),'ready');
    assert.match(await hint('facebook').getAttribute('aria-label'),/Versand freigegeben/);
    const details=editor.locator('#channel-details');
    assert.equal(await details.getAttribute('aria-expanded'),'false');
    await hint('instagram').filter({hasText:'Speicher fehlt'}).waitFor();
    assert.match(await hint('instagram').evaluate(el=>el.closest('label').title),/Medienspeicher fehlt/);
    await details.click();
    assert.equal(await details.getAttribute('aria-expanded'),'true');
    for(const [id] of affected){
      const notice=hint(id);
      await notice.filter({hasText:'Speicher fehlt'}).waitFor();
      assert.equal(await notice.getAttribute('data-account-state'),'storage');
      assert.match(await notice.getAttribute('aria-label'),/Medienspeicher fehlt/);
      assert.ok(await notice.evaluate(el=>el.scrollWidth<=el.clientWidth),id+' warning must fit');
    }
    await details.click();
    assert.deepEqual(await checked(),['facebook']);
    // Add all ready accounts to an existing manual selection.
    await editor.locator('#composer-channels input[value=x]').check();
    await editor.locator('#composer-channels input[value=facebook]').uncheck();
    const bulk=editor.locator('#add-ready-channels');
    await bulk.waitFor();
    assert.equal(await bulk.locator('[data-ready-count]').textContent(),'1');
    await bulk.click();
    assert.deepEqual(await checked(),['facebook','x']);
    assert.equal(await bulk.isVisible(),false);
    assert.ok(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.equal(page.url(),origin+'/#connections');
    assert.equal(context.pages().length,1);
    assert.deepEqual(errors,[]);
    console.log(width,'px, Instagram',direct?'direct':'via Facebook','Queue focus, manual handoff and storage warnings passed');
  } finally { await context.close(); DB.sql.close(); }
}

const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
let external=0;
try {
  globalThis.fetch=async()=>{external++;throw Error('Live requests are disabled');};
  for(const width of [320,390,1440])for(const direct of [false,true])await check(browser,width,direct);
  assert.equal(external,0);
} finally { globalThis.fetch=nativeFetch; await browser.close(); }
