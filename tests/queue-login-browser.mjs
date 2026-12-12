// Run after npm run build. OAuth, D1 and the planner Worker are isolated from real accounts.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',api='/api/providers/threads/';
const account='17841405793187219',scope=['threads_basic','threads_content_publish'];
const code='fixture-code',short='fixture-short-token',token='fixture-long-token';
const title='Einladung zur offenen Werkstatt';
const caption='Am Samstag öffnen wir unsere Werkstatt. Schaut zwischen 10 und 16 Uhr vorbei und probiert den Siebdruck aus!\n\nWelche Farbe sollen wir zuerst anmischen?';

async function saveDraft(page,repository) {
  await page.goto(origin+'/#drafts');
  await page.locator('.create-post[data-action=new-draft]').click();
  await page.locator('#post-text').fill(title);
  await page.locator('#composer-channels input[value=threads]').check();
  await page.locator('#composer-channels input[value=x]').check();
  await page.locator('#text-tab-threads').click();
  await page.locator('#post-text').fill(caption);
  await page.locator('#save-draft').click();
  await page.locator('#composer').waitFor({state:'hidden'});
  const saved=await repository.load(owner);
  assert.equal(saved.posts.length,1);
  assert.equal(saved.posts[0].stage,'draft');
  assert.equal(saved.posts[0].body,title);
  assert.equal(saved.posts[0].variants.find(item=>item.channelId==='threads').body,caption);
  return saved;
}

