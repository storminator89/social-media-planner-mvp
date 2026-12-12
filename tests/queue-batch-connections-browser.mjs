// Run after npm run build. A local Worker handles planning, both OAuth flows and joint review.
// Consent pages and provider responses stay in this isolated browser / D1 fixture.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter} from './data/support.mjs';
import {createProviderFixture,fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',siteId='fixture-site',api='/api/providers/';
const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
const postId='atelier',timezone='Europe/Berlin',account='17841405793187219';
const targets={
  linkedin:{name:'LinkedIn',label:'Nora Winter',text:'Ein Blick hinter die Kulissen unserer Druckwerkstatt.',
    authorize:'https://www.linkedin.com/oauth/v2/authorization'},
  threads:{name:'Threads',label:'@studio.nord',text:'Welche Farbe sollen wir zuerst drucken?',
    authorize:'https://threads.com/oauth/authorize'}
};
const ids=Object.keys(targets);
const oauth=id=>api+id+'/oauth/',preview=id=>api+id+'/publishing/preview';

async function seed(DB){
  for(const {tag} of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repository=new PlannerRepository(DB);
  const day=new Date(Date.now()+3*86400000);
  day.setUTCHours(9,30,0,0);
  const slot={scheduledAt:day.toISOString(),timezone};
  const {revision}=await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:ids.map(id=>({id,platform:id,name:targets[id].name,postingSchedule:null})),
    posts:[{id:postId,title:'Tag des offenen Ateliers',body:'Gemeinsamer Text',stage:'planned',scheduleBinding:null,...slot,
      variants:ids.map(channelId=>({id:postId+'-'+channelId,channelId,body:targets[channelId].text,
        inheritsBody:false,format:'post',status:'planned',...slot,mediaIds:[]}))}]});
  return {repository,revision,...slot};
}

function authorize(route,url,id,linkedin,env,states){
  const params=url.searchParams,state=params.get('state');
  assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
  assert.ok(!states.has(state),'Each provider attempt needs a new OAuth state');
  states.add(state);
  assert.equal(params.get('client_id'),id==='linkedin'?linkedin.clientId:env.TAKT_THREADS_CLIENT_ID);
  assert.equal(params.get('response_type'),'code');
  assert.equal(params.get('redirect_uri'),origin+oauth(id)+'callback');
  if(id==='linkedin') linkedin.setNonce(params.get('nonce'));
  else assert.equal(params.get('scope'),'threads_basic,threads_content_publish');
  const callback=result=>params.get('redirect_uri')+'?'+new URLSearchParams({state,...result});
  return route.fulfill({contentType:'text/html',body:'<a id="allow" href="'+callback({code:'fixture-code'})+'">Allow</a>'+
    '<a id="deny" href="'+callback({error:'access_denied'})+'">Cancel</a>'});
}

