// Run after npm run build. Neither the browser nor the bundled Worker can contact a live provider.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const site='https://planner.example',issuer='https://bsky.social',owner='alice';
const pds='https://shimeji.us-east.host.bsky.network',did='did:plc:abcdefghijklmnopqrstuvwx',handle='takt-testing.bsky.social';
const oauth='/api/providers/bluesky/oauth/',publishing='/api/providers/bluesky/publishing/';
const client=site+'/bluesky-client-metadata.json',callback=site+oauth+'callback';
const pushed='urn:ietf:params:oauth:request_uri:req-123abc',scope='atproto repo:app.bsky.feed.post?action=create blob:image/*';
const link='https://garten.example/ideen',text='Stadtgarten 🌱 '+link,alt='Garten am Morgen';
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGMoj1wBRAwQCgAoagXh54gxYgAAAABJRU5ErkJggg==','base64');
const blobRef='bafkreidtqltfu3e44brw2vbv5v3m74km47gyjqy7bxjpawiijolw4sornm';
const hash=value=>createHash('sha256').update(value).digest('base64url');
const decode=value=>JSON.parse(Buffer.from(value,'base64url').toString());
const entries=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);

// Change the clock captured by the Worker at import without changing Playwright's own timers.
const realNow=Date.now,realFetch=globalThis.fetch;
let offset=0;
Date.now=()=>realNow()+offset;
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js').finally(()=>{Date.now=realNow;});

async function seed(DB,BUCKET) {
  for (const {tag} of entries) DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repository=new PlannerRepository(DB,{hasBucket:true});
  await BUCKET.put('alice/image',image);
  await repository.addMedia(owner,{id:'image',key:'alice/image',filename:'garten.png',mimeType:'image/png',size:image.length,altText:alt});
  const timezone='Europe/Berlin',scheduledAt=new Date(Math.floor(Date.now()/60000)*60000+86400000).toISOString();
  return repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:'bluesky',platform:'bluesky',name:'Bluesky',postingSchedule:null}],
    posts:[{id:'garten',title:'Garten',body:'Gemeinsamer Text',stage:'planned',scheduleBinding:null,timezone,scheduledAt,
      variants:[{id:'garten-variant',channelId:'bluesky',body:text,inheritsBody:false,format:'post',status:'planned',
        scheduledAt,timezone,mediaIds:['image']}]}]});
}

