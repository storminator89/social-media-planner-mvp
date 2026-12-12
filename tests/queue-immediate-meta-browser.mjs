// Run with the compiled Worker. Real D1/R2 test adapters and OAuth callbacks,
// isolated Chromium and provider responses in memory. No live network calls.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {exampleEnv} from './setup/fixture.mjs';
import {landingHeaders} from './worker/oauth-landing-support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const meta='/api/providers/meta/oauth/',instagram='/api/providers/instagram/oauth/',publish='/api/providers/meta/publishing/';
const postId='atelier',providers=['facebook','instagram'];
const captions={facebook:'Am Samstag öffnen wir unsere Druckwerkstatt. Kommt vorbei!',
  instagram:'Ein Kreis, zwei Farben und Papier. 🔵 #OffenesAtelier'};
const account='17841405793187219',permissions='instagram_business_basic,instagram_business_content_publish';
const userToken='fixture-user-credential',pageToken='fixture-page-credential',short='fixture-short-lived-credential';

async function seed({DB,BUCKET},page){
  for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repo=new PlannerRepository(DB,{hasBucket:true});
  const jpeg=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=320;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#ffbccd';ctx.fillRect(0,0,320,320);
    ctx.fillStyle='#4162ad';ctx.beginPath();ctx.arc(160,160,110,0,Math.PI*2);ctx.fill();
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }),'base64');
  await BUCKET.put(owner+'/bild',jpeg);
  await repo.addMedia(owner,{id:'bild',key:owner+'/bild',filename:'Kreis.jpg',mimeType:'image/jpeg',size:jpeg.length,altText:'Blauer Kreis'});
  const {revision}=await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},
    channels:providers.map(id=>({id,platform:id,name:id==='facebook'?'Facebook':'Instagram',postingSchedule:null})),
    posts:[{id:postId,title:'Tag der offenen Werkstatt',body:'Gemeinsamer Entwurf',stage:'draft',scheduleBinding:null,
      variants:providers.map(channelId=>({id:postId+'-'+channelId,channelId,body:captions[channelId],inheritsBody:false,
        format:'post',mediaIds:channelId==='instagram'?['bild']:[]}))}]});
  return {repo,revision};
}

