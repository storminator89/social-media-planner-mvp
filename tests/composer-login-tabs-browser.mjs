// Run after npm run build. The Worker, OAuth callbacks and saved variants are real;
// Chromium and the two simulated providers never contact the network.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',timezone='Europe/Berlin';
const planner='/api/planner/state',api='/api/providers/';
const title='Offene Siebdruckwerkstatt',base='Am Samstag drucken wir eigene Motive auf Stoff.';
const texts={
  threads:'Welche Farbe mischen wir zuerst an? Kommt am Samstag ab 10 Uhr in die Werkstatt und probiert es aus!',
  reddit:'Wir bedrucken Stofftaschen. Was hat euch bei eurem ersten Siebdruck geholfen?',
  x:'Samstag ab 10 Uhr ist die Werkstatt offen. Bringt eine helle Tasche mit!'
};
const clients={
  threads:{name:'Threads',clientId:'91827364',authorize:'https://threads.com/oauth/authorize',scope:'threads_basic,threads_content_publish'},
  reddit:{name:'Reddit',clientId:'32817364',authorize:'https://www.reddit.com/api/v1/authorize',scope:'identity read submit flair'}
};

async function seed(DB){
  for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repository=new PlannerRepository(DB);
  await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},posts:[],
    channels:CHANNELS.map(({id,name,color})=>({id,name,color,platform:id,postingSchedule:null}))});
  return repository;
}

function providerReplies(id){
  const account='17841405793187219',scope=clients[id].scope;
  return id==='reddit'?{
    'POST https://www.reddit.com/api/v1/access_token':{access_token:'fixture-access',token_type:'bearer',
      expires_in:3600,scope,refresh_token:'fixture-refresh'},
    'GET https://oauth.reddit.com/api/v1/me':{id:'abc123',name:'studio',is_suspended:false}
  }:{
    'POST https://graph.threads.com/oauth/access_token':{access_token:'fixture-short',token_type:'bearer',user_id:account},
    'GET https://graph.threads.com/access_token':{access_token:'fixture-long',token_type:'bearer',expires_in:5183944},
    'GET https://graph.threads.com/v1.0/me':{id:account,username:'studio.nord'},
    'GET https://graph.threads.com/v1.0/debug_token':{data:{type:'USER',is_valid:true,user_id:account,app_id:clients[id].clientId,
      scopes:scope.split(','),expires_at:Math.floor(Date.now()/1000)+5183944}}
  };
}

