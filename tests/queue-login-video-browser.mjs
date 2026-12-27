// Both posts include a channel-specific body. Only the local OAuth fixtures can answer provider requests.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {createProviderFixture as linkedinFixture} from './oauth/linkedin-provider-fixture.mjs';
import {createProviderFixture as youtubeFixture,fixtureResponse} from './youtube-oauth/youtube-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const owner='alice',siteOrigin='https://planner.example',siteId='fixture-site',timezone='Europe/Berlin';
const linkedinText='Das neue Atelier öffnet am Samstag.',description='Ein Rundgang 🌿\nHinter den Kulissen';
const title='Das Atelier',filename='Rundgang.webm',postId='atelier';
const oauth=id=>'/api/providers/'+id+'/oauth/';
const youtube='/api/providers/youtube/',uploads=youtube+'uploads/';
const code='fixture-code';
const planner='/api/planner/state';

async function seed({DB,BUCKET},draft) {
  const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
  for (const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repo=new PlannerRepository(DB,{hasBucket:true});
  const bytes=execFileSync(process.env.SOCIAL_QA_FFMPEG||'ffmpeg',['-loglevel','error','-f','lavfi','-i',
    'color=c=olive:s=160x240:r=8:d=1','-c:v','libvpx','-threads','1','-f','webm','pipe:1']);
  await BUCKET.put('alice/clip',bytes);
  await repo.addMedia(owner,{id:'clip',key:'alice/clip',filename,mimeType:'video/webm',size:bytes.length,altText:title});
  const stage=draft?'draft':'planned';
  const scheduledAt=draft?null:new Date(Math.floor(Date.now()/60000)*60000+86400000).toISOString();
  const variant=(channelId,body,mediaIds)=>({id:channelId+'-item',channelId,body,inheritsBody:false,
    format:'post',status:stage,scheduledAt,timezone,mediaIds});
  const {revision}=await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:'youtube',platform:'youtube',name:'YouTube',postingSchedule:null},
      {id:'linkedin',platform:'linkedin',name:'LinkedIn',postingSchedule:null}],
    posts:[variant('linkedin',linkedinText,[]),variant('youtube',description,['clip'])].map(item=>({
      id:postId+'-'+item.channelId,title,body:'Gemeinsamer Text',stage,scheduleBinding:null,timezone,scheduledAt,
      variants:[item]}))});
  return {revision,bytes,repo,scheduledAt};
}

async function saveWithoutVideo(page,repo) {
  await page.goto(siteOrigin+'/#drafts');
  await page.locator('body[data-planner-view=drafts] .create-post').click();
  const editor=page.locator('#composer[open]');
  await editor.locator('#composer-channels input[value=youtube]').check();
  await editor.locator('[data-composer-account=youtube][data-account-state=login]').waitFor({state:'attached'});
  const caption='Zum Rundgang fehlt noch das Video.';
  await editor.locator('#post-text').fill(caption);
  assert.equal(await editor.locator('#composer-channels input:checked').count(),1);
  assert.ok(await editor.locator('#composer-login').isHidden());
  await editor.locator('#save-draft').click();
  await editor.waitFor({state:'hidden'});
  const {posts}=await repo.load(owner);
  const draft=posts.find(p=>p.body===caption);
  assert.equal(draft.stage,'draft');
  assert.deepEqual(draft.variants.map(v=>[v.channelId,v.mediaIds]),[['youtube',[]]]);
  assert.equal(page.url(),siteOrigin+'/#drafts');
}

