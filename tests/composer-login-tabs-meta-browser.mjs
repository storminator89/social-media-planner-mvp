// Run after npm run build. A local Worker handles the planner, both OAuth
// routes and the final preview. All external pages and API calls are fixtures.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {exampleEnv} from './setup/fixture.mjs';
import {fixtureResponse} from './oauth/linkedin-provider-fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',api='/api/providers/',planner='/api/planner/state';
const preview=api+'meta/publishing/preview',screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const captions={base:'Unsere Werkstatt öffnet am Samstag.',facebook:'Samstag ab 10 Uhr drucken wir Karten im Atelier. Kommt vorbei!',
  instagram:'Ein Kreis, zwei Farben und Papier. 🔵\n#Siebdruck #OffenesAtelier'};
const channels=['facebook','instagram'];
const studio={id:'1234',name:'Atelier Nord',tasks:['CREATE_CONTENT'],
  instagram_business_account:{id:'47890123456789012',username:'atelier.nord'}};
const permissions='instagram_business_basic,instagram_business_content_publish';
const userToken='fixture-user-credential',pageToken='fixture-page-credential',short='fixture-short-lived-credential';

async function seed({DB,BUCKET},page){
  for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const repo=new PlannerRepository(DB,{hasBucket:true});
  const jpeg=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=320;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#ffbccd';
    ctx.fillRect(0,0,320,320);
    ctx.fillStyle='#4162ad';
    ctx.beginPath();
    ctx.arc(160,160,110,0,Math.PI*2);
    ctx.fill();
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }),'base64');
  const key=owner+'/bild';
  await BUCKET.put(key,jpeg);
  await repo.addMedia(owner,{id:'bild',key,filename:'Kreis.jpg',mimeType:'image/jpeg',size:jpeg.length,altText:'Blauer Kreis'});
  await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone:'Europe/Berlin'},
    channels:channels.map(id=>({id,platform:id,name:id==='facebook'?'Facebook':'Instagram',postingSchedule:null})),
    posts:[{id:'quelle',title:'Farben',body:'Unser Farbkreis',stage:'draft',scheduleBinding:null,
      variants:[{id:'quelle-ig',channelId:'instagram',inheritsBody:true,format:'post',mediaIds:['bild']}]},
    {id:'atelier',title:'Atelier',body:'Erste Idee',stage:'draft',scheduleBinding:null,
      variants:channels.map(channelId=>({id:'atelier-'+channelId,channelId,inheritsBody:true,format:'post',mediaIds:[]}))}]});
  return repo;
}

async function graph(request,direct){
  const url=new URL(request.url),reply=payload=>fixtureResponse(url.href,payload);
  assert.equal(request.headers.get('oai-authenticated-user-id'),null);
  if(direct&&url.href==='https://api.instagram.com/oauth/access_token'){
    assert.equal(request.method,'POST');
    assert.equal((await request.formData()).get('code'),'fixture-code');
    return reply({data:[{access_token:short,user_id:'17841405793187219',permissions}]});
  }
  assert.equal(request.method,'GET');
  assert.equal(url.origin,direct?'https://graph.instagram.com':'https://graph.facebook.com');
  const params=url.searchParams;
  switch(url.pathname){
    case '/access_token':return reply({access_token:userToken,token_type:'bearer',expires_in:5183944});
    case '/v27.0/me':return reply({user_id:'17841405793187219',username:'direkt.nord'});
    case '/v26.0/oauth/access_token':
      return reply({token_type:'bearer',access_token:params.has('code')?short:userToken,expires_in:3600});
    case '/v26.0/debug_token':{
      const data={app_id:'213456',is_valid:true};
      if(params.get('input_token')===pageToken)return reply({data:{...data,type:'PAGE',profile_id:studio.id,expires_at:0}});
      assert.equal(params.get('input_token'),userToken);
      return reply({data:{...data,type:'USER',user_id:'8765',expires_at:Math.floor(Date.now()/1000)+3600,
        scopes:['pages_show_list','pages_read_engagement','pages_manage_posts','instagram_basic','instagram_content_publish']}});
    }
    case '/v26.0/me/accounts':return reply({data:[studio]});
    case '/v26.0/'+studio.id:return reply({...studio,access_token:pageToken});
    case '/v26.0/me':return reply({id:studio.id});
    default:assert.fail('Unexpected provider request '+url.pathname);
  }
}