function api(env,path,body,headers={}){
  return worker.fetch(new Request(origin+path,{method:body?'POST':'GET',
    headers:{'oai-authenticated-user-id':owner,...(body&&{Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'}),...headers},
    body:JSON.stringify(body)}),env);
}

async function link(env,oauth,body){
  const res=await api(env,oauth+'start',body);
  assert.equal(res.status,200);
  const state=new URL((await res.json()).authorizationUrl).searchParams.get('state');
  const cookie=res.headers.get('Set-Cookie').split(';')[0];
  const callback=await api(env,oauth+'callback?state='+state+'&code=fixture-code',undefined,{...landingHeaders,Cookie:cookie});
  assert.equal(callback.status,303);
  assert.equal(callback.headers.get('Location'),origin+'/meta.html?'+(oauth===instagram?'instagram':'meta')+'=linked');
  const ready=await (await api(env,oauth+'readiness')).json();
  assert.equal(ready.stage,'linked');
  return ready.connection;
}

function oauthReply(url,direct){
  const page={id:'1234',name:'Atelier Nord',tasks:['CREATE_CONTENT'],
    ...(!direct&&{instagram_business_account:{id:account,username:'atelier.nord'}})};
  switch(url.origin+url.pathname){
    case 'https://api.instagram.com/oauth/access_token':return {data:[{access_token:short,user_id:account,permissions}]};
    case 'https://graph.instagram.com/access_token':return {access_token:userToken,token_type:'bearer',expires_in:5183944};
    case 'https://graph.instagram.com/v27.0/me':return {user_id:account,username:'direkt.nord'};
    case 'https://graph.facebook.com/v26.0/oauth/access_token':
      return {token_type:'bearer',access_token:url.searchParams.has('code')?short:userToken,expires_in:5183944};
    case 'https://graph.facebook.com/v26.0/debug_token':{
      const data={app_id:'213456',is_valid:true};
      if(url.searchParams.get('input_token')===pageToken)return {data:{...data,type:'PAGE',profile_id:page.id,expires_at:0}};
      return {data:{...data,type:'USER',user_id:'8765',expires_at:Math.floor(Date.now()/1000)+7*86400,
        scopes:['pages_show_list','pages_read_engagement','pages_manage_posts',...(!direct?['instagram_basic','instagram_content_publish']:[])]}};
    }
    case 'https://graph.facebook.com/v26.0/me/accounts':return {data:[page]};
    case 'https://graph.facebook.com/v26.0/1234':return {...page,access_token:pageToken};
    case 'https://graph.facebook.com/v26.0/me':return {id:page.id};
    default:assert.fail('Unexpected OAuth request '+url.pathname);
  }
}

async function graph(request,direct,events){
  const url=new URL(request.url),path=url.origin+url.pathname;
  const base=direct?'https://graph.instagram.com/v27.0/':'https://graph.facebook.com/v26.0/';
  const facebook=path==='https://graph.facebook.com/v26.0/1234/feed';
  assert.equal(request.headers.get('Authorization'),'Bearer '+(facebook||!direct?pageToken:userToken));
  const fields=request.method==='POST'?await request.formData():null;
  if(facebook){
    events.push('feed');
    assert.equal(fields.get('message'),captions.facebook);
    assert.equal(fields.get('published'),'true');
    return {id:'1234_987'};
  }
  if(path===base+account+'/media'){
    events.push('media');
    assert.equal(fields.get('caption'),captions.instagram);
    assert.match(fields.get('image_url'),/^https:\/\/planner\.example\/api\/providers\/meta\/media\/[a-f0-9]{64}$/);
    return {id:'789'};
  }
  if(path===base+'789'&&request.method==='GET'){
    events.push('status');
    return {id:'789',status_code:'FINISHED'};
  }
  if(path===base+account+'/media_publish'){
    events.push('publish');
    assert.equal(fields.get('creation_id'),'789');
    return {id:'4567'};
  }
  assert.fail('Unexpected publication request '+url.pathname);
}

async function check(browser,width,scenario){
  const direct=scenario!=='paired',stale=scenario==='stale';
  const DB=new D1TestAdapter(),env={...exampleEnv(origin),DB,BUCKET:new R2TestAdapter(),
    TAKT_META_SCHEDULING_ENABLED:'false',TAKT_INSTAGRAM_LOGIN_ENABLED:direct?'true':'false'};
  const context=await browser.newContext({locale:'de-DE',timezoneId:'Europe/Berlin',
    viewport:{width,height:width<500?844:960},serviceWorkers:'block'});
  context.setDefaultTimeout(12000);
  const page=await context.newPage(),errors=[],events=[],writes=[],ids={};
  const release=Promise.withResolvers();
  let setup=true,approved=false,advanced=false;
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const {repo,revision}=await seed(env,page);
    transport=async request=>{
      try{
        const url=new URL(request.url);
        assert.equal(request.headers.get('oai-authenticated-user-id'),null);
        const body=setup?oauthReply(url,direct):await graph(request,direct,events);
        return fixtureResponse(url.href,body);
      }catch(error){errors.push(error.message);throw error;}
    };
    const grant=await link(env,meta,direct?{}:{target:'instagram'});
    if(direct)await link(env,instagram,{});
    setup=false;
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
      if(url.origin!==origin){errors.push(url.origin);return route.abort();}
      let action,payload;
      if(method!=='GET'){
        action=path.startsWith(publish)?path.slice(publish.length):'';
        if(method!=='POST'||!(action==='preview'&&!approved||action==='submit'&&approved||action==='advance'&&advanced)){
          errors.push(method+' '+path);return route.abort();
        }
        payload=req.postDataJSON();
        writes.push(action);
        if(action==='submit')await release.promise;
      }
      const res=await worker.fetch(new Request(url,{method,headers:{...await req.allHeaders(),
        'oai-authenticated-user-id':owner},body:req.postDataBuffer()}),env);
      const body=Buffer.from(await res.arrayBuffer());
      if(action){
        const result=JSON.parse(body);
        if(action==='preview'){
          const {provider}=payload;
          assert.equal(res.status,200,body.toString());
          assert.deepEqual(payload,{provider,text:captions[provider],mediaId:provider==='instagram'?'bild':null,
            source:{postId,channelId:provider,revision}});
          assert.ok(providers.includes(provider));
          assert.equal(result.state,'review');
          assert.match(result.id,/^[a-f0-9]{64}$/);
          ids[provider]=result.id;
        }else{
          const provider=providers.find(name=>ids[name]===payload.id);
          assert.ok(provider);
          assert.deepEqual(payload,{id:ids[provider],confirm:true});
          if(stale){
            assert.equal(res.status,409);
            assert.equal(result.error.code,'META_SOURCE_CHANGED');
          }else{
            assert.equal(res.status,200,body.toString());
            assert.equal(result.state,action==='submit'&&provider==='instagram'?'processing':'published');
          }
        }
      }
      return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body});
    });

    await page.goto(origin+'/#queue');
    await page.locator('#queue-status').selectOption('draft');
    const open=page.locator('[data-queue-now="'+postId+'"][data-revision="'+revision+'"]');
    await open.click();
    const dialog=page.locator('#batch-schedule[open]'),approve=dialog.locator('#batch-approve');
    const row=name=>dialog.locator('[data-batch-row="'+name+'"]');
    const warning=dialog.locator('#batch-instagram-note');
    await dialog.locator('#batch-approve:enabled').waitFor();
    assert.equal(await dialog.locator('#batch-title').innerText(),'Sofortversand');
    assert.equal((await approve.innerText()).trim(),'Jetzt veröffentlichen');
    assert.equal(await dialog.locator('time').count(),0);
    for(const id of providers){
      assert.equal(await row(id).getAttribute('data-state'),'ready');
      assert.equal(await row(id).locator('[data-target]').innerText(),id==='facebook'?'Atelier Nord':direct?'@direkt.nord':'@atelier.nord');
      assert.equal(await row(id).locator('.batch-copy').innerText(),captions[id]);
      assert.ok(await row(id).locator('input').isChecked());
    }
    const ig=row('instagram'),include=ig.locator('input');
    await include.uncheck();
    assert.ok(await warning.isHidden());
    await include.check();
    await warning.waitFor();
    assert.match(await warning.innerText(),/Instagram.*Beleg/i);
    assert.equal(await approve.getAttribute('aria-describedby'),'batch-instagram-note');
    assert.deepEqual(writes,['preview','preview']);
    assert.deepEqual(events,[]);
    assert.deepEqual(errors,[]);
    assert.ok(await dialog.evaluate(el=>[el,el.querySelector('ul'),...el.querySelectorAll('li')].every(x=>x.scrollWidth<=x.clientWidth+1)));
    async function shot(name){
      if(!screenshots||width!==390)return;
      mkdirSync(screenshots,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.mouse.move(0,0);
      await page.screenshot({path:join(screenshots,'takt-joint-now-meta-'+name+'-390.png'),animations:'disabled'});
    }
    await shot('review');

    // A scripted click cannot start either delivery.
    await approve.evaluate(el=>el.click());
    assert.ok(await approve.isEnabled());
    assert.deepEqual(writes,['preview','preview']);
    approved=true;
    if(scenario==='paired')await approve.press('Enter');
    else await approve.click();
    assert.ok(await approve.isDisabled());
    await approve.evaluate(el=>el.click());
    if(stale){
      // A second tab changes the saved variants after the visible review,
      // with the requests already in flight but not yet handled by the Worker.
      const current=await repo.load(owner);
      for(const variant of current.posts[0].variants)variant.body+=' Neue Fassung.';
      assert.equal((await repo.save(owner,current)).revision,revision+1);
    }
    release.resolve();
    await dialog.locator('#batch-finish').waitFor();
    assert.ok(await approve.isHidden());
    assert.deepEqual(writes,['preview','preview','submit','submit']);
    assert.equal(DB.sql.prepare('SELECT count(*) n FROM meta_scheduled_publications').get().n,0);
    if(stale){
      for(const id of providers){
        assert.equal(await row(id).getAttribute('data-state'),'blocked');
        assert.ok(await row(id).locator('a').isHidden());
      }
      assert.equal(DB.sql.prepare("SELECT count(*) n FROM meta_publications WHERE status!='review'").get().n,0);
      assert.deepEqual(events,[]);
    }else{
      const first=['feed','media'];
      assert.deepEqual([...events].sort(),first);
      assert.equal(await row('facebook').getAttribute('data-state'),'published');
      assert.equal(await ig.getAttribute('data-state'),'processing');
      assert.match(await dialog.locator('#batch-count').innerText(),/1 von 2 veröffentlicht.*1 in Verarbeitung/);
      const receipt=ig.locator('a');
      for(const id of providers){
        const link=new URL(await row(id).locator('a').getAttribute('href'),origin);
        assert.equal(link.origin+link.pathname,origin+'/meta.html');
        assert.equal(link.hash,'#receipt='+ids[id]);
      }
      await shot('results');
      if(direct){
        // A direct Instagram grant remains usable after a separate Facebook
        // logout. The receipt must not offer to reconnect Facebook to proceed.
        const removed=await api(env,meta+'disconnect',{connectionId:grant.id,revision:grant.revision});
        assert.equal(removed.status,204);
        assert.equal((await (await api(env,instagram+'readiness')).json()).stage,'linked');
        assert.notEqual((await (await api(env,meta+'readiness')).json()).stage,'linked');
      }
      await receipt.click();
      const advance=page.locator('#meta-advance');
      await page.locator('#meta-receipt-detail',{hasText:/Meta verarbeitet/}).waitFor();
      await page.locator('#meta-advance:enabled').waitFor();
      assert.equal(new URL(page.url()).hash,'#receipt='+ids.instagram);
      assert.deepEqual([...events].sort(),first);
      assert.deepEqual(writes,['preview','preview','submit','submit']);
      assert.deepEqual(errors,[]);
      await shot('receipt');
      advanced=true;
      await advance.click();
      await page.locator('#meta-receipt-detail',{hasText:/Veröffentlicht.*4567/}).waitFor();
      assert.ok(await advance.isHidden());
      await page.reload();
      await page.locator('#meta-receipt-detail',{hasText:/Veröffentlicht.*4567/}).waitFor();
      assert.ok(await advance.isHidden());
      await page.goto(origin+'/#queue');
      await page.locator('#queue-status').selectOption('draft');
      for(const id of providers)await page.locator('a[data-queue-delivery-channel="'+id+'"][href$="#receipt='+ids[id]+'"]').waitFor();
      assert.ok(await open.isHidden());
      assert.equal(context.pages().length,1);
      assert.deepEqual(writes,['preview','preview','submit','submit','advance']);
      assert.deepEqual(events.slice(2),['status','publish']);
      assert.equal(DB.sql.prepare("SELECT count(*) n FROM meta_publications WHERE status='published'").get().n,2);
    }
    assert.deepEqual(errors,[]);
    console.log(width,'Meta immediate',scenario,'passed without live network access');
  }catch(error){
    console.error(width,scenario,{writes,events,errors,path:new URL(page.url()).pathname});
    throw error;
  }finally{release.resolve();await context.close();DB.sql.close();}
}

const nativeFetch=globalThis.fetch;
let transport=async()=>{throw Error('offline');};
globalThis.fetch=request=>transport(request);
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  await check(browser,390,'direct');
  await check(browser,1440,'paired');
  await check(browser,320,'stale');
}finally{globalThis.fetch=nativeFetch;await browser.close();}