async function editAndConnect(page,repo,id,body,scheduledAt) {
  const key=postId+'-'+id;
  const before=await repo.load(owner);
  const card=scheduledAt?'.agenda-post':'.post-card';
  await page.locator(card+'[data-post-id="'+key+'"]').click();
  const editor=page.locator('#composer[open]');
  await editor.locator('[data-composer-account='+id+'][data-account-state=login]').waitFor({state:'attached'});
  assert.equal(await editor.locator('#composer-channels input:checked').inputValue(),id);
  await editor.locator('#text-tab-'+id).click();
  assert.notEqual(await editor.locator('#post-text').inputValue(),body);
  await editor.locator('#post-text').fill(body);
  const login=editor.locator('#composer-channels + #composer-login');
  await login.waitFor();
  const action=scheduledAt?'Planen':'Speichern';
  assert.equal(await login.innerText(),action+' & mit '+(id==='linkedin'?'LinkedIn':'YouTube')+' verbinden');
  assert.ok(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth));
  const [save]=await Promise.all([
    page.waitForResponse(r=>r.url()===siteOrigin+planner && r.request().method()==='PUT'),
    login.click()
  ]);
  assert.equal(save.status(),200);
  await page.locator('#allow').waitFor();
  assert.equal(loginHost[new URL(page.url()).hostname],id);
  const saved=await repo.load(owner);
  assert.equal(saved.revision,before.revision+1);
  assert.equal(saved.posts.length,before.posts.length);
  const post=saved.posts.find(p=>p.id===key);
  assert.deepEqual([post.stage,post.title,post.body,post.scheduledAt],[scheduledAt?'planned':'draft',title,'Gemeinsamer Text',scheduledAt]);
  assert.deepEqual(post.variants.map(v=>[v.channelId,v.body,v.mediaIds,v.scheduledAt]),
    [[id,body,id==='youtube'?['clip']:[],scheduledAt]]);
  return saved.revision;
}

async function approvePrivateUpload(page,dialog,fixture,{revision,bytes}){
  const endpoint='https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable';
  const start=endpoint+'&part=snippet%2Cstatus%2CprocessingDetails&notifySubscribers=false';
  const session=endpoint+'&upload_id=fixture-session',videoId='a1B2c3D4e5F';
  const channelId=fixture.options.channels.items[0].id;
  fixture.overrides.set(start,()=>fixtureResponse(start,{}, {headers:{Location:session}}));
  fixture.overrides.set(session,()=>fixtureResponse(session,{id:videoId,snippet:{channelId},status:{privacyStatus:'private'}},{status:201}));
  const before=fixture.requests.length;
  await dialog.locator('[data-yt=ingest]').click();
  await dialog.locator('.youtube-saved').waitFor();
  await dialog.locator('#youtube-category-choice').selectOption('22');
  await dialog.locator('#youtube-plan-visibility').selectOption('private');
  for(const name of ['madeForKids','containsSyntheticMedia'])await dialog.locator('input[name="'+name+'"][value=no]').check();
  const [prepare]=await Promise.all([page.waitForResponse(siteOrigin+uploads+'prepare'),dialog.locator('[data-yt=prepare]').click()]);
  assert.equal(prepare.status(),201);
  assert.deepEqual(prepare.request().postDataJSON().source,{postId:postId+'-youtube',channelId:'youtube',revision});
  const {upload:plan}=await prepare.json();
  assert.equal(plan.state,'prepared');
  assert.equal(plan.operation.channelId,channelId);
  await dialog.locator('.youtube-operation .youtube-plan').waitFor();
  assert.equal(await dialog.locator('.youtube-receipt-details').count(),0);
  const approve=dialog.locator('[data-yt=start]');
  assert.ok(await approve.isDisabled());
  await dialog.locator('#youtube-visibility').selectOption('private');
  assert.ok(await approve.isDisabled());
  await dialog.locator('[data-yt-consent=communityGuidelines]').click();
  assert.ok(await approve.isEnabled());
  assert.equal(fixture.requests.length,before);
  const [chunk]=await Promise.all([page.waitForResponse(siteOrigin+uploads+plan.operationId+'/chunk'),approve.click()]);
  const {upload}=await chunk.json();
  assert.equal(upload.operationId,plan.operationId);
  assert.equal(upload.state,'upload_accepted');
  assert.equal(upload.videoId,videoId);
  const sent=fixture.requests.slice(before);
  assert.deepEqual(sent.map(r=>r.method),['GET','POST','PUT']);
  const metadata=await sent[1].json();
  assert.equal(metadata.status.privacyStatus,'private');
  assert.equal(metadata.snippet.title,title);
  assert.equal(metadata.snippet.description,description);
  assert.deepEqual(Buffer.from(await sent[2].arrayBuffer()),bytes);
  await dialog.locator('[data-yt=inspect]').waitFor();
  return upload;
}

