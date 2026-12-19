// Build the Worker before running. Chromium, API calls and provider redirects use isolated fixtures.
import {fileURLToPath} from 'node:url';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {appointment,checkBlockedSchedule} from './ui/schedule-browser-support.mjs';
import {D1TestAdapter} from './data/support.mjs';
import {createProviderFixture,fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:app}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const root=fileURLToPath(new URL('../',import.meta.url));
const nativeFetch=globalThis.fetch;
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
const siteOrigin='https://planner.example',siteId='fixture-site';
const entries=JSON.parse(file(root+'drizzle/meta/_journal.json')).entries.slice(8);
const base='/api/providers/';
const keyring=JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}});
const graph='https://graph.threads.com';
const account='17841405793187219';
const scopes=['threads_basic','threads_content_publish'];

// Extra account states do not require a separate provider handshake per card.
// LinkedIn and Threads below still exercise the complete Worker OAuth routes.
function connectedCards(direct) {
  const grant={id:'a2ed2a4d-69d3-427b-908c-ff00e44c5bf1',revision:1,expiresAtMs:Date.now()+3600000};
  const linked=(provider,label,extra={})=>({provider,stage:'linked',publishingEnabled:true,connection:{...grant,label,...extra}});
  return new Map([
    [base+'meta/oauth/readiness',{schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,
      publishingEnabled:true,instagramPublishingEnabled:!direct,directInstagram:direct,connection:{...grant,
        pageId:'8765',pageName:'Atelier für Druck und Illustration',instagramAccountId:direct?null:account,
        instagramUsername:direct?null:'studio.nord'}}],
    [base+'instagram/oauth/readiness',direct?linked('instagram','@studio.direkt',{subject:account}):
      {provider:'instagram',stage:'not_configured',publishingEnabled:false,connection:null}],
    [base+'social/readiness',{providers:[linked('pinterest','@atelier'),{...linked('reddit','u/atelier'),publishingEnabled:false},
      direct?{...linked('threads','@studio',{expiresAtMs:Date.now()-1000}),stage:'expired'}:{provider:'threads',stage:'ready',connection:null},
      {provider:'tiktok',stage:'not_configured',connection:null}]}]
  ]);
}

async function checkHints(editor,hints){
  for(const [id,state,accountLabel] of hints){
    const hint=editor.locator('#composer-channels label [data-composer-account="'+id+'"][data-account-state="'+state+'"]');
    await hint.waitFor();
    const text=await hint.textContent();
    assert.ok(text.trim(),id+' needs a visible account hint');
    if(accountLabel)assert.ok((state==='profile'?await hint.getAttribute('aria-label'):text)?.includes(accountLabel),id+' account label');
    if(state==='ready'&&accountLabel&&id!=='facebook'){
      assert.equal(await hint.evaluate(node=>node.scrollWidth<=node.clientWidth),true,id+' handle should fit without truncation');
    }
    assert.equal(await hint.evaluate(node=>node.closest('label').querySelector('input').value),id);
  }
  assert.equal(await editor.locator('.composer-body,#composer-channels,.channel-choice').evaluateAll(nodes=>
    nodes.every(node=>node.scrollWidth<=node.clientWidth)),true,'Account hints should fit within the channel picker');
}

