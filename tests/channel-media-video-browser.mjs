// Run after npm run build. In-memory planner and isolated OAuth fixtures, no provider uploads.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {LINKEDIN_USERINFO_ENDPOINT} from '../modules/oauth/linkedin-web-transport.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {createProviderFixture} from './oauth/linkedin-provider-fixture.mjs';
import {ORIGIN,readiness} from './ui/youtube-fixtures.mjs';
import {landingHeaders} from './worker/oauth-landing-support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',timezone='Europe/Berlin',title='Licht im Atelier',body='Ein Blick hinter die Kulissen';
const names={linkedin:'LinkedIn',youtube:'YouTube',bluesky:'Bluesky',tiktok:'TikTok'};
const captions={linkedin:'Vom ersten Entwurf zur Ausstellung.',youtube:'Unser Rundgang durch das Atelier',
  bluesky:'Lieblingsfarben im Dezember',tiktok:'15 Sekunden Farbe #atelier'};
const youtube='/api/providers/youtube/',linkedin='/api/providers/linkedin/';
const headers={'oai-authenticated-user-id':owner};

function generateMedia() {
  const temp=mkdtempSync(join(tmpdir(),'takt-variants-'));
  const render=(name,size,color,codec)=>{
    const source='gradients=s='+size+':r=15:d=3:n=3:type=spiral:seed=9:c0=0x302354:c1='+color+':c2=0xa7dddc:speed=0.02';
    const file=join(temp,name);
    execFileSync(process.env.SOCIAL_QA_FFMPEG||'ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i',source,
      '-threads','1',...codec,file]);
    return readFileSync(file);
  };
  const vp8=['-pix_fmt','yuv420p','-c:v','libvpx','-deadline','realtime'];
  try {
    return [
      ['first','Rundgang.webm','video/webm','Violetter Lichtwirbel',render('first.webm','180x320','0x66539c',vp8)],
      ['second','Farben.webm','video/webm','Oranger Lichtwirbel',render('second.webm','216x384','0xff8855',vp8)],
      ['poster','Plakat.png','image/png','Plakat der Ausstellung',render('poster.png','192x192','0x986fd2',['-frames:v','1'])]
    ];
  } finally { rmSync(temp,{recursive:true,force:true}); }
}

async function seed(env,files,videoFirst) {
  const repository=new PlannerRepository(env.DB,{hasBucket:true});
  for(const [id,filename,mimeType,altText,bytes] of files) {
    const key=owner+'/'+id;
    await env.BUCKET.put(key,bytes);
    await repository.addMedia(owner,{id,key,filename,mimeType,altText,size:bytes.length});
  }
  const sources={youtube:['first'],linkedin:[],bluesky:['poster'],tiktok:['second']};
  const order=videoFirst?Object.keys(sources):Object.keys(names);
  await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:order.map(id=>({id,platform:id,name:names[id],postingSchedule:null})),
    posts:[{id:'atelier',title,body,stage:'draft',scheduleBinding:null,timezone,
      variants:order.map((channelId,index)=>({id:'variant-'+index,channelId,body:captions[channelId],inheritsBody:false,
        status:'draft',format:'post',timezone,mediaIds:sources[channelId]}))}]});
  return repository;
}

// Verify the final LinkedIn text against the bundled preview route with a fixture-only account.
async function linkProfile(env) {
  const li=await createProviderFixture();
  li.options.userinfo.name='Nora Winter';
  const redirectUri=ORIGIN+linkedin+'oauth/callback';
  Object.assign(env,{TAKT_TOKEN_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
    TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_LINKEDIN_CLIENT_SECRET:li.clientSecret,
    TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({siteId:env.TAKT_SITE_ID,siteOrigin:ORIGIN,clientId:li.clientId,
      accountType:'personal',appConfigVersion:'v1',redirectUri,expectedIssuer:li.issuer,reviewedSiteIdentity:true,
      reviewedNonceContract:true,approvedPersonalAccount:true})});
  globalThis.fetch=li.transport;
  const start=await worker.fetch(new Request(ORIGIN+linkedin+'oauth/start',{method:'POST',
    headers:{...headers,Origin:ORIGIN,'Content-Type':'application/json','X-Planner-Request':'1'},body:'{"accountType":"personal"}'}),env);
  assert.equal(start.status,200);
  const auth=new URL((await start.json()).authorizationUrl);
  li.setNonce(auth.searchParams.get('nonce'));
  const params=new URLSearchParams({state:auth.searchParams.get('state'),code:'fixture-code'});
  const response=await worker.fetch(new Request(redirectUri+'?'+params,{headers:{...headers,...landingHeaders,
    Cookie:start.headers.get('Set-Cookie').split(';')[0]}}),env);
  assert.equal(response.headers.get('Location'),ORIGIN+'/?linkedin=linked#connections');
  return li;
}

