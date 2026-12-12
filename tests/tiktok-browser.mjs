// Run node tests/tiktok-browser.mjs after npm run build with Playwright, Chromium and FFmpeg.
// Chromium and both Workers use local fixtures. No OAuth, media or upload request leaves the test.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const origin='https://planner.example',mediaOrigin='https://media.example.org',owner='alice';
const oauth='/api/providers/tiktok/oauth/',publishing='/api/providers/tiktok/publishing/';
const scope='user.info.basic,video.upload',granted='video.upload,user.info.basic';
const code='fixture-tiktok-code',token='fixture-tiktok-access-token',refresh='fixture-tiktok-refresh-token';
const publishId='v_inbox_url~v2.123456789',account='Studio Néon',openId='fixture-open-id';
const title='Nordlicht',caption='Vier Sekunden Farbspiel 🌌\n#Licht #Kurzvideo';
const entries=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);

// The compiled fetch handler captures this clock. Chromium advances with it for the expiry case.
let offset=0;
const realNow=Date.now,realFetch=globalThis.fetch;
Date.now=()=>realNow()+offset;
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js').finally(()=>{Date.now=realNow;});
const {default:mediaWorker}=await import(process.env.SOCIAL_QA_MEDIA_WORKER||'../dist/tiktok-media/index.js');

// A seekable output file gives the browser a finite duration for both containers.
function clip(extension) {
  const directory=mkdtempSync(join(tmpdir(),'takt-tiktok-'));
  const name=title+'.'+extension,path=join(directory,name);
  const input='gradients=s=360x640:r=30:d=4:n=4:type=spiral:seed=9:c0=0x302354:c1=0x66539c:c2=0xa7dddc:c3=0xebb89c:speed=0.015';
  const codec=extension==='mp4'?['-c:v','libx264','-preset','veryfast','-movflags','+faststart']:
    ['-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','8'];
  try {
    execFileSync(process.env.SOCIAL_QA_FFMPEG||'ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i',input,
      '-pix_fmt','yuv420p','-threads','2',...codec,path]);
    const bytes=readFileSync(path),digest=createHash('sha256').update(bytes).digest('hex');
    return {bytes,video:{id:'aurora',name,type:'video/'+extension,size:bytes.length,digest}};
  } finally { rmSync(directory,{recursive:true,force:true}); }
}

async function seed({DB,BUCKET},{video,bytes}) {
  for (const {tag} of entries) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repository=new PlannerRepository(DB,{hasBucket:true});
  const key=owner+'/'+video.id;
  await BUCKET.put(key,bytes);
  await repository.addMedia(owner,{id:video.id,key,filename:video.name,mimeType:video.type,size:video.size,altText:'Lichtspirale'});
  const timezone='Europe/Berlin',scheduledAt=new Date(Math.floor(Date.now()/60000)*60000+86400000).toISOString();
  return repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:'tiktok',platform:'tiktok',name:'TikTok',postingSchedule:null}],
    posts:[{id:'licht',title,body:'Gemeinsamer Text',stage:'planned',scheduleBinding:null,timezone,scheduledAt,
      variants:[{id:'licht-clip',channelId:'tiktok',body:caption,inheritsBody:false,format:'post',status:'planned',
        scheduledAt,timezone,mediaIds:[video.id]}]}]});
}

