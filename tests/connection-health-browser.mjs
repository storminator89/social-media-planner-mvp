// Build the Worker first. Mixed account data, OAuth requests and provider navigation stay in this fixture.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {exampleEnv} from './setup/fixture.mjs';
import {LINKEDIN_DISCOVERY_ISSUER} from '../modules/oauth/linkedin-contract.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const siteOrigin='https://planner.example',siteId='fixture-site',api='/api/providers/';
const all=['instagram','linkedin','youtube','x','mastodon','bluesky','threads','tiktok','pinterest','reddit'];
const login=['linkedin','threads'];
const setup=['youtube','mastodon','bluesky'];
const initial={all,linked:['instagram','pinterest'],login,setup,manual:['x'],attention:['reddit','tiktok']};
const choosing={all,linked:['pinterest','reddit'],login,setup,manual:['x','tiktok'],attention:['instagram']};
const separate={all:[...all,'instagram-direct'],linked:['instagram','instagram-direct','pinterest','reddit'],login,setup,manual:['x','tiktok'],attention:[]};

function readiness({direct=false,choose=false,issues=false}={}){
  const expiresAtMs=Date.now()+3600000;
  const grant=()=>({id:randomUUID(),revision:1,expiresAtMs});
  const page={pageId:'8765',pageName:'Atelier für Druck und Illustration',instagramAccountId:'17841405793187219',instagramUsername:'studio.nord'};
  const other={pageId:'5432',pageName:'Papierwerkstatt',instagramAccountId:null,instagramUsername:null};
  return new Map([
    [api+'meta/oauth/readiness',{schemaVersion:1,provider:'meta',stage:choose?'ready':'linked',canStart:choose,
      canDisconnect:!choose,accountSelection:choose,publishingEnabled:true,instagramPublishingEnabled:!direct&&!choose,
      ...(choose&&!direct&&{instagramDiscoveryEnabled:true}),directInstagram:direct,
      connection:choose?null:{...grant(),...(direct?other:page)}}],
    [api+'meta/oauth/targets',{expiresAtMs,targets:[other,page]}],
    [api+'instagram/oauth/readiness',direct?{provider:'instagram',stage:'linked',publishingEnabled:true,
      connection:{...grant(),label:'@studio.direkt',subject:page.instagramAccountId}}:
      {provider:'instagram',stage:'not_configured',publishingEnabled:false,connection:null}],
    [api+'social/readiness',{providers:[
      {provider:'threads',stage:'ready',publishingEnabled:true,connection:null},
      {provider:'pinterest',stage:'linked',publishingEnabled:true,connection:{...grant(),label:'@atelier'}},
      {provider:'reddit',stage:issues?'expired':'linked',publishingEnabled:false,
        connection:{...grant(),label:'u/atelier',expiresAtMs:issues?Date.now()-1000:expiresAtMs}},
      {provider:'tiktok',stage:issues?'unavailable':'not_configured',connection:null}
    ]}]
  ]);
}