async function check(browser,width,{retry,blockedBy}={}) {
  const DB=new D1TestAdapter();
  const context=await browser.newContext({locale:'de-DE',timezoneId:'Europe/Berlin',viewport:{width,height:850},serviceWorkers:'block'});
  const env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin,
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
    TAKT_THREADS_CLIENT_ID:'91827364',TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',TAKT_THREADS_PUBLISHING_ENABLED:'true'};
  const errors=[],calls=[],writes=[],redirects=[];
  const page=await context.newPage();
  page.setDefaultTimeout(8500);
  page.on('pageerror',error=>errors.push(error.message));
  try {
    for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const repository=new PlannerRepository(DB);
    globalThis.fetch=async request=>{
      const url=new URL(request.url);
      calls.push(request.method+' '+url.pathname);
      const data={
        '/oauth/access_token':{access_token:short,user_id:account,token_type:'bearer'},
        '/access_token':{access_token:token,expires_in:5183944,token_type:'bearer'},
        '/v1.0/me':{id:account,username:'studio.nord'},
        '/v1.0/debug_token':{data:{type:'USER',is_valid:true,user_id:account,app_id:env.TAKT_THREADS_CLIENT_ID,
          scopes:scope,expires_at:Math.floor(Date.now()/1000)+5183944}}
      }[url.pathname];
      if(url.origin!=='https://graph.threads.com'||!data) {
        errors.push('Unexpected provider request');
        throw Error('Unexpected provider request');
      }
      return fixtureResponse(request.url,data);
    };
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin==='https://threads.com') {
        assert.equal(url.pathname,'/oauth/authorize');
        assert.equal(url.searchParams.get('scope'),scope.join(','));
        assert.equal(url.searchParams.get('redirect_uri'),origin+api+'oauth/callback');
        assert.equal(url.searchParams.get('client_id'),env.TAKT_THREADS_CLIENT_ID);
        assert.equal(url.searchParams.get('response_type'),'code');
        assert.equal(url.searchParams.size,5);
        const state=url.searchParams.get('state');
        assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
        const target=result=>origin+api+'oauth/callback?'+new URLSearchParams({state,...result});
        return route.fulfill({status:200,contentType:'text/html',body:
          '<a id="grant" href="'+target({code})+'">Allow</a><a id="deny" href="'+target({error:'access_denied'})+'">Cancel</a>'+
          '<a id="fail" href="'+target({error:'server_error'})+'">Fail</a>'});
      }
      if(url.origin!==origin) { errors.push(url.origin); return route.abort(); }
      if(request.method()!=='GET'&&url.pathname.startsWith('/api/providers/')) writes.push(url.pathname);
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(response.status===303) {
        assert.equal(url.pathname,api+'oauth/callback');
        const error=url.searchParams.get('error');
        const outcome=!error?'linked':error==='access_denied'?'cancelled':'failed';
        const location=response.headers.get('Location');
        assert.equal(location,origin+'/?threads='+outcome+'#connections');
        redirects.push(outcome);
        // Keep the second navigation under Playwright interception.
        return route.fulfill({status:200,contentType:'text/html',headers:{'Set-Cookie':response.headers.get('Set-Cookie')},
          body:'<script>location.replace("'+location+'")</script>'});
      }
      const body=Buffer.from(await response.arrayBuffer());
      if(url.pathname.startsWith('/api/')) {
        for(const secret of [env.TAKT_THREADS_CLIENT_SECRET,short,token]) assert.equal(body.includes(secret),false);
      }
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    const saved=await saveDraft(page,repository);
    const postId=saved.posts[0].id,revision=saved.revision,channelId='threads';
    const connect=page.locator('[data-queue-connect="'+postId+'"][data-queue-delivery-channel=threads]');
    const back=page.locator('#queue-login-return');
    const start=page.locator('[data-social-action=threads-start]');
    const card=page.locator('[aria-labelledby=connection-threads]');
    const interrupted=async(outcome='cancelled')=>{
      await start.waitFor();
      await card.getByText(outcome==='cancelled'?'Anmeldung abgebrochen.':'Verbindung nicht bestätigt.').waitFor();
      assert.equal(page.url(),origin+'/#connections');
    };
    const openDraftQueue=async()=>{
      await page.goto(origin+'/#queue');
      await page.locator('#queue-status').selectOption('draft');
      await connect.waitFor();
      assert.equal(await connect.getAttribute('data-revision'),String(revision));
      assert.match(await connect.innerText(),/Verbinden & prüfen/);
      assert.equal(await page.locator('[data-queue-connect]').count(),1);
      await page.locator('[data-queue-manual][data-queue-delivery-channel=threads]').waitFor();
      await page.locator('[data-queue-x="'+postId+'"]').waitFor();
      assert.equal(await connect.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    };
    const capture=async name=>{
      if(process.env.SOCIAL_QA_SCREENSHOTS) await page.screenshot({
        path:join(process.env.SOCIAL_QA_SCREENSHOTS,'takt-login-'+name+'.png'),animations:'disabled'});
    };
    await openDraftQueue();
    assert.deepEqual(writes,[]);
    assert.deepEqual(calls,[]);
    if(width===1440 && !retry && process.env.SOCIAL_QA_SCREENSHOTS) {
      if(await page.locator('#toast').isVisible()) await page.locator('#toast-close').click();
      await capture('queue');
    }
    const manualReturn=width===320 && !retry;
    if(manualReturn) {
      // A cancellation from another provider or after expiry cannot target this draft.
      for(const hint of [{provider:'threads',ttl:-1},{provider:'pinterest',ttl:60000}]) {
        await page.evaluate(({source,provider,ttl})=>sessionStorage.setItem('takt.queue.login-post',
          JSON.stringify({...source,provider,expiresAtMs:Date.now()+ttl})),{source:{postId,channelId,revision},...hint});
        await page.goto(origin+'/?threads=cancelled#connections');
        await interrupted();
        assert.ok(await back.isHidden());
        assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.queue.login-post')),null);
      }
      assert.deepEqual(writes,[]);
      assert.deepEqual(calls,[]);
      await openDraftQueue();
      await connect.click();
      await page.locator('#deny').click();
      await interrupted();
      await back.waitFor();
      assert.equal(await back.innerText(),'Zurück zum Beitrag');
      assert.ok(await back.evaluate(node=>node.scrollWidth<=node.clientWidth&&document.documentElement.scrollWidth<=innerWidth));
      await capture('threads-cancelled');
      await back.click();
      await page.waitForURL(origin+'/#queue');
      await connect.waitFor();
      assert.equal(await page.locator('#queue-status').inputValue(),'draft');
      assert.equal(await connect.getAttribute('data-revision'),String(revision));
      assert.ok(await connect.evaluate(node=>document.activeElement===node));
      assert.ok(await back.isHidden());
      assert.deepEqual(redirects,['cancelled']);
      assert.deepEqual(writes,[api+'oauth/start']);
      assert.deepEqual(calls,[]);
    }
    // Let the first hint age by one minute before retrying. The second OAuth grant
    // is still valid when the original five-minute Queue reference expires.
    const began=Date.now()-60000;
    if(blockedBy==='expiry') await page.clock.setFixedTime(new Date(began));
    await connect.click();
    if(retry) {
      await page.locator('#deny').waitFor();
      const firstState=new URL(page.url()).searchParams.get('state');
      await page.locator(retry==='cancelled'?'#deny':'#fail').click();
      await interrupted(retry);
      await back.waitFor();
      assert.deepEqual(redirects,[retry]);
      assert.deepEqual(writes,[api+'oauth/start']);
      assert.deepEqual(calls,[]);
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.queue.login-post')),null);
      if(blockedBy==='expiry') await page.clock.setFixedTime(new Date(began+60000));
      if(blockedBy==='switch') {
        await page.locator('[data-account-toggle=pinterest]').click();
        await page.locator('#connection-pinterest-options').waitFor();
        assert.ok(await back.isHidden());
      }
      // Retry from the very same account card, without going back to the Queue.
      await start.click();
      await page.locator('#grant').waitFor();
      assert.notEqual(new URL(page.url()).searchParams.get('state'),firstState);
      assert.deepEqual(writes,[api+'oauth/start',api+'oauth/start']);
    } else await page.locator('#grant').waitFor();
    assert.equal(context.pages().length,1);
    assert.deepEqual(calls,[]);
    if(blockedBy==='expiry'||blockedBy==='switch') {
      if(blockedBy==='expiry') await page.clock.setFixedTime(new Date(began+5*60000));
      await page.locator('#grant').click();
      await card.getByText('Verbunden · @studio.nord').waitFor();
      assert.equal(page.url(),origin+'/#connections');
      assert.ok(await back.isHidden());
    } else if(blockedBy==='edit') {
      // A second tab saved a different channel text while consent was open.
      saved.posts[0].variants.find(item=>item.channelId==='threads').body='Der Termin hat sich geändert.';
      await repository.save(owner,saved);
      await page.locator('#grant').click();
      await page.waitForURL(origin+'/#queue');
      await page.locator('#toast-text',{hasText:'Beitrag oder Plan geändert'}).waitFor();
      assert.equal(await page.locator('#queue-status').inputValue(),'draft');
      await page.locator('a[data-queue-delivery-channel=threads]').waitFor();
      assert.equal(page.url(),origin+'/#queue');
    } else {
      const [preview]=await Promise.all([page.waitForResponse(origin+api+'publishing/preview'),page.locator('#grant').click()]);
      assert.deepEqual(preview.request().postDataJSON(),{source:{postId,channelId,revision}});
      await page.locator('#review').waitFor();
      assert.equal(page.url(),origin+'/social-publish.html?provider=threads#planner='+postId+'&channel=threads&revision='+revision);
      assert.equal(await page.locator('#target').textContent(),'@studio.nord');
      assert.equal(await page.locator('#body').textContent(),caption);
      assert.ok(await page.locator('#publish').isEnabled());
      assert.ok(await page.locator('#schedule').isHidden());
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      if(width===390 && !retry) await capture('return');
      await page.locator('#queue').click();
      await page.locator('#content [data-post-id="'+postId+'"]').waitFor();
      assert.equal(page.url(),origin+'/#queue');
      assert.equal(await page.locator('#queue-status').inputValue(),'draft');
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.postId),postId);
    }
    // A replay of the landing URL is not permission to re-open a draft or make a second preview.
    await page.goto(origin+'/?threads=linked#connections');
    await card.getByText('Verbunden · @studio.nord').waitFor();
    assert.equal(page.url(),origin+'/#connections');
    assert.ok(await back.isHidden());
    const firstOutcome=manualReturn?'cancelled':retry;
    assert.deepEqual(redirects,firstOutcome?[firstOutcome,'linked']:['linked']);
    assert.deepEqual(writes,[...(firstOutcome?[api+'oauth/start']:[]),api+'oauth/start',...(blockedBy?[]:[api+'publishing/preview'])]);
    assert.deepEqual(calls.sort(),['GET /access_token','GET /v1.0/debug_token','GET /v1.0/me','POST /oauth/access_token']);
    assert.deepEqual(errors,[]);
    const result=blockedBy?'preview blocked by '+blockedBy:manualReturn?'manual return and preview':'draft preview';
    const flow=retry?'direct retry after '+retry:'queue login';
    console.log(width,'px Threads '+flow+', '+result+', no send, replay ignored');
  } finally { await context.close(); DB.sql.close(); }
}

const nativeFetch=globalThis.fetch;
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  for(const width of [320,390,1440]) await check(browser,width);
  await check(browser,390,{blockedBy:'edit'});
  await check(browser,320,{retry:'cancelled'});
  await check(browser,1440,{retry:'failed'});
  await check(browser,390,{retry:'failed',blockedBy:'edit'});
  await check(browser,390,{retry:'cancelled',blockedBy:'expiry'});
  await check(browser,390,{retry:'cancelled',blockedBy:'switch'});
} finally { globalThis.fetch=nativeFetch; await browser.close(); }