async function check(browser,width,scenario='joint'){
  const expiring=scenario==='expires';
  const DB=new D1TestAdapter(),linkedin=await createProviderFixture();
  linkedin.options.userinfo.name=targets.linkedin.label;
  linkedin.options.token.expires_in=expiring?3600:60*86400;
  const env={DB,TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:origin,TAKT_SOCIAL_SCHEDULING_ENABLED:'true',
    TAKT_SOCIAL_KEYRING_JSON:keyring,TAKT_TOKEN_KEYRING_JSON:keyring,
    TAKT_THREADS_CLIENT_ID:'91827364',TAKT_THREADS_CLIENT_SECRET:'fixture-threads-secret',TAKT_THREADS_PUBLISHING_ENABLED:'true',
    TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_LINKEDIN_CLIENT_SECRET:linkedin.clientSecret,
    TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({siteId,siteOrigin:origin,clientId:linkedin.clientId,
      redirectUri:origin+oauth('linkedin')+'callback',accountType:'personal',appConfigVersion:'v1',
      expectedIssuer:linkedin.issuer,reviewedSiteIdentity:true,reviewedNonceContract:true,approvedPersonalAccount:true})};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:width===1440?960:860},
    serviceWorkers:'block',hasTouch:width===390});
  const page=await context.newPage(),release=Promise.withResolvers();
  const starts=[],attempts=[],callbacks=[],previews=[],calls=[],errors=[],states=new Set(),revisions=[];
  const history=api+'social/publishing/history';
  const userAction=scenario==='action',changed=scenario==='edited';
  const [first,second]=width===390&&scenario==='joint'?['threads','linkedin']:ids;
  page.setDefaultTimeout(9500);
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const {repository,scheduledAt,revision}=await seed(DB);
    transport=async request=>{
      const url=new URL(request.url);
      calls.push(request.method+' '+url.hostname+url.pathname);
      if(['www.linkedin.com','api.linkedin.com'].includes(url.hostname)) return linkedin.transport(request);
      const data={
        'POST /oauth/access_token':{access_token:'fixture-short',token_type:'bearer',user_id:account},
        'GET /access_token':{access_token:'fixture-long',token_type:'bearer',expires_in:5183944},
        'GET /v1.0/me':{id:account,username:'studio.nord'},
        'GET /v1.0/debug_token':{data:{type:'USER',is_valid:true,user_id:account,app_id:env.TAKT_THREADS_CLIENT_ID,
          scopes:['threads_basic','threads_content_publish'],expires_at:Math.floor(Date.now()/1000)+5183944}}
      }[request.method+' '+url.pathname];
      if(url.origin!=='https://graph.threads.com'||!data) throw Error('Unexpected provider request');
      return fixtureResponse(request.url,data);
    };
    await worker.scheduled({scheduledTime:Date.now()},env);
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      const provider=ids.find(id=>targets[id].authorize===url.origin+path);
      if(provider){
        attempts.push(provider);
        return authorize(route,url,provider,linkedin,env,states);
      }
      if(url.origin!==origin){errors.push(url.origin);return route.abort();}
      if(method!=='GET'){
        const id=ids.find(id=>path===oauth(id)+'start');
        const review=ids.find(id=>path===preview(id));
        if(method!=='POST'||!id&&!review){errors.push(method+' '+path);return route.abort();}
        if(id){
          assert.deepEqual(request.postDataJSON(),id==='linkedin'?{accountType:'personal'}:{});
          starts.push(id);
        }else{
          assert.deepEqual(request.postDataJSON(),{source:{postId,channelId:review,revision}});
          previews.push(review);
        }
      }
      const result=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(result.status===303){
        const id=ids.find(id=>path===oauth(id)+'callback');
        assert.ok(id);
        const outcome=url.searchParams.has('error')?'cancelled':'linked';
        const location=result.headers.get('Location');
        assert.equal(location,origin+'/?'+id+'='+outcome+'#connections');
        callbacks.push([id,outcome]);
        // Keep the entire redirect chain under Playwright interception.
        return route.fulfill({contentType:'text/html',headers:{'Set-Cookie':result.headers.get('Set-Cookie')},
          body:'<script>location.replace("'+location+'")</script>'});
      }
      const body=Buffer.from(await result.arrayBuffer());
      if(path==='/api/planner/revision') revisions.push(JSON.parse(body).revision);
      if(userAction&&callbacks.length===2&&path===history) await release.promise;
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body});
    });

    const shortcut=page.locator('.batch-shortcut[data-queue-accounts="'+postId+'"][data-revision="'+revision+'"]');
    const login=page.locator('dialog#batch-connections[open]'),joint=page.locator('dialog#batch-schedule[open]');
    const row=id=>login.locator('[data-batch-account="'+id+'"]');
    const connect=id=>row(id).locator('[data-batch-connect="'+id+'"]');
    const noHint=async()=>assert.deepEqual(await page.evaluate(()=>['takt.queue.batch-login','takt.queue.login-post']
      .map(key=>sessionStorage.getItem(key))),[null,null]);
    const inspect=async linked=>{
      await login.waitFor();
      assert.equal(page.url(),origin+'/#queue');
      assert.equal(await login.locator('#batch-connections-count').innerText(),linked.length+' von 2 verbunden');
      assert.equal(await login.locator('time').getAttribute('datetime'),scheduledAt);
      assert.equal(await login.locator('time').getAttribute('title'),timezone);
      assert.equal(await login.locator('progress').getAttribute('value'),String(linked.length));
      assert.equal(await login.locator('[data-batch-account]').count(),2);
      for(const id of ids){
        if(linked.includes(id)){
          assert.match(await row(id).innerText(),/Verbunden/);
          assert.ok(await connect(id).isHidden());
        }else await connect(id).waitFor();
      }
      assert.ok(await login.evaluate(dialog=>[document.documentElement,dialog,...dialog.querySelectorAll('button,[data-batch-account]')]
        .every(node=>node.scrollWidth<=node.clientWidth+1)),'Connection dialog overflow');
      assert.deepEqual(previews,[]);
      assert.equal(context.pages().length,1);
      await noHint();
    };
    const capture=async()=>{
      const dir=process.env.SOCIAL_QA_SCREENSHOTS;
      if(!dir||scenario!=='joint')return;
      mkdirSync(dir,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.mouse.move(0,0);
      await page.screenshot({path:join(dir,'takt-joint-login-'+width+'.png'),animations:'disabled'});
    };
    const loginAttempts=[];
    const begin=async id=>{
      const before=calls.length,checks=revisions.length;
      loginAttempts.push(id);
      if(width===1440) await connect(id).press('Enter');
      else if(width===390) await connect(id).tap();
      else await connect(id).click();
      await page.locator('#allow').waitFor();
      assert.deepEqual(starts,loginAttempts);
      assert.deepEqual(attempts,loginAttempts);
      assert.deepEqual(revisions.slice(checks),[revision,revision],'Confirm the same plan before and after the OAuth start');
      assert.equal(calls.length,before,'No token exchange before consent');
      assert.deepEqual(previews,[]);
    };

    await page.goto(origin+'/#queue');
    await shortcut.waitFor();
    assert.equal(await shortcut.count(),1);
    assert.ok(await shortcut.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await shortcut.click();
    await inspect([]);
    if(width===1440) await capture();
    await login.locator('#batch-connections-close').click();
    await login.waitFor({state:'hidden'});
    assert.ok(await shortcut.evaluate(el=>document.activeElement===el));
    assert.deepEqual([starts,attempts,calls],[[],[],[]]);
    await shortcut.click();
    await begin(first);
    await page.locator('#allow').click();
    await inspect([first]);
    assert.deepEqual(callbacks,[[first,'linked']]);
    assert.deepEqual(starts,[first]);
    if(width===390) await capture();

    if(scenario==='retry'){
      const before=calls.length;
      await begin(second);
      await page.locator('#deny').click();
      await inspect([first]);
      assert.match(await login.locator('#batch-connections-status').innerText(),/abgebrochen|abgelehnt/i);
      assert.deepEqual(callbacks.at(-1),[second,'cancelled']);
      assert.deepEqual(starts,[first,second]);
      assert.equal(calls.length,before);
    }
    await begin(second);
    if(changed){
      const newer=await repository.load(owner);
      newer.posts[0].variants[0].body='Neue Fassung während der Freigabe';
      await repository.save(owner,newer);
    }
    const waiting=userAction?page.waitForRequest(request=>callbacks.length===2&&request.url()===origin+history):null;
    await page.locator('#allow').click();
    if(waiting){
      const delayed=await waiting;
      await page.waitForURL(origin+'/#queue');
      await page.keyboard.press('Tab');
      release.resolve();
      const result=await delayed.response();
      if(result) await result.finished();
    }
    if(changed||userAction){
      await page.locator('[data-queue-batch="'+postId+'"][data-revision="'+(revision+Number(changed))+'"]').waitFor();
      if(changed) await page.locator('#toast-text',{hasText:/Plan .*geändert/}).waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.equal(page.url(),origin+'/#queue');
      assert.equal(await page.locator('dialog[open]').count(),0);
      assert.deepEqual(previews,[]);
    }else{
      await joint.locator('#batch-approve:enabled').waitFor();
      assert.equal(await joint.locator('time').getAttribute('datetime'),scheduledAt);
      assert.equal(await joint.locator('time').getAttribute('title'),timezone);
      assert.equal(await joint.locator('#batch-count').innerText(),(expiring?'1':'2')+' von 2 ausgewählt');
      assert.deepEqual([...previews].sort(),ids);
      for(const id of ids){
        if(expiring && id==='linkedin'){
          const blocked=joint.locator('[data-batch-row=linkedin][data-state=blocked]');
          assert.match(await blocked.innerText(),/Kontofreigabe läuft vor dem Versand ab/);
          assert.ok(await blocked.locator('[data-batch-choice=linkedin]').isDisabled());
          assert.ok(!await blocked.locator('[data-batch-choice=linkedin]').isChecked());
          continue;
        }
        const ready=joint.locator('[data-batch-row="'+id+'"][data-state="ready"]');
        assert.equal(await ready.locator('[data-target]').innerText(),targets[id].label);
        assert.equal(await ready.locator('.batch-copy').innerText(),targets[id].text);
      }
      if(!expiring){
        await joint.locator('[data-batch-choice=threads]').uncheck();
        assert.ok(await joint.locator('[data-batch-choice=linkedin]').isChecked());
        assert.equal(await joint.locator('#batch-count').innerText(),'1 von 2 ausgewählt');
      }
      await joint.locator('#batch-close').click();
      await joint.waitFor({state:'hidden'});
    }
    await noHint();
    if(width===320){
      // Replaying the successful landing cannot open a second review from a consumed tab hint.
      await page.goto(origin+'/?'+second+'=linked#connections');
      await page.locator('#connections-panel[aria-busy=false] [data-connection-refresh][aria-disabled=false]').waitFor();
      assert.equal(page.url(),origin+'/#connections');
      assert.equal(await page.locator('dialog[open]').count(),0);
      assert.deepEqual([...previews].sort(),ids);
    }
    assert.deepEqual(revisions,Array(3*starts.length-(changed||userAction?1:0)).fill(revision));
    assert.deepEqual(starts,loginAttempts);
    assert.deepEqual(callbacks.at(-1),[second,'linked']);
    assert.equal(context.pages().length,1);
    // LinkedIn verifies the member a second time when the joint review is created.
    assert.deepEqual(calls.sort(),[...(changed||userAction?[]:['GET api.linkedin.com/v2/userinfo']),
      'GET api.linkedin.com/v2/userinfo','GET www.linkedin.com/oauth/openid/jwks',
      'POST www.linkedin.com/oauth/v2/accessToken','POST graph.threads.com/oauth/access_token','GET graph.threads.com/access_token',
      'GET graph.threads.com/v1.0/me','GET graph.threads.com/v1.0/debug_token'].sort());
    assert.deepEqual(DB.sql.prepare('SELECT state FROM social_publications').all().map(row=>row.state),previews.map(()=>'review'));
    assert.deepEqual(errors,[]);
    console.log(width,'px joint login',scenario,starts.join(' → '),previews.length,'previews, no approval or send');
  }catch(error){
    console.error(width,scenario,new URL(page.url()).pathname,{starts,callbacks,attempts,previews,calls,errors});
    throw error;
  }finally{
    release.resolve();
    await context.close();
    DB.sql.close();
  }
}

const nativeFetch=globalThis.fetch;
let transport=async()=>{throw Error('offline');};
globalThis.fetch=request=>transport(request);
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  for(const width of [320,390,1440]) await check(browser,width);
  for(const scenario of ['retry','edited','action','expires']) await check(browser,390,scenario);
}finally{
  globalThis.fetch=nativeFetch;
  await browser.close();
}