async function check(context,DB,width){
  for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:randomBytes(32).toString('base64')}});
  const env={DB,TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:siteOrigin,TAKT_TOKEN_KEYRING_JSON:keyring,
    TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_LINKEDIN_CLIENT_SECRET:'fixture-linkedin-secret',
    TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({siteId,siteOrigin,clientId:'fixture-client',accountType:'personal',appConfigVersion:'v1',
      redirectUri:siteOrigin+api+'linkedin/oauth/callback',expectedIssuer:LINKEDIN_DISCOVERY_ISSUER,reviewedSiteIdentity:true,
      reviewedNonceContract:true,approvedPersonalAccount:true}),
    TAKT_SOCIAL_KEYRING_JSON:keyring,TAKT_THREADS_CLIENT_ID:'92817365',TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',
    TAKT_THREADS_PUBLISHING_ENABLED:'true'};
  const errors=[],writes=[],redirects=[],reads=[];
  const threadsStart=api+'threads/oauth/start';
  let fixtures=readiness({issues:true});
  const page=await context.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror',error=>errors.push(error.message));
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin==='https://threads.com'&&url.pathname==='/oauth/authorize'){
      redirects.push(url);
      return route.fulfill({contentType:'text/html',body:'<button id="consent">Allow</button>'});
    }
    if(url.origin!==siteOrigin){errors.push(url.origin);return route.abort();}
    if(request.method()!=='GET'){
      writes.push(url.pathname);
      if(url.pathname===threadsStart&&writes.length===1){
        return route.fulfill({status:503,json:{error:{code:'STATUS_UNAVAILABLE'}}});
      }
    }else if(url.pathname.startsWith(api)){
      reads.push(url.pathname);
      if(fixtures.get(url.pathname)===null)return route.fulfill({status:503,json:{error:{code:'STATUS_UNAVAILABLE'}}});
      if(fixtures.has(url.pathname))return route.fulfill({json:fixtures.get(url.pathname)});
    }
    const response=await worker.fetch(new Request(url,{method:request.method(),headers:{
      ...await request.allHeaders(),'oai-authenticated-user-id':'alice'},body:request.postDataBuffer()}),env);
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });

  const panel=page.locator('#connections-panel');
  const refresh=panel.locator('[data-connection-refresh]');
  const filter=id=>panel.locator('button[data-connection-filter="'+id+'"]');
  const focused=locator=>locator.evaluate(element=>element===document.activeElement);
  async function verify(selected,groups){
    await page.locator('#connections-panel[aria-busy=false] [data-connection-refresh][aria-disabled=false]').waitFor();
    assert.equal(await panel.locator('[data-connection-filter]').count(),Object.keys(groups).length);
    for(const [id,rows] of Object.entries(groups)){
      const button=filter(id);
      assert.equal(await button.getAttribute('aria-pressed'),String(selected===id));
      assert.equal(await button.locator('span').textContent(),String(rows.length),id+' count');
      if (!rows.length && id!==selected && id!=='linked') {
        assert.ok(await button.isHidden(),id+' stays out of the way when empty');
        continue;
      }
      assert.equal(await button.evaluate(el=>{
        const box=el.getBoundingClientRect();
        return el.scrollWidth<=el.clientWidth&&box.height>=44&&box.left>=0&&box.right<=innerWidth;
      }),true,id+' filter fits within viewport');
    }
    const ids=await panel.locator('[data-account-row]:visible').evaluateAll(nodes=>nodes.map(node=>node.dataset.accountRow).sort());
    assert.deepEqual(ids,[...groups[selected]].sort(),selected+' matching accounts');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(page.url(),siteOrigin+'/#connections');
  }
  async function select(id,groups){
    const before=reads.length;
    if(id==='attention')await filter(id).press('Enter');
    else await filter(id).click();
    await verify(id,groups);
    assert.ok(await focused(filter(id)),id+' filter must keep keyboard focus');
    assert.equal(reads.length,before,'Filtering must use the existing status');
  }
  async function reload(data,groups){
    fixtures=data;
    await Promise.all([page.waitForResponse(siteOrigin+api+'social/readiness'),refresh.click()]);
    await verify('attention',groups);
    assert.ok(await focused(refresh),'Refresh should keep focus after provider responses');
  }
  async function checkInstagramGuide(){
    const meta=api+'meta/oauth/readiness';
    const guide=page.locator('dialog#account-guide[open]');
    const row=id=>guide.locator('button[data-guide-provider="'+id+'"]');
    const open=async()=>{
      await panel.locator('[data-account-guide]').click();
      await row('instagram').click();
      await guide.locator('[data-guide-detail=instagram]').waitFor();
    };
    const verifyGuide=async(instagram,facebook,service='meta')=>{
      assert.equal(await row('instagram').getAttribute('data-guide-state'),instagram);
      assert.equal(await row('facebook').getAttribute('data-guide-state'),facebook);
      assert.equal(await guide.locator('[data-guide-badge]').getAttribute('data-guide-state'),instagram);
      assert.equal(await guide.locator('[data-guide-address="0"]').inputValue(),siteOrigin+api+service+'/oauth/callback');
      assert.deepEqual(writes,[]);
      assert.deepEqual(redirects,[]);
    };
    const read=async(data,instagram,facebook,service)=>{
      fixtures=data;
      const [response]=await Promise.all([page.waitForResponse(siteOrigin+meta),guide.locator('[data-guide-refresh]').click()]);
      assert.equal(response.status(),data.get(meta)===null?503:200);
      await guide.locator('[data-guide-refresh][aria-disabled=false]').waitFor();
      await verifyGuide(instagram,facebook,service);
    };
    // A Facebook login can leave a picker open even if no Page has Instagram.
    // The first set includes a usable profile only on the second Page.
    await open();
    await verifyGuide('choose','choose');
    const pagesOnly=readiness({choose:true});
    for(const page of pagesOnly.get(api+'meta/oauth/targets').targets){
      page.instagramAccountId=page.instagramUsername=null;
    }
    await read(pagesOnly,'setup','choose');

    // Existing Facebook delivery remains usable while a pending publication
    // temporarily prevents adding Instagram to the same Page.
    const pending=readiness();
    const status=pending.get(meta);
    Object.assign(status,{accountSelection:true,instagramPublishingEnabled:false,instagramUpgradePending:true});
    status.connection.instagramAccountId=status.connection.instagramUsername=null;
    await read(pending,'afterFacebook','ready');
    assert.match(await guide.locator('[data-guide-next]').innerText(),/Facebook/);
    const available=structuredClone(pending);
    delete available.get(meta).instagramUpgradePending;
    available.get(meta).instagramUpgradeEnabled=true;
    await read(available,'login','ready');
    await guide.locator('[data-guide-account]').click();
    await panel.locator('[data-meta-instagram-upgrade]:focus').waitFor();

    // An independent direct grant must survive a failed Facebook status read.
    await open();
    const outage=readiness({direct:true});
    outage.set(meta,null);
    await read(outage,'ready','unknown','instagram');
    await guide.locator('[data-guide-account]').click();
    await panel.locator('[data-account-row=instagram-direct] a[href="/meta.html?channel=instagram"]:focus').waitFor();
    await select('attention',{...separate,linked:['instagram-direct','pinterest','reddit'],attention:['instagram']});
    assert.deepEqual(writes,[]);
    assert.deepEqual(redirects,[]);
  }
  await page.goto(siteOrigin+'/#connections');
  await panel.locator('[data-account-plan=facebook]').waitFor();
  await verify('all',initial);
  if(screenshots&&width!==320){
    mkdirSync(screenshots,{recursive:true});
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:join(screenshots,'takt-account-health-'+width+'.png'),animations:'disabled',fullPage:true});
  }
  await select('setup',initial);
  await select('manual',initial);
  await select('linked',initial);
  assert.equal(await panel.locator('[data-account-row=instagram] [data-account-plan]').count(),2);
  // Switching away cancels an unconfirmed disconnect. Returning must never offer a stale confirmation.
  await panel.locator('[data-account-toggle=pinterest]').click();
  await panel.locator('[data-social-action=pinterest-disconnect]').click();
  const confirm=panel.locator('[data-social-action=pinterest-confirm]');
  await confirm.waitFor();
  await select('login',initial);
  await select('linked',initial);
  assert.equal(await confirm.count(),0);
  await panel.locator('[data-account-plan=pinterest]').waitFor();
  await select('attention',initial);
  await panel.locator('[data-social-action=reddit-start]').waitFor();
  const retry=panel.locator('[data-connection-recheck=tiktok]');
  const beforeRetry=reads.length;
  await Promise.all([page.waitForResponse(siteOrigin+api+'social/readiness'),retry.click()]);
  await retry.waitFor();
  await verify('attention',initial);
  assert.deepEqual(reads.slice(beforeRetry),[api+'social/readiness']);
  assert.deepEqual(writes,[]);
  assert.deepEqual(redirects,[]);
  await reload(readiness({choose:true}),choosing);
  await panel.locator('[data-account-row=instagram] a[href="/meta.html"]').waitFor();
  assert.equal(await panel.locator('[data-meta-start]').count(),0);
  await checkInstagramGuide();
  const unavailable=readiness({direct:true});
  unavailable.set(api+'instagram/oauth/readiness',{provider:'instagram',stage:'unavailable',publishingEnabled:false,connection:null});
  await reload(unavailable,{...separate,linked:['instagram','pinterest','reddit'],attention:['instagram-direct']});
  await panel.locator('[data-account-row=instagram-direct] a[href="/meta.html?channel=instagram"]').waitFor();
  await reload(readiness({direct:true}),separate);
  await panel.locator('[data-connection-reset]').click();
  await verify('all',separate);
  assert.ok(await focused(filter('all')));
  await select('linked',separate);
  await panel.locator('[data-account-row=instagram-direct] [data-account-plan=instagram]').waitFor();
  await select('login',separate);
  assert.deepEqual(writes,[]);
  assert.deepEqual(redirects,[]);

  const start=panel.locator('[data-social-action=threads-start]');
  await start.click();
  await panel.locator('[role=alert]',{hasText:/Anmeldung/i}).waitFor();
  assert.deepEqual(writes,[threadsStart]);
  assert.deepEqual(redirects,[]);
  assert.equal(page.url(),siteOrigin+'/#connections');
  await Promise.all([page.waitForResponse(siteOrigin+api+'social/readiness'),refresh.click()]);
  await page.locator('#connections-panel[aria-busy=false] [data-connection-refresh][aria-disabled=false]').waitFor();
  await select('login',separate);
  // Only an explicit second click may invoke the real Worker OAuth start route.
  await start.click();
  await page.locator('#consent').waitFor();
  assert.deepEqual(writes,[threadsStart,threadsStart]);
  assert.equal(redirects.length,1);
  const params=redirects[0].searchParams;
  assert.equal(params.get('client_id'),env.TAKT_THREADS_CLIENT_ID);
  assert.equal(params.get('redirect_uri'),siteOrigin+api+'threads/oauth/callback');
  assert.equal(params.get('scope'),'threads_basic,threads_content_publish');
  assert.match(params.get('state'),/^[a-zA-Z0-9_-]{43}$/);
  assert.equal(context.pages().length,1);
  assert.deepEqual(errors,[]);
  console.log(width,'px account filters, focus, targeted recheck, Instagram guide, Meta selection, empty state and Threads login retry passed');
}

