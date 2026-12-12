// Run after npm run build. A local Worker persists the draft, its channel
// variants and a stored image. No external requests or provider writes.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {exampleEnv} from './setup/fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const owner='alice',origin='https://planner.example',planner='/api/planner/state',timezone='Europe/Berlin';
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const channels=['facebook','instagram'],altText='Blauer Kreis auf rosa Papier';
// The planner refreshes updatedAt on every saved post, including unrelated ones.
const contents=({updatedAt,...post})=>post;
const captions={base:'Am Samstag ist unser Atelier geöffnet.',facebook:'Samstag ab 10 Uhr drucken wir Karten im Atelier.',
  instagram:'Ein Kreis, zwei Farben und Papier. 🔵\n#Siebdruck #OffenesAtelier'};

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
  const key=owner+'/bild';
  await BUCKET.put(key,jpeg);
  await repo.addMedia(owner,{id:'bild',key,filename:'Kreis.jpg',mimeType:'image/jpeg',size:jpeg.length,altText});
  await repo.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
    channels:channels.map(id=>({id,platform:id,name:id==='facebook'?'Facebook':'Instagram',postingSchedule:null})),
    posts:[
      {id:'poster',title:'Kreis',body:'Vorlage für die Ausstellung',stage:'draft',scheduleBinding:null,
        variants:[{id:'poster-fb',channelId:'facebook',inheritsBody:true,format:'post',mediaIds:['bild']}]},
      {id:'atelier',title:'Offene Druckwerkstatt',body:captions.base,stage:'draft',scheduleBinding:null,
        variants:channels.map(channelId=>({id:'atelier-'+channelId,channelId,body:captions[channelId],inheritsBody:false,
          format:'post',mediaIds:[]}))}
    ]});
  return repo;
}

