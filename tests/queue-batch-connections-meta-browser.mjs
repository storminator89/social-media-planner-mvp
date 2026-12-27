// Run after npm run build. The local Worker handles planning, authorization,
// callbacks and previews. Only the external consent pages and Graph are fixtures.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {exampleEnv} from './setup/fixture.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',api='/api/providers/',timezone='Europe/Berlin';
const meta=api+'meta/oauth/',instagram=api+'instagram/oauth/',preview=api+'meta/publishing/preview';
const revisionPath='/api/planner/revision',key='takt.queue.batch-login',screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const seedId='atelier',providers=['facebook','instagram'];
const text={facebook:'Am Samstag öffnen wir unsere Druckwerkstatt. Kommt vorbei!',
  instagram:'Ein Kreis, zwei Farben und Papier. 🔵 #OffenesAtelier'};
const pageOnly={id:'1234',name:'Atelier Nord',tasks:['CREATE_CONTENT']};
const paired={...pageOnly,instagram_business_account:{id:'47890123456789012',username:'atelier.nord'}};
const other={id:'5678',name:'Galerie Süd',tasks:['CREATE_CONTENT']};
const permissions='instagram_business_basic,instagram_business_content_publish';
const userToken='fixture-user-credential',pageToken='fixture-page-credential',short='fixture-short-lived-credential';

async function seed(page,{DB,BUCKET}){
  const postId=seedId;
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
  const date=new Date(Date.now()+86400000);
  date.setUTCHours(9,30,0,0);
  const slot={scheduledAt:date.toISOString(),timezone};
  const {revision}=await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:providers.map(id=>({id,platform:id,name:id==='facebook'?'Facebook':'Instagram',postingSchedule:null})),
    posts:[{id:postId,title:'Tag der offenen Werkstatt',body:'Gemeinsamer Entwurf',stage:'planned',scheduleBinding:null,...slot,
      variants:providers.map(channelId=>({id:postId+'-'+channelId,channelId,body:text[channelId],inheritsBody:false,
        format:'post',status:'planned',...slot,mediaIds:channelId==='instagram'?['bild']:[]}))}]});
  return {repo,slot,revision};
}

async function graph(request,{direct,choose,provider,code}){
  const url=new URL(request.url),reply=body=>fixtureResponse(url.href,body);
  assert.equal(request.headers.get('oai-authenticated-user-id'),null);
  if(direct&&url.href==='https://api.instagram.com/oauth/access_token'){
    assert.equal(request.method,'POST');
    assert.equal((await request.formData()).get('code'),code);
    return reply({data:[{access_token:short,user_id:'17841405793187219',permissions}]});
  }
  assert.equal(request.method,'GET');
  assert.equal(url.origin,direct?'https://graph.instagram.com':'https://graph.facebook.com');
  const params=url.searchParams,account=provider==='instagram'?paired:pageOnly;
  switch(url.pathname){
    case '/access_token':return reply({access_token:userToken,token_type:'bearer',expires_in:5183944});
    case '/v27.0/me':return reply({user_id:'17841405793187219',username:'direkt.nord'});
    case '/v26.0/oauth/access_token':
      if(params.has('code')){
        assert.equal(params.get('code'),code);
        return reply({token_type:'bearer',access_token:short,expires_in:3600});
      }
      assert.equal(params.get('fb_exchange_token'),short);
      return reply({token_type:'bearer',access_token:userToken,expires_in:5183944});
    case '/v26.0/debug_token':{
      const data={app_id:'213456',is_valid:true};
      if(params.get('input_token')===pageToken)return reply({data:{...data,type:'PAGE',profile_id:account.id,expires_at:0}});
      assert.equal(params.get('input_token'),userToken);
      return reply({data:{...data,type:'USER',user_id:'8765',expires_at:Math.floor(Date.now()/1000)+7*86400,
        scopes:['pages_show_list','pages_read_engagement','pages_manage_posts',
          ...(account===paired?['instagram_basic','instagram_content_publish']:[])]}});
    }
    case '/v26.0/me/accounts':return reply({data:choose?[other,account]:[account]});
    case '/v26.0/'+account.id:return reply({...account,access_token:pageToken});
    case '/v26.0/me':return reply({id:account.id});
    default:assert.fail('Unexpected provider request '+url.pathname);
  }
}

