// Run after npm run build:worker. Both Chromium and the bundled Worker run offline.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const origin='https://planner.example',owner='alice';
const plannerState='/api/planner/state';
const oauth='/api/providers/reddit/oauth/',publishing='/api/providers/reddit/publishing/';
const scope='identity read submit flair',code='fixture-reddit-code',token='fixture-reddit-access-token';
const refresh='fixture-reddit-refresh-token';
const title='Garten im Frühling',text='Wann sät ihr aus? 🌱\nTipps & Erfahrungen';
const flair='12345678-ab12-cd34-ef56-1234567890ab',remote='https://www.reddit.com/comments/xyz123/';
const entries=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);

// The Worker captures Date.now at import. Advance its clock without affecting the test runner.
let offset=0;
const realNow=Date.now,realFetch=globalThis.fetch;
Date.now=()=>realNow()+offset;
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js').finally(()=>{Date.now=realNow;});

async function seed(DB) {
  for (const {tag} of entries) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const timezone='Europe/Berlin',scheduledAt=new Date(Math.floor(Date.now()/60000)*60000+86400000).toISOString();
  return new PlannerRepository(DB).save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:'reddit',platform:'reddit',name:'Reddit',postingSchedule:null}],
    posts:[{id:'garten',title,body:'Gemeinsamer Text',stage:'planned',scheduleBinding:null,timezone,scheduledAt,
      variants:[{id:'garten-variant',channelId:'reddit',body:text,inheritsBody:false,format:'post',status:'planned',
        scheduledAt,timezone,mediaIds:[]}]}]});
}

async function reddit(request,env,grants,submissions) {
  const url=new URL(request.url);
  const reply=data=>fixtureResponse(request.url,data,{status:200});
  assert.equal(request.headers.get('User-Agent'),env.TAKT_REDDIT_USER_AGENT);
  assert.equal(request.headers.get('Cookie'),null);
  assert.equal(request.headers.get('oai-authenticated-user-id'),null);
  if (request.url==='https://www.reddit.com/api/v1/access_token') {
    assert.equal(request.method,'POST');
    assert.equal(request.headers.get('Authorization'),'Basic '+btoa(env.TAKT_REDDIT_CLIENT_ID+':'+env.TAKT_REDDIT_CLIENT_SECRET));
    const form=Object.fromEntries(new URLSearchParams(await request.text()));
    grants.push(form.grant_type);
    if (form.grant_type==='refresh_token') {
      assert.deepEqual(form,{grant_type:'refresh_token',refresh_token:refresh});
      return reply({access_token:token+'-renewed',token_type:'bearer',expires_in:3600,scope});
    }
    assert.deepEqual(form,{grant_type:'authorization_code',code,redirect_uri:origin+oauth+'callback'});
    return reply({access_token:token,token_type:'bearer',expires_in:3600,scope,refresh_token:refresh});
  }
  assert.equal(url.origin,'https://oauth.reddit.com');
  assert.equal(request.headers.get('Authorization'),'Bearer '+token+(offset?'-renewed':''));
  if (request.method==='POST') {
    assert.equal(url.pathname+url.search,'/api/submit');
    const form=new URLSearchParams(await request.text());
    submissions.push(Object.fromEntries(form));
    assert.equal(form.size,Object.keys(submissions.at(-1)).length);
    return reply({json:{errors:[],data:{id:'xyz123',name:'t3_xyz123'}}});
  }
  assert.equal(request.method,'GET');
  if (url.pathname+url.search==='/api/v1/me') return reply({id:'abc123',name:'studio',is_suspended:false});
  assert.equal(url.search,'?raw_json=1');
  switch(url.pathname.toLowerCase()) {
    case '/r/garten/about':
      return reply({kind:'t5',data:{display_name:'Garten',subreddit_type:'public',submission_type:'any',
        over18:false,user_is_banned:false,quarantine:false}});
    case '/r/garten/about/rules':
      return reply({rules:[{kind:'all',short_name:'Respekt',description:'Bitte sachlich bleiben.'}]});
    case '/api/v1/garten/post_requirements':
      return reply({is_flair_required:true,title_text_min_length:1,title_text_max_length:300,
        body_restriction_policy:'none',title_required_strings:[],title_blacklisted_strings:[],body_blacklisted_strings:[]});
    case '/r/garten/api/link_flair_v2':
      return reply([{id:flair,text:'Blumen',mod_only:false,text_editable:false,type:'LINK_FLAIR'}]);
    default:assert.fail('Unexpected Reddit path '+url.pathname);
  }
}