async function check(browser,width,id,scenario){
  const DB=new D1TestAdapter();
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin,
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
    TAKT_THREADS_CLIENT_ID:clients.threads.clientId,TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',TAKT_THREADS_PUBLISHING_ENABLED:'true',
    TAKT_REDDIT_CLIENT_ID:clients.reddit.clientId,TAKT_REDDIT_CLIENT_SECRET:'fixture-reddit-secret',TAKT_REDDIT_PUBLISHING_ENABLED:'true',
    TAKT_REDDIT_USER_AGENT:'web:takt.test:v1.0 (by /u/tester)',TAKT_SOCIAL_SCHEDULING_ENABLED:'true',
    TAKT_PINTEREST_CLIENT_ID:'16347228',TAKT_PINTEREST_CLIENT_SECRET:'fixture-pin-secret',TAKT_PINTEREST_PUBLISHING_ENABLED:'true'};
  const capture=width===390 && scenario==='draft' && process.env.SOCIAL_QA_SCREENSHOTS;
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:capture?980:860},
    hasTouch:width===390,serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],calls=[],order=[],writes=[];
  const planned=scenario==='planned',blocked=scenario==='revoked'||scenario==='ordinary';
  const approve=!blocked&&scenario!=='denied',success=approve&&scenario!=='edited';
  const client=clients[id],replies=providerReplies(id);
  const target=api+id+'/',start=target+'oauth/start',callback=target+'oauth/callback';
  const handoff=target+'publishing/'+(id==='reddit'?'source':'preview');
  const channels=scenario==='all'?CHANNELS.map(channel=>channel.id):['threads','reddit',...(width===1440?[]:['x'])];
  page.setDefaultTimeout(9000);
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const repository=await seed(DB);
    transport=async request=>{
      const url=new URL(request.url),key=request.method+' '+url.origin+url.pathname;
      calls.push(key);
      if(!Object.hasOwn(replies,key)) throw Error('Unexpected provider request');
      return fixtureResponse(request.url,replies[key]);
    };
    if(planned) await worker.scheduled({scheduledTime:Date.now()},env);
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      if(url.origin+path===client.authorize){
        order.push('consent');
        const state=url.searchParams.get('state');
        assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
        assert.deepEqual(Object.fromEntries(url.searchParams),{client_id:client.clientId,response_type:'code',scope:client.scope,
          redirect_uri:origin+callback,state,...(id==='reddit'?{duration:'permanent'}:{})});
        const link=result=>origin+callback+'?'+new URLSearchParams({state,...result});
        return route.fulfill({contentType:'text/html',body:'<a id="allow" href="'+link({code:'fixture-code'})+'">Allow</a>'+
          '<a id="deny" href="'+link({error:'access_denied'})+'">Cancel</a>'});
      }
      if(url.origin!==origin){errors.push(url.origin);return route.abort();}
      if(path.startsWith(api)&&method!=='GET'){
        if(method!=='POST'||![start,handoff].includes(path)){errors.push(method+' '+path);return route.abort();}
        writes.push([path,request.postDataJSON()]);
        order.push(path);
      }
      const response=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(path===planner&&method==='PUT'){
        assert.equal(response.status,200);
        order.push('save');
        if(scenario==='revoked') env.TAKT_THREADS_PUBLISHING_ENABLED='false';
      }
      if(response.status===303){
        assert.equal(path,callback);
        const location=response.headers.get('Location');
        assert.equal(location,origin+'/?'+id+'='+(scenario==='denied'?'cancelled':'linked')+'#connections');
        order.push('callback');
        // Keep the landing navigation under Playwright interception.
        return route.fulfill({contentType:'text/html',headers:{'Set-Cookie':response.headers.get('Set-Cookie')},
          body:'<script>location.replace("'+location+'")</script>'});
      }
      const body=Buffer.from(await response.arrayBuffer());
      if(path==='/api/planner/revision') order.push(JSON.parse(body).revision);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    await page.goto(origin+'/#drafts');
    await page.locator('.create-post[data-action=new-draft]').click();
    const editor=page.locator('#composer[open]'),text=editor.locator('#post-text');
    const login=editor.locator('#composer-login'),review=editor.locator('#review-delivery');
    await editor.locator('[data-composer-account=threads][data-account-state=login]').waitFor({state:'attached'});
    for(const channel of channels) await editor.locator('#composer-channels input[value='+channel+']').check();
    assert.equal(await editor.locator('#composer-channels input:checked').count(),channels.length);
    await editor.locator('#post-title').fill(title);
    await text.fill(base);
    let instant=null;
    if(planned){
      const day=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
      await editor.locator('#post-date').fill(day);
      await editor.locator('#post-time').fill('10:30');
      instant=await page.evaluate(day=>new Date(day+'T10:30').toISOString(),day);
    }
    const select=async channel=>{
      const tab=editor.locator('#text-tab-'+channel);
      await tab.click();
      assert.equal(await tab.getAttribute('aria-selected'),'true');
      if(!Object.hasOwn(clients,channel)){
        assert.ok(await login.isHidden(),channel+' must not offer a login');
        return;
      }
      await login.waitFor();
      const label=(planned?'Planen':'Speichern')+' & mit '+clients[channel].name+' verbinden';
      assert.equal(await editor.locator('#composer-login-label').textContent(),label);
      assert.ok(await login.evaluate(el=>{
        const tabs=document.querySelector('#variant-tabs'),button=el.getBoundingClientRect();
        return el.previousElementSibling===tabs &&
          button.top>=tabs.getBoundingClientRect().bottom-1 && el.scrollWidth<=el.clientWidth+1 &&
          button.left>=0 && button.right<=innerWidth && document.documentElement.scrollWidth<=innerWidth;
      }),'Login belongs under the text tabs and fits the editor');
    };
    assert.ok(await login.isHidden());
    if(width===1440){
      // A preview choice alone never selects the account for sign-in.
      await editor.locator('#preview-channel').selectOption('reddit');
      assert.ok(await login.isHidden());
    }
    for(const channel of channels.filter(key=>Object.hasOwn(texts,key))){
      await select(channel);
      assert.equal(await text.inputValue(),base);
      await text.fill(texts[channel]);
    }
    if(channels.includes('pinterest')){
      await editor.locator('[data-composer-account=pinterest][data-account-state=login]').waitFor({state:'attached'});
      await select('pinterest'); // A configured Pin login still requires a picture.
    }
    await select('base');
    assert.equal(await text.inputValue(),base);
    await select(id);
    if(scenario==='draft'){
      // Adding and removing a channel must not silently restore the earlier choice.
      const extra=editor.locator('#composer-channels input[value=facebook]');
      await extra.check();
      assert.ok(await login.isHidden());
      await extra.uncheck();
      assert.ok(await login.isHidden());
      await select(id);
    }
    assert.equal(await text.inputValue(),texts[id]);
    assert.equal(await editor.locator('#review-delivery-label').textContent(),planned?'Planen & prüfen':'Zum Versand');
    if(capture){
      mkdirSync(capture,{recursive:true});
      await page.mouse.move(0,0);
      await page.screenshot({path:join(capture,'takt-editor-tab-390.png'),animations:'disabled'});
    }
    assert.deepEqual([order,writes,calls],[[],[],[]]);
    const button=scenario==='ordinary'?review:login;
    await Promise.all([page.waitForResponse(r=>r.url()===origin+planner && r.request().method()==='PUT'),
      width===1440?button.press('Enter'):width===390?button.tap():button.click()]);
    if(blocked) await page.waitForURL(origin+'/#queue');
    else await page.locator('#allow').waitFor();
    const saved=await repository.load(owner);
    assert.equal(saved.revision,2);
    assert.equal(saved.posts.length,1);
    const [post]=saved.posts,stage=planned?'planned':'draft';
    assert.deepEqual([post.title,post.body,post.stage,post.scheduledAt,post.timezone],[title,base,stage,instant,timezone]);
    assert.equal(post.variants.length,channels.length);
    for(const key of channels){
      const variant=post.variants.find(item=>item.channelId===key);
      assert.deepEqual([variant.body,variant.inheritsBody,variant.status,variant.scheduledAt,variant.timezone],
        [texts[key]??base,!Object.hasOwn(texts,key),stage,instant,timezone],key);
    }
    assert.deepEqual(calls,[]);
    if(blocked){
      const group=page.locator('[data-queue-delivery-post="'+post.id+'"]');
      await group.locator('[data-queue-connect][data-queue-delivery-channel=reddit]').waitFor();
      const action=scenario==='revoked'?'data-queue-account':'data-queue-connect';
      await group.locator('['+action+'][data-queue-delivery-channel=threads]').waitFor();
      assert.deepEqual(order,['save']);
    }else{
      assert.deepEqual(order,['save',2,start,2,'consent']);
      if(scenario==='edited'){
        post.variants.find(item=>item.channelId==='reddit').body='Änderung in einem anderen Tab';
        await repository.save(owner,saved);
      }
      await page.locator(approve?'#allow':'#deny').click();
      if(scenario==='denied'){
        await page.locator('#queue-login-return').waitFor();
        assert.equal(page.url(),origin+'/#connections');
      }else if(scenario==='edited'){
        await page.locator('#toast-text',{hasText:'Beitrag oder Plan geändert'}).waitFor();
        assert.equal(page.url(),origin+'/#queue');
      }else if(id==='threads'){
        await page.locator('#review').waitFor();
        assert.equal(page.url(),origin+'/social-publish.html?provider=threads#planner='+post.id+'&channel=threads&revision=2');
        assert.equal(await page.locator('#target').textContent(),'@studio.nord');
        assert.equal(await page.locator('#body').textContent(),texts.threads);
        assert.equal(await page.locator('#schedule').isVisible(),planned);
        if(planned) assert.equal(await page.locator('#slot time').getAttribute('datetime'),instant);
      }else{
        await page.locator('#editor').waitFor();
        assert.equal(page.url(),origin+'/reddit-publish.html#planner='+post.id+'&channel=reddit&revision=2');
        assert.equal(await page.locator('#target').textContent(),'u/studio');
        assert.equal(await page.locator('#title').inputValue(),title);
        assert.equal(await page.locator('#text').inputValue(),texts.reddit);
        assert.ok(await page.locator('#publish').isDisabled());
      }
    }
    const expected=blocked?[]:[[start,{}]];
    if(success) expected.push([handoff,{source:{postId:post.id,channelId:id,revision:2}}]);
    assert.deepEqual(writes,expected);
    assert.deepEqual(calls.sort(),approve?Object.keys(replies).sort():[]);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('takt.queue.login-post')),null);
    assert.equal(context.pages().length,1);
    assert.deepEqual(errors,[]);
    console.log(width,'px editor tab',id,scenario,channels.length,'variants, no send');
  }catch(error){
    console.error(width,id,scenario,new URL(page.url()).pathname,{order,calls,errors});
    throw error;
  }finally{await context.close();DB.sql.close();}
}

const nativeFetch=globalThis.fetch;
let transport=async()=>{throw Error('offline');};
globalThis.fetch=request=>transport(request);
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  for(const width of [320,390,1440]) await check(browser,width,'threads',width===1440?'planned':'draft');
  await check(browser,320,'reddit','planned');
  await check(browser,1440,'reddit','draft');
  for(const scenario of ['all','denied','revoked','edited','ordinary']) await check(browser,390,'threads',scenario);
}finally{
  globalThis.fetch=nativeFetch;
  await browser.close();
}
