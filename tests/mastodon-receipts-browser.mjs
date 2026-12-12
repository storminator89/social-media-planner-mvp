// Run after npm run build. queue-login-mastodon-browser.mjs covers consent.
// Start here with both grants in a fresh encrypted in-memory store. All browser
// traffic goes to the compiled Worker and every provider request stays local.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {createMastodonCipher} from '../modules/mastodon/cipher.mjs';
import {MastodonStore} from '../modules/mastodon/store.mjs';
import {MastodonPublishingGrantStore} from '../modules/mastodon/publishing-grant-store.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',owner='alice',instance='https://kanoa.de',realFetch=globalThis.fetch;
const base='/api/providers/mastodon/',api=base+'publishing/',publisher='/mastodon-publish.html';
const subject='47890123456789012',account='atelier_nord',providerId='115012345678901234';
const original=instance+'/@'+account+'/'+providerId,queue='/#queue?post=atelier',timezone='Europe/Berlin';
const title='Offenes Atelier',caption='Heute öffnen wir die Ateliertüren 🌈\n#Farbe',custom='Eigener Beitrag ohne Planerbezug';

async function seed(DB) {
  for (const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const siteId='test-site',key=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:origin,
    TAKT_MASTODON_ENABLED:'true',TAKT_MASTODON_PUBLISHING_ENABLED:'true',TAKT_MASTODON_OWNER_ID:owner,
    TAKT_MASTODON_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,instance}),TAKT_MASTODON_KEYRING_JSON:key};
  const cipher=await createMastodonCipher(key),binding={provider:'mastodon',siteId,ownerId:owner,instance};
  const profile=new MastodonStore(DB,cipher,{...binding,callback:origin+base+'oauth/callback',scope:'profile'});
  const scope='profile write:statuses',purpose='publishing';
  const grant=new MastodonPublishingGrantStore(DB,cipher,{...binding,callback:origin+api+'oauth/callback',scope,purpose});
  await profile.write(null,{phase:'linked',subject,acct:account,scope:'profile',verifiedAtMs:Date.now(),accessToken:'fixture-profile'});
  await grant.write(null,{phase:'linked',subject,purpose,scope,accessToken:'fixture-writing',clientId:'fixture-client',clientSecret:'fixture-secret'});

  const repo=new PlannerRepository(DB);
  const scheduledAt=new Date(Math.floor(Date.now()/60000)*60000-3600000).toISOString();
  const saved=await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:'mastodon',name:'Mastodon',platform:'mastodon',postingSchedule:null}],
    posts:[{id:'atelier',title,body:'Gemeinsamer Text',stage:'planned',scheduleBinding:null,timezone,scheduledAt,
      variants:[{id:'atelier-mastodon',channelId:'mastodon',body:caption,inheritsBody:false,format:'post',
        status:'planned',scheduledAt,timezone,mediaIds:[]}]}]});
  async function changeText() {
    const next=structuredClone(saved);
    next.posts[0].variants[0].body='Das Atelier öffnet morgen.';
    return (await repo.save(owner,next)).revision;
  }
  return {env,scheduledAt,revision:saved.revision,changeText};
}

