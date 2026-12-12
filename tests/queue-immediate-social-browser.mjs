// Run after npm run build. The local Worker and isolated D1/R2 handle login, review,
// publication and history. Only the provider transports are simulated. No live network.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {createProviderFixture,fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from './worker/oauth-landing-support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',siteId='fixture-site',timezone='Europe/Berlin';
const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
const planner='/api/planner/state',api='/api/providers/',history=api+'social/publishing/history';
const account='17841405793187219',title='Tag des offenen Ateliers',alt='Blüte am Fenster';
const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const boards=[{id:'1234567890123456789',name:'Skizzenbuch'},{id:'2234567890123456789',name:'Druckwerkstatt'}]
  .map(board=>({...board,privacy:'PUBLIC',owner:{username:'atelier_nord'}}));
const text={linkedin:'Ein Blick hinter die Kulissen unserer Druckwerkstatt.',threads:'Welche Farbe sollen wir zuerst drucken?',
  pinterest:'Linolschnitt mit zwei Farben auf Naturpapier.'};
const labels={linkedin:'Nora Winter',threads:'@studio.nord',pinterest:'@atelier_nord'};
const receipt=(provider,id)=>(provider==='pinterest'?'/pinterest-publish.html':'/social-publish.html?provider='+provider)+'#receipt='+id;

function providerTransport(linkedin,submissions,uncertain){
  const submitted=(provider,body)=>submissions.push({provider,body});
  return async request=>{
    const url=new URL(request.url);
    assert.equal(request.headers.get('oai-authenticated-user-id'),null);
    const reply=(payload,options)=>fixtureResponse(request.url,payload,options);
    switch(request.method+' '+url.hostname+url.pathname){
      case 'POST graph.threads.com/oauth/access_token':return reply({access_token:'fixture-short',token_type:'bearer',user_id:account});
      case 'GET graph.threads.com/access_token':return reply({access_token:'fixture-long',token_type:'bearer',expires_in:86400});
      case 'GET graph.threads.com/v1.0/me':return reply({id:account,username:'studio.nord'});
      case 'GET graph.threads.com/v1.0/debug_token':return reply({data:{type:'USER',is_valid:true,user_id:account,
        scopes:['threads_basic','threads_content_publish'],expires_at:Math.floor(Date.now()/1000)+86400}});
      case 'POST graph.threads.com/v1.0/'+account+'/threads':{
        assert.equal(request.headers.get('Authorization'),'Bearer fixture-long');
        const form=await request.formData();
        assert.equal(form.get('auto_publish_text'),'true');
        submitted('threads',form.get('text'));
        if(uncertain) throw Error('Simulated provider timeout after receiving the post');
        return reply({id:'17999999999999999'});
      }
      case 'POST api.linkedin.com/v2/ugcPosts':{
        const body=await request.json();
        assert.equal(body.author,'urn:li:person:'+linkedin.subject);
        assert.equal(body.visibility['com.linkedin.ugc.MemberNetworkVisibility'],'PUBLIC');
        submitted('linkedin',body.specificContent['com.linkedin.ugc.ShareContent'].shareCommentary.text);
        return reply({},{status:201,headers:{'X-RestLi-Id':'urn:li:share:7456123901234567890'}});
      }
      case 'POST api.pinterest.com/v5/oauth/token':
        return reply({access_token:'fixture-pin-access',refresh_token:'fixture-pin-refresh',token_type:'bearer',
          expires_in:2592000,refresh_token_expires_in:5184000,scope:'user_accounts:read,boards:read,boards:write,pins:read,pins:write'});
      case 'GET api.pinterest.com/v5/user_account':return reply({id:'123456789',username:'atelier_nord'});
      case 'GET api.pinterest.com/v5/boards':return reply({items:boards,bookmark:null});
      case 'GET api.pinterest.com/v5/boards/'+boards[0].id:return reply(boards[0]);
      case 'GET api.pinterest.com/v5/boards/'+boards[1].id:return reply(boards[1]);
      case 'POST api.pinterest.com/v5/pins':{
        const pin=await request.json();
        submitted('pinterest',pin);
        return reply({id:'9876543210987654321',board_id:pin.board_id},{status:201});
      }
      default:
        if(['www.linkedin.com','api.linkedin.com'].includes(url.hostname)) return linkedin.transport(request);
        throw Error('Unexpected provider request');
    }
  };
}