function provider() {
  let state,challenge,publicKey,token='fixture-bluesky-access';
  const actions=[],posts=[],proofs=new Set();
  async function serve(req) {
    const url=new URL(req.url);
    const reply=(body,status=200,headers={})=>{
      const response=Response.json(body,{status,headers});
      Object.defineProperty(response,'url',{value:req.url});
      return response;
    };
    assert.equal(req.credentials,'omit');
    assert.equal(req.redirect,'manual');
    assert.equal(req.headers.get('Cookie'),null);
    assert.equal(req.headers.get('oai-authenticated-user-id'),null);
    if (req.method==='GET') {
      assert.equal(req.headers.get('Authorization'),null);
      assert.equal(req.headers.get('DPoP'),null);
      if (req.url===issuer+'/.well-known/oauth-authorization-server') {
        return reply({issuer,authorization_endpoint:issuer+'/oauth/authorize',token_endpoint:issuer+'/oauth/token',
          pushed_authorization_request_endpoint:issuer+'/oauth/par',scopes_supported:['atproto'],code_challenge_methods_supported:['S256'],
          dpop_signing_alg_values_supported:['ES256'],token_endpoint_auth_methods_supported:['none'],
          authorization_response_iss_parameter_supported:true,require_pushed_authorization_requests:true});
      }
      if (req.url==='https://plc.directory/'+did) {
        return reply({id:did,alsoKnownAs:['at://'+handle],service:[{type:'AtprotoPersonalDataServer',id:'#atproto_pds',serviceEndpoint:pds}]},
          200,{'Content-Type':'application/did+ld+json; charset=utf-8'});
      }
      if (req.url===pds+'/.well-known/oauth-protected-resource') return reply({resource:pds,authorization_servers:[issuer]});
      if (url.origin+url.pathname==='https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile') {
        assert.equal(url.searchParams.get('actor'),did);
        return reply({did,handle});
      }
      assert.equal(req.url,issuer+'/xrpc/com.atproto.identity.resolveHandle?handle='+handle);
      return reply({did});
    }
    assert.equal(req.method,'POST');
    const [header,body,signature]=req.headers.get('DPoP').split('.');
    const {jwk,typ,alg}=decode(header),claims=decode(body);
    assert.deepEqual([typ,alg,claims.htu,claims.htm],['dpop+jwt','ES256',req.url,'POST']);
    assert.ok(!proofs.has(claims.jti));
    proofs.add(claims.jti);
    publicKey??=jwk;
    assert.deepEqual(jwk,publicKey);
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,Buffer.from(signature,'base64url'),Buffer.from(header+'.'+body)));
    if (url.origin===issuer) {
      assert.equal(req.headers.get('Authorization'),null);
      const params=new URLSearchParams(await req.text());
      assert.equal(params.get('client_id'),client);
      const headers={'DPoP-Nonce':'issuer-nonce'};
      if (!claims.nonce) {
        assert.equal(url.pathname,'/oauth/par');
        return reply({error:'use_dpop_nonce'},400,headers);
      }
      assert.equal(claims.nonce,'issuer-nonce');
      if (url.pathname==='/oauth/par') {
        assert.equal(params.get('scope'),scope);
        assert.equal(params.get('redirect_uri'),callback);
        assert.equal(params.get('code_challenge_method'),'S256');
        state=params.get('state');
        challenge=params.get('code_challenge');
        actions.push('par');
        return reply({request_uri:pushed,expires_in:300},201,headers);
      }
      assert.equal(url.pathname,'/oauth/token');
      const grant=params.get('grant_type');
      if (grant==='refresh_token') {
        assert.equal(params.get('refresh_token'),'fixture-bluesky-refresh');
        token='fixture-bluesky-rotated';
      } else {
        assert.equal(grant,'authorization_code');
        assert.equal(params.get('code'),'approved');
        assert.equal(hash(params.get('code_verifier')),challenge);
      }
      actions.push(grant);
      return reply({access_token:token,scope,sub:did,token_type:'DPoP',expires_in:120,
        refresh_token:grant==='refresh_token'?'fixture-bluesky-next':'fixture-bluesky-refresh'},200,headers);
    }
    assert.equal(url.origin,pds);
    assert.equal(claims.ath,hash(token));
    assert.equal(req.headers.get('Authorization'),'DPoP '+token);
    const headers={'DPoP-Nonce':'resource-nonce'};
    if (!claims.nonce) return reply({error:'InvalidToken'},401,{...headers,'WWW-Authenticate':'DPoP error="use_dpop_nonce"'});
    assert.equal(claims.nonce,'resource-nonce');
    if (url.pathname==='/xrpc/com.atproto.repo.uploadBlob') {
      assert.equal(req.headers.get('Content-Type'),'image/png');
      assert.deepEqual(Buffer.from(await req.arrayBuffer()),image);
      actions.push('image');
      return reply({blob:{$type:'blob',mimeType:'image/png',size:image.length,ref:{$link:blobRef}}},200,headers);
    }
    assert.equal(url.pathname,'/xrpc/com.atproto.repo.createRecord');
    const {repo,collection,record,rkey}=await req.json();
    assert.equal(repo,did);
    assert.equal(collection,'app.bsky.feed.post');
    assert.equal(record.text,text);
    assert.equal(record.embed.images[0].alt,alt);
    assert.equal(record.embed.images[0].image.ref.$link,blobRef);
    const [facet]=record.facets;
    assert.equal(facet.features[0].uri,link);
    assert.equal(Buffer.from(text).subarray(facet.index.byteStart,facet.index.byteEnd).toString(),link);
    actions.push('post');
    posts.push('https://bsky.app/profile/'+did+'/post/'+rkey);
    return reply({uri:'at://'+did+'/app.bsky.feed.post/'+rkey,cid:'bafyreib3kfkibixq4ltu6t77az4mcnkkt7y5lvqtb65ektrz7jgakdr6ey'},200,headers);
  }
  return {serve,actions,posts,get state(){return state;}};
}

