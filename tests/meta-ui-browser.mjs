// Run with Node and local Chromium/Playwright. All provider endpoints are mocked.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';

const {chromium} = await import(process.env.META_QA_PLAYWRIGHT || '/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const publicFiles = new Map([
  ['meta.html','text/html'],['meta.js','text/javascript'],['meta.css','text/css'],
  ['mastodon-request.js','text/javascript'],['saved-images.js','text/javascript'],['meta-handoff.js','text/javascript']
]);
const staticServer = createServer(async (req,res) => {
  const file = new URL(req.url,'http://127.0.0.1').pathname.slice(1);
  if (req.method !== 'GET' || !publicFiles.has(file)) { res.writeHead(404).end(); return; }
  const body = await readFile(new URL('../public/'+file,import.meta.url));
  res.writeHead(200,{'Content-Type':publicFiles.get(file),'Cache-Control':'no-store'}).end(body);
});
await new Promise(resolve => staticServer.listen(0,'127.0.0.1',resolve));
const base = `http://127.0.0.1:${staticServer.address().port}`;
const screenshots = process.env.META_QA_SCREENSHOTS;
if (screenshots) await mkdir(screenshots,{recursive:true});
const browser = await chromium.launch({headless:true,executablePath:process.env.META_QA_CHROMIUM || '/usr/bin/chromium',args:['--no-sandbox']});
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=','base64');
const results = [];
try {
  for (const width of [1440,390]) {
    const context = await browser.newContext({viewport:{width,height:950},locale:'de-DE'});
    const page = await context.newPage();
    const errors = [], external = [], writes = [], published = new Map(), previews = new Map();
    const connection = {id:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,pageId:'202',pageName:'Studio Nord Seite',
      instagramAccountId:'303',instagramUsername:'studio.nord',expiresAtMs:Date.now()+600000};
    const media = (id,mimeType,filename) => ({id,mimeType,filename,size:image.length,altText:'Testbild',url:'/api/planner/media/'+id});
    const mediaItems = [media('jpeg','image/jpeg','Pressefoto.jpg'),media('png','image/png','Plakat.png'),
      media('webp','image/webp','WebP.webp'),{...media('external','image/jpeg','Fremdbild.jpg'),url:'https://remote.invalid/photo.jpg'}];
    let stage = 'not_configured', wrongTarget = false, rejectPublish = false, noInstagram = false, publishingEnabled = false, instagramPublishingEnabled = false;
    page.on('pageerror',error => errors.push(error.message));
    await context.route('**/*',route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== base) { external.push(url.href); return route.abort(); }
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (request.method() === 'POST') writes.push([url.pathname,request.postDataJSON()]);
      assert.equal(request.headers()['x-planner-request'],url.pathname.includes('/planner/media/') ? undefined : '1');
      const json = (body,status=200) => route.fulfill({json:body,status});
      if (url.pathname === '/api/planner/state') return json({media:mediaItems,revision:12,channels:[{id:'facebook',platform:'facebook'}],
        posts:[{id:'saved-post',stage:'draft',variants:[{channelId:'facebook',body:'  Text aus dem Planer\n',format:'post',mediaIds:['png']}]}]});
      if (url.pathname === '/api/planner/media/jpeg' || url.pathname === '/api/planner/media/png') return route.fulfill({body:image,contentType:'image/png'});
      if (url.pathname.endsWith('/oauth/readiness')) return json({schemaVersion:1,provider:'meta',stage,publishingEnabled,
        instagramPublishingEnabled:publishingEnabled&&instagramPublishingEnabled&&!noInstagram,
        canStart:stage==='ready'||stage==='expired',canDisconnect:stage==='linked'||stage==='expired',
        connection:['linked','expired'].includes(stage)?{...connection,...noInstagram&&{instagramAccountId:null,instagramUsername:null}}:null});
      if (url.pathname.endsWith('/oauth/start')) return json({authorizationUrl:'https://evil.invalid/oauth',expiresAtMs:Date.now()+60000});
      if (url.pathname.endsWith('/oauth/disconnect')) { stage = 'ready'; return route.fulfill({status:204}); }
      if (url.pathname.endsWith('/publishing/preview')) {
        const body = request.postDataJSON();
        const id = (previews.size + 1).toString(16).padStart(64,'0');
        const item = mediaItems.find(item => item.id === body.mediaId);
        const target = body.provider === 'facebook' ? {id:connection.pageId,label:connection.pageName} : {id:connection.instagramAccountId,label:'@'+connection.instagramUsername};
        if (wrongTarget) target.id = '900';
        const preview = {id,provider:body.provider,text:body.text,media:item ? {id:item.id,name:item.filename} : null,
          target,expiresAtMs:Date.now()+60000,state:'review'};
        previews.set(id,preview);
        return json(preview);
      }
      if (url.pathname.endsWith('/publishing/submit')) {
        const body = request.postDataJSON();
        assert.equal(body.confirm,true);
        const preview = previews.get(body.id);
        assert.ok(preview);
        if (rejectPublish) return route.abort();
        const receipt = preview.provider === 'instagram' ? {id:preview.id,state:'processing'} : {id:preview.id,state:'published',remoteId:'202_205'};
        published.set(preview.id,receipt);
        return json(receipt);
      }
      if (url.pathname.endsWith('/publishing/advance')) {
        const body = request.postDataJSON();
        assert.equal(body.confirm,true);
        assert.equal(published.get(body.id).state,'processing');
        const receipt = {id:body.id,state:'published',remoteId:'306',warning:'CAPTION_NOT_ATTACHED'};
        published.set(body.id,receipt);
        return json(receipt);
      }
      if (url.pathname.endsWith('/publishing/status')) {
        const id = url.searchParams.get('id');
        return json(published.get(id) || previews.get(id));
      }
      return route.abort();
    });
    const at = id => page.locator('#meta-'+id);
    const text = (id,message) => page.locator('#meta-'+id).filter({hasText:message}).waitFor();
    const click = id => at(id).click();
    const sends = () => writes.filter(([path]) => /\/(submit|advance)$/.test(path));
    await page.goto(base+'/meta.html?meta=linked');
    await text('connection-status','keine Meta-Verbindung eingerichtet');
    assert.equal(new URL(page.url()).search,'');
    assert.equal(await at('editor').isHidden(),true);
    assert.equal(writes.length,0);

    stage = 'ready';
    await click('refresh');
    await click('ask-connect');
    assert.equal(await at('cancel-connect').evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('Escape');
    assert.equal(await at('ask-connect').evaluate(el=>el===document.activeElement),true);
    assert.equal(writes.length,0);
    await click('ask-connect');
    await click('start');
    await text('connection-status','Weiterleitung zu Facebook wurde nicht bestätigt');
    assert.deepEqual(writes.at(-1),['/api/providers/meta/oauth/start',{}]);
    assert.deepEqual(external,[]);

    stage = 'linked';
    await click('refresh');
    await text('publish-status','nicht freigeschaltet');
    assert.equal(await at('editor').isHidden(),true);
    publishingEnabled = true;
    noInstagram = true;
    await click('refresh');
    await at('editor').waitFor();
    assert.equal(await at('platform').locator('option[value="instagram"]').isDisabled(),true);
    noInstagram = false;
    await click('refresh');
    await page.locator('#meta-refresh:enabled').waitFor();
    assert.equal(await at('platform').locator('option[value="instagram"]').isDisabled(),true);
    instagramPublishingEnabled = true;
    await click('refresh');
    await page.locator('#meta-refresh:enabled').waitFor();
    assert.equal(await at('platform').locator('option[value="instagram"]').isEnabled(),true);
    assert.deepEqual(await at('image').locator('option').allTextContents(),['Kein Bild','Pressefoto.jpg','Plakat.png']);
    await page.goto(base+'/meta.html?qa=handoff#planner=saved-post&channel=facebook&revision=12');
    await text('publish-status','Gespeicherte Kanalvariante übernommen');
    assert.equal(await at('text').inputValue(),'  Text aus dem Planer\n');
    assert.equal(await at('image').inputValue(),'png');
    assert.equal(writes.length,1);
    await page.goto(base+'/meta.html?qa=reset');
    await at('editor').waitFor();
    await click('prepare');
    await text('publish-error','Ergänze einen Text oder wähle ein Bild');
    assert.equal(writes.length,1);
    await at('text').fill('<strong>Ein direkter Testbeitrag</strong>');
    wrongTarget = true;
    await click('prepare');
    await text('publish-error','Vorschau konnte nicht bestätigt');
    assert.equal(await at('send').isHidden(),true);
    wrongTarget = false;
    await click('prepare');
    await text('review-target','Facebook · Studio Nord Seite');
    assert.equal(await at('review-title').evaluate(el=>el===document.activeElement),true);
    assert.equal(await at('review-text').locator('strong').count(),0);
    assert.equal(sends().length,0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    if (screenshots) await page.screenshot({path:join(screenshots,`facebook-review-${width}.png`)});
    await click('edit');
    assert.equal(await at('text').evaluate(el=>el===document.activeElement),true);
    assert.equal(sends().length,0);
    await click('prepare');
    await click('send');
    await text('receipt-detail','Beitrags-ID 202_205');
    assert.equal(sends().length,1);
    await page.reload();
    await text('receipt-detail','Beitrags-ID 202_205');
    assert.equal(sends().length,1);

    await click('new-post');
    await at('platform').selectOption('instagram');
    assert.deepEqual(await at('image').locator('option').allTextContents(),['JPG-Bild auswählen','Pressefoto.jpg']);
    await click('prepare');
    await text('publish-error','gespeichertes JPG-Bild erforderlich');
    await at('image').selectOption('jpeg');
    await at('text').fill('Instagram-Bildtext');
    await click('prepare');
    await text('review-target','Instagram · @studio.nord');
    await text('review-filename','Pressefoto.jpg');
    assert.equal(sends().length,1);
    if (screenshots) await page.screenshot({path:join(screenshots,`instagram-review-${width}.png`)});
    await click('send');
    await text('receipt-detail','Meta verarbeitet');
    assert.equal(sends().length,2);
    await click('check-status');
    await text('receipt-detail','Meta verarbeitet');
    assert.equal(sends().length,2);
    await page.reload();
    await text('receipt-detail','Meta verarbeitet');
    assert.equal(sends().length,2);
    await click('advance');
    await text('receipt-detail','Bildunterschrift fehlt');
    assert.equal(sends().length,3);

    await click('new-post');
    await at('platform').selectOption('facebook');
    await at('text').fill('Unbestätigter Versuch');
    await click('prepare');
    const lastId = [...previews.keys()].at(-1);
    rejectPublish = true;
    await click('send');
    await text('publish-error','Versandstatus konnte nicht bestätigt');
    assert.equal(sends().length,4);
    assert.equal(new URL(page.url()).hash,'#receipt='+lastId);
    await page.reload();
    await text('receipt-detail','Versand ist noch nicht bestätigt');
    assert.equal(await at('send').isHidden(),true);
    assert.equal(await at('advance').isHidden(),true);
    assert.equal(sends().length,4);
    await click('ask-disconnect');
    await click('disconnect');
    await text('connection-status','Facebook-Seite kann jetzt verbunden werden');
    assert.deepEqual(writes.at(-1),['/api/providers/meta/oauth/disconnect',{connectionId:connection.id,revision:4}]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    results.push({width,mockedActions:writes.length,sends:sends().length,external:external.length,overflow:false});
    await context.close();
  }
  console.log(results);
} finally {
  await browser.close();
  await new Promise(resolve => staticServer.close(resolve));
}