async function check(browser,width,{queueLogin=false,editorLogin=false}={}) {
  offset=0;
  const DB=new D1TestAdapter();
  const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
  context.setDefaultTimeout(7500);
  try {
    const initial=await seed(DB);
    const revision=initial.revision+(editorLogin?1:0);
    const channelText=editorLogin?text+'\nWelche Sorten empfehlt ihr?':text;
    const env={DB,TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin,
      TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
      TAKT_REDDIT_CLIENT_ID:'91827364',TAKT_REDDIT_CLIENT_SECRET:'fixture-social-secret',
      TAKT_REDDIT_USER_AGENT:'web:takt.test:v1.0 (by /u/tester)',TAKT_REDDIT_PUBLISHING_ENABLED:'true'};
    const errors=[],writes=[],grants=[],submissions=[];
    globalThis.fetch=async request=>{
      try { return await reddit(request,env,grants,submissions); }
      catch(error) { errors.push(error.message); throw error; }
    };
    const renew=width===390,loseResponse=width===390;
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if (url.origin==='https://www.reddit.com') {
        assert.equal(url.pathname,'/api/v1/authorize');
        assert.equal(url.searchParams.get('client_id'),env.TAKT_REDDIT_CLIENT_ID);
        assert.equal(url.searchParams.get('response_type'),'code');
        assert.equal(url.searchParams.get('scope'),scope);
        assert.equal(url.searchParams.get('duration'),'permanent');
        assert.equal(url.searchParams.get('redirect_uri'),origin+oauth+'callback');
        const state=url.searchParams.get('state');
        assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
        const target=origin+oauth+'callback?state='+state+'&code='+code;
        return route.fulfill({status:200,contentType:'text/html',body:'<a href="'+target+'" id="allow">Allow</a>'});
      }
      if (url.origin!==origin) { errors.push(url.origin); return route.abort(); }
      if (request.method()!=='GET') writes.push(url.pathname);
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if (response.status===303) {
        assert.equal(url.pathname,oauth+'callback');
        const location=response.headers.get('Location');
        assert.equal(location,origin+'/?reddit=linked#connections');
        // Playwright intercepts only the first URL in an HTTP redirect chain.
        return route.fulfill({status:200,contentType:'text/html',body:'<script>location.replace("'+location+'")</script>'});
      }
      // The write succeeded but the browser never received the response. Only status may be retried.
      if (loseResponse && url.pathname===publishing+'publish' && response.ok) return route.abort('connectionreset');
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });

    const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    const planner='/reddit-publish.html#planner=garten&channel=reddit&revision='+revision;
    async function checkEditor() {
      await page.locator('#editor').waitFor();
      assert.equal(page.url(),origin+planner);
      assert.equal(await page.locator('#target').textContent(),'u/studio');
      assert.equal(await page.locator('#title').inputValue(),title);
      assert.equal(await page.locator('#text').inputValue(),channelText);
      assert.equal(await page.locator('#text').isEditable(),false);
      assert.equal(await page.locator('#community').inputValue(),'');
      assert.equal(await page.locator('#preview').isDisabled(),true);
      assert.equal(await page.locator('#publish').isDisabled(),true);
    }

    if (queueLogin || editorLogin) {
      await page.goto(origin+'/#queue');
      const connect=page.locator('[data-queue-connect="garten"][data-queue-delivery-channel="reddit"]');
      await connect.waitFor();
      assert.equal(await connect.getAttribute('data-revision'),String(initial.revision));
      assert.match(await connect.innerText(),/Verbinden & prüfen/);
      assert.deepEqual(writes,[]);
      await fits();
      if(editorLogin) {
        await page.getByText(title,{exact:true}).click();
        const composer=page.locator('#composer[open]');
        await composer.locator('#text-tab-reddit').click();
        assert.equal(await composer.locator('#post-text').inputValue(),text);
        await composer.locator('#post-text').fill(channelText);
        const login=composer.locator('#composer-login');
        await login.waitFor();
        assert.equal(await login.innerText(),'Planen & mit Reddit verbinden');
        assert.equal(await composer.locator('#composer-channels input:checked').inputValue(),'reddit');
        assert.deepEqual(writes,[]);
        const [save]=await Promise.all([
          page.waitForResponse(r=>r.url()===origin+plannerState && r.request().method()==='PUT'),login.click()
        ]);
        assert.equal(save.status(),200);
      } else await connect.click();
      await page.locator('#allow').waitFor();
      assert.deepEqual(grants,[]);
      const started=editorLogin?[plannerState,oauth+'start']:[oauth+'start'];
      assert.deepEqual(writes,started);
      if(editorLogin) {
        const saved=await new PlannerRepository(DB).load(owner);
        assert.equal(saved.revision,revision);
        const scheduledAt=initial.posts[0].scheduledAt;
        assert.deepEqual(saved.posts.map(p=>[p.id,p.stage,p.title,p.body,p.scheduledAt]),
          [['garten','planned',title,'Gemeinsamer Text',scheduledAt]]);
        assert.deepEqual(saved.posts[0].variants.map(v=>[v.channelId,v.body,v.mediaIds,v.scheduledAt]),
          [['reddit',channelText,[],scheduledAt]]);
      }
      const [source]=await Promise.all([page.waitForResponse(origin+publishing+'source'),page.locator('#allow').click()]);
      assert.deepEqual(source.request().postDataJSON(),{source:{postId:'garten',channelId:'reddit',revision}});
      await checkEditor();
      await fits();
      assert.equal(context.pages().length,1);
      assert.deepEqual(grants,['authorization_code']);
      assert.deepEqual(writes,[...started,publishing+'source']);
      assert.deepEqual(submissions,[]);
      assert.deepEqual(errors,[]);
      console.log(width,'Reddit login from',editorLogin?'editor':'Queue','returns to saved title and channel text without a submission');
      return;
    }

    const card=page.locator('.connection-card[aria-labelledby="connection-reddit"]');
    await page.goto(origin+'/#connections');
    await card.getByText('Profil und Textbeiträge').waitFor();
    await card.getByText('Mit Reddit verbinden').click();
    await page.locator('#allow').click();
    await card.getByText('Verbunden · u/studio').waitFor();
    assert.equal(page.url(),origin+'/#connections');
    assert.equal(await card.getByRole('link',{name:'Versand öffnen'}).getAttribute('href'),'/reddit-publish.html');
    await fits();

    if (renew) {
      await page.goto('about:blank');
      offset=65*60000;
      await page.clock.setFixedTime(new Date(realNow()+offset));
    }
    await page.goto(origin+'/#queue');
    const delivery=page.locator('a[data-queue-delivery-channel="reddit"]');
    await page.getByText(title,{exact:true}).click();
    await page.locator('#composer[open]').waitFor();
    assert.equal(await page.locator('#post-title').inputValue(),title);
    assert.equal(await page.locator('#post-text').inputValue(),'Gemeinsamer Text');
    assert.equal(await page.locator('#preview-text').textContent(),text);
    await page.locator('#text-tab-reddit').click();
    assert.equal(await page.locator('#post-text').inputValue(),text);
    await page.locator('[data-action=close-composer]').click();
    await page.locator('#composer').waitFor({state:'hidden'});
    const action=renew?page.locator('button[data-queue-renew="garten"][data-queue-delivery-channel="reddit"]'):delivery;
    await action.waitFor();
    if (renew) assert.match(await action.innerText(),/Erneuern & prüfen/);
    else assert.equal(await delivery.getAttribute('href'),planner);
    assert.deepEqual(grants,['authorization_code']);
    await fits();
    const [readiness]=await Promise.all([page.waitForResponse(origin+publishing+'readiness'),action.click()]);
    assert.deepEqual(await readiness.json(),{ready:true,targetLabel:'u/studio'});
    await checkEditor();
    await page.locator('#community').fill('r/Garten');
    await page.locator('#lookup').click();
    await page.locator('#flair').waitFor();
    if (!await page.locator('#rules').isVisible()) await page.locator('#policy > summary').click();
    await page.locator('#requirements').getByText('Flair erforderlich').waitFor();
    await page.locator('#rules').getByText('Respekt').click();
    assert.ok((await page.locator('#rules').innerText()).includes('Bitte sachlich bleiben.'));
    assert.equal(await page.locator('#preview').isDisabled(),true);
    await page.locator('#flair').selectOption({label:'Blumen'});
    await page.locator('#spoiler').check();
    await fits();
    await page.locator('#preview').click();
    await page.locator('#review').waitFor();
    assert.equal(await page.locator('#post-title').textContent(),title);
    assert.equal(await page.locator('#post-text').textContent(),text);
    assert.equal(await page.locator('#post-flair').textContent(),'Blumen');
    assert.equal(await page.locator('#post-spoiler').isVisible(),true);
    assert.equal(await page.locator('#post-nsfw').isVisible(),false);
    assert.equal(submissions.length,0);
    await fits();

    const result=page.locator('#result',{hasText:'Veröffentlicht'});
    await page.locator('#publish').dblclick();
    if (loseResponse) {
      await page.locator('#check').waitFor();
      assert.equal(submissions.length,1);
      await page.locator('#check').click();
    }
    await result.waitFor();
    const receipt=new URL(page.url()).hash.slice('#receipt='.length);
    assert.match(receipt,/^[A-Za-z0-9_-]{43}$/);
    const receiptLink='/reddit-publish.html#receipt='+receipt;
    assert.equal(page.url(),origin+receiptLink);
    assert.equal(await page.locator('#remote').getAttribute('href'),remote);
    await fits();
    const [status]=await Promise.all([page.waitForResponse(origin+publishing+'status?id='+receipt),page.reload()]);
    await result.waitFor();
    const data=await status.json();
    assert.equal(data.id,receipt);
    assert.equal(data.provider,'reddit');
    assert.equal(data.state,'published');
    assert.equal(data.postId,'garten');
    assert.equal(data.channelId,'reddit');
    assert.equal(data.community,'Garten');
    assert.equal(data.remoteUrl,remote);

    await page.locator('#queue').click();
    await page.locator('a.queue-delivery-published[data-queue-delivery-channel="reddit"]').waitFor();
    assert.equal(await delivery.getAttribute('href'),receiptLink);
    await page.locator('[data-queue-mode="journal"]').click();
    const row=page.locator('.journal-row',{hasText:'r/Garten'});
    const receiptAction=row.getByRole('link',{name:'Versandbeleg'});
    assert.equal(await receiptAction.getAttribute('href'),receiptLink);
    assert.equal(await row.getByRole('link',{name:'Original'}).getAttribute('href'),remote);
    await fits();
    await receiptAction.click();
    await result.waitFor();
    assert.equal(await page.locator('#remote').getAttribute('href'),remote);
    assert.deepEqual(errors,[]);
    assert.deepEqual(submissions,[{api_type:'json',kind:'self',sr:'Garten',title,text,flair_id:flair,
      nsfw:'false',spoiler:'true',sendreplies:'true'}]);
    assert.deepEqual(grants,renew?['authorization_code','refresh_token']:['authorization_code']);
    assert.deepEqual(writes,[oauth+'start',...(renew?[oauth+'refresh']:[]),
      publishing+'source',publishing+'community',publishing+'preview',publishing+'publish']);
    console.log(width,'Reddit OAuth, queue, rules, required flair, preview, single mock submission, receipt and history pass',
      renew?'(expired grant renewed in queue, lost response recovered)':'');
  } finally { await context.close(); DB.sql.close(); }
}

const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  await check(browser,390,{editorLogin:true});
  await check(browser,390,{queueLogin:true});
  for (const width of [320,390,1440]) await check(browser,width);
}
finally { globalThis.fetch=realFetch; await browser.close(); }