async function check(browser,width,scenario){
  const editor=scenario.startsWith('editor');
  const separate=['select','retry','editor-direct','editor-partial'].includes(scenario);
  const DB=new D1TestAdapter(),env={...exampleEnv(origin),DB,BUCKET:new R2TestAdapter(),
    TAKT_META_SCHEDULING_ENABLED:'true',TAKT_INSTAGRAM_LOGIN_ENABLED:separate?'true':'false'};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:width<500?844:960},serviceWorkers:'block'});
  context.setDefaultTimeout(9500);
  const page=await context.newPage(),errors=[],actions=[],expected=[],previews=[],states=new Set();
  const captions={...text},planner='/api/planner/state';
  let attempt=null,facebookGrant=null,postId=seedId,saveGate;
  page.on('pageerror',error=>errors.push(error.message));
  try{
    let {repo,slot,revision}=await seed(page,env);
    transport=async request=>{
      try{
        assert.ok(attempt&&!attempt.deny,'Graph called without an approved login');
        return await graph(request,attempt);
      }catch(error){errors.push(error.message);throw error;}
    };
    // Supply the real runner heartbeat while the database has no approved jobs.
    await worker.scheduled({scheduledTime:Date.now()},env);
    await page.addInitScript(({origin,key})=>{
      if(location.origin===origin&&['/','/meta.html'].includes(location.pathname)){
        window.arrival={hash:location.hash,ref:JSON.parse(sessionStorage.getItem(key))};
      }
    },{origin,key});
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      if(attempt&&url.origin+path===attempt.login&&method==='GET'){
        const params=url.searchParams,state=params.get('state');
        assert.equal(params.get('redirect_uri'),origin+attempt.oauth+'callback');
        assert.equal(params.get(attempt.direct?'scope':'config_id'),attempt.direct?permissions:'765432');
        assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
        assert.ok(!states.has(state),'Each click requires a new state');
        states.add(state);
        actions.push('consent');
        const callback=origin+attempt.oauth+'callback?'+new URLSearchParams({state,
          ...(attempt.deny?{error:'access_denied'}:{code:attempt.code})});
        return route.fulfill({contentType:'text/html',body:'<a id="respond" href="'+callback+'">'+
          (attempt.deny?'Abbrechen':'Zulassen')+'</a>'});
      }
      if(url.origin!==origin){errors.push(url.origin);return route.abort();}
      const saving=editor&&method==='PUT'&&path===planner;
      if(saving){
        if(!saveGate){errors.push('Unexpected planner save');return route.abort();}
        await saveGate.promise;
      }else if(method!=='GET'&&!(editor&&(path.startsWith('/api/planner/workspaces/')||
        (method==='POST'&&path==='/api/planner/resolve-time')))){
        if(method!=='POST'||![meta+'start',instagram+'start',meta+'targets',preview].includes(path)){
          errors.push(method+' '+path);return route.abort();
        }
        if(path===preview)previews.push(request.postDataJSON());
        else actions.push([path,request.postDataJSON()]);
      }
      const response=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(response.status===303){
        assert.equal(path,attempt.oauth+'callback');
        const location=response.headers.get('Location');
        assert.equal(location,origin+'/meta.html?'+(attempt.direct?'instagram=':'meta=')+
          (attempt.deny?'cancelled':attempt.choose?'choose':'linked'),errors.join('\n')||'Wrong OAuth result');
        actions.push('callback');
        // Keep the 303 and the Page picker cookie inside our isolated context.
        return route.fulfill({contentType:'text/html',headers:{'set-cookie':response.headers.getSetCookie().join('\n')},
          body:'<script>location.replace("'+location+(attempt.direct?'#_':'#_=_')+'")</script>'});
      }
      const body=Buffer.from(await response.arrayBuffer());
      if(saving)actions.push('save');
      if(path===revisionPath)actions.push(JSON.parse(body).revision);
      if(path===meta+'readiness'&&response.ok)facebookGrant=JSON.parse(body).connection;
      if(path===preview)assert.equal(response.status,200,body.toString());
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    const connections=page.locator('#batch-connections[open]'),review=page.locator('#batch-schedule[open]');
    const open=page.locator('.batch-shortcut[data-queue-accounts="'+postId+'"][data-revision="'+revision+'"]');
    const account=id=>connections.locator('[data-batch-account="'+id+'"]');
    const connect=id=>account(id).locator('[data-batch-connect="'+id+'"]');
    async function verifyAccounts(connected=[]){
      await connections.waitFor();
      assert.equal(await connections.locator('#batch-connections-count').innerText(),connected.length+' von 2 verbunden');
      assert.equal(await connections.locator('time').getAttribute('datetime'),slot.scheduledAt);
      assert.equal(await connections.locator('time').getAttribute('title'),timezone);
      assert.equal(await connections.locator('[data-batch-account]').count(),2);
      for(const id of providers){
        if(connected.includes(id)){
          assert.match(await account(id).innerText(),/Verbunden/);
          assert.ok(await connect(id).isHidden());
        }else await connect(id).waitFor();
      }
      assert.ok(await connections.evaluate(dialog=>[document.documentElement,dialog,...dialog.querySelectorAll('button,[data-batch-account]')]
        .every(el=>el.scrollWidth<=el.clientWidth+1)),'Account picker overflow');
      assert.ok(await review.isHidden());
      assert.deepEqual(previews,[]);
      assert.deepEqual(errors,[]);
    }
    async function authorize(provider,{choose=false,deny=false,upgrade=false}={}){
      const direct=provider==='instagram'&&separate,oauth=direct?instagram:meta;
      const login=direct?'https://www.instagram.com/oauth/authorize':'https://www.facebook.com/v26.0/dialog/oauth';
      const body=upgrade?{target:'instagram',connectionId:facebookGrant.id,revision:facebookGrant.revision}:
        provider==='instagram'&&!direct?{target:'instagram'}:{};
      attempt={provider,choose,deny,direct,oauth,login,code:'fixture-authorisation-code-'+states.size};
      assert.deepEqual(actions,expected);
      await connect(provider).click();
      await page.locator('#respond').waitFor();
      expected.push(revision,[oauth+'start',body],revision,'consent');
      assert.deepEqual(actions,expected);
      assert.deepEqual(previews,[]);
      assert.equal(context.pages().length,1);
      if(scenario==='changed'){
        const current=await repo.load(owner);
        current.posts[0].variants[0].body='Der Termin wurde verschoben.';
        await repo.save(owner,current);
      }
      await page.locator('#respond').click();
      expected.push('callback');
      let pickerExpiry;
      if(choose){
        const pages=page.locator('#meta-target-list');
        await pages.getByRole('button',{name:/Atelier Nord/}).waitFor();
        assert.equal(await pages.locator('button').count(),2);
        assert.deepEqual(actions,expected);
        assert.deepEqual(previews,[]);
        const {expiresAtMs,...incoming}=await page.evaluate(()=>window.arrival.ref);
        assert.deepEqual(incoming,{postId,channelId:provider,provider,revision,route:'start'});
        pickerExpiry=expiresAtMs;
        assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),key),null);
        await pages.getByRole('button',{name:/Atelier Nord/}).click();
        expected.push([meta+'targets',{pageId:pageOnly.id}]);
      }
      await page.waitForURL(origin+'/#queue');
      assert.equal(context.pages().length,1);
      const arrival=await page.evaluate(()=>window.arrival);
      assert.equal(arrival.hash,'#queue?post='+postId);
      const {expiresAtMs,...ref}=arrival.ref;
      assert.deepEqual(ref,{postId,channelId:provider,provider,revision,outcome:deny?'cancelled':'linked'});
      assert.ok(expiresAtMs>Date.now()&&expiresAtMs<=Date.now()+300000);
      if(choose)assert.equal(expiresAtMs,pickerExpiry,'Page selection must not extend the transfer deadline');
      assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),key),null);
      if(scenario!=='changed')expected.push(revision);
    }

    async function planFromComposer(edit=false){
      if(edit){
        await connections.locator('#batch-connections-close').click();
        await page.locator('.agenda-post[data-post-id="'+postId+'"]').click();
      }else{
        await page.goto(origin+'/#drafts');
        await page.locator('body[data-planner-view=drafts] .create-post[data-action=new-draft]').click();
      }
      const composer=page.locator('#composer[open]'),submit=composer.locator('#review-delivery');
      const selectText=async target=>{
        const tab=composer.locator('#text-tab-'+target);
        await tab.click();
        await composer.locator('#text-tab-'+target+'[aria-selected="true"]').waitFor();
        assert.equal(await composer.locator('#variant-panel').getAttribute('aria-labelledby'),'text-tab-'+target);
      };
      for(const id of providers){
        const state=edit&&id==='instagram'?'ready':'login';
        await composer.locator('[data-composer-account='+id+'][data-account-state='+state+']').waitFor({state:'attached'});
        const input=composer.locator('#composer-channels input[value='+id+']');
        if(edit)assert.ok(await input.isChecked());
        else await input.check();
      }
      if(!edit){
        await composer.locator('#choose-saved-image').click();
        const picker=page.locator('#saved-image-picker[open]');
        await picker.locator('[data-saved-image-id=bild]').click();
        await picker.locator('[data-saved-image-action=apply]').click();
        await picker.waitFor({state:'hidden'});
        await composer.locator('#text-tab-base[aria-selected="true"]').waitFor();
        await composer.locator('#post-text').fill(captions.facebook);
        await selectText('instagram');
        assert.equal(await composer.locator('#post-text').inputValue(),captions.facebook);
        await composer.locator('#post-text').fill(captions.instagram);
      }else{
        await selectText('facebook');
        captions.facebook='Neuer Termin für die offene Druckwerkstatt.';
        await composer.locator('#post-text').fill(captions.facebook);
      }
      const day=new Date(Date.now()+(edit?3:2)*86400000).toISOString().slice(0,10);
      slot={scheduledAt:await page.evaluate(day=>new Date(day+'T11:30').toISOString(),day),timezone};
      await composer.locator('#post-date').fill(day);
      await composer.locator('#post-time').fill('11:30');
      assert.equal(await composer.locator('#review-delivery-label').textContent(),'Planen & prüfen');
      // The separate, explicit tab login must not be used by the review action.
      if(width===390)await composer.locator('#composer-login').waitFor();
      else await selectText('base');
      saveGate=Promise.withResolvers();
      const [save]=await Promise.all([page.waitForRequest(req=>req.url()===origin+planner&&req.method()==='PUT'),submit.click()]);
      assert.ok(await submit.isDisabled());
      assert.ok(await connections.isHidden());
      assert.ok(await review.isHidden());
      assert.deepEqual(actions,expected);
      assert.deepEqual(previews,[]);
      assert.equal((await repo.load(owner)).revision,revision);
      saveGate.resolve();
      assert.equal((await save.response()).status(),200);
      saveGate=null;
      const current=await repo.load(owner);
      assert.equal(current.revision,revision+1);
      revision=current.revision;
      expected.push('save',revision);
      assert.equal(current.posts.length,2);
      const post=current.posts.find(item=>item.id!==seedId);
      if(edit)assert.equal(post.id,postId);
      postId=post.id;
      assert.equal(post.stage,'planned');
      assert.deepEqual(post.variants.map(item=>item.channelId).sort(),providers);
      for(const variant of post.variants){
        assert.deepEqual([variant.status,variant.scheduledAt,variant.timezone,variant.body,variant.mediaIds],
          ['planned',slot.scheduledAt,timezone,captions[variant.channelId],['bild']]);
      }
      // No Queue click: the verified save must open the account dialog by itself.
      await verifyAccounts(edit?['instagram']:[]);
      assert.equal(page.url(),origin+'/#queue');
      assert.ok(await composer.isHidden());
      assert.deepEqual(actions,expected);
      assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),key),null);
      assert.equal(context.pages().length,1);
    }

    if(editor)await planFromComposer();
    else{
      await page.goto(origin+'/#queue');
      await open.click();
      await verifyAccounts();
      assert.deepEqual(actions,[]);
      await connections.locator('#batch-connections-close').click();
      await connections.waitFor({state:'hidden'});
      await open.click();
      await verifyAccounts();
    }
    if(editor&&separate){
      await authorize('instagram');
      await verifyAccounts(['instagram']);
      if(scenario==='editor-partial')await planFromComposer(true);
      await authorize('facebook');
    }else if(scenario==='select'){
      await authorize('instagram');
      await verifyAccounts(['instagram']);
      if(screenshots&&width===390){
        mkdirSync(screenshots,{recursive:true});
        await page.evaluate(()=>document.fonts.ready);
        await page.mouse.move(0,0);
        await page.screenshot({path:join(screenshots,'takt-joint-meta-390.png'),animations:'disabled'});
      }
      await authorize('facebook',{choose:true});
    }else if(scenario==='retry'||scenario==='upgrade'){
      await authorize('facebook');
      await verifyAccounts(['facebook']);
      if(scenario==='retry'){
        await authorize('instagram',{deny:true});
        await verifyAccounts(['facebook']);
        assert.match(await connections.locator('#batch-connections-status').innerText(),/Instagram .*abgebrochen/);
      }
      await authorize('instagram',{upgrade:scenario==='upgrade'});
    }else await authorize('instagram');

    if(scenario==='changed'){
      await page.locator('[data-queue-batch="'+postId+'"][data-revision="2"]').waitFor();
      await page.locator('#toast-text',{hasText:/Plan .*geändert/}).waitFor();
      assert.equal(await page.locator('dialog[open]').count(),0);
      assert.deepEqual(previews,[]);
    }else{
      await review.locator('#batch-approve:enabled').waitFor();
      assert.ok(await connections.isHidden());
      assert.equal(await review.locator('#batch-count').innerText(),'2 von 2 ausgewählt');
      assert.equal(await review.locator('time').getAttribute('datetime'),slot.scheduledAt);
      assert.equal(await review.locator('time').getAttribute('title'),timezone);
      assert.equal(previews.length,2);
      for(const id of providers){
        const row=review.locator('[data-batch-row="'+id+'"][data-state=ready]');
        assert.equal(await row.locator('[data-target]').innerText(),id==='facebook'?pageOnly.name:separate?'@direkt.nord':'@atelier.nord');
        assert.equal(await row.locator('.batch-copy').innerText(),captions[id]);
        assert.deepEqual(previews.find(item=>item.provider===id),{provider:id,text:captions[id],mediaId:editor||id==='instagram'?'bild':null,
          source:{postId,channelId:id,revision}});
      }
    }
    assert.deepEqual(actions,expected);
    assert.equal(DB.sql.prepare('SELECT count(*) n FROM meta_scheduled_publications').get().n,0);
    assert.equal(DB.sql.prepare("SELECT count(*) n FROM meta_publications WHERE status!='review'").get().n,0);
    assert.deepEqual(errors,[]);
    console.log(width,'Meta batch connections',scenario,'passed without approval or sending');
  }catch(error){
    console.error(width,scenario,{actions,expected,previews,errors,path:new URL(page.url()).pathname});
    throw error;
  }finally{saveGate?.resolve();await context.close();DB.sql.close();}
}

const nativeFetch=globalThis.fetch;
let transport=async()=>{throw Error('offline');};
globalThis.fetch=request=>transport(request);
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  await check(browser,390,'editor-partial');
  await check(browser,1440,'editor-direct');
  await check(browser,320,'editor-paired');
  await check(browser,390,'select');
  await check(browser,1440,'retry');
  await check(browser,320,'paired');
  await check(browser,390,'changed');
  await check(browser,1440,'upgrade');
}finally{globalThis.fetch=nativeFetch;await browser.close();}
