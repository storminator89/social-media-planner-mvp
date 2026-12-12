// Run after npm run build:worker. All browser and Worker traffic is handled in memory.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appointment,checkBlockedSchedule} from './ui/schedule-browser-support.mjs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const origin='https://planner.example',owner='alice';
const planner='/api/planner/state';
const oauth='/api/providers/pinterest/oauth/',publishing='/api/providers/pinterest/publishing/';
const scope='user_accounts:read,boards:read,boards:write,pins:read,pins:write';
const entries=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const board={id:'1234567890123456789',name:'Äpfel & Birnen',owner:{username:'studio'},privacy:'PUBLIC'};
const bookmark='next+page/2=',pinId='9876543210987654321';
const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const title='Obst im Garten',description='So schmeckt der Herbst 🍐\nRezept & Tipps',alt='Reife Birnen';
const link='https://example.net/rezept?a=1&b=2';

// The Worker captures its clock during import. Leave Chromium and the test runner on real time.
let offset=0;
const realNow=Date.now,realFetch=globalThis.fetch;
Date.now=()=>realNow()+offset;
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js').finally(()=>{Date.now=realNow;});
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});

async function reviewSavedPin(page,repository,writes,pins,fits,issue,fromEditor) {
  // The Queue also exercises a separate first variant with no Pin image or description.
  const postId='harvest',channelId='pinterest';
  const slot=issue?appointment(issue):null;
  const planned=slot?{status:'planned',...slot}:{};
  const {revision:initial}=await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},
    channels:[{id:'x',platform:'x',name:'X',postingSchedule:null},
      {id:channelId,platform:channelId,name:'Pinterest',postingSchedule:null}],
    posts:[{id:postId,title,body:'Die Ernte beginnt',stage:slot?'planned':'draft',scheduleBinding:null,...slot,variants:[
      ...fromEditor?[]:[{id:'harvest-x',channelId:'x',body:'Die Ernte beginnt',inheritsBody:true,format:'post',mediaIds:[],...planned}],
      {id:'harvest-pin',channelId,body:fromEditor?'Noch offen':description,inheritsBody:false,format:'post',mediaIds:['fruit'],...planned}
    ]}]});
  const revision=initial+(fromEditor?1:0);
  const source={postId,channelId,revision};
  await page.goto(origin+'/#queue');
  if(!slot)await page.locator('#queue-status').selectOption('draft');
  const connect=page.locator('[data-queue-connect="harvest"][data-queue-delivery-channel="pinterest"]');
  await connect.waitFor();
  assert.equal(await connect.getAttribute('data-revision'),String(initial));
  assert.deepEqual(writes,[]);
  await fits();
  if(fromEditor) {
    await page.locator('.queue-post-title[data-post-id="harvest"]').click();
    const composer=page.locator('#composer[open]');
    await composer.locator('#text-tab-pinterest').click();
    assert.equal(await composer.locator('#post-text').inputValue(),'Noch offen');
    await composer.locator('#post-text').fill(description);
    const login=composer.locator('#composer-login');
    await login.waitFor();
    assert.equal(await login.innerText(),'Speichern & mit Pinterest verbinden');
    assert.equal(await composer.locator('#composer-channels input:checked').inputValue(),channelId);
    assert.deepEqual(writes,[]);
    const [save]=await Promise.all([
      page.waitForResponse(r=>r.url()===origin+planner && r.request().method()==='PUT'),login.click()
    ]);
    assert.equal(save.status(),200);
  } else await connect.click();
  await page.locator('#allow').waitFor();
  const started=fromEditor?[planner,oauth+'start']:[oauth+'start'];
  assert.deepEqual(writes,started);
  if(fromEditor) {
    const saved=await repository.load(owner);
    assert.equal(saved.revision,revision);
    assert.deepEqual(saved.posts.map(p=>[p.id,p.stage,p.title,p.body]),[[postId,'draft',title,'Die Ernte beginnt']]);
    assert.deepEqual(saved.posts[0].variants.map(v=>[v.channelId,v.body,v.mediaIds]),[[channelId,description,['fruit']]]);
  }
  // Pinterest serves the callback document directly. It must restore the saved
  // variant in the same tab, without carrying the authorization code forward.
  const [loaded]=await Promise.all([page.waitForResponse(origin+publishing+'source'),page.locator('#allow').click()]);
  assert.deepEqual(loaded.request().postDataJSON(),{source});
  await page.locator('#editor').waitFor();
  assert.equal(page.url(),origin+'/pinterest-publish.html#planner=harvest&channel=pinterest&revision='+revision);
  assert.equal(page.context().pages().length,1);
  assert.equal(await page.locator('#target').textContent(),'@studio');
  assert.equal(await page.locator('#title').inputValue(),title);
  assert.equal(await page.locator('#description').inputValue(),description);
  assert.equal(await page.locator('#description').isEditable(),false);
  assert.equal(await page.locator('#image').getAttribute('src'),'/api/planner/media/fruit');
  await page.locator('#image').evaluate(img=>img.decode());
  assert.equal(await page.locator('#alt').inputValue(),'Obst');
  assert.equal(await page.locator('#choose-image').isVisible(),false);
  assert.equal(await page.locator('#preview').isDisabled(),true);
  assert.deepEqual(writes,[...started,publishing+'source']);
  assert.deepEqual(pins,[]);
  await fits();
  await page.locator('#choose-board').click();
  await page.locator('#more').click();
  await page.locator('#choices').getByText(board.name).click();
  const [review]=await Promise.all([page.waitForResponse(origin+publishing+'preview'),page.locator('#preview').click()]);
  assert.deepEqual(review.request().postDataJSON(),{source,boardId:board.id,title,alt:'Obst',link:null});
  await page.locator('#review').waitFor();
  assert.equal(await page.locator('#pin-image').getAttribute('src'),'/api/planner/media/fruit');
  assert.equal(await page.locator('#pin-description').textContent(),description);
  if(slot)await checkBlockedSchedule(page,review,{issue,slot,postId,provider:channelId});
  else {
    assert.ok(await page.locator('#unavailable').isHidden());
    assert.equal((await review.json()).scheduleIssue,undefined);
  }
  assert.deepEqual(writes,[...started,publishing+'source',publishing+'preview']);
  assert.deepEqual(pins,[]);
  await fits();
}