function provider(env) {
  const grants=[],pulls=[],checks=[];
  let accessToken;
  async function send(request) {
    const url=new URL(request.url);
    const reply=data=>fixtureResponse(request.url,data);
    const success=data=>reply({data,error:{code:'ok',message:'',log_id:'fixture-log-id'}});
    assert.equal(url.origin,'https://open.tiktokapis.com');
    assert.equal(request.headers.get('Cookie'),null);
    assert.equal(request.headers.get('oai-authenticated-user-id'),null);
    if (url.pathname==='/v2/oauth/token/') {
      assert.equal(request.method,'POST');
      const form=Object.fromEntries(new URLSearchParams(await request.text()));
      const client={client_key:env.TAKT_TIKTOK_CLIENT_ID,client_secret:env.TAKT_TIKTOK_CLIENT_SECRET};
      if (grants.length===0) assert.deepEqual(form,{...client,grant_type:'authorization_code',code,redirect_uri:origin+oauth+'callback'});
      else assert.deepEqual(form,{...client,grant_type:'refresh_token',refresh_token:refresh+'-1'});
      grants.push(form.grant_type);
      accessToken=token+'-'+grants.length;
      return reply({access_token:accessToken,token_type:'Bearer',expires_in:3600,scope:granted,
        open_id:openId,refresh_token:refresh+'-'+grants.length,refresh_expires_in:86400});
    }
    assert.ok(accessToken);
    assert.equal(request.headers.get('Authorization'),'Bearer '+accessToken);
    if (request.method==='GET') {
      assert.equal(url.pathname+url.search,'/v2/user/info/?fields=open_id,display_name');
      return success({user:{open_id:openId,display_name:account}});
    }
    assert.equal(request.method,'POST');
    const body=await request.json();
    if (url.pathname+url.search==='/v2/post/publish/inbox/video/init/') {
      const ticket=body.source_info?.video_url;
      assert.deepEqual(body,{source_info:{source:'PULL_FROM_URL',video_url:ticket}});
      assert.equal(new URL(ticket).origin,mediaOrigin);
      assert.match(ticket.slice(mediaOrigin.length),/^\/tiktok-media\/[A-Za-z0-9_-]{43}$/);
      pulls.push(ticket);
      return success({publish_id:publishId});
    }
    assert.equal(url.pathname+url.search,'/v2/post/publish/status/fetch/');
    assert.deepEqual(body,{publish_id:publishId});
    checks.push(body.publish_id);
    return success({status:checks.length===1?'SEND_TO_USER_INBOX':'PUBLISH_COMPLETE'});
  }
  return {send,grants,pulls,checks};
}