async function check(browser,width,scenario='published') {
  const timeout=scenario==='timeout',free=scenario==='free',stale=scenario==='stale';
  const context=await browser.newContext({viewport:{width,height:width>600?960:850},serviceWorkers:'block',
    locale:'de-DE',timezoneId:timezone});
  context.setDefaultTimeout(9000);
  const DB=new D1TestAdapter(),page=await context.newPage(),errors=[],writes=[],posts=[],providerCalls=[];
  try {
    const {env,scheduledAt,revision,changeText}=await seed(DB);
    const planner=publisher+'#planner=atelier&revision='+revision;
    const source={postId:'atelier',channelId:'mastodon',revision};
    globalThis.fetch=async request=>{
      providerCalls.push(request.url);
      try {
        assert.equal(request.headers.get('Cookie'),null);
        assert.equal(request.headers.get('oai-authenticated-user-id'),null);
        assert.equal(request.headers.get('Authorization'),'Bearer fixture-writing');
        if (request.url===instance+'/api/v1/accounts/verify_credentials') {
          assert.equal(request.method,'GET');
          return fixtureResponse(request.url,{id:subject,acct:account});
        }
        assert.equal(request.url,instance+'/api/v1/statuses');
        assert.equal(request.method,'POST');
        posts.push({key:request.headers.get('Idempotency-Key'),form:Object.fromEntries(await request.formData())});
      } catch(error) {
        errors.push(error.message);
        throw error;
      }
      if (timeout) throw new DOMException('Simulated timeout after dispatch','TimeoutError');
      return fixtureResponse(request.url,{id:providerId,account:{id:subject,acct:account},visibility:'private',url:original});
    };
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if (url.origin!==origin) { errors.push(url.origin); return route.abort(); }
      if (request.method()!=='GET') writes.push(url.pathname);
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      const body=Buffer.from(await response.arrayBuffer());
      if (url.pathname.startsWith(base)) assert.doesNotMatch(body.toString(),/fixture-(?:profile|writing|secret|client)/);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    const delivery=page.locator('a[data-queue-delivery-channel="mastodon"]');
    const waiting=page.locator('.journal-row:has(.journal-state-waiting)');
    const transfer=page.locator('#planner-transfer-load'),text=page.locator('#text');
    const receiptLink=page.locator('#receipt-link'),queueLink=page.locator('#queue-link');
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
    async function picture(name) {
      const folder=process.env.SOCIAL_QA_SCREENSHOTS;
      if (!folder||width===320||!['published','composer'].includes(scenario)) return;
      await page.evaluate(()=>document.fonts.ready);
      await page.mouse.move(1,1);
      await page.screenshot({path:join(folder,'takt-mastodon-'+name+'-'+width+'.png'),animations:'disabled',fullPage:true});
    }
    async function journal(due) {
      await page.locator('[data-queue-mode="journal"]').click();
      await page.locator('.publication-journal[aria-busy="false"]').waitFor();
      assert.equal(await waiting.count(),due?1:0);
      if (due) {
        assert.equal(await waiting.locator('time').getAttribute('datetime'),scheduledAt);
        assert.equal(await waiting.locator('[data-journal-handoff="atelier"][data-journal-channel="mastodon"]').isVisible(),true);
      }
    }
    async function preview(alreadyAttempted=false) {
      await transfer.click();
      await page.locator('#planner-transfer-status',{hasText:'Kanaltext übernommen'}).waitFor();
      assert.equal(await text.inputValue(),caption);
      assert.equal(await page.locator('#visibility').inputValue(),'private');
      if (free) {
        await text.fill(custom);
        await page.locator('#planner-transfer-status',{hasText:'freier Beitrag'}).waitFor();
      }
      const [response]=await Promise.all([page.waitForResponse(origin+api+'preview'),page.locator('#preview').click()]);
      assert.equal(response.status(),alreadyAttempted?409:200);
      assert.deepEqual(response.request().postDataJSON().source,free?undefined:source);
      const plan=await response.json();
      if (alreadyAttempted) return plan;
      assert.match(plan.reviewId,/^[a-f0-9]{64}$/);
      await page.locator('#review').waitFor();
      assert.equal(await page.locator('#review-text').textContent(),free?custom:caption);
      assert.match(await page.locator('#review-source').innerText(),free?/Freier Beitrag/:/Planerbeitrag/);
      assert.match(await page.locator('#review-account').innerText(),/@atelier_nord/);
      assert.match(await page.locator('#review-visibility').innerText(),/Nur Follower/);
      await fits();
      return plan.reviewId;
    }
    async function submit(reviewId,expectedStatus) {
      const [response]=await Promise.all([page.waitForResponse(origin+api+'submit'),page.locator('#publish').click()]);
      assert.equal(response.status(),expectedStatus,errors.join('\n')||'Unexpected submission result');
      assert.deepEqual(response.request().postDataJSON(),{confirmedReviewId:reviewId,explicitAction:'publish_now'});
      return response.json();
    }

    if (scenario==='composer') {
      const state='/api/planner/state',draft='Am Samstag zeigen wir unsere neuen Drucke.\nWelche Farbe gefällt euch? 🎨';
      const documents=[],checks=[];
      let saved=false;
      page.on('response',response=>{
        if (response.url()===origin+state&&response.request().method()==='PUT'&&response.ok()) saved=true;
      });
      page.on('request',request=>{
        const path=new URL(request.url()).pathname;
        if (request.resourceType()==='document') documents.push(path);
        if (saved&&documents.length===1&&request.method()==='GET') checks.push(path);
      });
      await page.goto(origin+'/#drafts');
      await page.locator('body[data-planner-view=drafts]').waitFor();
      await page.locator('.create-post').click();
      const composer=page.locator('#composer[open]');
      const hint=composer.locator('[data-composer-account=mastodon][data-account-state=ready]');
      await hint.waitFor({state:'attached'});
      assert.equal(await hint.textContent(),'@'+account);
      await composer.locator('#composer-channels input[value=mastodon]').check();
      assert.equal(await composer.locator('#composer-channels input:checked').count(),1);
      await composer.locator('#post-text').fill(draft);
      assert.equal(await composer.locator('#review-delivery-label').textContent(),'Zum Versand');
      const [response]=await Promise.all([
        page.waitForResponse(r=>r.url()===origin+state&&r.request().method()==='PUT'),
        composer.locator('#review-delivery').click()
      ]);
      assert.equal(response.status(),200);
      const current=await new PlannerRepository(DB).load(owner);
      assert.equal(current.revision,revision+1);
      assert.equal(current.posts.length,2);
      const post=current.posts.find(item=>item.id!=='atelier');
      assert.equal(post.stage,'draft');
      assert.equal(post.body,draft);
      assert.deepEqual(post.variants.map(item=>[item.channelId,item.status,item.body]),[['mastodon','draft',draft]]);

      // The new tab-local reference authorises loading this one saved text.
      // Preview and submission still require their own explicit actions.
      await page.locator('#planner-transfer-status',{hasText:'Kanaltext übernommen'}).waitFor();
      assert.equal(page.url(),origin+publisher+'#planner='+post.id+'&revision='+current.revision);
      assert.deepEqual(documents,['/',publisher]);
      assert.equal(context.pages().length,1);
      for (const path of [api+'history',base+'oauth/readiness',api+'readiness','/api/planner/revision']) {
        assert.ok(checks.includes(path),'Expected fresh '+path+' before opening Mastodon');
      }
      assert.equal(await page.locator('#status').textContent(),'Schreibzugriff · @'+account);
      assert.equal(await text.inputValue(),draft);
      assert.equal(await page.locator('#visibility').inputValue(),'private');
      assert.equal(await page.locator('#visibility option:checked').textContent(),'Nur Follower');
      assert.equal(await page.locator('#spoiler').inputValue(),'');
      assert.equal(await page.locator('#sensitive').isChecked(),false);
      assert.ok(await page.locator('#preview').isEnabled());
      assert.equal(await page.locator('#review').isVisible(),false);
      await fits();
      await picture('composer');
      if (width===390) {
        const href=page.url();
        await page.goto('about:blank');
        await page.goto(href);
        await page.locator('#status',{hasText:'Schreibzugriff · @'+account}).waitFor();
        assert.ok(await transfer.isEnabled());
        assert.equal(await text.inputValue(),'');
        assert.equal(await page.locator('#planner-transfer-status').textContent(),'');
      }
      assert.deepEqual(writes.filter(path=>path.startsWith('/api/providers/')),[]);
      assert.deepEqual(providerCalls,[]);
      assert.deepEqual(errors,[]);
      console.log(width,'Mastodon composer: direct handoff passed');
      return;
    }

    // The local reminder is already due. It never grants permission to publish.
    await page.goto(origin+queue);
    await delivery.waitFor();
    assert.equal(await page.locator('#queue-status').inputValue(),'past');
    await journal(true);
    await page.locator('[data-queue-mode="plan"]').click();
    assert.equal(await delivery.getAttribute('href'),planner);
    await delivery.click();
    const reviewId=await preview();
    assert.deepEqual(providerCalls,[]);
    assert.deepEqual(writes,[api+'preview']);
    if (stale) await changeText();
    const result=await submit(reviewId,timeout||stale?409:200);
    if (stale) {
      assert.equal(result.error,'SOURCE_CHANGED');
      await page.locator('#status',{hasText:'geändert'}).waitFor();
      assert.equal(await receiptLink.isVisible(),false);
      assert.equal(await queueLink.getAttribute('href'),queue);
      await checkNoReceipt(()=>queueLink.click());
      assert.deepEqual(providerCalls,[]);
    } else {
      assert.equal(posts.length,1);
      assert.deepEqual(posts[0].form,{status:free?custom:caption,visibility:'private',sensitive:'false',spoiler_text:''});
      if (free) {
        await page.locator('#status',{hasText:'Veröffentlicht'}).waitFor();
        assert.equal(posts[0].key,reviewId);
        assert.equal(result.receiptId,undefined);
        assert.equal(await receiptLink.isVisible(),false);
        assert.equal(await queueLink.isVisible(),false);
        await checkNoReceipt(()=>page.goto(origin+queue));
      } else {
        await checkReceipt(result);
      }
    }
    assert.deepEqual(providerCalls,stale?[]:[instance+'/api/v1/accounts/verify_credentials',instance+'/api/v1/statuses']);
    assert.deepEqual(writes,[api+'preview',api+'submit',...(timeout?[api+'preview']:[])]);
    assert.deepEqual(errors,[]);
    console.log(width,'Mastodon receipt:',scenario,'passed');

    async function checkNoReceipt(navigation) {
      const [response]=await Promise.all([page.waitForResponse(origin+api+'history'),navigation()]);
      assert.deepEqual(await response.json(),{receipts:[],hasMore:false});
      await delivery.waitFor();
      assert.match(await delivery.getAttribute('href'),/^\/mastodon-publish\.html#planner=atelier&revision=\d+$/);
      await journal(true);
      assert.equal(await page.locator('.journal-row').count(),1);
    }

    async function checkReceipt(result) {
      const id=result.receiptId;
      assert.match(id,/^[a-f0-9]{64}$/);
      assert.notEqual(id,reviewId);
      assert.equal(posts[0].key,id);
      const href=publisher+'#receipt='+id;
      const state=timeout?'unconfirmed':'published',remoteUrl=timeout?null:original;
      const label=timeout?'Ausgang offen':'Veröffentlicht';
      const callsAfterSubmit=providerCalls.length;
      await page.locator('#status',{hasText:timeout?'Versand unklar':'Veröffentlicht'}).waitFor();
      assert.equal(await receiptLink.getAttribute('href'),href);
      assert.equal(await queueLink.getAttribute('href'),queue);
      assert.equal(await page.locator('#publish').isVisible(),false);
      // On mobile follow the hash-only link on the publisher itself before
      // returning to the queue. The editor must give way to a read-only page.
      const direct=width===390&&!timeout;
      if (direct) {
        await receiptLink.click();
        await page.locator('#receipt-status',{hasText:'Veröffentlicht'}).waitFor();
        assert.equal(page.url(),origin+href);
        assert.equal(await page.locator('#composer').isVisible(),false);
      }
      const back=direct?page.locator('#receipt-queue'):queueLink;
      const [history]=await Promise.all([page.waitForResponse(origin+api+'history'),back.click()]);
      const data=await history.json();
      assert.equal(data.hasMore,false);
      assert.equal(data.receipts.length,1);
      const [receipt]=data.receipts;
      const {recordedAt}=receipt;
      assert.equal(new Date(recordedAt).toISOString(),recordedAt);
      const localTime=new Intl.DateTimeFormat('de-DE',{timeZone:timezone,dateStyle:'medium',timeStyle:'short'}).format(new Date(recordedAt));
      assert.deepEqual(receipt,{id,provider:'mastodon',postId:'atelier',channelId:'mastodon',state,recordedAt,
        sourceMatches:true,remoteUrl,account,visibility:'private'});
      await page.locator('a.queue-delivery-'+state+'[data-queue-delivery-channel="mastodon"]').waitFor();
      assert.equal(await delivery.getAttribute('href'),href);
      assert.ok((await delivery.innerText()).includes(label));
      assert.equal(await page.locator('#queue-status').inputValue(),'past');
      assert.equal(await page.locator('[data-queue-manual]').count(),0);
      await fits();
      await picture('queue');
      await journal(false);
      const row=page.locator('.journal-row:has(a[href="'+href+'"])');
      assert.equal(await row.locator('.journal-state-'+state).innerText(),label);
      assert.match(await row.innerText(),/@atelier_nord/);
      assert.match(await row.innerText(),/Nur Follower/);
      assert.equal(await row.locator('time').getAttribute('datetime'),recordedAt);
      assert.equal(await row.locator('time').innerText(),localTime);
      assert.equal(await row.getByRole('link',{name:'Original'}).count(),timeout?0:1);
      if (!timeout) assert.equal(await row.getByRole('link',{name:'Original'}).getAttribute('href'),original);
      await fits();

      async function openReceipt(earlier) {
        const action=row.getByRole('link',{name:'Mastodon-Beleg'});
        const [response]=await Promise.all([page.waitForResponse(origin+api+'receipt/'+id),action.click()]);
        assert.deepEqual(await response.json(),{...receipt,sourceMatches:!earlier});
        await page.locator('#receipt-status',{hasText:timeout?'Versand unklar':'Veröffentlicht'}).waitFor();
        assert.equal(page.url(),origin+href);
        assert.match(await page.locator('#receipt-account').innerText(),/@atelier_nord/);
        assert.equal(await page.locator('#receipt-time').getAttribute('datetime'),recordedAt);
        assert.ok((await page.locator('#receipt-time').innerText()).startsWith(localTime));
        assert.match(await page.locator('#receipt-visibility').innerText(),/Nur Follower/);
        assert.equal(await page.locator('#receipt-earlier').isVisible(),earlier);
        assert.equal(await page.locator('#receipt-original').isVisible(),!timeout);
        if (!timeout) assert.equal(await page.locator('#receipt-original').getAttribute('href'),original);
        assert.equal(await page.locator('#receipt-queue').getAttribute('href'),queue);
        assert.equal(await page.locator('#composer').isVisible(),false);
        assert.equal(await page.locator('#connect').isVisible(),false);
        assert.equal(await page.locator('#review').isVisible(),false);
        await fits();
      }
      await openReceipt(false);
      await picture('receipt');
      await page.reload();
      await page.locator('#receipt-status',{hasText:timeout?'Versand unklar':'Veröffentlicht'}).waitFor();
      assert.equal(providerCalls.length,callsAfterSubmit);
      if (timeout) {
        // Even a fresh explicit review of a bookmarked planner link cannot
        // transmit a second copy after an inconclusive provider response.
        await page.goto('about:blank');
        await page.goto(origin+planner);
        const duplicate=await preview(true);
        assert.equal(duplicate.error,'ALREADY_ATTEMPTED');
        assert.equal(duplicate.receiptId,id);
        await receiptLink.waitFor();
        assert.equal(await receiptLink.getAttribute('href'),href);
        assert.equal(await page.locator('#publish').isVisible(),false);
        await changeText();
        await queueLink.click();
        await delivery.filter({hasText:'Frühere Fassung'}).waitFor();
        assert.equal(await delivery.getAttribute('href'),href);
        assert.match(await delivery.innerText(),/Ausgang offen/);
        await journal(false);
        await openReceipt(true);
        assert.equal(providerCalls.length,callsAfterSubmit);
      } else if (width===390) {
        const next=await changeText();
        await page.locator('#receipt-queue').click();
        await delivery.filter({hasText:'Frühere Fassung'}).waitFor();
        assert.equal(await delivery.getAttribute('href'),publisher+'#planner=atelier&revision='+next);
        assert.match(await delivery.innerText(),/Versand prüfen/);
        await journal(true);
        assert.equal(await row.locator('.journal-state-published').innerText(),'Frühere Fassung veröffentlicht');
        await openReceipt(true);
      }
      // Enter via the content library without preloading the queue. An
      // asynchronous receipt must replace both ways of starting a new attempt.
      await page.goto(origin+'/#backlog');
      await page.locator('details.backlog-disclosure:has([data-backlog-handoff="atelier"]) > summary').click();
      await page.locator('[data-backlog-handoff="atelier"]').click();
      const dialog=page.locator('#info-dialog[open]');
      const changed=width===390&&!timeout;
      const action=dialog.locator(changed?'a[href^="'+publisher+'#planner="]':'a[href="'+href+'"]');
      await action.waitFor();
      assert.equal(await dialog.getByText('Veröffentlichung erfassen',{exact:true}).isVisible(),changed);
      assert.equal(await dialog.locator('a[href^="'+publisher+'#planner="]').count(),changed?1:0);
      assert.equal(providerCalls.length,callsAfterSubmit);
      await fits();
    }
  } finally { await context.close(); DB.sql.close(); }
}

const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  for (const width of [320,390,1440]) {
    await check(browser,width);
    await check(browser,width,'composer');
  }
  for (const scenario of ['timeout','stale','free']) await check(browser,390,scenario);
} finally { globalThis.fetch=realFetch; await browser.close(); }
