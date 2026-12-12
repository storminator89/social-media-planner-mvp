// Run after npm run build:worker. All app reads use the compiled Worker with a private test DB.
// No API writes or service traffic are allowed. The X popup and YouTube account use local fixtures.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {ORIGIN,readiness} from './ui/youtube-fixtures.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const base='/api/providers/youtube/';
const owner='alice',timezone='Europe/Berlin',filename='Frühling 01.webm';
const title='Tulpen & Narzissen',description='So blüht der Garten 🌷\nEpisode 1 & 2';
const tweet='Frühling 🌷 + Sonne\nhttps://example.net/?a=1&b=2 #garten';
// One solid-colour VP8 frame. No external video fixtures required.
const bytes=Buffer.from(
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwH/////////EU2bdKtNu4tTq4QVSalmU6yBoU27i1Or'+
  'hBZUrmtTrIG7TbuMU6uEElTDZ1OsggEI7AEAAAAAAABoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'+
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmlSrX'+
  'sYMPQkBNgIRMYXZmV0GETGF2ZhZUrmvIrgEAAAAAAAA/14EBc8WIAAAAAAAAAAGcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPj'+
  'g4Q7msoA4JCwgRC6gRCagQJVsIRVuYEBElTDZ6xzc6ljwItjxYgAAAAAAAAAAWfImEWjh0VOQ09ERVJEh4tMYXZjIGxpYnZw'+
  'eB9DtnXC54EAo72BAACA8AIAnQEqEAAQAABHCIWFiJmEiAICAnWqA/gD+gINTe4A/v1u8//kb+PnRv/I4//8Sp7jieP//EaA','base64');
const video={mediaId:'stored-clip',filename:'Video.webm',byteSize:bytes.length,mimeType:'video/webm',
  sha256:createHash('sha256').update(bytes).digest('hex'),createdAtMs:Date.now()-1000};
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});

async function seed(env){
  const repository=new PlannerRepository(env.DB,{hasBucket:true});
  await env.BUCKET.put('alice/clip',bytes);
  await repository.addMedia(owner,{id:'clip',key:'alice/clip',filename,mimeType:video.mimeType,size:bytes.length,altText:'Blumen'});
  const scheduledAt=new Date(Math.floor(Date.now()/60000)*60000+86400000).toISOString();
  const post=(id,channelId,title,body,mediaIds)=>({
    id,title,body:'Gemeinsamer Text',stage:'planned',scheduleBinding:null,timezone,scheduledAt,
    variants:[{id:id+'-variant',channelId,body,inheritsBody:false,format:'post',status:'planned',scheduledAt,timezone,mediaIds}]
  });
  const state={schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:'youtube',platform:'youtube',name:'YouTube',postingSchedule:null},
      {id:'x',platform:'x',name:'X',postingSchedule:null}],
    posts:[post('flowers','youtube',title,description,['clip']),post('short','x','Frühling',tweet,[])]};
  const {revision}=await repository.save(owner,state);
  // Give the other user a workspace with the same revision, but without Alice's posts or media.
  assert.equal((await repository.save('bob',{...state,posts:[]})).revision,revision);
  return {revision,advance:()=>repository.save(owner,{...state,revision})};
}