async function check(browser,width,fixture,{queueLogin=false,composerLogin=false}={}) {
  offset=0;
  const {video,bytes}=fixture;
  const DB=new D1TestAdapter();
  const context=await browser.newContext({viewport:{width,height:850},hasTouch:composerLogin,serviceWorkers:'block'});
  context.setDefaultTimeout(9000);
  const errors=[],writes=[];
  const page=await context.newPage();
  try {
    const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin,
      TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
      TAKT_TIKTOK_CLIENT_ID:'fixture-client',TAKT_TIKTOK_CLIENT_SECRET:'fixture-social-secret',
      TAKT_TIKTOK_MEDIA_ORIGIN:mediaOrigin,TAKT_TIKTOK_UPLOAD_ENABLED:'true'};
    const saved=await seed(env,fixture);
    const revision=saved.revision+(composerLogin?1:0);
    const {send,grants,pulls,checks}=provider(env);
    const renew=width===390,renewReceipt=width===320,loseResponse=width===390;
    globalThis.fetch=async request=>{
      try { return await send(request); }
      catch (error) { errors.push(error.message); throw error; }
    };
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if (url.origin==='https://www.tiktok.com') {
        assert.equal(url.pathname,'/v2/auth/authorize/');
        assert.equal(url.searchParams.get('client_key'),env.TAKT_TIKTOK_CLIENT_ID);
        assert.equal(url.searchParams.get('response_type'),'code');
        assert.equal(url.searchParams.get('scope'),scope);
        assert.equal(url.searchParams.get('redirect_uri'),origin+oauth+'callback');
        const state=url.searchParams.get('state');
        assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
        const target=origin+oauth+'callback?'+new URLSearchParams({state,code,scopes:granted});
        return route.fulfill({status:200,contentType:'text/html',body:'<a href="'+target+'" id="allow">Allow</a>'});
      }
      if (url.origin!==origin) { errors.push(url.origin); return route.abort(); }
      if (request.method()!=='GET') writes.push(url.pathname);
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if (response.status===303) {
        assert.equal(url.pathname,oauth+'callback');
        const location=response.headers.get('Location');
        assert.equal(location,origin+'/?tiktok=linked#connections');
        // Playwright only intercepts the first URL in an HTTP redirect chain.
        return route.fulfill({status:200,contentType:'text/html',body:'<script>location.replace("'+location+'")</script>'});
      }
      const body=Buffer.from(await response.arrayBuffer());
      if (url.pathname.startsWith('/api/')) {
        for (const value of [env.TAKT_TIKTOK_CLIENT_SECRET,token,refresh,publishId,mediaOrigin]) {
          assert.equal(body.includes(value),false,'private data in '+url.pathname);
        }
      }
      // Server accepted the transfer, but the client did not receive confirmation.
      if (loseResponse && url.pathname===publishing+'upload' && response.ok) return route.abort('connectionreset');
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'horizontal overflow');
    async function capture(step) {
      if (process.env.SOCIAL_QA_SCREENSHOTS) await page.screenshot({
        path:join(process.env.SOCIAL_QA_SCREENSHOTS,'takt-tiktok-'+width+'-'+step+'.png'),fullPage:true});
    }
    const planner='/tiktok-upload.html#planner=licht&channel=tiktok&revision='+revision;
    if (queueLogin || composerLogin) {
      // Start from an unlinked, saved video. The editor must persist its
      // changed caption before leaving, then return to this exact revision.
      const expected=composerLogin?'Neuer Clip aus unserem Atelier 🎨\n#Nordlicht':caption;
      const before=composerLogin?['/api/planner/state',oauth+'start']:[oauth+'start'];
      const checkedWrites=()=>composerLogin?writes.filter(path=>!path.startsWith('/api/planner/workspaces/')):writes;
      await page.goto(origin+'/#queue');
      const connect=page.locator('[data-queue-connect=licht][data-queue-delivery-channel=tiktok]');
      await connect.waitFor();
      assert.equal(await connect.getAttribute('data-revision'),String(saved.revision));
      assert.match(await connect.innerText(),/Verbinden & prüfen/);
      assert.deepEqual(writes,[]);
      await fits();
      if (composerLogin) {
        await page.locator('.agenda-post[data-post-id=licht]').click();
        const editor=page.locator('#composer[open]');
        await editor.locator('[data-composer-account=tiktok][data-account-state=login]').waitFor({state:'attached'});
        assert.equal(await editor.locator('#composer-channels input:checked').inputValue(),'tiktok');
        await editor.locator('#text-tab-tiktok').click();
        await editor.locator('#preview-cover video').waitFor({state:'attached'});
        assert.equal(await editor.locator('#post-text').inputValue(),caption);
        await editor.locator('#post-text').fill(expected);
        const login=editor.locator('#composer-login');
        await login.waitFor();
        await login.scrollIntoViewIfNeeded();
        assert.equal(await editor.locator('#composer-login-label').textContent(),'Planen & mit TikTok verbinden');
        assert.ok(await login.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await fits();
        await capture('editor-login');
        const [save]=await Promise.all([
          page.waitForResponse(r=>r.url()===origin+'/api/planner/state' && r.request().method()==='PUT'),
          login.tap()
        ]);
        assert.equal(save.status(),200);
        const current=await new PlannerRepository(DB,{hasBucket:true}).load(owner);
        assert.equal(current.revision,revision);
        const [post]=current.posts;
        assert.deepEqual([post.id,post.body,post.stage,post.scheduledAt],
          ['licht','Gemeinsamer Text','planned',saved.posts[0].scheduledAt]);
        assert.deepEqual(post.variants.map(item=>[item.channelId,item.body,item.mediaIds]),[['tiktok',expected,[video.id]]]);
      } else {
        await capture('connect');
        await connect.click();
      }
      await page.locator('#allow').waitFor();
      assert.deepEqual(grants,[]);
      assert.deepEqual(checkedWrites(),before);
      const [preview]=await Promise.all([page.waitForResponse(origin+publishing+'preview'),page.locator('#allow').click()]);
      assert.deepEqual(preview.request().postDataJSON(),{source:{postId:'licht',channelId:'tiktok',revision}});
      assert.deepEqual((await preview.json()).video,video);
      await page.locator('#review').waitFor();
      assert.equal(context.pages().length,1);
      assert.equal(page.url(),origin+planner);
      assert.equal(await page.locator('#target').textContent(),account);
      assert.equal(await page.locator('#filename').textContent(),video.name);
      assert.equal(await page.locator('#caption').textContent(),expected);
      await page.waitForFunction(()=>!document.getElementById('consent').disabled);
      assert.equal(await page.locator('#consent').isChecked(),false);
      assert.equal(await page.locator('#upload').isDisabled(),true);
      await fits();
      await page.locator('#queue').click();
      await page.locator('a[data-queue-delivery-channel=tiktok][href="'+planner+'"]').waitFor();
      assert.deepEqual(grants,['authorization_code']);
      assert.deepEqual(checkedWrites(),[...before,publishing+'preview']);
      assert.deepEqual(pulls,[]);
      assert.deepEqual(checks,[]);
      assert.deepEqual(errors,[]);
      console.log(width,video.type,'TikTok login from',composerLogin?'editor':'Queue','reviewed the saved video, no upload');
      return;
    }
    const card=page.locator('.connection-card[aria-labelledby="connection-tiktok"]');
    await page.goto(origin+'/#connections');
    await card.getByText('Profil und Upload ins TikTok-Postfach').waitFor();
    await card.getByText('Mit TikTok verbinden').click();
    await page.locator('#allow').click();
    await card.getByText('Verbunden · '+account).waitFor();
    assert.equal(page.url(),origin+'/#connections');
    const open=card.getByRole('link',{name:'Upload öffnen'});
    assert.equal(await open.getAttribute('href'),'/tiktok-upload.html');
    await fits();
    if (width===1440) {
      // Inspect a standalone media-library preview. Leaving it never starts a transfer.
      await open.click();
      await page.locator('#picker').waitFor();
      await page.locator('#search').fill(title);
      await page.locator('#videos [data-media-id="'+video.id+'"]').click();
      await page.locator('#review').waitFor();
      assert.equal(await page.locator('#consent').isChecked(),false);
      assert.equal(await page.locator('#upload').isDisabled(),true);
      assert.equal(pulls.length,0);
    }
    async function expire() {
      await page.goto('about:blank');
      offset=65*60000;
      await page.clock.setFixedTime(new Date(realNow()+offset));
    }
    if (renew) await expire();
    await page.goto(origin+'/#queue');
    const delivery=page.locator('a[data-queue-delivery-channel="tiktok"]');
    const renewal=page.locator('button[data-queue-renew="licht"][data-queue-delivery-channel="tiktok"]');
    const action=renew?renewal:delivery;
    await action.waitFor();
    if (renew) assert.match(await action.innerText(),/Erneuern & prüfen/);
    else assert.equal(await delivery.getAttribute('href'),planner);
    assert.deepEqual(grants,['authorization_code']);
    await fits();
    await capture('queue');
    const [preview]=await Promise.all([page.waitForResponse(origin+publishing+'preview'),action.click()]);
    assert.deepEqual(preview.request().postDataJSON(),{source:{postId:'licht',channelId:'tiktok',revision}});
    const review=await preview.json();
    assert.equal(review.state,'review');
    assert.equal(review.targetLabel,account);
    assert.deepEqual(review.video,video);
    assert.equal(review.text,caption);
    await page.locator('#review').waitFor();
    assert.equal(await page.locator('#target').textContent(),account);
    assert.ok((await page.locator('#filename').textContent()).includes(video.name));
    assert.equal(await page.locator('#caption').textContent(),caption);
    assert.equal(await page.locator('#consent').isChecked(),false);
    assert.equal(await page.locator('#upload').isDisabled(),true);
    const dimensions=await page.locator('#video').evaluate(async element=>{
      element.muted=true;
      await element.play();
      element.pause();
      return [element.videoWidth,element.videoHeight,element.duration];
    });
    assert.deepEqual(dimensions,[360,640,4]);
    await fits();
    await capture('review');
    await page.locator('#consent').check();
    assert.equal(pulls.length,0);
    assert.deepEqual(checks,[]);
    const receiptLink='/tiktok-upload.html#receipt='+review.id;
    const result=page.locator('#result');
    if (width===1440) await page.locator('#upload').dblclick();
    else await page.locator('#upload').click();
    if (loseResponse) {
      await page.locator('#check').waitFor();
      assert.equal(pulls.length,1);
      const [recovered]=await Promise.all([page.waitForResponse(origin+publishing+'status?id='+review.id),page.locator('#check').click()]);
      assert.equal((await recovered.json()).state,'processing');
    }
    await result.filter({hasText:'Übertragung läuft'}).waitFor();
    assert.equal(page.url(),origin+receiptLink);
    assert.equal(pulls.length,1);
    assert.deepEqual(checks,[]);
    await fits();
    await capture('processing');
    if (width===320) {
      await page.locator('#cancel').click();
      await page.locator('#confirm-cancel').waitFor();
      await fits();
      await page.locator('#keep').click();
      await page.locator('#confirm-cancel').waitFor({state:'hidden'});
    }

    // Only the simulated provider gets this URL. It has no user cookie or OAI identity.
    const publicEnv={DB,BUCKET:env.BUCKET,TAKT_SITE_ID:env.TAKT_SITE_ID,TAKT_SITE_ORIGIN:origin,
      TAKT_TIKTOK_MEDIA_ORIGIN:mediaOrigin,TAKT_TIKTOK_UPLOAD_ENABLED:'true'};
    const download=()=>renew?worker.fetch(new Request(pulls[0]),env):mediaWorker.fetch(new Request(pulls[0]),publicEnv);
    const media=await download();
    assert.equal(media.status,200);
    assert.equal(media.headers.get('Content-Type'),video.type);
    assert.match(media.headers.get('Cache-Control'),/no-store/);
    assert.deepEqual(Buffer.from(await media.arrayBuffer()),bytes);
    const [checked]=await Promise.all([page.waitForResponse(origin+publishing+'check'),page.locator('#check').click()]);
    assert.deepEqual(checked.request().postDataJSON(),{id:review.id});
    const receipt=await checked.json();
    assert.equal(receipt.id,review.id);
    assert.equal(receipt.state,'inbox');
    assert.equal(receipt.remoteUrl,null);
    assert.equal(receipt.canCancel,false);
    assert.equal(receipt.postId,'licht');
    assert.equal(receipt.channelId,'tiktok');
    assert.equal(receipt.text,caption);
    await result.filter({hasText:'Im TikTok-Postfach'}).waitFor();
    assert.equal(await page.locator('#upload').isVisible(),false);
    assert.equal(await page.locator('#cancel').isVisible(),false);
    assert.ok((await download()).status>=400);
    await fits();

    if (renewReceipt) {
      // Renewal after delivery must reopen this receipt, never prepare another upload.
      await expire();
      await page.goto(origin+'/#queue');
      await renewal.filter({hasText:'Im TikTok-Postfach'}).waitFor();
      assert.match(await renewal.innerText(),/Erneuern & prüfen/);
      await renewal.click();
      await result.filter({hasText:'Im TikTok-Postfach'}).waitFor();
      assert.equal(page.url(),origin+receiptLink);
    }
    await page.locator('#queue').click();
    await delivery.filter({hasText:'Im TikTok-Postfach'}).waitFor();
    assert.equal(await delivery.getAttribute('href'),receiptLink);
    assert.equal(await page.locator('a.queue-delivery-published[data-queue-delivery-channel="tiktok"]').count(),0);
    await page.locator('[data-queue-mode="journal"]').click();
    const row=page.locator('.journal-row',{hasText:'Im TikTok-Postfach'});
    const receiptAction=row.locator('a[href="'+receiptLink+'"]');
    await receiptAction.waitFor();
    assert.equal(await row.getByRole('link',{name:'Original'}).count(),0);
    await fits();
    await capture('journal');
    await page.locator('#journal-filter').selectOption('published');
    await page.locator('.journal-row').waitFor({state:'hidden'});
    await page.locator('#journal-filter').selectOption('waiting');
    const [status]=await Promise.all([page.waitForResponse(origin+publishing+'status?id='+review.id),receiptAction.click()]);
    assert.equal((await status.json()).state,'inbox');
    await result.filter({hasText:'Im TikTok-Postfach'}).waitFor();
    await capture('inbox');
    assert.deepEqual(checks,[publishId]);
    if (width===1440) {
      // Only a second, explicit status check after the creator posts in TikTok can say "published".
      offset+=5000;
      const [completed]=await Promise.all([page.waitForResponse(origin+publishing+'check'),page.locator('#check').click()]);
      const final=await completed.json();
      assert.equal(final.state,'published');
      assert.equal(final.id,review.id);
      assert.equal(final.remoteUrl,null);
      assert.equal(final.canCheck,false);
      await result.filter({hasText:'Auf TikTok veröffentlicht'}).waitFor();
      assert.equal(await page.locator('#check').isVisible(),false);
      await page.locator('#queue').click();
      await delivery.filter({hasText:'Veröffentlicht'}).waitFor();
      assert.equal(await delivery.getAttribute('href'),receiptLink);
      await page.locator('[data-queue-mode="journal"]').click();
      await page.locator('#journal-filter').selectOption('published');
      await page.locator('.journal-row',{hasText:'Veröffentlicht'}).locator('a[href="'+receiptLink+'"]').waitFor();
      await page.locator('#journal-filter').selectOption('waiting');
      await page.locator('.journal-row').waitFor({state:'hidden'});
      assert.deepEqual(checks,[publishId,publishId]);
    }
    assert.equal(pulls.length,1);
    assert.deepEqual(grants,renew || renewReceipt?['authorization_code','refresh_token']:['authorization_code']);
    assert.deepEqual(writes,[oauth+'start',...(width===1440?[publishing+'preview']:[]),...(renew?[oauth+'refresh']:[]),
      publishing+'preview',publishing+'upload',publishing+'check',...(renewReceipt?[oauth+'refresh']:[]),
      ...(width===1440?[publishing+'check']:[])]);
    if (width===1440) {
      // Real in-browser rendering, media save and review. No AI service or upload permission is implied.
      const before=writes.length;
      await page.goto(origin+'/studio.html');
      await page.locator('#studio-channels input[value=tiktok]').check();
      await page.locator('#studio-duration').selectOption('15');
      await page.locator('#studio-manual').click();
      await page.locator('#studio-title').fill('Heute im Atelier');
      await page.locator('#studio-scene-heading').fill('Licht und Farbe');
      await page.locator('#studio-scene-seconds').fill('3');
      await page.locator('#studio-render').click();
      await page.locator('#studio-save').waitFor({timeout:18000});
      assert.equal(await page.locator('#studio-caption').inputValue(),'');
      await page.locator('#studio-save').click();
      const link=page.locator('#studio-tiktok-upload');
      await link.waitFor();
      const href=await link.getAttribute('href');
      assert.match(href,/^\/tiktok-upload\.html#planner=studio-[a-f0-9-]+&channel=tiktok&revision=\d+$/);
      await link.click();
      await page.locator('#review').waitFor();
      await page.waitForFunction(()=>!document.getElementById('consent').disabled);
      assert.equal(await page.locator('#consent').isChecked(),false);
      assert.equal(await page.locator('#upload').isDisabled(),true);
      assert.equal(await page.locator('#video').evaluate(video=>video.videoWidth),720);
      assert.deepEqual(writes.slice(before),['/api/planner/media','/api/planner/state',publishing+'preview']);
      assert.equal(pulls.length,1);
    }
    assert.deepEqual(errors,[]);
    console.log(width,video.type,'TikTok OAuth, queue, consent, single mock transfer, inbox and journal passed',
      renew?'(renewal and recovery after lost response)':renewReceipt?'(renewal after delivery)':'(explicit publication check)');
  } finally { await context.close(); DB.sql.close(); }
}

const mp4=clip('mp4'),webm=clip('webm');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  await check(browser,320,mp4,{composerLogin:true});
  await check(browser,390,webm,{queueLogin:true});
  for (const width of [320,390,1440]) await check(browser,width,width===390?webm:mp4);
}
finally { globalThis.fetch=realFetch; await browser.close(); }
