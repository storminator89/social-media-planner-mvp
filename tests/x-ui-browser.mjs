// Build the Worker before running. Browser and Worker traffic both stay inside fixtures.
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.X_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter} from './data/support.mjs';
import {input,OWNER,callback,grantBody,response} from './x/support.mjs';
const {default:app}=await import(process.env.X_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
const {siteOrigin,clientId,siteId,appConfigVersion,offlineAccess}=input;
const root=fileURLToPath(new URL('../',import.meta.url));
const entries=JSON.parse(readFileSync(root+'drizzle/meta/_journal.json')).entries.slice(8);
try {
  for(const width of [320,390,1440]){
    const DB=new D1TestAdapter();
    for(const entry of entries)DB.sql.exec(readFileSync(root+'drizzle/'+entry.tag+'.sql','utf-8'));
    const env={DB,TAKT_X_ENABLED:'true',TAKT_X_CONFIGURATION:JSON.stringify(input),
      TAKT_X_ACCESS_POLICY:JSON.stringify({siteId,clientId,appConfigVersion,offlineAccess,ownerId:OWNER,profileAccess:true,storeCredentials:true,apiCostsApproved:true}),
      TAKT_X_CLIENT_SECRET:'fixture-secret',TAKT_X_KEYRING_JSON:JSON.stringify({activeKeyId:'k',keys:{k:Buffer.alloc(32,9).toString('base64')}})};
    const policy=env.TAKT_X_ACCESS_POLICY;
    delete env.TAKT_X_ACCESS_POLICY;
    const calls=[],writes=[],errors=[],external=[];
    let expiredView=false;
    globalThis.fetch=async req=>{
      calls.push(req.url);
      if(req.url==='https://api.x.com/2/users/me')return response(req.url,{data:{id:'7654',username:'studio_nord'}});
      if(req.url==='https://api.x.com/2/oauth2/token')return response(req.url,grantBody({scope:'tweet.read users.read offline.access'}));
      throw Error('Unexpected request');
    };
    const context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'}),page=await context.newPage();
    page.setDefaultTimeout(5600);
    page.on('pageerror',e=>errors.push(e.message));
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin==='https://x.com'&&url.pathname==='/i/oauth2/authorize'){
        assert.equal(url.searchParams.get('scope'),'tweet.read users.read offline.access');
        return route.fulfill({status:200,contentType:'text/html',body:'<a href="'+callback(url.href)+'" id="allow">Allow</a>'});
      }
      if(url.origin!==siteOrigin){external.push(url.href);return route.abort();}
      if(req.method()!=='GET')writes.push(url.pathname);
      const r=await app.fetch(new Request(url,{method:req.method(),headers:{...await req.allHeaders(),'oai-authenticated-user-id':OWNER},body:req.postDataBuffer()}),env);
      // Exercise the expired card without waiting for the fixture's two-hour grant.
      if(expiredView&&url.pathname==='/api/providers/x/oauth/readiness'){
        expiredView=false;
        const status=await r.json();
        assert.equal(status.stage,'linked');
        return route.fulfill({status:200,json:{...status,stage:'expired',connected:false,
          connection:{...status.connection,expiresAtMs:Date.now()-1}}});
      }
      // A fulfilled redirect otherwise bypasses Playwright's request interception.
      if (r.status===303) {
        assert.equal(r.headers.get('Location'),siteOrigin+'/?x=linked#connections');
        return route.fulfill({status:200,contentType:'text/html',body:'<script>location.replace("/?x=linked#connections")</script>'});
      }
      return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
    });
    try{
      await page.goto(siteOrigin+'/#connections');
      const card=page.locator('.x-connection-card');
      const plan=card.locator('[data-account-plan="x"]');
      const fits=async()=>assert.ok(await card.evaluate(node=>[node,...node.querySelectorAll('.account-row,.account-controls,.x-confirm,.x-confirm > div')]
        .every(item=>item.scrollWidth<=item.clientWidth+1)),width+'px X card');
      await card.locator('.connection-status',{hasText:'X-Editor · Ohne API'}).waitFor();
      await plan.waitFor();
      await card.locator('[data-account-toggle="x"]').click();
      await card.getByText(/ohne X-API-Kosten/).waitFor();
      await fits();
      await card.locator('[data-account-toggle="x"]').click();
      assert.equal(await card.locator('[data-x-action]').count(),0);
      assert.deepEqual(calls,[]);
      assert.deepEqual(writes,[]);
      env.TAKT_X_ACCESS_POLICY=policy;
      await page.locator('[data-connection-refresh][aria-disabled="false"]').click();
      await card.getByText('Mit X verbinden').waitFor();
      assert.equal(calls.length,0);
      await fits();
      assert.equal(await plan.getAttribute('aria-label'),'Beitrag planen · X');
      await plan.click();
      await page.locator('#composer[open]').waitFor();
      assert.deepEqual(await page.locator('#composer-channels input:checked').evaluateAll(nodes=>nodes.map(node=>node.value)),['x']);
      await page.keyboard.press('Escape');
      await page.locator('#composer[open]').waitFor({state:'hidden'});
      assert.deepEqual(calls,[]);
      assert.deepEqual(writes,[]);
      if(process.env.X_QA_SCREENSHOTS)await card.screenshot({path:process.env.X_QA_SCREENSHOTS+'/x-login-'+width+'.png'});
      await card.getByText('Mit X verbinden').click();
      await page.locator('#allow').click();
      await card.getByText('@studio_nord · Nur Profil').waitFor();
      assert.equal(calls.length,2);
      expiredView=true;
      await page.locator('[data-connection-refresh][aria-disabled="false"]').click();
      const renew=card.locator('.account-controls .primary[data-x-action="renew"]');
      await renew.waitFor();
      assert.equal(await card.locator('[data-x-action="renew"]').count(),1);
      assert.equal(await plan.getAttribute('aria-label'),'Beitrag planen · X');
      await fits();
      await renew.click();
      await card.locator('[data-x-confirm="renew"]').waitFor();
      assert.equal(await plan.count(),0);
      await fits();
      await page.keyboard.press('Escape');
      assert.ok(await renew.evaluate(e=>e===document.activeElement));
      assert.equal(calls.length,2);
      assert.deepEqual(writes,['/api/providers/x/oauth/start']);
      await renew.click();
      await card.locator('[data-x-confirm="renew"]').click();
      await card.getByText('@studio_nord · Nur Profil').waitFor();
      assert.equal(calls.length,4);
      await card.locator('[data-account-toggle="x"]').click();
      await card.locator('.account-row-body [data-x-action="renew"]').click();
      await card.locator('[data-x-confirm="renew"]').click();
      await plan.waitFor();
      await card.getByText('@studio_nord · Nur Profil').waitFor();
      assert.equal(calls.length,6);
      await card.locator('[data-x-action="disconnect"]').click();
      await page.keyboard.press('Escape');
      assert.equal(await card.locator('[data-x-action="disconnect"]').evaluate(e=>e===document.activeElement),true);
      await card.locator('[data-x-action="disconnect"]').click();
      await card.locator('[data-x-confirm="disconnect"]').click();
      await card.getByText('Mit X verbinden').waitFor();
      assert.deepEqual(errors,[]);
      assert.deepEqual(external,[]);
      assert.deepEqual(writes,['/api/providers/x/oauth/start','/api/providers/x/refresh','/api/providers/x/refresh','/api/providers/x/disconnect']);
      console.log(width,'X login, renewal and disconnect passed');
    }finally{await context.close();DB.sql.close();}
  }
}finally{await browser.close();}