async function compose(page,width,target,viaFacebook,changed){
  await page.goto(origin+'/#drafts');
  await page.locator('.post-card[data-post-id=atelier]').click();
  const composer=page.locator('#composer[open]'),text=composer.locator('#post-text');
  const login=composer.locator('#composer-login'),tab=id=>composer.locator('#text-tab-'+id);
  for(const id of channels){
    await composer.locator('[data-composer-account='+id+'][data-account-state=login]').waitFor({state:'attached'});
    assert.ok(await composer.locator('#composer-channels input[value='+id+']').isChecked());
  }
  assert.equal(await tab('base').getAttribute('aria-selected'),'true');
  await text.fill(captions.base);
  assert.ok(await login.isHidden());
  await tab('instagram').click();
  assert.ok(await login.isHidden(),'Instagram needs a supported image or video');
  await tab('facebook').click();
  await login.waitFor();
  assert.equal(await login.innerText(),'Speichern & mit Facebook verbinden');
  await text.fill(captions.facebook);
  await tab('base').click();
  assert.ok(await login.isHidden());
  await composer.locator('#choose-saved-image').click();
  const picker=page.locator('#saved-image-picker[open]');
  await picker.locator('[data-saved-image-id=bild]').click();
  await picker.locator('[data-saved-image-action=apply]').click();
  await picker.waitFor({state:'hidden'});
  assert.ok(await login.isHidden());
  await tab('instagram').click();
  await login.waitFor();
  assert.equal(await text.inputValue(),captions.base);
  if(!viaFacebook)await text.fill(captions.instagram);
  const instagramLabel=viaFacebook?'Speichern & Instagram über Facebook verbinden':'Speichern & mit Instagram verbinden';
  assert.equal(await login.innerText(),instagramLabel);
  await tab('base').click();
  assert.ok(await login.isHidden());
  await tab(target).click();
  await login.waitFor();
  assert.equal(await login.innerText(),target==='instagram'?instagramLabel:'Speichern & mit Facebook verbinden');
  assert.equal(await composer.locator('#review-delivery-label').textContent(),'Zum Versand');
  assert.ok(await login.evaluate(button=>{
    const tabs=document.querySelector('#variant-tabs');
    return !!(tabs.compareDocumentPosition(button)&Node.DOCUMENT_POSITION_FOLLOWING)&&
      tabs.getBoundingClientRect().bottom<=button.getBoundingClientRect().top+1&&
      [document.documentElement,button.closest('dialog'),button].every(el=>el.scrollWidth<=el.clientWidth+1);
  }),'The only login offer should follow the text tabs and fit the editor');
  if(screenshots&&width===390&&target==='instagram'&&!viaFacebook&&!changed){
    mkdirSync(screenshots,{recursive:true});
    await composer.locator('#variant-tabs').evaluate(tabs=>tabs.scrollIntoView({block:'center',behavior:'instant'}));
    await page.mouse.move(0,0);
    await page.screenshot({path:join(screenshots,'takt-editor-tab-instagram-390.png'),animations:'disabled'});
  }
  return login;
}