async function setup(DB,providers,editor,submissions,errors,uncertain,pending=null){
  for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const linkedin=await createProviderFixture();
  linkedin.options.userinfo.name=labels.linkedin;
  // Deliberately omit the scheduler flag and heartbeat. Draft publishing is independent.
  const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:origin,
    TAKT_SOCIAL_KEYRING_JSON:keyring,TAKT_TOKEN_KEYRING_JSON:keyring,
    TAKT_THREADS_CLIENT_ID:'91827364',TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',TAKT_THREADS_PUBLISHING_ENABLED:'true',
    TAKT_PINTEREST_CLIENT_ID:'91827365',TAKT_PINTEREST_CLIENT_SECRET:'fixture-pin-secret',TAKT_PINTEREST_PUBLISHING_ENABLED:'true',
    TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_LINKEDIN_CLIENT_SECRET:linkedin.clientSecret,
    TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,clientId:linkedin.clientId,
      redirectUri:origin+api+'linkedin/oauth/callback',accountType:'personal',appConfigVersion:'v1',
      expectedIssuer:linkedin.issuer,reviewedSiteIdentity:true,reviewedNonceContract:true,approvedPersonalAccount:true})};
  const simulated=providerTransport(linkedin,submissions,uncertain);
  transport=async request=>{
    try{return await simulated(request);}
    catch(error){
      if(!uncertain||!error.message.startsWith('Simulated provider timeout')) errors.push(error.message);
      throw error;
    }
  };
  const send=(path,body,headers={})=>worker.fetch(new Request(origin+path,{method:body?'POST':'GET',body,
    headers:{'oai-authenticated-user-id':owner,...(body?{Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'}:{}),...headers}}),env);
  for(const id of providers){
    if(id===pending) continue;
    const oauth=api+id+'/oauth/';
    const start=await send(oauth+'start',JSON.stringify(id==='linkedin'?{accountType:'personal'}:{}));
    assert.equal(start.status,200);
    const params=new URL((await start.json()).authorizationUrl).searchParams;
    if(id==='linkedin') linkedin.setNonce(params.get('nonce'));
    const Cookie=start.headers.get('Set-Cookie').split(';')[0];
    const callback=await send(oauth+'callback?state='+params.get('state')+'&code=fixture-code',null,{...landingHeaders,Cookie});
    if(id==='pinterest') assert.match(await callback.text(),/pinterest-return\.js" data-outcome="linked"/);
    else assert.equal(callback.headers.get('Location'),origin+'/?'+id+'=linked#connections');
  }
  let media;
  if(providers.includes('pinterest')){
    const response=await send('/api/planner/media',Buffer.from(image,'base64'),{'Content-Type':'image/png',
      'X-Planner-File-Name':'blume.png','X-Planner-Alt-Text':encodeURIComponent(alt)});
    assert.ok(response.ok);
    media=await response.json();
  }
  const repo=new PlannerRepository(DB,{hasBucket:true});
  const draft={stage:'draft',scheduledAt:null,timezone,scheduleBinding:null};
  const {revision}=await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:providers.map(id=>({id,platform:id,name:id,postingSchedule:null})),
    posts:editor?[]:[{...draft,id:'atelier',title,body:'Gemeinsamer Entwurf',
      variants:providers.map(channelId=>({id:'atelier-'+channelId,channelId,body:text[channelId],
        inheritsBody:false,format:'post',status:'draft',scheduledAt:null,timezone,
        mediaIds:channelId==='pinterest'?[media.id]:[]}))}]});
  return {env,repo,revision,media};
}

async function check(browser,width,scenario){
  const editor=scenario==='editor',pin=scenario==='pin',stale=scenario==='stale',partial=scenario==='selection';
  const uncertain=scenario==='uncertain',lost=scenario==='lost';
  const providers=pin?['linkedin','pinterest','threads']:['linkedin','threads'];
  const selected=partial?['threads']:providers;
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:width===1440?980:860},serviceWorkers:'block'});
  const DB=new D1TestAdapter(),page=await context.newPage(),release=Promise.withResolvers();
  const errors=[],submissions=[],approvals=[],checkedBoards=[],reviews=new Map(),results=new Map();
  let confirmed=false,postId='atelier',saves=0;
  page.setDefaultTimeout(9500);
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const {env,repo,revision}=await setup(DB,providers,editor,submissions,errors,uncertain);
    const version=revision+Number(editor);
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      if(url.origin!==origin){errors.push(url.origin);return route.abort();}
      const [,id,action]=/^\/api\/providers\/(linkedin|threads|pinterest)\/publishing\/(source|preview|publish)$/.exec(path)??[];
      if(method!=='GET'&&path.startsWith(api)){
        if(method!=='POST'||!providers.includes(id)){errors.push(method+' '+path);return route.abort();}
        const body=request.postDataJSON();
        if(action==='publish'){
          assert.ok(confirmed&&selected.includes(id),'Unexpected publication '+id);
          assert.deepEqual(body,{id:reviews.get(id),confirm:true});
          approvals.push(id);
          await release.promise;
        }else{
          assert.deepEqual(body.source,{postId,channelId:id,revision:version});
          if(action==='source') assert.equal(id,'pinterest');
          if(action==='preview'&&id==='pinterest') checkedBoards.push(body.boardId);
        }
      }
      const result=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      const body=Buffer.from(await result.arrayBuffer());
      if(method==='PUT'&&path===planner){
        assert.ok(editor);
        saves++;
        postId=(await repo.load(owner)).posts[0].id;
      }
      if(action==='preview'){
        assert.equal(result.status,200,body.toString());
        const review=JSON.parse(body);
        assert.equal(review.scheduledAt,null);
        assert.equal(review.timezone,null);
        reviews.set(id,review.id);
      }
      if(action==='publish'){
        results.set(id,{status:result.status,data:JSON.parse(body)});
        if(lost&&id==='threads') return route.abort('connectionreset');
      }
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body});
    });

    const dialog=page.locator('dialog#batch-schedule[open]');
    const row=(id,state)=>dialog.locator('[data-batch-row="'+id+'"][data-state="'+state+'"]');
    const box=id=>dialog.locator('input[data-batch-choice="'+id+'"]');
    const approve=dialog.locator('#batch-approve');
    const ready=async()=>{
      await dialog.locator('#batch-approve:enabled').waitFor();
      assert.equal(await dialog.locator('#batch-title').innerText(),'Sofortversand');
      assert.equal(await approve.innerText(),'Jetzt veröffentlichen');
      assert.equal(await dialog.locator('time').count(),0);
      assert.equal(await dialog.locator('[data-batch-row]').count(),providers.length);
      assert.deepEqual([approvals,submissions],[[],[]]);
    };
    const capture=async step=>{
      const dir=process.env.SOCIAL_QA_SCREENSHOTS;
      if(!dir||!(editor||pin)) return;
      mkdirSync(dir,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.evaluate(()=>window.getSelection()?.removeAllRanges());
      await page.mouse.move(0,0);
      await page.screenshot({path:join(dir,'takt-joint-now-social-'+step+'-'+width+'.png'),animations:'disabled'});
    };
    if(editor){
      await page.goto(origin+'/#drafts');
      await page.locator('.create-post[data-action=new-draft]').click();
      const composer=page.locator('#composer[open]');
      for(const id of providers){
        await composer.locator('[data-composer-account='+id+'][data-account-state=ready]').waitFor();
        await composer.locator('#composer-channels input[value='+id+']').check();
      }
      await composer.locator('#post-text').fill('Gemeinsamer Entwurf');
      for(const id of providers){
        await composer.locator('#text-tab-'+id).click();
        await composer.locator('#post-text').fill(text[id]);
      }
      assert.equal(await composer.locator('#review-delivery-label').textContent(),'Zum Versand');
      await composer.locator('#review-delivery').click();
    }else{
      await page.goto(origin+'/#queue');
      await page.locator('#queue-status').selectOption('draft');
      const shortcut=page.locator('[data-queue-now="'+postId+'"][data-revision="'+version+'"]');
      await shortcut.waitFor();
      assert.equal(await page.locator('[data-queue-batch]').count(),0);
      assert.equal(reviews.size,0);
      assert.ok(await shortcut.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await shortcut.click();
      if(partial){
        await ready();
        await dialog.locator('#batch-close').click();
        await dialog.waitFor({state:'hidden'});
        assert.deepEqual([approvals,submissions],[[],[]]);
        await shortcut.click();
      }
    }
    await ready();
    assert.equal(page.url(),origin+'/#queue');
    assert.equal(saves,Number(editor));
    if(pin){
      const select=dialog.locator('#batch-pin-board');
      await row('pinterest','choose').waitFor();
      assert.equal(await select.inputValue(),'');
      assert.ok(!await box('pinterest').isChecked());
      for(const board of boards){
        await select.selectOption(board.id);
        await row('pinterest','ready').waitFor();
        assert.equal(await select.inputValue(),board.id);
        assert.ok(await box('pinterest').isChecked());
      }
      assert.deepEqual(checkedBoards,boards.map(board=>board.id));
      assert.equal(await row('pinterest','ready').locator('.batch-pin-title').innerText(),title);
    }
    for(const id of providers){
      const review=row(id,'ready');
      assert.equal(await review.locator('[data-target]').innerText(),labels[id]);
      assert.equal(await review.locator('.batch-copy').innerText(),text[id]);
      assert.ok(await box(id).isChecked());
    }
    if(partial){
      for(const id of providers) await box(id).uncheck();
      assert.ok(await approve.isDisabled());
      await box('threads').check();
      assert.ok(!await box('linkedin').isChecked());
    }
    assert.ok(await dialog.evaluate(el=>[document.documentElement,el,el.querySelector('ul')].every(node=>node.scrollWidth<=node.clientWidth+1)));
    assert.deepEqual([approvals,submissions],[[],[]]);
    await capture('preview');
    if(stale){
      const newer=await repo.load(owner);
      for(const variant of newer.posts[0].variants) variant.body='Geänderte Fassung für '+variant.channelId;
      await repo.save(owner,newer);
    }
    confirmed=true;
    try{
      await Promise.all([page.waitForRequest(request=>request.url().endsWith('/publishing/publish')),approve.dblclick()]);
      assert.ok(await approve.isDisabled());
      assert.ok(await dialog.locator('#batch-close').isDisabled());
      await page.keyboard.press('Escape');
      assert.ok(await dialog.isVisible());
    }finally{release.resolve();}
    await dialog.locator('#batch-finish').waitFor();
    assert.deepEqual([...approvals].sort(),selected);
    assert.deepEqual(submissions.map(item=>item.provider).sort(),stale?[]:selected);
    for(const {provider,body} of submissions){
      if(provider==='pinterest') assert.deepEqual(body,{board_id:boards[1].id,title,description:text.pinterest,alt_text:alt,
        media_source:{source_type:'image_base64',content_type:'image/png',data:image}});
      else assert.equal(body,text[provider]);
    }
    const href=id=>receipt(id,reviews.get(id));
    const ambiguous=uncertain||lost;
    for(const id of providers){
      if(!selected.includes(id)){await row(id,'skipped').waitFor();continue;}
      const {status,data}=results.get(id);
      if(stale){
        assert.equal(status,409);
        assert.deepEqual(data,{error:{code:'SOCIAL_SOURCE_CHANGED'}});
        await row(id,'blocked').waitFor();
        continue;
      }
      assert.equal(status,200);
      assert.equal(data.state,id==='threads'&&uncertain?'unconfirmed':'published');
      const result=row(id,id==='threads'&&ambiguous?'unconfirmed':'published');
      await result.locator('a[href="'+href(id)+'"]').waitFor();
      if(id==='pinterest') assert.equal(await result.locator('[data-board-name]').innerText(),boards[1].name);
    }
    const summary=stale?'0 von 2 veröffentlicht · 2 blockiert':ambiguous?'1 von 2 veröffentlicht · 1 offen':
      selected.length+' von '+selected.length+' veröffentlicht';
    assert.equal(await dialog.locator('#batch-count').innerText(),summary);
    await capture('result');
    const [journal]=await Promise.all([page.waitForResponse(origin+history),dialog.locator('#batch-finish').click()]);
    await dialog.waitFor({state:'hidden'});
    const {receipts}=await journal.json();
    assert.equal(receipts.length,stale?0:selected.length);
    for(const item of receipts){
      assert.ok(selected.includes(item.provider));
      assert.equal(item.state,item.provider==='threads'&&uncertain?'unconfirmed':'published');
      assert.equal(item.id,reviews.get(item.provider));
      assert.equal(item.postId,postId);
      assert.equal(item.channelId,item.provider);
      assert.equal(item.sourceMatches,true);
      assert.equal(item.scheduledAt,null);
      assert.equal(item.timezone,null);
      if(item.provider==='pinterest') assert.equal(item.boardName,boards[1].name);
    }
    if(!stale){
      const delivery=page.locator('[data-queue-delivery-post="'+postId+'"]');
      for(const id of selected) await delivery.locator('a[href="'+href(id)+'"]').waitFor();
      assert.equal(await page.locator('[data-queue-now]').count(),0);
      await page.locator('[data-queue-mode=journal]').click();
      await page.locator('.publication-journal[aria-busy=false]').waitFor();
      for(const id of selected){
        const entry=page.locator('.journal-row:has(a[href="'+href(id)+'"])');
        assert.ok((await entry.innerText()).includes(labels[id]));
      }
    }
    assert.deepEqual([...approvals].sort(),selected);
    assert.deepEqual(submissions.map(item=>item.provider).sort(),stale?[]:selected);
    assert.deepEqual(errors,[]);
    console.log(width,'px immediate social',scenario,'passed,',submissions.length,'simulated submissions');
  }catch(error){
    console.error(width,scenario,new URL(page.url()).pathname,{approvals,errors,providers:[...reviews.keys()],
      results:[...results].map(([id,result])=>[id,result.status,result.data.state??result.data.error?.code])});
    throw error;
  }finally{
    release.resolve();
    await context.close();
    DB.sql.close();
  }
}