async function checkPlanning(page,id,{manual=false,hints=[]}={}) {
  const plan=page.locator('#connections-panel button[data-account-plan="'+id+'"]');
  await plan.waitFor();
  assert.equal(await plan.count(),1);
  assert.equal(await plan.getAttribute('type'),'button');
  assert.ok((await plan.getAttribute('aria-label'))?.toLowerCase().includes(id),id+' accessible button label');
  assert.equal(await plan.evaluate((button,manual)=>{
    const card=button.closest('.connection-card');
    const box=button.getBoundingClientRect();
    return !!card.querySelector('.connection-status.linked')===!manual && !card.querySelector('[aria-expanded="true"]') &&
      card.scrollWidth<=card.clientWidth && button.scrollWidth<=button.clientWidth && box.left>=0 && box.right<=innerWidth &&
      box.width>=44 && box.height>=44 && button.closest('.account-controls').clientHeight<=Math.ceil(box.height);
  },manual),true,id+' planning control should fit inside the closed account card');
  await plan.click();
  const editor=page.locator('#composer[open]');
  await editor.waitFor();
  await checkHints(editor,hints);
  const previewLabel=hints.find(([channel])=>channel===id)?.[2];
  if(previewLabel)assert.ok((await editor.locator('#preview-account-label').textContent()).includes(previewLabel));
  assert.deepEqual(await editor.locator('#composer-channels input:checked').evaluateAll(fields=>fields.map(field=>field.value)),[id]);
  assert.equal(await editor.locator('#post-text').inputValue(),'');
  assert.equal(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await editor.locator('[data-action=close-composer]').click();
  await editor.waitFor({state:'hidden'});
  assert.equal(await page.locator('#preview-account-label').textContent(),'');
  assert.equal(page.url(),siteOrigin+'/#connections');
  assert.equal(page.context().pages().length,1);
}

// A response that arrives while typing must not reset the text or the selected channels.
async function checkDelayedHints(page,cards){
  const path=base+'social/readiness',gate=Promise.withResolvers(),response=cards.get(path);
  cards.set(path,gate.promise);
  const editor=page.locator('#composer[open]'),text='Im Atelier entsteht heute ein neuer Linoldruck.';
  const addReady=editor.locator('#add-ready-channels');
  const selected=()=>editor.locator('#composer-channels input:checked').evaluateAll(fields=>fields.map(field=>field.value).sort());
  const variant='Ein Blick hinter die Kulissen unseres Ateliers.';
  try{
    await Promise.all([page.waitForRequest(siteOrigin+path),page.locator('#connections-panel [data-account-plan="instagram"]').click()]);
    await editor.locator('#composer-channels input[value=x]').check();
    await editor.locator('#post-text').fill(text);
    await editor.locator('#text-tab-instagram').click();
    await editor.locator('#post-text').fill(variant);
    assert.equal(await addReady.isVisible(),false);
  }finally{gate.resolve(response);}
  await checkHints(editor,[['instagram','ready','studio.direkt'],['facebook','ready'],['pinterest','ready','@atelier'],
    ['reddit','profile'],['threads','renew'],['linkedin','login'],['youtube','setup'],['x','manual']]);
  assert.deepEqual(await selected(),['instagram','x']);
  assert.equal(await editor.locator('#post-text').inputValue(),variant);
  await addReady.waitFor();
  assert.equal(await addReady.locator('[data-ready-count]').textContent(),'2');
  await addReady.click();
  assert.deepEqual(await selected(),['facebook','instagram','pinterest','x']);
  assert.equal(await addReady.isVisible(),false);
  await editor.locator('#text-tab-base').click();
  assert.equal(await editor.locator('#post-text').inputValue(),text);
  await editor.locator('#text-tab-instagram').click();
  assert.equal(await editor.locator('#post-text').inputValue(),variant);
  assert.equal(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  assert.equal(page.url(),siteOrigin+'/#connections');
  assert.equal(page.context().pages().length,1);
}

async function seedAppointments(DB,width){
  const issues=width===390?{threads:'too_late',linkedin:'too_soon'}:{threads:'disabled',linkedin:'offline'};
  const channels=CHANNELS.map(({id,name})=>({id,platform:id,name,postingSchedule:null}));
  const posts=channels.filter(channel=>Object.hasOwn(issues,channel.id)).map(({id,name})=>{
    const slot=appointment(issues[id]);
    return {id:'atelier-'+id,title:'Offenes Atelier',body:'Gemeinsamer Text',stage:'planned',scheduleBinding:null,...slot,
      variants:[{id:'var-'+id,channelId:id,body:'Rundgang durch das Atelier · '+name,inheritsBody:false,
        format:'post',status:'planned',mediaIds:[],...slot}]};
  });
  const {revision}=await new PlannerRepository(DB).save('alice',{schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},channels,posts});
  return {issues,revision,posts};
}

async function checkAppointment(page,env,id,saved,writes,posts){
  const issue=saved.issues[id],planned=saved.posts.find(post=>post.variants[0].channelId===id);
  const postId=planned.id,source={postId,channelId:id,revision:saved.revision};
  const beforeWrites=writes.length,beforePosts=posts.length;
  // No scheduler heartbeat is simulated. The Worker checks lead time first.
  env.TAKT_SOCIAL_SCHEDULING_ENABLED=issue==='disabled'?'false':'true';
  await page.goto(siteOrigin+'/#queue');
  if(issue==='too_soon')await page.locator('#queue-status').selectOption('past');
  const href='/social-publish.html?provider='+id+'#planner='+postId+'&channel='+id+'&revision='+saved.revision;
  const delivery=page.locator('a[data-queue-delivery-channel="'+id+'"][href="'+href+'"]');
  await delivery.waitFor();
  const path=base+id+'/publishing/preview';
  const [preview]=await Promise.all([page.waitForResponse(siteOrigin+path),(async()=>{
    await delivery.click();
    if (id==='linkedin') {
      await page.locator('#author').selectOption('member');
      await page.locator('#preview').click();
    }
  })()]);
  assert.deepEqual(preview.request().postDataJSON(),{source});
  await page.locator('#review').waitFor();
  assert.equal(page.url(),siteOrigin+href);
  assert.equal(await page.locator('#body').textContent(),planned.variants[0].body);
  assert.equal(await page.locator('#target').textContent(),id==='threads'?'@studio':'Nora Winter');
  await checkBlockedSchedule(page,preview,{issue,slot:planned,postId,provider:id});
  assert.deepEqual(writes.slice(beforeWrites),[path]);
  assert.equal(posts.length,beforePosts);
  const states=env.DB.sql.prepare('SELECT state FROM social_publications WHERE source_post_id=?').all(postId);
  assert.deepEqual(states.map(row=>row.state),['review']);
  delete env.TAKT_SOCIAL_SCHEDULING_ENABLED;
  await page.goto(siteOrigin+'/#connections');
}

try{
 for(const width of [320,390,1440]){
  const DB=new D1TestAdapter();
  for(const entry of entries)DB.sql.exec(file(root+'drizzle/'+entry.tag+'.sql','utf-8'));
  const saved=await seedAppointments(DB,width);
  const li=await createProviderFixture();
  li.options.userinfo.name='Nora Winter';
  const env={DB,TAKT_SITE_ID:siteId,TAKT_SITE_ORIGIN:siteOrigin,TAKT_TOKEN_KEYRING_JSON:keyring,
   TAKT_LINKEDIN_ENABLED:'true',TAKT_LINKEDIN_PUBLISHING_ENABLED:'true',TAKT_LINKEDIN_CLIENT_SECRET:li.clientSecret,
   TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({siteId,siteOrigin,clientId:li.clientId,accountType:'personal',appConfigVersion:'v1',
      redirectUri:siteOrigin+base+'linkedin/oauth/callback',expectedIssuer:li.issuer,reviewedSiteIdentity:true,
      reviewedNonceContract:true,approvedPersonalAccount:true}),
   TAKT_SOCIAL_KEYRING_JSON:keyring,TAKT_THREADS_CLIENT_ID:'92817365',TAKT_THREADS_CLIENT_SECRET:'fixture-social-app-secret',
   TAKT_THREADS_PUBLISHING_ENABLED:'true'};
  const calls=[],writes=[],errors=[],external=[],posts=[],consents=[];
  let cards=new Map();
  globalThis.fetch=async req=>{
    const url=new URL(req.url);
    calls.push(url.pathname);
    if(url.href==='https://api.linkedin.com/v2/ugcPosts'){
      const payload=await req.json();
      posts.push({provider:'linkedin',text:payload.specificContent['com.linkedin.ugc.ShareContent'].shareCommentary.text});
      return fixtureResponse(url.href,{id:'urn:li:share:84621'},{status:201,headers:{'x-restli-id':'urn:li:share:84621'}});
    }
    if(url.origin===graph){
     if(url.pathname==='/v1.0/'+account+'/threads'){
       const form=new URLSearchParams(await req.text());
       posts.push({provider:'threads',text:form.get('text')});
       assert.equal(form.get('auto_publish_text'),'true');
       return fixtureResponse(url.href,{id:'17841405793187217'});
     }
     const result={
       '/oauth/access_token':{access_token:'fixture-short-token',user_id:account,token_type:'bearer'},
       '/access_token':{access_token:'fixture-user-credential',expires_in:5183944,token_type:'bearer'},
       '/v1.0/me':{id:account,username:'studio'},
       '/v1.0/debug_token':{data:{type:'USER',is_valid:true,user_id:account,app_id:env.TAKT_THREADS_CLIENT_ID,
         scopes,expires_at:Math.floor(Date.now()/1000)+5183944}}
     }[url.pathname];
     if(!result)throw Error('unexpected Graph request');
     return fixtureResponse(url.href,result);
    }
    return li.transport(req);
  };
  const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block',timezoneId:'America/New_York'}),page=await ctx.newPage();
  page.setDefaultTimeout(5800);
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(['https://www.linkedin.com','https://threads.com'].includes(url.origin)){
      consents.push(url.origin);
      const isThreads=url.origin==='https://threads.com';
      assert.equal(url.searchParams.get('scope'),isThreads?scopes.join(','):'openid profile w_member_social');
      assert.equal(url.searchParams.get('redirect_uri'),siteOrigin+base+(isThreads?'threads':'linkedin')+'/oauth/callback');
      if(!isThreads)li.setNonce(url.searchParams.get('nonce'));
      const target=url.searchParams.get('redirect_uri')+'?state='+url.searchParams.get('state')+'&code=fixture-code';
      return route.fulfill({status:200,contentType:'text/html',body:'<a href="'+target+'" id="allow">Allow</a>'});
    }
    if(url.origin!==siteOrigin){external.push(url.href);return route.abort();}
    if(req.method()!=='GET')writes.push(url.pathname);
    else if(cards.has(url.pathname))return route.fulfill({json:await cards.get(url.pathname)});
    const r=await app.fetch(new Request(url,{method:req.method(),headers:{...await req.allHeaders(),'oai-authenticated-user-id':'alice'},body:req.postDataBuffer()}),env);
    if(r.status===303){
      const location=new URL(r.headers.get('Location'));
      assert.ok(['/?linkedin=linked#connections','/?threads=linked#connections'].includes(location.pathname+location.search+location.hash));
      assert.equal(location.origin,siteOrigin);
      // A fulfilled HTTP redirect bypasses Playwright's interception, hence the local navigation.
      return route.fulfill({status:200,contentType:'text/html',body:'<script>location.replace("'+location.href+'")</script>'});
    }
    return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
  });
  try{
    await page.goto(siteOrigin+'/#connections');
    for(const id of ['threads','linkedin']){
      const card=page.locator('.connection-card[aria-labelledby="connection-'+id+'"]');
      const name=id==='threads'?'Threads':'LinkedIn';
      await card.getByText('Mit '+name+' verbinden').click();
      await page.locator('#allow').click();
      const publisher=card.getByRole('link',{name:'Versand öffnen'});
      await publisher.waitFor();
      assert.equal(await publisher.getAttribute('href'),'/social-publish.html?provider='+id);
      assert.equal(await card.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
      const beforePlan=[writes.length,calls.length,posts.length];
      await checkPlanning(page,id,{hints:[[id,'ready',id==='threads'?'@studio':null]]});
      assert.deepEqual([writes.length,calls.length,posts.length],beforePlan);
      await checkAppointment(page,env,id,saved,writes,posts);
      await publisher.waitFor();
      const text='Testbeitrag für '+name+' · Äpfel & Birnen 🥝';
      const before=posts.length;
      await publisher.click();
      await page.locator('#text').fill(text);
      if (id==='linkedin') await page.locator('#author').selectOption('member');
      await page.locator('#preview').click();
      await page.locator('#review').waitFor();
      assert.equal(await page.locator('#target').textContent(),id==='threads'?'@studio':'Nora Winter');
      assert.equal(await page.locator('#body').textContent(),text);
      assert.equal(posts.length,before);
      await page.locator('#publish').click();
      await page.locator('#result',{hasText:'Veröffentlicht'}).waitFor();
      assert.match(page.url(),/#receipt=[A-Za-z0-9_-]{43}$/);
      await page.reload();
      await page.locator('#result',{hasText:'Veröffentlicht'}).waitFor();
      assert.equal(posts.length,before+1);
      assert.deepEqual(posts.at(-1),{provider:id,text});
      await page.getByRole('link',{name:'Konten'}).click();
      await publisher.waitFor();
      await card.locator('[data-account-toggle]').click();
      const disconnect=card.locator(id==='threads'?'[data-social-action="threads-disconnect"]':'[data-linkedin-disconnect]');
      await disconnect.click();
      assert.equal(await publisher.count(),0);
      await page.keyboard.press('Escape');
      assert.equal(await disconnect.evaluate(e=>document.activeElement===e),true);
      await publisher.waitFor();
      await disconnect.click();
      await card.locator(id==='threads'?'[data-social-action="threads-confirm"]':'[data-linkedin-disconnect-confirm]').click();
      await card.getByText(id==='threads'?'Mit Threads verbinden':'Erneut verbinden').waitFor();
      assert.equal(await publisher.count(),0);
      assert.equal(await card.locator('[data-account-plan]').count(),0);
    }
    cards=connectedCards(false);
    await page.reload();
    await checkPlanning(page,'facebook',{hints:[
      ['facebook','ready','Atelier für Druck und Illustration'],['instagram','ready','studio.nord'],
      ['pinterest','ready','@atelier'],['reddit','profile','u/atelier'],['threads','login'],['youtube','setup'],['x','manual']
    ]});
    for(const id of ['instagram','pinterest','reddit'])await checkPlanning(page,id);
    await checkPlanning(page,'tiktok',{manual:true});
    cards=connectedCards(true);
    await page.reload();
    await page.locator('[data-account-row="instagram-direct"] [data-account-plan="instagram"]').waitFor();
    await checkPlanning(page,'instagram',{hints:[['instagram','ready','studio.direkt'],['facebook','ready','Atelier für Druck und Illustration']]});
    await checkPlanning(page,'facebook');
    assert.deepEqual(writes,['threads','linkedin'].flatMap(id=>[
      base+id+'/oauth/start',base+id+'/publishing/preview',base+id+'/publishing/preview',base+id+'/publishing/publish',
      base+id+(id==='threads'?'/oauth/disconnect':'/disconnect')
    ]));
    const beforeDraft=writes.length;
    await checkDelayedHints(page,cards);
    assert.ok(writes.slice(beforeDraft).every(path=>path.startsWith('/api/planner/workspaces/')));
    assert.deepEqual(consents,['https://threads.com','https://www.linkedin.com']);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    // Each LinkedIn preview verifies the profile label before review.
    assert.equal(li.requests.length,5);
    assert.equal(calls.length,11);
    console.log(width,'Blocked schedules returned to the saved queue row without sending',saved.issues);
    console.log(width,'LinkedIn and Threads login, preview, mock publication, receipt reload, focus and disconnect passed');
    console.log(width,'Connected account planning, both Instagram logins and manual TikTok opened only the selected channel');
    console.log(width,'Composer hints reflected grants and kept edits during delayed readiness checks');
  }finally{await ctx.close(); DB.sql.close();}
 }
}finally{globalThis.fetch=nativeFetch; await browser.close();}