async function check(width) {
  const DB=new D1TestAdapter();
  const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
  context.setDefaultTimeout(7500);
  try {
    for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:ORIGIN};
    const {revision,advance}=await seed(env);
    const errors=[],intents=[],writes=[],reads=[];
    const status=readiness();
    status.connection.expiresAtMs=Date.now()+3600000;
    let user=owner,media=[],linked=true;
    globalThis.fetch=async()=>{errors.push('unexpected provider call');throw Error('offline');};
    context.on('page',tab=>tab.on('pageerror',error=>errors.push(error.message)));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if (request.method()!=='GET') {
        writes.push(request.method()+' '+url.pathname);
        return route.abort();
      }
      if (url.origin==='https://x.com' && url.pathname==='/intent/tweet') {
        intents.push({fields:[...url.searchParams],referrer:request.headers().referer});
        return route.fulfill({status:200,contentType:'text/html',body:'<p>Local X editor</p>'});
      }
      if (url.origin!==ORIGIN) {errors.push(url.origin);return route.abort();}
      if (url.pathname.startsWith('/api/')) reads.push(url.pathname);
      if (url.pathname===base+'oauth/readiness') return route.fulfill({json:linked?status:readiness('ready')});
      if (url.pathname===base+'media') return route.fulfill({json:{schemaVersion:1,media}});
      if (url.pathname===base+'uploads') return route.fulfill({json:{schemaVersion:1,uploads:[]}});
      const result=await worker.fetch(new Request(url,{headers:{
        ...await request.allHeaders(),'oai-authenticated-user-id':user
      }}),env);
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
    });

    const page=await context.newPage();
    const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    await page.goto(ORIGIN+'/#connections');
    for (const id of ['x','tiktok','reddit']) {
      const plan=page.locator('[data-account-plan="'+id+'"]');
      await plan.click();
      await page.locator('#composer[open]').waitFor();
      assert.deepEqual(await page.locator('#composer-channels input:checked').evaluateAll(items=>items.map(item=>item.value)),[id]);
      assert.equal(await page.locator('#post-title').isVisible(),id==='reddit');
      await fits();
      await page.locator('[data-action=close-composer]').click();
      await page.locator('#composer').waitFor({state:'hidden'});
    }
    assert.deepEqual(intents,[]);
    assert.deepEqual(writes,[]);
    await page.goto('about:blank');
    await page.goto(ORIGIN+'/#queue');
    const x=page.locator('[data-queue-x][data-queue-delivery-channel="x"]');
    const youtube=page.locator('[data-youtube-planner][data-queue-delivery-channel="youtube"]');
    await x.waitFor();
    await youtube.waitFor();
    await fits();
    const link='#youtube-planner=flowers&channel=youtube&revision='+revision;
    assert.equal(await youtube.getAttribute('href'),link);
    assert.deepEqual(intents,[]);
    const [popup]=await Promise.all([context.waitForEvent('page'),x.click()]);
    await popup.getByText('Local X editor').waitFor();
    assert.deepEqual(intents,[{fields:[['text',tweet]],referrer:undefined}]);
    assert.equal(await popup.evaluate(()=>window.opener===null),true);
    await popup.close();
    assert.equal(page.url(),ORIGIN+'/#queue');
    await x.waitFor();
    assert.deepEqual(writes,[]);

    const dialog=page.locator('.youtube-upload-dialog[open][aria-busy="false"]');
    async function checkDraft(){
      await dialog.waitFor();
      assert.equal(await dialog.locator('#youtube-title').inputValue(),title);
      assert.equal(await dialog.locator('#youtube-description').inputValue(),description);
      assert.equal(await dialog.locator('#youtube-plan-visibility').inputValue(),'');
      assert.equal(await dialog.locator('input[type="radio"]:checked').count(),0);
      assert.equal(await dialog.locator('[data-yt="start"]').count(),0);
      assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
      await fits();
      assert.deepEqual(writes,[]);
    }
    await youtube.click();
    await checkDraft();
    assert.ok(reads.includes('/api/planner/media/clip'));
    assert.ok(reads.includes(base+'uploads') && reads.includes(base+'media'));
    assert.ok((await dialog.innerText()).includes(filename));
    assert.equal(await dialog.locator('#youtube-media').inputValue(),'');
    assert.equal(await dialog.locator('[data-yt="ingest"]').isEnabled(),true);
    // Closing a review triggers a fresh queue snapshot. Keep the grant active
    // through that read, then revoke it between rendering and activating the link.
    async function closeReview(){
      const refreshed=page.waitForResponse(response=>response.url()===ORIGIN+base+'oauth/readiness');
      await dialog.locator('[data-yt="close"]').click();
      await dialog.waitFor({state:'hidden'});
      assert.equal((await (await refreshed).json()).stage,'linked');
    }
    await closeReview();

    // No connected YouTube account. Offer the account picker before reading video bytes.
    linked=false;
    reads.length=0;
    await youtube.click();
    const setup=page.locator('#info-dialog[open] [data-youtube-setup]');
    await setup.waitFor();
    assert.equal(await setup.getAttribute('href'),'#connections');
    assert.ok(reads.includes(base+'oauth/readiness'));
    assert.ok(!reads.includes('/api/planner/media/clip'));
    assert.ok(!reads.includes(base+'media'));
    assert.equal(await dialog.count(),0);
    await setup.click();
    await page.waitForURL(ORIGIN+'/#connections');
    await page.locator('#connection-youtube').waitFor();

    // A known missing upload grant leads to the YouTube card immediately.
    // The manual alternative remains accessible without reading the video.
    await page.goto('about:blank');
    reads.length=0;
    await page.goto(ORIGIN+'/#queue');
    const account=page.locator('button[data-queue-account=flowers][data-queue-delivery-channel=youtube]');
    await account.waitFor();
    assert.match(await account.innerText(),/Nur Profil/);
    assert.equal(await youtube.count(),0);
    assert.equal(await page.locator('[data-queue-handoff=flowers][data-queue-manual]').isVisible(),true);
    await account.click();
    await page.waitForURL(ORIGIN+'/#connections');
    await page.locator('[data-account-row=youtube] [data-youtube-start]:focus').waitFor();
    assert.ok(!reads.includes('/api/planner/media/clip'));
    assert.ok(!reads.includes(base+'media'));
    assert.deepEqual(writes,[]);
    linked=true;

    // Reload from a direct link. Identical bytes under a different filename match the stored video.
    media=[video];
    await page.goto('about:blank');
    await page.goto(ORIGIN+'/'+link);
    await checkDraft();
    assert.equal(page.url(),ORIGIN+'/#queue');
    assert.equal(await dialog.locator('#youtube-media').inputValue(),video.mediaId);
    assert.equal(await dialog.locator('[data-yt="ingest"]:enabled').count(),0);
    await closeReview();

    // A changed revision and a different signed-in workspace must not reach the private video.
    const unavailable=page.locator('#info-dialog[open] #info-title',{hasText:'Video nicht verfügbar'});
    await advance();
    reads.length=0;
    await youtube.click();
    await unavailable.waitFor();
    assert.equal(await dialog.count(),0);
    assert.ok(!reads.includes('/api/planner/media/clip'));
    await page.goto('about:blank');
    user='bob';
    await page.goto(ORIGIN+'/'+link);
    await unavailable.waitFor();
    assert.equal(await dialog.count(),0);
    assert.ok(!reads.includes('/api/planner/media/clip'));
    assert.ok(!reads.includes(base+'media'));
    assert.equal(intents.length,1);
    assert.deepEqual(writes,[]);
    assert.deepEqual(errors,[]);
    console.log(width,'X intent, YouTube handoff, connection required, stored video, changed revision and other owner pass');
  } finally { await context.close();DB.sql.close(); }
}

const nativeFetch=globalThis.fetch;
try {for (const width of [320,390,1440]) await check(width);}
finally {globalThis.fetch=nativeFetch; await browser.close();}