// Existing per-channel media locks channel membership. It must not lock
// review, account setup, or the explicit login for a text-only variant.
async function checkLocked(browser,width,scenario){
  const pending=scenario!=='immediate',planned=scenario==='planned';
  const providers=['pinterest','linkedin','threads'];
  const start=api+'threads/oauth/start',callback=api+'threads/oauth/callback';
  const DB=new D1TestAdapter(),errors=[],submissions=[],writes=[];
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:900},serviceWorkers:'block'});
  const page=await context.newPage();
  page.setDefaultTimeout(9500);
  page.on('pageerror',error=>errors.push(error.message));
  let saves=0;
  try{
    const {env,repo,revision,media}=await setup(DB,providers,false,submissions,errors,false,pending?'threads':null);
    if(planned){
      env.TAKT_SOCIAL_SCHEDULING_ENABLED='true';
      await worker.scheduled({scheduledTime:Date.now()},env);
    }
    const version=revision+1,source=channelId=>({postId:'atelier',channelId,revision:version});
    const preview=id=>api+id+'/publishing/preview';
    const allowed=planned?[]:pending?[start,preview('threads')]:[preview('linkedin'),preview('threads'),
      api+'pinterest/publishing/source',preview('pinterest')];
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      if(scenario==='login'&&url.origin+path==='https://threads.com/oauth/authorize'){
        const state=url.searchParams.get('state');
        assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
        assert.equal(url.searchParams.get('redirect_uri'),origin+callback);
        assert.equal(url.searchParams.get('scope'),'threads_basic,threads_content_publish');
        return route.fulfill({contentType:'text/html',body:'<a id="allow" href="'+origin+callback+'?state='+state+'&code=fixture-code">Allow</a>'});
      }
      if(url.origin!==origin){errors.push(url.origin);return route.abort();}
      if(method!=='GET'&&path.startsWith(api)){
        if(method!=='POST'||!allowed.includes(path)||saves!==1){errors.push(method+' '+path);return route.abort();}
        writes.push(path);
        const payload=request.postDataJSON();
        if(path===start) assert.deepEqual(payload,{});
        else assert.deepEqual(payload.source,source(path.split('/')[3]));
      }
      const result=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(method==='PUT'&&path===planner){
        assert.equal(result.status,200);
        saves++;
      }
      if(result.status===303){
        assert.equal(path,callback);
        const location=result.headers.get('Location');
        assert.equal(location,origin+'/?threads=linked#connections');
        return route.fulfill({contentType:'text/html',headers:{'Set-Cookie':result.headers.get('Set-Cookie')},
          body:'<script>location.replace("'+location+'")</script>'});
      }
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
    });

    await page.goto(origin+'/#drafts');
    await page.locator('[data-post-id=atelier]:visible').first().click();
    const editor=page.locator('#composer[open]'),login=editor.locator('#composer-login');
    const review=editor.locator('#review-delivery');
    for(const id of providers){
      const status=pending&&id==='threads'?'login':'ready';
      await editor.locator('[data-composer-account='+id+'][data-account-state='+status+']').waitFor({state:'attached'});
    }
    assert.equal(await editor.locator('#composer-channels input:checked:disabled').count(),providers.length);
    assert.equal(await editor.locator('#composer-channels input:enabled').count(),0);
    assert.ok(await login.isHidden());
    await editor.locator('#text-tab-pinterest').click();
    assert.equal(await editor.locator('#preview-cover img').getAttribute('alt'),alt);
    assert.ok(await login.isHidden());
    await editor.locator('#text-tab-threads').click();
    assert.equal(await editor.locator('#preview-cover img').count(),0);
    const copy={...text,threads:text.threads+' Blau oder Rot?'};
    await editor.locator('#post-text').fill(copy.threads);
    let instant=null;
    if(planned){
      const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
      await editor.locator('#post-date').fill(date);
      await editor.locator('#post-time').fill('10:30');
      instant=await page.evaluate(day=>new Date(day+'T10:30').toISOString(),date);
    }
    if(pending){
      await login.waitFor();
      assert.equal(await editor.locator('#composer-login-label').innerText(),(planned?'Planen':'Speichern')+' & mit Threads verbinden');
    }else assert.ok(await login.isHidden());
    assert.deepEqual([saves,writes,submissions],[0,[],[]]);
    if(scenario==='login'){
      await login.click();
      await page.locator('#allow').waitFor();
      assert.deepEqual(writes,[start]);
      await page.locator('#allow').click();
      await page.locator('#review').waitFor();
      assert.equal(page.url(),origin+'/social-publish.html?provider=threads#planner=atelier&channel=threads&revision='+version);
      assert.equal(await page.locator('#body').textContent(),copy.threads);
      assert.equal(await page.locator('#target').textContent(),labels.threads);
    }else{
      assert.equal(await editor.locator('#review-delivery-label').innerText(),planned?'Planen & prüfen':'Zum Versand');
      await review.click();
      await page.waitForURL(origin+'/#queue');
      if(planned){
        const dialog=page.locator('#batch-connections[open]');
        await dialog.waitFor();
        assert.equal(await dialog.locator('#batch-connections-count').innerText(),'2 von 3 verbunden');
        assert.equal(await dialog.locator('time').getAttribute('datetime'),instant);
        assert.equal(await dialog.locator('[data-batch-connect]').count(),1);
        assert.ok(await dialog.locator('[data-batch-connect=threads]').isEnabled());
      }else{
        const dialog=page.locator('#batch-schedule[open]');
        await dialog.waitFor();
        assert.equal(await dialog.locator('#batch-title').innerText(),'Sofortversand');
        await dialog.locator('#batch-pin-board').selectOption(boards[1].id);
        for(const id of providers){
          const row=dialog.locator('[data-batch-row='+id+'][data-state=ready]');
          assert.equal(await row.locator('.batch-copy').innerText(),copy[id]);
          assert.equal(await row.locator('[data-target]').innerText(),labels[id]);
        }
        assert.ok(await dialog.locator('#batch-approve').isEnabled());
        await dialog.locator('#batch-close').click();
      }
    }
    const saved=await repo.load(owner),stage=planned?'planned':'draft';
    assert.deepEqual([saves,saved.revision,saved.posts.length],[1,version,1]);
    const [post]=saved.posts;
    assert.deepEqual([post.id,post.title,post.stage,post.scheduledAt,post.variants.length],['atelier',title,stage,instant,providers.length]);
    for(const id of providers){
      const item=post.variants.find(variant=>variant.channelId===id);
      assert.deepEqual([item.body,item.mediaIds,item.status,item.scheduledAt,item.timezone],
        [copy[id],id==='pinterest'?[media.id]:[],stage,instant,timezone]);
    }
    assert.deepEqual(writes.sort(),allowed.sort());
    assert.deepEqual([submissions,errors],[[],[]]);
    console.log(width,'px locked channel media',scenario,'passed, no send');
  }catch(error){
    console.error(width,scenario,new URL(page.url()).pathname,{saves,writes,errors});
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
  await check(browser,320,'selection');
  await check(browser,390,'editor');
  await check(browser,1440,'pin');
  for(const scenario of ['stale','uncertain','lost']) await check(browser,390,scenario);
  await checkLocked(browser,390,'immediate');
  await checkLocked(browser,320,'login');
  await checkLocked(browser,1440,'planned');
}finally{
  globalThis.fetch=nativeFetch;
  await browser.close();
}