async function check(browser,width,{queueLogin=false,composerLogin=false,direct=''}={}) {
  offset=0;
  const DB=new D1TestAdapter(),BUCKET=new R2TestAdapter();
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  context.setDefaultTimeout(7500);
  try {
    const {revision}=await seed(DB,BUCKET);
    const env={DB,BUCKET,TAKT_BLUESKY_SITE_ORIGIN:site,TAKT_BLUESKY_OAUTH_ENABLED:'true',TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED:'true',
      TAKT_BLUESKY_KEYRING_JSON:JSON.stringify({activeKeyId:'main',keys:{main:Buffer.alloc(32,12).toString('base64')}})};
    if (direct==='missing') delete env.TAKT_BLUESKY_OAUTH_ENABLED;
    if (direct==='profile') delete env.TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED;
    const service=provider(),writes=[],errors=[],providerRequests=[],reads=[];
    const plannerState='/api/planner/state';
    let saved=false;
    globalThis.fetch=async request=>{
      providerRequests.push(request.url);
      if (composerLogin && !saved) errors.push('Bluesky request before saving the draft');
      try { return await service.serve(request); }
      catch (error) { errors.push(error.message); throw error; }
    };
    const recovery=width===390 && !queueLogin && !composerLogin && !direct;
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if (url.origin===issuer) {
        assert.equal(url.pathname,'/oauth/authorize');
        assert.deepEqual(Object.fromEntries(url.searchParams),{client_id:client,request_uri:pushed});
        assert.match(service.state,/^[A-Za-z0-9_-]{43}$/);
        const target=result=>callback+'?'+new URLSearchParams({state:service.state,iss:issuer,...result});
        return route.fulfill({status:200,contentType:'text/html',body:
          '<a href="'+target({code:'approved'})+'" id="allow">Allow</a><a href="'+target({error:'access_denied'})+'" id="deny">Cancel</a>'});
      }
      if (url.origin!==site) { errors.push(url.origin); return route.abort(); }
      if (req.method()!=='GET') writes.push(url.pathname);
      else if (url.pathname.startsWith('/api/')) reads.push(url.pathname);
      if (url.pathname===oauth+'start') assert.deepEqual(req.postDataJSON(),{});
      const response=await worker.fetch(new Request(url,{method:req.method(),headers:{...await req.allHeaders(),
        'oai-authenticated-user-id':owner},body:req.postDataBuffer()}),env);
      if (url.pathname===plannerState && req.method()==='PUT' && response.status===200) saved=true;
      if (response.status===303) {
        assert.equal(url.href.split('?')[0],callback);
        const location=response.headers.get('Location');
        assert.equal(location,site+'/?bluesky='+(direct==='cancelled'?'cancelled':'linked')+'#connections');
        // Playwright intercepts only the first URL in a redirect chain.
        return route.fulfill({status:200,contentType:'text/html',headers:{'Set-Cookie':response.headers.get('Set-Cookie')},
          body:'<script>location.replace("'+location+'")</script>'});
      }
      if (recovery && url.pathname===publishing+'publish' && response.ok) return route.abort('connectionreset');
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });

    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    const card=page.locator('.connection-card[aria-labelledby="connection-bluesky"]');
    const delivery=page.locator('a[data-queue-delivery-channel="bluesky"]');
    const standalone='/bluesky-publish.html';
    const planner=standalone+'#planner=garten&channel=bluesky&revision='+revision;
    const login=page.locator('#bluesky-connect'),setup=page.locator('#bluesky-setup');
    if (composerLogin) {
      const caption='Morgen pflanzen wir im Stadtgarten 🌱';
      await page.goto(site+'/#drafts');
      await page.locator('.create-post[data-action=new-draft]').click();
      const editor=page.locator('#composer[open]'),connect=editor.locator('#composer-login');
      await editor.locator('[data-composer-account=bluesky][data-account-state=login]').waitFor({state:'attached'});
      assert.ok(await connect.isHidden());
      await editor.locator('#composer-channels input[value=bluesky]').check();
      await editor.locator('#post-text').fill(caption);
      assert.equal(await editor.locator('#composer-channels input:checked').inputValue(),'bluesky');
      await connect.waitFor();
      assert.match(await connect.innerText(),/Speichern.*Bluesky/i);
      await fits();
      assert.deepEqual(writes,[]);
      assert.deepEqual(providerRequests,[]);
      assert.deepEqual(service.actions,[]);
      await connect.click();
      await page.locator('#allow').waitFor();
      assert.equal(new URL(page.url()).origin,issuer);
      assert.deepEqual(writes,[plannerState,oauth+'start']);
      assert.deepEqual(service.actions,['par']);
      const stored=await new PlannerRepository(DB,{hasBucket:true}).load(owner);
      assert.equal(stored.revision,revision+1);
      assert.equal(stored.posts.length,2);
      const draft=stored.posts.find(post=>post.id!=='garten');
      assert.equal(draft.stage,'draft');
      assert.equal(draft.body,caption);
      assert.deepEqual(draft.variants.map(item=>[item.channelId,item.body,item.status]),[['bluesky',caption,'draft']]);
      const [preview]=await Promise.all([
        page.waitForResponse(site+publishing+'preview'),page.locator('#allow').click()
      ]);
      assert.deepEqual(preview.request().postDataJSON(),{source:{postId:draft.id,channelId:'bluesky',revision:stored.revision}});
      await page.locator('#bluesky-review').waitFor();
      assert.equal(page.url(),site+standalone+'#planner='+draft.id+'&channel=bluesky&revision='+stored.revision);
      assert.equal(await page.locator('#bluesky-review-text').textContent(),caption);
      assert.equal(await page.locator('#bluesky-target').textContent(),'@'+handle+' · Öffentlich');
      assert.ok(await page.locator('#bluesky-send').isEnabled());
      await fits();
      assert.equal(context.pages().length,1);
      assert.deepEqual(service.actions,['par','authorization_code']);
      assert.deepEqual(writes,[plannerState,oauth+'start',publishing+'preview']);
      assert.deepEqual(service.posts,[]);
      assert.deepEqual(errors,[]);
      console.log(width,'Bluesky editor saves before PAR, then returns to the saved preview without sending');
      return;
    }
    if (queueLogin || direct) {
      const connect=direct?login:page.locator('[data-queue-connect="garten"][data-queue-delivery-channel="bluesky"]');
      if (direct) {
        const location=site+(direct==='standalone'?standalone:planner);
        const disabled=direct==='missing' || direct==='profile';
        await page.goto(location);
        await (disabled?setup:login).waitFor();
        assert.equal(page.url(),location);
        assert.ok(reads.includes(publishing+'readiness'));
        assert.ok(reads.includes(oauth+'readiness'));
        assert.ok(await page.locator('#bluesky-review').isHidden());
        assert.ok(await page.locator('#bluesky-editor').isHidden());
        if (disabled) {
          assert.ok(await login.isHidden());
          assert.match(await setup.getAttribute('href'),/\/docs\/bluesky-login\.md/);
          assert.match(await page.locator('#bluesky-message').innerText(),
            direct==='profile'?/Versandfreigabe/:/nicht eingerichtet/);
          await fits();
          assert.deepEqual(writes,[]);
          assert.deepEqual(providerRequests,[]);
          assert.deepEqual(errors,[]);
          console.log(width,'Bluesky',direct,'configuration shows setup without starting OAuth');
          return;
        }
        assert.match(await login.innerText(),/Mit Bluesky verbinden/);
        assert.ok(await setup.isHidden());
      } else {
        await page.goto(site+'/#queue');
        await connect.waitFor();
        assert.equal(await connect.getAttribute('data-revision'),String(revision));
        assert.match(await connect.innerText(),/Verbinden & prüfen/);
      }
      assert.deepEqual(writes,[]);
      assert.deepEqual(providerRequests,[]);
      await fits();
      const before=reads.filter(path=>path===oauth+'readiness').length;
      if (direct==='recheck') {
        // The administrator disabled posting after the page loaded. An old button cannot start OAuth.
        delete env.TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED;
        await connect.click();
        const recheck=page.locator('#bluesky-recheck');
        await recheck.waitFor();
        assert.ok(await login.isHidden());
        assert.equal(page.url(),site+planner);
        assert.equal(reads.filter(path=>path===oauth+'readiness').length,before+1);
        env.TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED='true';
        await recheck.click();
        await login.waitFor();
        assert.ok(await recheck.isHidden());
        assert.equal(page.url(),site+planner);
        assert.deepEqual(writes,[]);
        assert.deepEqual(providerRequests,[]);
        assert.deepEqual(errors,[]);
        console.log(width,'Bluesky configuration changed, explicit retry restores the login button without starting OAuth');
        return;
      }
      await connect.click();
      await page.locator('#allow').waitFor();
      assert.equal(reads.filter(path=>path===oauth+'readiness').length,before+1);
      assert.deepEqual(writes,[oauth+'start']);
      assert.deepEqual(service.actions,['par']);
      if (direct==='cancelled' || direct==='stale' || direct==='standalone') {
        if (direct==='cancelled') {
          await page.locator('#deny').click();
          await card.getByText('Anmeldung abgebrochen.').waitFor();
          await card.getByText('Mit Bluesky verbinden').waitFor();
          assert.equal(page.url(),site+'/#connections');
        } else if (direct==='stale') {
          // A separate planner session edits the variant while the user is at Bluesky.
          const repository=new PlannerRepository(DB,{hasBucket:true});
          const saved=await repository.load(owner);
          saved.posts[0].variants[0].body='Der Stadtgarten wurde neu angelegt.';
          const changed=await repository.save(owner,saved);
          await page.locator('#allow').click();
          await page.waitForURL(site+'/#queue');
          await page.locator('#toast-text',{hasText:'Beitrag oder Plan geändert'}).waitFor();
          await delivery.waitFor();
          assert.equal(await delivery.getAttribute('href'),planner.replace('revision='+revision,'revision='+changed.revision));
          assert.equal(page.url(),site+'/#queue');
        } else {
          await page.locator('#allow').click();
          await page.locator('#bluesky-editor').waitFor();
          assert.equal(page.url(),site+standalone);
          assert.equal(await page.locator('#bluesky-message').textContent(),'@'+handle);
          assert.equal(await page.locator('#bluesky-text').inputValue(),'');
          assert.ok(await page.locator('#bluesky-preview').isDisabled());
          assert.ok(await login.isHidden());
          // A replay of the landing URL must not reopen the editor.
          await page.goto(site+'/?bluesky=linked#connections');
          await card.getByText('Verbunden · @'+handle).waitFor();
          assert.equal(page.url(),site+'/#connections');
        }
        assert.equal(context.pages().length,1);
        assert.deepEqual(writes,[oauth+'start']);
        assert.deepEqual(service.actions,direct==='cancelled'?['par']:['par','authorization_code']);
        assert.deepEqual(service.posts,[]);
        assert.deepEqual(errors,[]);
        console.log(width,'Bluesky direct login',direct,'without preview or sending');
        return;
      }
      const [preview]=await Promise.all([
        page.waitForResponse(site+publishing+'preview'),page.locator('#allow').click()
      ]);
      assert.deepEqual(preview.request().postDataJSON(),{source:{postId:'garten',channelId:'bluesky',revision}});
    } else {
      await page.goto(site+'/#connections');
      await card.getByText('Mit Bluesky verbinden').click();
      await page.locator('#allow').click();
      await card.getByText('Verbunden · @'+handle).waitFor();
      assert.equal(page.url(),site+'/#connections');
      assert.equal(await card.getByRole('link',{name:'Versand öffnen'}).getAttribute('href'),'/bluesky-publish.html');
      await fits();

      await page.goto(site+'/#queue');
      assert.equal(await delivery.getAttribute('href'),planner);
      await delivery.click();
    }
    await page.locator('#bluesky-review').waitFor();
    assert.equal(page.url(),site+planner);
    assert.equal(await page.locator('#bluesky-target').textContent(),'@'+handle+' · Öffentlich');
    assert.equal(await page.locator('#bluesky-review-text').textContent(),text);
    const photo=page.locator('#bluesky-review-images img');
    assert.equal(await photo.getAttribute('alt'),alt);
    await photo.evaluate(element=>element.decode());
    assert.deepEqual(service.actions,['par','authorization_code']);
    await fits();
    if (queueLogin || direct) {
      assert.equal(context.pages().length,1);
      assert.ok(await login.isHidden());
      assert.ok(await setup.isHidden());
      assert.equal(await page.locator('#bluesky-send').isEnabled(),true);
      await page.locator('#bluesky-edit').click();
      await page.locator('#bluesky-editor').waitFor();
      assert.equal(await page.locator('#bluesky-text').inputValue(),text);
      assert.equal(await page.locator('#bluesky-selection img').getAttribute('alt'),alt);
      if (direct && width===320) {
        // After the complete session expires the account can be reconnected, never silently replaced.
        offset=15*86400000;
        await page.reload();
        await login.waitFor();
        assert.match(await login.innerText(),/Erneut verbinden/);
        assert.ok(await setup.isHidden());
        assert.ok(await page.locator('#bluesky-review').isHidden());
        assert.deepEqual(service.actions,['par','authorization_code']);
        await fits();
      }
      assert.deepEqual(writes,[oauth+'start',publishing+'preview']);
      assert.deepEqual(service.posts,[]);
      assert.deepEqual(errors,[]);
      console.log(width,'Bluesky',direct?'direct':'queue','login restores the saved review and editable variant without sending');
      return;
    }
    if (recovery) offset=125000;
    await page.locator('#bluesky-send').evaluate(button=>{button.click();button.click();});
    if (recovery) {
      await page.locator('#bluesky-check').click();
      assert.equal(service.posts.length,1);
    }
    const original=page.locator('#bluesky-remote');
    await original.waitFor();
    assert.equal(service.posts.length,1);
    assert.equal(await original.getAttribute('href'),service.posts[0]);
    assert.deepEqual(service.actions,['par','authorization_code',...(recovery?['refresh_token']:[]),'image','post']);
    const receiptLink=new URL(page.url()).pathname+new URL(page.url()).hash;
    assert.match(receiptLink,/^\/bluesky-publish\.html#receipt=[A-Za-z0-9_-]{43}$/);
    await fits();
    await page.reload();
    await original.waitFor();
    assert.equal(await original.getAttribute('href'),service.posts[0]);
    await page.goto(site+'/#queue');
    await page.locator('a.queue-delivery-published[data-queue-delivery-channel="bluesky"]').waitFor();
    assert.equal(await delivery.getAttribute('href'),receiptLink);
    await page.locator('[data-queue-mode="journal"]').click();
    const row=page.locator('.journal-row',{hasText:'@'+handle});
    assert.equal(await row.getByRole('link',{name:'Bluesky-Beleg'}).getAttribute('href'),receiptLink);
    assert.equal(await row.getByRole('link',{name:'Original'}).getAttribute('href'),service.posts[0]);
    await fits();

    await page.goto(site+'/#connections');
    await card.getByText('Verbunden · @'+handle).waitFor();
    await card.locator('[data-account-toggle="bluesky"]').click();
    await card.locator('[data-social-action="bluesky-disconnect"]').click();
    await card.locator('[data-social-action="bluesky-confirm"]').click();
    await card.getByText('Mit Bluesky verbinden').waitFor();
    const readinessReads=reads.filter(path=>path===oauth+'readiness').length;
    await page.goto(site+receiptLink);
    await original.waitFor();
    assert.equal(await original.getAttribute('href'),service.posts[0]);
    assert.equal(await page.locator('#bluesky-new').isVisible(),false);
    assert.ok(await login.isHidden());
    assert.equal(reads.filter(path=>path===oauth+'readiness').length,readinessReads);
    assert.deepEqual(writes,[oauth+'start',publishing+'preview',publishing+'publish',oauth+'disconnect']);
    assert.equal(service.posts.length,1);
    assert.deepEqual(errors,[]);
    console.log(width,'Bluesky OAuth, queue, image, DPoP, mock publication, receipt and disconnect passed',
      recovery?'(token rotation and lost response recovered)':'');
  } finally { await context.close(); DB.sql.close(); }
}

const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  await check(browser,390,{composerLogin:true});
  for (const width of [320,1440]) await check(browser,width,{direct:'planner'});
  await check(browser,320,{direct:'missing'});
  for (const direct of ['profile','recheck','cancelled','stale','standalone']) await check(browser,390,{direct});
  await check(browser,390,{queueLogin:true});
  for (const width of [320,390,1440]) await check(browser,width);
}
finally { globalThis.fetch=realFetch; await browser.close(); }