async function check(browser,width,target,{viaFacebook=false,changed=false}={}){
  const DB=new D1TestAdapter(),env={...exampleEnv(origin),DB,BUCKET:new R2TestAdapter()};
  if(viaFacebook)env.TAKT_INSTAGRAM_LOGIN_ENABLED='false';
  const direct=target==='instagram'&&!viaFacebook;
  const oauth=api+(direct?'instagram':'meta')+'/oauth/';
  const login=direct?'https://www.instagram.com/oauth/authorize':'https://www.facebook.com/v26.0/dialog/oauth';
  const context=await browser.newContext({locale:'de-DE',viewport:{width,height:width<=390?844:960},hasTouch:width<=390,serviceWorkers:'block'});
  context.setDefaultTimeout(9500);
  const page=await context.newPage(),errors=[],writes=[],order=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const repo=await seed(env,page);
    transport=async request=>{
      try{return await graph(request,direct);}
      catch(error){errors.push(error.message);throw error;}
    };
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      if(url.origin+path===login&&method==='GET'){
        order.push('consent');
        const params=url.searchParams,state=params.get('state');
        assert.match(state,/^[a-zA-Z0-9_-]{43}$/);
        assert.equal(params.get('redirect_uri'),origin+oauth+'callback');
        assert.equal(params.get(direct?'scope':'config_id'),direct?permissions:'765432');
        const back=origin+oauth+'callback?'+new URLSearchParams({state,code:'fixture-code'});
        return route.fulfill({contentType:'text/html',body:'<a id="allow" href="'+back+'">Zulassen</a>'});
      }
      if(url.origin!==origin){errors.push(url.origin);return route.abort();}
      if(method!=='GET'&&path.startsWith(api)){
        if(method!=='POST'||![oauth+'start',preview].includes(path)){errors.push(method+' '+path);return route.abort();}
        writes.push([path,request.postDataJSON()]);
        order.push(path===preview?'preview':'start');
      }
      const response=await worker.fetch(new Request(url,{method,headers:{...await request.allHeaders(),
        'oai-authenticated-user-id':owner},body:request.postDataBuffer()}),env);
      if(path===planner&&method==='PUT'){
        assert.equal(response.status,200);
        order.push('saved');
        if(changed)env.TAKT_INSTAGRAM_LOGIN_ENABLED='false';
      }
      if(response.status===303){
        assert.equal(path,oauth+'callback');
        const location=response.headers.get('Location');
        assert.equal(location,origin+'/meta.html?'+(direct?'instagram':'meta')+'=linked',errors.join('\n'));
        order.push('linked');
        return route.fulfill({contentType:'text/html',body:'<script>location.replace("'+location+'")</script>'});
      }
      const body=Buffer.from(await response.arrayBuffer());
      if(path==='/api/planner/revision'&&order.includes('saved'))order.push(JSON.parse(body).revision);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    });

    const action=await compose(page,width,target,viaFacebook,changed);
    assert.deepEqual(order,[]);
    await Promise.all([page.waitForResponse(r=>r.url()===origin+planner&&r.request().method()==='PUT'),
      width<=390?action.tap():action.press('Enter')]);
    const saved=await repo.load(owner);
    assert.equal(saved.revision,2);
    assert.equal(saved.posts.length,2);
    const post=saved.posts.find(item=>item.id==='atelier');
    assert.equal(post.stage,'draft');
    assert.equal(post.body,captions.base);
    assert.equal(post.variants.length,2);
    const igText=viaFacebook?captions.base:captions.instagram;
    assert.deepEqual(Object.fromEntries(post.variants.map(item=>[item.channelId,[item.body,item.inheritsBody,item.mediaIds,item.status]])),{
      facebook:[captions.facebook,false,['bild'],'draft'],instagram:[igText,viaFacebook,['bild'],'draft']
    });
    if(changed){
      await page.locator('[data-queue-connect=atelier][data-queue-delivery-channel=instagram]',{hasText:'Über Facebook verbinden'}).waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.equal(page.url(),origin+'/#queue');
      assert.deepEqual(order,['saved']);
      assert.deepEqual(writes,[]);
    }else{
      const allow=page.locator('#allow');
      await allow.waitFor();
      const start=[oauth+'start',viaFacebook?{target:'instagram'}:{}];
      assert.deepEqual(writes,[start]);
      assert.deepEqual(order,['saved',2,'start',2,'consent']);
      await allow.click();
      await page.locator('#meta-publish-status',{hasText:'Kanalvariante übernommen'}).waitFor();
      const text=target==='instagram'?igText:captions.facebook;
      assert.equal(new URL(page.url()).pathname,'/meta.html');
      assert.equal(new URL(page.url()).hash,'#planner=atelier&channel='+target+'&revision=2');
      assert.equal(await page.locator('#meta-platform').inputValue(),target);
      assert.equal(await page.locator('#meta-text').inputValue(),text);
      assert.equal(await page.locator('#meta-image').inputValue(),'bild');
      assert.ok(await page.locator('#meta-review').isHidden());
      assert.deepEqual(writes,[start]);
      await page.locator('#meta-prepare').click();
      await page.locator('#meta-review').waitFor();
      assert.equal(await page.locator('#meta-review-target').textContent(),direct?'Instagram · @direkt.nord':
        viaFacebook?'Instagram · @atelier.nord':'Facebook · Atelier Nord');
      assert.equal(await page.locator('#meta-review-text').textContent(),text);
      assert.deepEqual(writes,[start,[preview,{provider:target,text,mediaId:'bild',source:{postId:'atelier',channelId:target,revision:2}}]]);
      assert.deepEqual(await repo.load(owner),saved);
    }
    assert.equal(context.pages().length,1);
    assert.deepEqual(errors,[]);
    console.log(width,target,changed?'login route changed':direct?'direct':'Facebook Login','saved both variants without sending');
  }catch(error){
    console.error(width,target,{viaFacebook,changed,errors,order,writes});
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
  for(const width of [390,1440]){
    await check(browser,width,'instagram');
    await check(browser,width,'instagram',{viaFacebook:true});
    await check(browser,width,'facebook');
  }
  await check(browser,320,'instagram',{viaFacebook:true});
  await check(browser,390,'instagram',{changed:true});
}finally{globalThis.fetch=nativeFetch;await browser.close();}