async function checkReceipt(page,dialog,upload,viaJournal){
  await dialog.locator('[data-yt=close]').click();
  await dialog.waitFor({state:'hidden'});
  const href='#youtube-upload='+upload.operationId;
  const delivery=page.locator('a[data-queue-delivery-channel=youtube]',{hasText:'Hochgeladen'});
  await delivery.waitFor();
  assert.equal(await delivery.getAttribute('href'),href);
  if(viaJournal){
    await page.reload();
    await delivery.waitFor();
    assert.equal(await delivery.getAttribute('href'),href);
  }
  assert.doesNotMatch(await delivery.innerText(),/veröffentlicht/i);
  assert.equal(await page.locator('.queue-delivery-published[data-queue-delivery-channel=youtube]').count(),0);
  await page.locator('[data-queue-mode=journal]').click();
  const row=page.locator('.journal-row',{hasText:'YouTube'});
  const receipt=row.getByRole('link',{name:'Upload-Status'});
  assert.equal(await receipt.getAttribute('href'),href);
  assert.match(await row.locator('.journal-state').textContent(),/Hochgeladen/);
  assert.match(await row.innerText(),/Privat/);
  assert.doesNotMatch(await row.innerText(),/veröffentlicht/i);
  assert.equal(await row.getByRole('link',{name:'Original'}).count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('#journal-filter').selectOption('published');
  await row.waitFor({state:'hidden'});
  await page.locator('#journal-filter').selectOption('uploaded');
  await receipt.waitFor();
  if(!viaJournal)await page.locator('[data-queue-mode=plan]').click();
  const [read]=await Promise.all([page.waitForResponse(siteOrigin+uploads+upload.operationId),(viaJournal?receipt:delivery).click()]);
  assert.equal(read.request().method(),'GET');
  assert.deepEqual((await read.json()).upload,upload);
  await dialog.locator('.youtube-operation [data-yt=inspect]').waitFor();
  const details=dialog.locator('.youtube-receipt-details');
  assert.equal(await details.evaluate(node=>node.open),false);
  await details.locator(':scope > summary').click();
  assert.ok((await details.locator('.youtube-plan').innerText()).includes(upload.fingerprint));
  assert.equal(await dialog.locator('[data-yt=start],[data-yt=ingest],[data-yt=prepare],.youtube-history').count(),0);
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  if(viaJournal){
    // A copied receipt link must also work without any cached upload state.
    await page.goto('about:blank');
    const [fresh]=await Promise.all([page.waitForResponse(siteOrigin+uploads+upload.operationId),page.goto(siteOrigin+'/'+href)]);
    assert.deepEqual((await fresh.json()).upload,upload);
    await dialog.locator('.youtube-operation [data-yt=inspect]').waitFor();
    assert.equal(await details.evaluate(node=>node.open),false);
  }
}

const loginHost={'www.linkedin.com':'linkedin','accounts.google.com':'youtube'};
function consent(route,url,id,provider) {
  const params=url.searchParams;
  assert.equal(url.pathname,id==='linkedin'?'/oauth/v2/authorization':'/o/oauth2/v2/auth');
  assert.equal(params.get('client_id'),provider[id].clientId);
  assert.equal(params.get('redirect_uri'),siteOrigin+oauth(id)+'callback');
  assert.equal(params.get('response_type'),'code');
  const nonce=params.get('nonce'),state=params.get('state');
  assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
  if (id==='linkedin') provider.linkedin.setNonce(nonce);
  else provider.youtube.setAttempt({nonce,codeChallenge:params.get('code_challenge')},code);
  const target=params.get('redirect_uri')+'?'+new URLSearchParams({state,code,...(id==='youtube'?{iss:provider.youtube.issuer}:{})});
  return route.fulfill({contentType:'text/html',body:'<a id="allow" href="'+target+'">Allow</a>'});
}

const nativeFetch=globalThis.fetch;
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
// A new draft from the media library must neither modify the source post nor
// repeat the previous upload. Check both the card and the full preview.
async function reuseFromLibrary(page,repo,width){
  const before=await repo.load(owner);
  await page.goto(siteOrigin+'/#media');
  if(width===390){
    await page.locator('[data-library-preview="clip"]').click();
    assert.equal(await page.locator('.gallery-frame video').getAttribute('src'),'/api/planner/media/clip');
    await page.locator('[data-gallery-plan]').click();
  }else await page.locator('[data-library-copy="clip"]').click();
  const editor=page.locator('#composer[open]');
  assert.equal(await editor.locator('#preview-cover video').getAttribute('src'),'/api/planner/media/clip');
  assert.equal(await editor.locator('p#media-alt').textContent(),title);
  assert.equal(await editor.locator('textarea#media-alt').count(),0);
  assert.deepEqual(await editor.locator('#composer-channels input:checked').evaluateAll(nodes=>nodes.map(item=>item.value)),['youtube']);
  const caption='Noch ein Blick in unser Atelier.';
  await editor.locator('#post-text').fill(caption);
  await editor.locator('#save-draft').click();
  await editor.waitFor({state:'hidden'});
  const snapshot=await repo.load(owner);
  const {posts}=snapshot;
  const draft=posts.find(p=>p.body===caption);
  assert.equal(posts.length,before.posts.length+1);
  assert.equal(draft.stage,'draft');
  assert.deepEqual(draft.variants[0].mediaIds,['clip']);
  // Reusing the clip must not alter any previously saved post, including its timestamp.
  assert.equal(draft.updatedAt,snapshot.updatedAt);
  for(const post of before.posts)assert.deepEqual(posts.find(p=>p.id===post.id),post);
}

async function checkQueue(DB,context,width,googleSelection,editor) {
  const provider={linkedin:await linkedinFixture(),youtube:await youtubeFixture()};
  provider.linkedin.options.userinfo.name='Nora Winter';
  const configuration=(id,config)=>JSON.stringify({siteId,siteOrigin,clientId:provider[id].clientId,
    redirectUri:siteOrigin+oauth(id)+'callback',appConfigVersion:'v1',reviewedSiteIdentity:true,...config});
  const target=googleSelection?{channelSelection:'google',approvedChannelSelection:true}:
    {expectedChannelId:'UC1234567890123456789012',approvedTargetChannel:true};
  // Only Google's authenticated answer identifies this channel in the selection case.
  if(googleSelection)provider.youtube.options.channels.items=[{id:'UCabcdefghijklmnopqrstuv'}];
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:siteOrigin,
    TAKT_TOKEN_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:randomBytes(32).toString('base64')}}),
    TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_LINKEDIN_CLIENT_SECRET:provider.linkedin.clientSecret,
    TAKT_LINKEDIN_CONFIGURATION:configuration('linkedin',{accountType:'personal',expectedIssuer:provider.linkedin.issuer,
      reviewedNonceContract:true,approvedPersonalAccount:true}),
    TAKT_YOUTUBE_ENABLED:'true',TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED:'true',TAKT_YOUTUBE_CLIENT_SECRET:provider.youtube.clientSecret,
    TAKT_YOUTUBE_CONFIGURATION:configuration('youtube',{accountType:'channel',...target,
      reviewedGoogleWebContract:true,reviewedCloudUploadContract:true})};
  const draft=editor && width===390;
  const {revision,bytes,repo,scheduledAt}=await seed(env,draft);
  const errors=[],writes=[],callbacks=[],videoReads=[],youtubeReadiness=[];
  const page=await context.newPage();
  page.setDefaultTimeout(8500);
  page.on('pageerror',error=>errors.push(error.message));
  globalThis.fetch=async request=>{
    const fixture=new URL(request.url).hostname.endsWith('.linkedin.com')?provider.linkedin:provider.youtube;
    try { return await fixture.transport(request); }
    catch (error) { errors.push(error.message); throw error; }
  };
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if (Object.hasOwn(loginHost,url.hostname)) return consent(route,url,loginHost[url.hostname],provider);
    if (url.origin!==siteOrigin) { errors.push(url.origin); return route.abort(); }
    if (request.method()!=='GET') writes.push(url.pathname);
    if (url.pathname===oauth('youtube')+'start') assert.deepEqual(request.postDataJSON(),{accountType:'channel'});
    if (url.pathname==='/api/planner/media/clip') {
      // The visible draft card can decode a poster from local media. Track
      // every queue read and every request for the bytes for upload.
      if (draft && !callbacks.length && request.resourceType()==='media') {
        assert.equal(request.method(),'GET');
        assert.equal(page.url(),siteOrigin+'/#drafts');
      } else videoReads.push(callbacks.at(-1));
    }
    const result=await worker.fetch(new Request(url,{method:request.method(),headers:{
      ...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
    if (result.status===303) {
      const id=url.pathname.split('/')[3],location=result.headers.get('Location');
      assert.equal(url.pathname,oauth(id)+'callback');
      assert.equal(location,siteOrigin+'/?'+id+'=linked#connections');
      callbacks.push(id);
      // Keep every leg of the OAuth round trip in the intercepted browser context.
      return route.fulfill({contentType:'text/html',headers:{'Set-Cookie':result.headers.get('Set-Cookie')},
        body:'<script>location.replace("'+location+'")</script>'});
    }
    const body=Buffer.from(await result.arrayBuffer());
    if (url.pathname===oauth('youtube')+'readiness') youtubeReadiness.push(JSON.parse(body));
    if (url.pathname.startsWith('/api/')) for (const {accessToken,clientSecret} of Object.values(provider)) {
      assert.equal(body.includes(accessToken)||body.includes(clientSecret),false);
    }
    return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body});
  });

  const login=id=>page.locator('[data-queue-connect="'+postId+'-'+id+'"][data-queue-delivery-channel="'+id+'"]');
  const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const checkedWrites=()=>editor?writes.filter(path=>!path.startsWith('/api/planner/workspaces/')):writes;
  if(draft) {
    await saveWithoutVideo(page,repo);
    assert.deepEqual(checkedWrites(),[planner]);
    assert.deepEqual(callbacks,[]);
    assert.equal(provider.youtube.requests.length,0);
    writes.length=0;
  } else {
    await page.goto(siteOrigin+'/#queue');
    await login('linkedin').waitFor();
    await login('youtube').waitFor();
  }
  const initial=youtubeReadiness.at(-1);
  assert.equal(initial.stage,'ready');
  assert.equal(initial.connection,null);
  assert.equal(initial.targetConfirmed,!googleSelection);
  assert.equal(initial.expectedChannelId,target.expectedChannelId??null);
  assert.equal(initial.channelSelection,target.channelSelection);
  assert.deepEqual(writes,[]);
  assert.deepEqual(videoReads,[]);
  await fits();
  const linkedInBody=editor?linkedinText+' Ab 12 Uhr.':linkedinText;
  const videoDescription=editor?description+' im neuen Atelier':description;
  const expected=[];
  let reviewRevision=revision;
  if(editor) {
    reviewRevision=await editAndConnect(page,repo,'linkedin',linkedInBody,scheduledAt);
    expected.push(planner);
  } else await login('linkedin').click();
  await page.locator('#allow').waitFor();
  expected.push(oauth('linkedin')+'start');
  assert.deepEqual(checkedWrites(),expected);
  assert.equal(provider.linkedin.requests.length,0);
  const preview='/api/providers/linkedin/publishing/preview';
  await page.locator('#allow').click();
  await page.locator('#author').selectOption('member');
  const [response]=await Promise.all([page.waitForResponse(siteOrigin+preview),page.locator('#preview').click()]);
  assert.deepEqual(response.request().postDataJSON(),{source:{postId:postId+'-linkedin',channelId:'linkedin',revision:reviewRevision}});
  await page.locator('#review').waitFor();
  assert.equal(await page.locator('#target').textContent(),provider.linkedin.options.userinfo.name);
  assert.equal(await page.locator('#body').textContent(),linkedInBody);
  assert.ok(await page.locator('#publish').isEnabled());
  expected.push(preview);
  assert.deepEqual(checkedWrites(),expected);
  await fits();

  await page.goto(siteOrigin+(draft?'/#drafts':'/#queue'));
  if(editor) {
    await editAndConnect(page,repo,'youtube',videoDescription,scheduledAt);
    expected.push(planner);
  } else await login('youtube').click();
  await page.locator('#allow').waitFor();
  expected.push(oauth('youtube')+'start');
  assert.deepEqual(checkedWrites(),expected);
  assert.equal(provider.youtube.requests.length,0);
  // The editor can display the saved clip before OAuth. The restored dialog
  // must fetch its own copy after the callback, without starting an upload.
  if(!editor)assert.deepEqual(videoReads,[]);
  const readsBeforeCallback=videoReads.length;
  await page.locator('#allow').click();
  const dialog=page.locator('.youtube-upload-dialog[open][aria-busy="false"]');
  await dialog.waitFor();
  assert.deepEqual(callbacks,['linkedin','youtube']);
  const linked=youtubeReadiness.at(-1);
  assert.equal(linked.stage,'linked');
  assert.equal(linked.targetConfirmed,true);
  assert.equal(linked.expectedChannelId,provider.youtube.options.channels.items[0].id);
  assert.equal(linked.connection.channelId,linked.expectedChannelId);
  assert.equal(Object.hasOwn(linked,'channelSelection'),false);
  assert.deepEqual(videoReads.slice(readsBeforeCallback),['youtube']);
  assert.equal(await dialog.locator('#youtube-title').inputValue(),title);
  assert.equal(await dialog.locator('#youtube-description').inputValue(),videoDescription);
  assert.equal(await dialog.locator('#youtube-plan-visibility').inputValue(),'');
  assert.equal(await dialog.locator('input[type="radio"]:checked').count(),0);
  assert.ok((await dialog.innerText()).includes(filename));
  assert.equal(await dialog.locator('[data-yt="start"]').count(),0);
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await fits();
  assert.equal(context.pages().length,1);
  assert.deepEqual(checkedWrites(),expected);
  if(editor){
    assert.ok(provider.youtube.requests.every(r=>!new URL(r.url).pathname.startsWith('/upload/')));
    assert.deepEqual(errors,[]);
    console.log(width,'px editor saved and restored exact LinkedIn and YouTube variants via OAuth, no send or upload');
    return;
  }
  const prior=writes.length;
  const upload=await approvePrivateUpload(page,dialog,provider.youtube,{revision,bytes});
  const providerCalls=provider.youtube.requests.length;
  await checkReceipt(page,dialog,upload,googleSelection);
  assert.deepEqual(writes.slice(prior),[youtube+'media',uploads+'prepare',uploads+upload.operationId+'/start',uploads+upload.operationId+'/chunk']);
  assert.equal(provider.youtube.requests.length,providerCalls);
  assert.deepEqual(videoReads,['youtube']);
  assert.equal(context.pages().length,1);
  await fits();
  assert.deepEqual(errors,[]);
  const afterReceipt=writes.length;
  await reuseFromLibrary(page,repo,width);
  assert.deepEqual(writes.slice(afterReceipt).filter(path=>!path.startsWith('/api/planner/workspaces/')),[planner]);
  assert.equal(provider.youtube.requests.length,providerCalls);
  assert.deepEqual(errors,[]);
  console.log(width,'px LinkedIn and Google OAuth restored exact variants, then one approved mock private upload and read-only receipt via',
    googleSelection?'journal (Google selection)':'queue (preconfigured channel)');
}

try {
  for(const [width,googleSelection,editor] of [[390,false],[320,true],[390,true,true],[320,true,true],[1440,true,true]]){
    const DB=new D1TestAdapter();
    const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:850},serviceWorkers:'block'});
    try {await checkQueue(DB,context,width,googleSelection,editor);}
    finally {await context.close();DB.sql.close();}
  }
} finally {globalThis.fetch=nativeFetch;await browser.close();}