async function check(browser,width,files) {
  const DB=new D1TestAdapter(),env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:ORIGIN};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:900},serviceWorkers:'block'});
  const page=await context.newPage();
  const errors=[],writes=[],reads=[];
  page.setDefaultTimeout(7500);
  page.on('pageerror',error=>errors.push(error.message));
  try {
    for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const repository=await seed(env,files,width===1440);
    const li=await linkProfile(env);
    let profileChecks=0;
    globalThis.fetch=async request=>{
      if(request.method==='GET' && request.url===LINKEDIN_USERINFO_ENDPOINT) {
        profileChecks++;
        return li.transport(request);
      }
      errors.push('unexpected provider call');
      throw Error('offline');
    };
    const status=readiness();
    status.connection.expiresAtMs=Date.now()+3600000;
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==ORIGIN) { errors.push(url.origin); return route.abort(); }
      if(request.method()==='GET') {
        reads.push(url.pathname);
        if(url.pathname===youtube+'oauth/readiness') return route.fulfill({json:status});
        if(url.pathname===youtube+'media') return route.fulfill({json:{schemaVersion:1,media:[]}});
        if(url.pathname===youtube+'uploads') return route.fulfill({json:{schemaVersion:1,uploads:[]}});
      } else {
        writes.push(url.pathname);
        if(url.pathname.startsWith('/api/providers/')&&url.pathname!==linkedin+'publishing/preview') return route.abort();
      }
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),...headers},body:request.postDataBuffer()}),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });

    const verify=async(revision,videoId,description)=>{
      const state=await repository.load(owner);
      assert.equal(state.revision,revision);
      assert.equal(state.media.length,3);
      assert.equal(state.posts.length,1);
      const post=state.posts[0];
      assert.equal(post.stage,'draft');
      assert.equal(post.title,title);
      assert.equal(post.body,body);
      assert.deepEqual(Object.fromEntries(post.variants.map(item=>[item.channelId,item.mediaIds])),
        {linkedin:[],youtube:[videoId],bluesky:['poster'],tiktok:['second']});
      assert.deepEqual(Object.fromEntries(post.variants.map(item=>[item.channelId,item.body])),{...captions,linkedin:description});
    };
    const screenFits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
    const capture=async step=>{
      if(process.env.SOCIAL_QA_SCREENSHOTS) await page.screenshot({path:join(process.env.SOCIAL_QA_SCREENSHOTS,
        'takt-channel-video-'+width+'-'+step+'.png'),animations:'disabled'});
    };
    const videoWidth=async(selector,expected)=>{
      const video=page.locator(selector);
      await video.waitFor({state:'attached'});
      assert.equal(await video.evaluate(async element=>{
        element.muted=true;
        await element.play();
        element.pause();
        return element.videoWidth;
      }),expected);
    };
    const open=async()=>{
      await page.locator('[data-post-id=atelier]:visible').first().click();
      await page.locator('#composer[open]').waitFor();
      assert.equal(await page.locator('#post-title').inputValue(),title);
    };
    const tab=id=>page.locator('#text-tab-'+id).click();
    const composerVideo=async(id,expected)=>{
      await tab(id);
      assert.equal(await page.locator('#post-text').inputValue(),captions[id]);
      await videoWidth('#preview-cover video',expected);
      await screenFits();
    };

    await page.goto(ORIGIN+'/#drafts');
    await open();
    await composerVideo('youtube',180);
    await composerVideo('tiktok',216);
    await tab('bluesky');
    assert.equal(await page.locator('#preview-cover img').getAttribute('alt'),'Plakat der Ausstellung');
    assert.equal(await page.locator('#preview-cover img').evaluate(async image=>{
      image.loading='eager';
      await image.decode();
      return image.naturalWidth;
    }),192);
    await tab('linkedin');
    assert.equal(await page.locator('#preview-cover img,#preview-cover video').count(),0);
    const edited=captions.linkedin+' Jetzt anmelden.';
    await page.locator('#post-text').fill(edited);
    await page.locator(width===390?'#review-delivery':'#save-draft').click();
    await page.locator('#composer').waitFor({state:'hidden'});
    await verify(2,'first',edited);
    if(width===390){
      assert.equal(page.url(),ORIGIN+'/#queue');
      assert.equal(await page.locator('#queue-status').inputValue(),'draft');
      const actions=page.locator('[data-queue-delivery-post=atelier]');
      assert.equal(await actions.locator('.queue-delivery-action').count(),4);
      assert.equal(await actions.evaluate(el=>el.contains(document.activeElement)),true);
      assert.deepEqual(writes.filter(path=>path.startsWith('/api/providers/')),[]);
      await page.goto(ORIGIN+'/#drafts');
    }

    // Re-open across a page load so that the persisted variant map is the only source.
    await page.reload();
    await open();
    await page.locator('#composer-actions > summary').click();
    await page.locator('#edit-channel-media').click();
    const dialog=page.locator('#channel-media-dialog[open]');
    const target=dialog.locator('#channel-media-target');
    const action=name=>dialog.locator('[data-channel-media-action="'+name+'"]');
    await target.selectOption('youtube');
    await videoWidth('.channel-media-list video',180);
    if(width===390) {
      await action('remove').click();
      assert.equal(await dialog.locator('.channel-media-list li').count(),0);
    }
    await dialog.locator('#channel-media-video').selectOption('second');
    await action('add-video').click();
    await videoWidth('.channel-media-list video[src="/api/planner/media/second"]',216);
    assert.equal(await dialog.locator('.channel-media-list li').count(),1);
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
    await screenFits();
    await capture('selection');
    await target.selectOption('linkedin');
    assert.equal(await dialog.locator('.channel-media-list li').count(),0);
    await target.selectOption('bluesky');
    assert.equal(await dialog.locator('.channel-media-list img').getAttribute('alt'),'Plakat der Ausstellung');
    await verify(2,'first',edited);
    await action('save').click();
    await dialog.waitFor({state:'hidden'});
    await verify(3,'second',edited);
    await composerVideo('youtube',216);
    await page.locator('[data-action=close-composer]').click();
    await page.locator('#composer').waitFor({state:'hidden'});

    await page.goto(ORIGIN+'/#queue');
    await page.locator('#queue-status').selectOption('draft');
    const upload=page.locator('[data-youtube-planner][data-queue-delivery-channel=youtube]');
    const review=page.locator('a[data-queue-delivery-channel=linkedin]');
    await review.waitFor();
    assert.equal(await upload.getAttribute('href'),'#youtube-planner=atelier&channel=youtube&revision=3');
    assert.equal(await review.getAttribute('href'),'/social-publish.html?provider=linkedin#planner=atelier&channel=linkedin&revision=3');
    reads.length=0;
    await upload.click();
    const yt=page.locator('.youtube-upload-dialog[open][aria-busy=false]');
    await yt.waitFor();
    assert.equal(await yt.locator('#youtube-title').inputValue(),title);
    assert.equal(await yt.locator('#youtube-description').inputValue(),captions.youtube);
    assert.ok((await yt.innerText()).includes('Farben.webm'));
    assert.equal(await yt.locator('[data-yt=start]').count(),0);
    assert.ok(reads.includes('/api/planner/media/second'));
    assert.ok(!reads.includes('/api/planner/media/first'));
    await screenFits();
    await yt.locator('[data-yt=close]').click();
    assert.equal(profileChecks,0);
    await review.click();
    // Personal and company authors share this page. Never let a saved
    // channel silently pick the personal profile on the user's behalf.
    const author=page.locator('#author');
    await author.waitFor();
    assert.equal(await author.inputValue(),'');
    assert.equal(await page.locator('#preview').isDisabled(),true);
    assert.equal(profileChecks,0);
    await author.selectOption('member');
    await page.locator('#preview').click();
    await page.locator('#review').waitFor();
    assert.equal(await page.locator('#target').textContent(),'Nora Winter');
    assert.equal(await page.locator('#body').textContent(),edited);
    assert.equal(profileChecks,1);
    await verify(3,'second',edited);
    assert.deepEqual(writes.filter(path=>path.startsWith('/api/providers/')),[linkedin+'publishing/preview']);
    assert.deepEqual(errors,[]);
    console.log(width,'px text, photo and two different videos preserved, one channel changed, YouTube and LinkedIn previews only');
  } finally { await context.close(); DB.sql.close(); }
}

const nativeFetch=globalThis.fetch;
const files=generateMedia();
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try { for(const width of [390,1440]) await check(browser,width,files); }
finally { globalThis.fetch=nativeFetch; await browser.close(); }