async function check(browser,width,scenario,channel){
  const DB=new D1TestAdapter(),env={...exampleEnv(origin),DB,BUCKET:new R2TestAdapter()};
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,
    viewport:{width,height:width<500?844:960},serviceWorkers:'block'});
  context.setDefaultTimeout(12000);
  const page=await context.newPage(),errors=[],saves=[],release=Promise.withResolvers();
  const fresh=scenario==='new',conflict=scenario==='conflict',unchanged=scenario==='unchanged';
  const other=channels.find(id=>id!==channel),text={...captions};
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const repo=await seed(env,page),original=await repo.load(owner);
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
      if(url.origin!==origin){errors.push(url.origin);return route.abort();}
      if(method==='PUT'&&path===planner){
        saves.push(req.postDataJSON().revision);
        if(!unchanged&&saves.length===1)await release.promise;
      }else if(method!=='GET'&&!path.startsWith('/api/planner/workspaces/')){
        errors.push(method+' '+path);return route.abort();
      }
      const res=await worker.fetch(new Request(url,{method,headers:{...await req.allHeaders(),
        'oai-authenticated-user-id':owner},body:req.postDataBuffer()}),env);
      return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
    });

    const composer=page.locator('#composer[open]'),field=composer.locator('#post-text');
    const shortcut=composer.locator('#variant-media'),dialog=page.locator('#channel-media-dialog[open]');
    const target=dialog.locator('#channel-media-target'),image=dialog.locator('.channel-media-list img');
    const action=name=>dialog.locator('[data-channel-media-action="'+name+'"]');
    const tab=id=>composer.locator('#variant-tabs [data-text-target="'+id+'"]');
    const input=id=>composer.locator('#composer-channels input[value="'+id+'"]');
    const existing=id=>page.locator('[data-post-id="'+id+'"]:visible').first();
    const fits=async locator=>assert.ok(await locator.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
      document.documentElement.scrollWidth<=innerWidth),'Unexpected horizontal overflow');
    const capture=async name=>{
      if(!screenshots||!(fresh||unchanged))return;
      mkdirSync(screenshots,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      await page.mouse.move(0,0);
      await page.screenshot({path:join(screenshots,'takt-media-direct-'+name+'-'+width+'.png'),animations:'disabled'});
    };
    const checkTab=async id=>{
      assert.equal(await tab(id).getAttribute('aria-selected'),'true');
      assert.equal(await field.inputValue(),text[id]);
    };
    await page.goto(origin+'/#drafts');
    await page.locator('body[data-planner-view=drafts]').waitFor();
    if(fresh){
      await page.locator('.create-post[data-action=new-draft]').click();
      await field.fill(text.base);
      await input(other).check();
      await tab(other).click();
      await field.fill(text[other]);
      assert.ok(await shortcut.isHidden(),'Single channel');
      await tab('base').click();
      await input(channel).check();
    }else await existing('atelier').click();
    await checkTab('base');
    assert.ok(await shortcut.isHidden(),'Base text');
    await tab(channel).click();
    if(fresh)await field.fill(text[channel]);
    else if(!unchanged){
      text[channel]+=' Kommt vorbei!';
      await field.fill(text[channel]);
    }
    await checkTab(channel);
    if(conflict){
      await composer.locator('#post-date').fill(new Date(Date.now()+4*86400000).toISOString().slice(0,10));
      await composer.locator('#post-time').fill('11:30');
      assert.equal(await composer.locator('#review-delivery-label').textContent(),'Planen & prüfen');
      assert.ok(await shortcut.isHidden(),'Planned post');
      await composer.locator('#post-time').fill('');
      await composer.locator('#post-date').fill('');
    }
    await shortcut.waitFor();
    assert.equal((await shortcut.innerText()).trim(),unchanged?'Medien je Kanal':'Speichern & Medien je Kanal');
    assert.equal(await shortcut.getAttribute('type'),'button');
    assert.deepEqual(saves,[]);
    await composer.locator('#variant-tabs').evaluate(el=>el.scrollIntoView({block:'start'}));
    await fits(composer);
    await fits(shortcut);
    await capture('editor');
    if(unchanged)await shortcut.click();
    else{
      const [request]=await Promise.all([
        page.waitForRequest(req=>req.url()===origin+planner&&req.method()==='PUT'),shortcut.click()
      ]);
      assert.ok(await dialog.isHidden(),'Picker must wait for the confirmed planner save');
      assert.deepEqual(await repo.load(owner),original);
      if(conflict){
        // A second tab wins the revision race before the first save lands.
        const concurrent=structuredClone(original);
        concurrent.posts.find(post=>post.id==='atelier').title='Neuer Titel im anderen Tab';
        await repo.save(owner,concurrent);
      }
      if(scenario==='interrupted')await page.keyboard.press('Shift');
      release.resolve();
      const response=await request.response();
      if(conflict){
        assert.equal(response.status(),409);
        await composer.locator('#form-errors').waitFor();
        await checkTab(channel);
        assert.ok(await dialog.isHidden());
        assert.deepEqual(saves,[1]);
        const saved=await repo.load(owner);
        assert.equal(saved.revision,2);
        assert.equal(saved.posts.find(post=>post.id==='atelier').title,'Neuer Titel im anderen Tab');
        assert.deepEqual(errors,[]);
        console.log(width,'px',scenario,'kept pending text without opening the picker');
        return;
      }
      assert.equal(response.status(),200);
      if(scenario==='interrupted'){
        await page.locator('#toast-text',{hasText:/Entwurf gespeichert/}).waitFor();
        await checkTab(channel);
        assert.ok(await dialog.isHidden());
        assert.deepEqual(saves,[1]);
        const saved=await repo.load(owner);
        const draft=saved.posts.find(post=>post.id==='atelier');
        assert.equal(draft.variants.find(item=>item.channelId===channel).body,text[channel]);
        assert.deepEqual(errors,[]);
        console.log(width,'px',scenario,'saved draft without automatic picker');
        return;
      }
    }
    await dialog.waitFor();
    assert.equal(await target.inputValue(),channel);
    assert.ok(await target.evaluate(el=>el===document.activeElement));
    assert.deepEqual(saves,unchanged?[]:[1]);
    const before=await repo.load(owner);
    assert.equal(before.posts.length,fresh?3:2);
    assert.equal(before.revision,unchanged?1:2);
    assert.deepEqual(contents(before.posts.find(post=>post.id==='poster')),contents(original.posts.find(post=>post.id==='poster')));
    const draft=before.posts.find(post=>fresh?!original.posts.some(old=>old.id===post.id):post.id==='atelier');
    assert.equal(draft.stage,'draft');
    assert.equal(draft.body,text.base);
    assert.equal(draft.scheduledAt,null);
    assert.equal(draft.variants.length,2);
    for(const id of channels){
      const variant=draft.variants.find(item=>item.channelId===id);
      assert.deepEqual([variant.body,variant.inheritsBody,variant.mediaIds],[text[id],false,[]]);
    }
    await dialog.locator('#channel-media-image').selectOption('bild');
    await action('add').click();
    await image.waitFor();
    assert.equal(await image.getAttribute('alt'),altText);
    assert.equal(await image.evaluate(async el=>{await el.decode();return el.naturalWidth;}),320);
    await fits(dialog);
    await capture('picker');
    await target.selectOption(other);
    assert.equal(await image.count(),0);
    await target.selectOption(channel);
    assert.equal(await image.count(),1);
    assert.deepEqual(await repo.load(owner),before);
    await action('save').click();
    await dialog.waitFor({state:'hidden'});
    await composer.waitFor();
    await checkTab(channel);
    await shortcut.waitFor();
    assert.equal((await shortcut.innerText()).trim(),'Medien je Kanal');
    assert.equal(await composer.locator('#preview-cover img').getAttribute('alt'),altText);
    await fits(composer);

    // Every other field on every saved post, including channel-specific text
    // and IDs, must survive the second write without creating a duplicate draft.
    const expected=structuredClone(before.posts);
    expected.find(post=>post.id===draft.id).variants.find(v=>v.channelId===channel).mediaIds=['bild'];
    const after=await repo.load(owner);
    assert.deepEqual(after.posts.map(contents),expected.map(contents));
    assert.equal(after.revision,before.revision+1);
    assert.deepEqual(after.media,before.media);
    assert.deepEqual(saves,unchanged?[1]:[1,2]);

    // Reopen the persisted post and exercise the existing secondary entry point.
    await composer.locator('[data-action=close-composer]').click();
    await composer.waitFor({state:'hidden'});
    await page.reload();
    await existing(draft.id).click();
    await tab(other).click();
    await checkTab(other);
    assert.equal(await composer.locator('#preview-cover img').count(),0);
    await tab(channel).click();
    await checkTab(channel);
    assert.equal(await composer.locator('#preview-cover img').getAttribute('alt'),altText);
    await tab('base').click();
    await checkTab('base');
    assert.ok(await shortcut.isHidden());
    await composer.locator('#composer-actions > summary').click();
    await composer.locator('#edit-channel-media').click();
    await target.selectOption(channel);
    assert.equal(await image.getAttribute('alt'),altText);
    await action('cancel').click();
    await dialog.waitFor({state:'hidden'});
    assert.deepEqual(await repo.load(owner),after);
    assert.deepEqual(saves,unchanged?[1]:[1,2]);
    assert.deepEqual(errors,[]);
    assert.equal(page.url(),origin+'/#drafts');
    assert.equal(context.pages().length,1);
    console.log(width,'px',scenario,channel,'saved only the selected channel image, no provider action');
  }catch(error){
    console.error(width,scenario,{saves,errors});
    throw error;
  }finally{release.resolve();await context.close();DB.sql.close();}
}

const nativeFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('offline');};
const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  await check(browser,390,'new','instagram');
  await check(browser,1440,'unchanged','facebook');
  await check(browser,320,'edited','instagram');
  await check(browser,390,'conflict','facebook');
  await check(browser,1440,'interrupted','instagram');
}finally{globalThis.fetch=nativeFetch;await browser.close();}