// Exercise the actual readiness endpoints together. The same operator fixture
// drives the CLI preflight, including the optional, explicitly approved X profile.
async function checkConfigured(browser,width){
  const DB=new D1TestAdapter(),env={...exampleEnv(siteOrigin,siteId),DB,BUCKET:new R2TestAdapter()};
  const context=await browser.newContext({locale:'de-DE',viewport:{width,height:width<500?2010:1200},serviceWorkers:'block'});
  const errors=[],writes=[];
  try{
    for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==siteOrigin){errors.push(url.origin);return route.abort();}
      if(request.method()!=='GET'){writes.push(url.pathname);return route.abort();}
      const response=await worker.fetch(new Request(url,{headers:{
        ...await request.allHeaders(),'oai-authenticated-user-id':'alice'}}),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });
    await page.goto(siteOrigin+'/#connections');
    const panel=page.locator('#connections-panel');
    const filter=panel.locator('[data-connection-filter=login]');
    await filter.click();
    const buttons=['[data-meta-start]','[data-linkedin-start]','[data-youtube-start]','[data-x-action=start]','[data-mastodon-start]',
      ...['instagram','bluesky','threads','tiktok','pinterest','reddit'].map(id=>'[data-social-action="'+id+'-start"]')];
    for(const selector of buttons){
      const button=panel.locator(selector);
      await button.waitFor();
      assert.equal(await button.isEnabled(),true,selector);
      assert.ok(await button.evaluate(el=>{
        const bounds=el.getBoundingClientRect();
        return bounds.left>=0 && bounds.right<=innerWidth && bounds.height>=44 && el.scrollWidth<=el.clientWidth;
      }),selector+' hit area');
    }
    assert.equal(await panel.locator('[data-account-row]').count(),11);
    assert.equal(await filter.locator('span').textContent(),'11');
    assert.equal(await panel.locator('[data-connection-filter=attention] span').textContent(),'0');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
    if(screenshots&&width!==320){
      mkdirSync(screenshots,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.screenshot({path:join(screenshots,'takt-all-logins-'+width+'.png'),animations:'disabled',fullPage:true});
    }
    console.log(width,'px all 11 account logins available from one screen on the configured Worker, zero writes');
  }finally{await context.close();DB.sql.close();}
}

const nativeFetch=globalThis.fetch;
let blockedRequests=0;
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  globalThis.fetch=async()=>{blockedRequests++;throw Error('Live provider requests are disabled');};
  for(const width of [320,390,1440]){
    const DB=new D1TestAdapter();
    const height=screenshots&&width!==320?(width===390?1450:1100):850;
    const context=await browser.newContext({locale:'de-DE',viewport:{width,height},serviceWorkers:'block'});
    try{await check(context,DB,width);}
    finally{await context.close();DB.sql.close();}
    await checkConfigured(browser,width);
  }
  assert.equal(blockedRequests,0);
}finally{globalThis.fetch=nativeFetch;await browser.close();}
