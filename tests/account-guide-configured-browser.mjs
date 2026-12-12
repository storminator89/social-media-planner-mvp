// Build the Worker first. Exercise all eleven configured channels against the
// actual readiness routes, with in-memory D1 and R2 and no provider traffic.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {exampleEnv} from './setup/fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const origin='https://planner.example',api='/api/providers/',connections=origin+'/#connections';
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const starts={
  instagram:'[data-social-action=instagram-start]',facebook:'[data-meta-start]',
  linkedin:'[data-linkedin-start]',youtube:'[data-youtube-start]',
  mastodon:'[data-mastodon-start]',bluesky:'[data-social-action=bluesky-start]',
  threads:'[data-social-action=threads-start]',tiktok:'[data-social-action=tiktok-start]',
  pinterest:'[data-social-action=pinterest-start]',reddit:'[data-social-action=reddit-start]',
  x:'[data-x-action=start]'
};
const configured=Object.fromEntries(Object.keys(starts).map(id=>[id,id==='x'?'manual':'login']));

async function check(browser,width){
  const DB=new D1TestAdapter(),bucket=new R2TestAdapter();
  const env={...exampleEnv(origin,'fixture-site'),DB,BUCKET:bucket};
  const secrets=Object.entries(env).flatMap(([key,value])=>key.endsWith('_SECRET')?[value]:
    key.endsWith('_KEYRING_JSON')?Object.values(JSON.parse(value).keys):[]);
  const context=await browser.newContext({locale:'de-DE',viewport:{width,height:width===390?844:960},serviceWorkers:'block'});
  const errors=[],reads=[];
  context.setDefaultTimeout(7500);
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  const panel=page.locator('#connections-panel'),opener=page.locator('[data-account-guide]');
  const dialog=page.locator('dialog#account-guide[open]');
  const provider=id=>dialog.locator('button[data-guide-provider="'+id+'"]');
  const focused=async locator=>assert.ok(await locator.evaluate(el=>document.activeElement===el),'Expected focus on '+locator);
  const settled=()=>page.locator('#connections-panel[aria-busy=false] [data-connection-refresh][aria-disabled=false]').waitFor();

  function privateValuesAbsent(data){
    for(const secret of secrets)assert.equal(data.includes(secret),false,'A private fixture value left the Worker');
  }
  async function checkDialog(){
    const snapshot=await dialog.evaluate(el=>({
      markup:el.outerHTML,fields:[...el.querySelectorAll('input,textarea')].map(input=>input.value),
      overflow:[document.documentElement,el,...el.querySelectorAll('button,textarea,[data-guide-technical]')].some(node=>{
        const box=node.getBoundingClientRect();
        return box.width&&(box.left<-.5||box.right>innerWidth+.5||node.scrollWidth>node.clientWidth+1);
      }),
      containsFocus:el.contains(document.activeElement)
    }));
    privateValuesAbsent(snapshot.markup+' '+snapshot.fields.join(' '));
    assert.ok(!snapshot.overflow,'Guide overflows at '+width+'px');
    assert.ok(snapshot.containsFocus);
    assert.equal(page.url(),connections);
    assert.equal(context.pages().length,1);
    assert.deepEqual(errors,[]);
  }
  async function list(expected=configured){
    await dialog.waitFor();
    await provider('facebook').waitFor();
    await dialog.locator('button[data-guide-state=loading]').first().waitFor({state:'hidden'});
    const items=await dialog.locator('button[data-guide-provider]').evaluateAll(nodes=>nodes.map(el=>[
      el.dataset.guideProvider,el.dataset.guideState
    ]));
    assert.equal(items.length,11);
    assert.deepEqual(Object.fromEntries(items),expected);
    await checkDialog();
  }
  async function inspect(id,service=id==='facebook'?'meta':id){
    await provider(id).click();
    await dialog.locator('[data-guide-account]').waitFor();
    const technical=dialog.locator('[data-guide-technical]');
    const address=dialog.locator('textarea[data-guide-address="0"]');
    assert.equal(await dialog.locator('[data-guide-badge]').getAttribute('data-guide-state'),configured[id]);
    if(id==='x')assert.match(await dialog.locator('[data-guide-next]').innerText(),/Profilzugriff .*Anmelden/);
    await technical.locator('summary').click();
    assert.ok(await technical.evaluate(node=>node.open));
    await address.waitFor();
    assert.equal(await address.inputValue(),origin+api+service+'/oauth/callback');
    assert.ok(await address.evaluate(field=>field.readOnly&&field.scrollHeight<=field.clientHeight+1));
    if(id==='mastodon'){
      const write=dialog.locator('textarea[data-guide-address="1"]');
      assert.equal(await write.inputValue(),origin+api+'mastodon/publishing/oauth/callback');
      assert.ok(await write.evaluate(field=>field.readOnly&&field.scrollHeight<=field.clientHeight+1));
    }
    await checkDialog();
  }
  async function showAccount(id,selector=starts[id]){
    await dialog.locator('[data-guide-account]').click();
    await dialog.waitFor({state:'hidden'});
    const control=panel.locator(selector+':focus');
    await control.waitFor();
    assert.ok(await control.evaluate(el=>{
      const box=el.getBoundingClientRect();
      return box.top>=0&&box.bottom<=innerHeight&&box.left>=0&&box.right<=innerWidth;
    }),id+' account action was not brought into view');
    assert.equal(page.url(),connections);
    assert.equal(await page.locator('dialog[open]').count(),0);
    assert.deepEqual(errors,[]);
  }
  async function refresh(expected){
    const before=reads.length;
    await Promise.all([page.waitForResponse(origin+api+'social/readiness'),dialog.locator('[data-guide-refresh]').click()]);
    await settled();
    assert.ok(reads.slice(before).includes(api+'instagram/oauth/readiness'));
    await list(expected);
  }

  try{
    for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin||request.method()!=='GET'||/\/(?:start|callback|submit|publish|disconnect|refresh)$/.test(url.pathname)){
        errors.push(request.method()+' '+url.origin+url.pathname);
        return route.abort();
      }
      if(url.pathname.startsWith(api))reads.push(url.pathname);
      const result=await worker.fetch(new Request(url,{headers:{
        ...await request.allHeaders(),'oai-authenticated-user-id':'alice'
      }}),env);
      const body=Buffer.from(await result.arrayBuffer());
      if(url.pathname.startsWith('/api/'))privateValuesAbsent(body);
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body});
    });
    await page.goto(connections);
    await settled();
    assert.equal(await panel.locator('[data-account-row]').count(),11);
    await opener.click();
    await list();
    if(screenshots&&width===390){
      mkdirSync(screenshots,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.mouse.move(0,0);
      await page.screenshot({path:join(screenshots,'takt-guide-ready-390.png'),animations:'disabled'});
    }
    if(width===390){
      await inspect('mastodon');
      await dialog.locator('[data-guide-back]').click();
      await list();
      await focused(provider('mastodon'));
    }
    await dialog.locator('[data-guide-close]').click();
    await dialog.waitFor({state:'hidden'});
    await focused(opener);

    // The chosen account must also be reachable when the active filter hides it.
    await panel.locator('[data-connection-filter=linked]').click();
    for(const id of Object.keys(starts)){
      await opener.click();
      await inspect(id);
      await showAccount(id);
    }
    // A missing secret, a profile-only grant and a storage outage have distinct
    // remedies. Restore all three, then switch to page-based Instagram consent.
    await opener.click();
    await list();
    const secret=env.TAKT_THREADS_CLIENT_SECRET;
    delete env.TAKT_THREADS_CLIENT_SECRET;
    env.TAKT_REDDIT_PUBLISHING_ENABLED='false';
    delete env.BUCKET;
    await refresh({...configured,instagram:'storage',pinterest:'storage',tiktok:'storage',youtube:'storage',
      threads:'setup',reddit:'profile'});
    Object.assign(env,{BUCKET:bucket,TAKT_THREADS_CLIENT_SECRET:secret,TAKT_REDDIT_PUBLISHING_ENABLED:'true',
      TAKT_INSTAGRAM_LOGIN_ENABLED:'false'});
    await refresh(configured);
    await inspect('instagram','meta');
    // Reading the alternative registration instructions cannot enable that
    // route or redirect the account action away from the real Page grant.
    await dialog.locator('[data-guide-route=direct]').click();
    assert.equal(await dialog.locator('textarea[data-guide-address="0"]').inputValue(),origin+api+'instagram/oauth/callback');
    assert.ok(await dialog.locator('[data-guide-badge]').isHidden());
    assert.match(await dialog.locator('[data-guide-next]').innerText(),/Facebook/);
    await showAccount('instagram','[data-meta-instagram-start]');
    assert.equal(await panel.locator('[data-account-row=instagram-direct]').count(),0);
    assert.equal(context.pages().length,1);
    assert.deepEqual(errors,[]);
    console.log(width,'px configured guide, 11 callbacks and account actions, missing storage and Instagram fallback passed');
  }catch(error){
    console.error(width,{errors,reads,provider:await dialog.locator('[data-guide-detail]').getAttribute('data-guide-detail',{timeout:100}).catch(()=>null)});
    throw error;
  }finally{await context.close();DB.sql.close();}
}

const nativeFetch=globalThis.fetch;
let blocked=0;
globalThis.fetch=async()=>{blocked++;throw Error('Live provider requests are disabled');};
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  for(const width of [390,1440])await check(browser,width);
  assert.equal(blocked,0);
}finally{globalThis.fetch=nativeFetch;await browser.close();}
