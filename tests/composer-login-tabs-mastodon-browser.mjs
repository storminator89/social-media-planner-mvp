// The compiled local Worker reads encrypted in-memory grants. This suite stops
// at Takt's consent page and blocks all account writes and provider traffic.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {createMastodonCipher} from '../modules/mastodon/cipher.mjs';
import {MastodonStore} from '../modules/mastodon/store.mjs';
import {MastodonPublishingGrantStore} from '../modules/mastodon/publishing-grant-store.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',instance='https://kanoa.de',timezone='Europe/Berlin';
const provider='/api/providers/mastodon/',publisher='/mastodon-publish.html',planner='/api/planner/state';
const copy={base:'Offenes Atelier am Samstag',mastodon:'Zwei neue Drucke 🌿\n#Siebdruck',threads:'Welche Farbe mischen wir zuerst?'};

async function seed(DB,stage){
  for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const siteId='fixture-site',key=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:origin,
    TAKT_MASTODON_ENABLED:'true',TAKT_MASTODON_PUBLISHING_ENABLED:'true',TAKT_MASTODON_OWNER_ID:owner,
    TAKT_MASTODON_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,instance}),TAKT_MASTODON_KEYRING_JSON:key};
  if(stage!=='profile'){
    const cipher=await createMastodonCipher(key),binding={provider:'mastodon',siteId,ownerId:owner,instance};
    const subject='4739817291',profile=new MastodonStore(DB,cipher,{...binding,callback:origin+provider+'oauth/callback',scope:'profile'});
    await profile.write(null,{phase:'linked',subject,acct:'atelier',scope:'profile',verifiedAtMs:Date.now(),accessToken:'fixture-profile'});
    if(stage==='ready'){
      const scope='profile write:statuses',purpose='publishing';
      const grants=new MastodonPublishingGrantStore(DB,cipher,{...binding,callback:origin+provider+'publishing/oauth/callback',scope,purpose});
      await grants.write(null,{phase:'linked',subject,scope,purpose,accessToken:'fixture-writing',clientId:'fixture-client',clientSecret:'fixture-secret'});
    }
  }
  const repo=new PlannerRepository(DB);
  const {revision}=await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:CHANNELS.map(({id,name,color})=>({id,name,color,platform:id,postingSchedule:null})),posts:[]});
  return {env,repo,revision};
}