async function check(width,{fromQueue=false,fromEditor=false,issue}={}) {
  offset=0;
  const DB=new D1TestAdapter();
  const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block',timezoneId:'America/New_York'});
  try {
    for (const {tag} of entries) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const env={DB,BUCKET:new R2TestAdapter(),TAKT_SITE_ID:'fixture-site',TAKT_SITE_ORIGIN:origin,
      TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,27).toString('base64')}}),
      TAKT_PINTEREST_CLIENT_ID:'92817365',TAKT_PINTEREST_CLIENT_SECRET:'fixture-social-secret',TAKT_PINTEREST_PUBLISHING_ENABLED:'true'};
    // The first Pinterest grant lasts one minute, less than the saved slot.
    if(issue)env.TAKT_SOCIAL_SCHEDULING_ENABLED='true';
    const bytes=Buffer.from(image,'base64');
    await env.BUCKET.put(owner+'/fruit',bytes);
    const repository=new PlannerRepository(DB,{hasBucket:true});
    await repository.addMedia(owner,{id:'fruit',key:owner+'/fruit',
      filename:'Birnen.png',mimeType:'image/png',size:bytes.length,altText:'Obst'});
    const expectedScope=()=>env.TAKT_PINTEREST_PUBLISHING_ENABLED==='true'?scope:'user_accounts:read';
    const errors=[],writes=[],pins=[];
    let token,refresh,grants=0;
    globalThis.fetch=async request=>{
      const url=new URL(request.url);
      const reply=(data,status=200)=>fixtureResponse(request.url,data,{status});
      try {
        assert.equal(url.origin,'https://api.pinterest.com');
        if (url.pathname==='/v5/oauth/token') {
          const form=new URLSearchParams(await request.text());
          if (form.get('grant_type')==='refresh_token') {
            assert.equal(form.get('refresh_token'),refresh);
            assert.equal(form.get('scope'),scope);
          } else assert.equal(form.get('code'),'fixture-code');
          token='fixture-access-'+(++grants);
          refresh='fixture-refresh-'+grants;
          return reply({access_token:token,token_type:'bearer',expires_in:grants===1?60:3600,
            refresh_token:refresh,refresh_token_expires_in:100000,scope:expectedScope()});
        }
        assert.equal(request.headers.get('Authorization'),'Bearer '+token);
        switch(request.method+' '+url.pathname){
          case 'GET /v5/user_account':return reply({id:'123',username:'studio'});
          case 'GET /v5/boards':
            if (!url.searchParams.has('bookmark')) return reply({items:[
              {...board,id:'200',name:'Rezepte'},{...board,id:'201',name:'Geheim',privacy:'SECRET'}
            ],bookmark});
            assert.equal(url.searchParams.get('bookmark'),bookmark);
            return reply({items:[board],bookmark:null});
          case 'GET /v5/boards/'+board.id:return reply(board);
          case 'POST /v5/pins':
            pins.push(await request.json());
            return reply({id:pinId,board_id:board.id},201);
          default:assert.fail('Unexpected Pinterest path '+url.pathname);
        }
      } catch(error) { errors.push(error.message); throw error; }
    };

    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if (url.origin==='https://www.pinterest.com') {
        assert.equal(url.pathname,'/oauth/');
        assert.equal(url.searchParams.get('scope'),expectedScope());
        assert.equal(url.searchParams.get('redirect_uri'),origin+oauth+'callback');
        const target=origin+oauth+'callback?state='+url.searchParams.get('state')+'&code=fixture-code';
        return route.fulfill({status:200,contentType:'text/html',body:'<a href="'+target+'" id="allow">Allow</a>'});
      }
      if (url.origin!==origin) { errors.push(url.origin); return route.abort(); }
      if (request.method()!=='GET') writes.push(url.pathname);
      const response=await worker.fetch(new Request(url,{method:request.method(),
        headers:{...await request.allHeaders(),'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });
    const card=page.locator('.connection-card[aria-labelledby="connection-pinterest"]');
    const publisher=card.getByRole('link',{name:'Versand öffnen'});
    async function login(){
      await card.getByText('Mit Pinterest verbinden').click();
      await page.locator('#allow').click();
      await card.getByText(/Verbunden · @studio/).waitFor();
      assert.equal(page.url(),origin+'/#connections');
    }
    const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    if (fromQueue || fromEditor) {
      await reviewSavedPin(page,repository,writes,pins,fits,issue,fromEditor);
      if(issue||fromEditor)assert.deepEqual(DB.sql.prepare('SELECT state FROM pinterest_publications').all().map(row=>row.state),['review']);
      assert.equal(grants,1);
      assert.deepEqual(errors,[]);
      console.log(width,'Pinterest',fromEditor?'editor':'Queue','login, saved Pin image and explicit review without publication passed',issue??'draft');
      return;
    }
    await page.goto(origin+'/#connections');
    await card.getByText('Profil und Pins').waitFor();
    await login();
    assert.equal(await publisher.getAttribute('href'),'/pinterest-publish.html');
    await fits();
    offset=61000;
    await page.reload();
    await card.getByRole('button',{name:'Erneuern & öffnen'}).waitFor();
    assert.equal(await publisher.count(),0);
    await card.getByRole('button',{name:'Erneuern & öffnen'}).click();
    await page.waitForURL(origin+'/pinterest-publish.html');
    assert.equal(writes.filter(path=>path===oauth+'refresh').length,1);
    await page.locator('#editor').waitFor();
    assert.equal(await page.locator('#target').textContent(),'@studio');
    assert.equal(await page.locator('#preview').isDisabled(),true);
    await page.locator('#choose-image').click();
    await page.locator('#choices').getByText('Birnen.png').click();
    assert.equal(await page.locator('#alt').inputValue(),'Obst');
    await page.locator('#choose-board').click();
    await page.locator('#choices').getByText('Rezepte').waitFor();
    assert.equal(await page.locator('#choices').getByText('Geheim').count(),0);
    await page.locator('#more').click();
    await page.locator('#search').fill('birnen');
    await page.locator('#choices').getByText(board.name).click();
    await page.locator('#title').fill(title);
    await page.locator('#description').fill(description);
    await page.locator('#alt').fill(alt);
    await page.locator('#link').fill('http://example.net');
    assert.equal(await page.locator('#preview').isDisabled(),true);
    await page.locator('#link').fill(link);
    await fits();
    await page.locator('#preview').click();
    await page.locator('#review').waitFor();
    assert.equal(await page.locator('#pin-title').textContent(),title);
    assert.equal(await page.locator('#pin-description').textContent(),description);
    assert.equal(await page.locator('#pin-image').getAttribute('alt'),alt);
    await page.locator('#pin-image').evaluate(img=>img.decode());
    assert.equal(await page.locator('#pin-link bdi').textContent(),link);
    assert.equal(await page.locator('#schedule').isVisible(),false);
    assert.equal(pins.length,0);
    await fits();
    await page.locator('#publish').click();
    const result=page.locator('#result',{hasText:'Veröffentlicht'});
    await result.waitFor();
    const receipt=new URL(page.url()).hash.slice('#receipt='.length);
    assert.match(receipt,/^[A-Za-z0-9_-]{43}$/);
    const status=page.waitForResponse(origin+publishing+'status?id='+receipt);
    await page.reload();
    await result.waitFor();
    const data=await (await status).json();
    assert.equal(data.id,receipt);
    assert.equal(data.provider,'pinterest');
    assert.equal(data.state,'published');
    assert.equal(data.boardName,board.name);
    assert.equal(data.remoteUrl,'https://www.pinterest.com/pin/'+pinId+'/');
    assert.equal(await page.locator('#remote').getAttribute('href'),data.remoteUrl);
    assert.deepEqual(pins,[{board_id:board.id,title,description,alt_text:alt,link,
      media_source:{source_type:'image_base64',content_type:'image/png',data:image}}]);
    await fits();
    await page.getByRole('link',{name:'Konten'}).click();
    await publisher.waitFor();
    await card.locator('[data-account-toggle]').click();
    const disconnect=card.locator('[data-social-action="pinterest-disconnect"]');
    await disconnect.click();
    assert.equal(await publisher.count(),0);
    await page.keyboard.press('Escape');
    assert.equal(await disconnect.evaluate(e=>document.activeElement===e),true);
    await disconnect.click();
    await card.locator('[data-social-action="pinterest-confirm"]').click();
    await card.getByText('Mit Pinterest verbinden').waitFor();
    env.TAKT_PINTEREST_PUBLISHING_ENABLED='false';
    await page.reload();
    await card.getByText('Nur Profilzugriff').waitFor();
    await login();
    await card.getByText('Verbunden · @studio · Nur Profilzugriff').waitFor();
    assert.equal(await publisher.count(),0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[oauth+'start',oauth+'refresh',publishing+'preview',publishing+'publish',oauth+'disconnect',oauth+'start']);
    console.log(width,'Pinterest OAuth, refresh, board search, image, preview, mock publication, receipt, disconnect and profile-only pass');
  } finally { await context.close(); DB.sql.close(); }
}

try {
  await check(390,{fromEditor:true});
  for (const width of [320,390,1440]) {
    await check(width);
    await check(width,{fromQueue:true});
    await check(width,{fromQueue:true,issue:'access_expires'});
  }
} finally { globalThis.fetch=realFetch; await browser.close(); }