async function check(browser,worker,width,stage){
  const DB=new D1TestAdapter();
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:850},
    hasTouch:width===390,serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],documents=[],saves=[],checks=[];
  const channels=width===1440?CHANNELS.map(c=>c.id):['mastodon','threads'];
  page.setDefaultTimeout(9000);
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const {env,repo,revision}=await seed(DB,stage);
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),method=request.method(),path=url.pathname;
      if(url.origin!==origin||method!=='GET'&&!(method==='PUT'&&path===planner)&&!path.startsWith('/api/planner/workspaces/')){
        errors.push(method+' '+url.origin+path);
        return route.abort();
      }
      if(request.resourceType()==='document')documents.push(path);
      if(path===planner&&method==='PUT')saves.push(request.postDataJSON().revision);
      if(!documents.includes(publisher)&&path.startsWith(provider)&&path.endsWith('/readiness'))checks.push(path);
      const result=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      const body=Buffer.from(await result.arrayBuffer());
      if(path.startsWith('/api/'))assert.doesNotMatch(body.toString(),/fixture-(profile|writing|secret)/);
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body});
    });

    await page.goto(origin+'/#drafts');
    await page.locator('.create-post[data-action=new-draft]').click();
    const editor=page.locator('#composer[open]'),login=editor.locator('#composer-login');
    const text=editor.locator('#post-text'),tab=id=>editor.locator('#text-tab-'+id);
    const state={profile:'login',writing:'profile',ready:'ready'}[stage];
    await editor.locator('[data-composer-account=mastodon][data-account-state='+state+']').waitFor({state:'attached'});
    for(const id of channels)await editor.locator('#composer-channels input[value='+id+']').check();
    assert.equal(await editor.locator('#composer-channels input:checked').count(),channels.length);
    await text.fill(copy.base);
    assert.equal(await tab('base').getAttribute('aria-selected'),'true');
    assert.ok(await login.isHidden());
    await tab('threads').click();
    await text.fill(copy.threads);
    assert.ok(await login.isHidden());
    await tab('mastodon').click();
    assert.equal(await text.inputValue(),copy.base);
    await text.fill(copy.mastodon);
    assert.equal(await tab('mastodon').getAttribute('aria-selected'),'true');
    assert.deepEqual(saves,[]);
    assert.deepEqual(documents,['/']);
    if(stage==='ready'){
      assert.ok(await login.isHidden());
      assert.equal((await repo.load(owner)).revision,revision);
    }else{
      const action=stage==='profile'?'Mastodon einrichten':'Mastodon-Schreibzugriff prüfen';
      await login.waitFor();
      assert.equal(await editor.locator('#composer-login-label').textContent(),'Speichern & '+action);
      assert.equal(await login.evaluate(el=>el.previousElementSibling.id),'variant-tabs');
      assert.ok(await login.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth));
      if(width===390){
        // Even when the same tab remains selected, a changed channel list
        // requires a fresh explicit choice before showing the shortcut.
        const third=editor.locator('#composer-channels input[value=linkedin]');
        await third.check();
        assert.ok(await login.isHidden());
        await third.uncheck();
        assert.ok(await login.isHidden());
        await tab('mastodon').click();
        await login.waitFor();
      }
      await tab('base').click();
      assert.ok(await login.isHidden());
      await tab('mastodon').click();
      assert.equal(await text.inputValue(),copy.mastodon);
      checks.length=0;
      const [save]=await Promise.all([page.waitForResponse(r=>r.url()===origin+planner&&r.request().method()==='PUT'),
        width===390?login.tap():width===1440?login.press('Enter'):login.click()]);
      assert.equal(save.status(),200);
      const saved=await repo.load(owner);
      assert.equal(saved.revision,revision+1);
      assert.equal(saved.posts.length,1);
      const [post]=saved.posts;
      assert.deepEqual([post.stage,post.body],['draft',copy.base]);
      assert.deepEqual(post.variants.map(v=>v.channelId).sort(),[...channels].sort());
      for(const v of post.variants){
        assert.deepEqual([v.body,v.inheritsBody,v.mediaIds],[copy[v.channelId]??copy.base,!Object.hasOwn(copy,v.channelId),[]]);
      }
      await page.waitForURL(origin+publisher+'#planner='+post.id+'&revision='+saved.revision);
      await page.locator(stage==='profile'?'#connect-profile:enabled':'#start:enabled').waitFor();
      assert.equal(await page.locator('#text').inputValue(),'');
      assert.ok(await page.locator('#composer').isHidden());
      assert.ok(checks.includes(provider+'oauth/readiness')&&checks.includes(provider+'publishing/readiness'));
      assert.deepEqual(saves,[revision]);
      assert.deepEqual(documents,['/',publisher]);
    }
    assert.equal(context.pages().length,1);
    assert.deepEqual(errors,[]);
    console.log(width,'px',channels.length,'channels, Mastodon',stage,'tab passed without OAuth or publishing');
  }finally{await context.close();DB.sql.close();}
}

const realFetch=globalThis.fetch,unexpected=[];
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  globalThis.fetch=async()=>{unexpected.push('external fetch');throw Error('Network disabled');};
  const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
  for(const [width,stage] of [[320,'profile'],[390,'writing'],[1440,'profile'],[390,'ready']]){
    await check(browser,worker,width,stage);
    assert.deepEqual(unexpected,[]);
  }
}finally{globalThis.fetch=realFetch;await browser.close();}
