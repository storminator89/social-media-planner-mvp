// Run after npm run build. No credentials, external navigation, OAuth attempts or saves.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHANNELS} from '../modules/data/planner-targets.mjs';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';
import {exampleEnv} from './setup/fixture.mjs';

const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const origin='https://planner.example',owner='alice',timezone='Europe/Berlin';
const migrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const buttons={
  facebook:'[data-meta-start]',linkedin:'[data-linkedin-start]',youtube:'[data-youtube-start]',
  x:'[data-x-action=start]',mastodon:'[data-mastodon-start]'
};
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});

async function check(worker,width,direct) {
  const DB=new D1TestAdapter(),env={...exampleEnv(origin),DB,BUCKET:new R2TestAdapter()};
  if(!direct)delete env.TAKT_INSTAGRAM_LOGIN_ENABLED;
  const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,serviceWorkers:'block',
    viewport:{width,height:width===320?660:900}});
  const failures=[];
  try {
    for(const {tag} of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const repository=new PlannerRepository(DB);
    const original=await repository.save(owner,{schemaVersion:3,revision:0,settings:{timezone},
      channels:CHANNELS.map(({id,name,color})=>({id,name,color,platform:id,postingSchedule:null})),posts:[]});
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',error=>failures.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin||request.method()!=='GET'||url.pathname.endsWith('/oauth/start')){
        failures.push(request.method()+' '+url.origin+url.pathname);
        return route.abort();
      }
      const response=await worker.fetch(new Request(url,{headers:{
        ...await request.allHeaders(),'oai-authenticated-user-id':owner}}),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });

    const input=page.locator('#planner-search-input');
    const active=page.locator('#planner-search-results [role=option][aria-selected=true]');
    const panel=page.locator('#connections-panel[aria-busy=false]');
    const composer=page.locator('#composer[open]');
    async function fits(selector,step){
      const overflow=await page.evaluate(selector=>[document.documentElement,...document.querySelectorAll(selector)]
        .filter(el=>el.offsetWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.className||el.tagName),selector);
      assert.deepEqual(overflow,[],width+'px '+step);
    }
    async function choose(query,id,detail){
      await page.keyboard.press('Control+k');
      await input.waitFor();
      assert.ok(await input.evaluate(el=>el===document.activeElement));
      await input.fill(query);
      assert.equal(await active.getAttribute('data-result-index'),'0',query);
      assert.equal(await input.getAttribute('aria-activedescendant'),await active.getAttribute('id'),query);
      assert.equal(await active.locator('small').innerText(),detail,query);
      assert.equal(await active.locator('use').getAttribute('href'),'./takt-icons.svg#'+(id==='x'?'x-brand':id),query);
      await fits('#planner-search-dialog,#planner-search-results,#planner-search-results li',query);
      await page.keyboard.press('Enter');
      await input.waitFor({state:'hidden'});
    }
    async function account({id,name}){
      await choose(name+(id==='bluesky'?' anmelden':' verbinden'),id,'Verbindungen');
      await page.waitForURL(/#connections$/);
      const rowId=id==='facebook'?'instagram':id==='instagram'&&direct?'instagram-direct':id;
      const button=id==='instagram'&&!direct?'[data-meta-instagram-start]':buttons[id]??'[data-social-action="'+id+'-start"]';
      const target=panel.locator('[data-account-row="'+rowId+'"] '+button+':focus');
      await target.waitFor();
      assert.ok(await target.evaluate(el=>{
        const box=el.getBoundingClientRect();
        return !el.disabled && box.left>=0 && box.right<=innerWidth && box.top>=0 && box.bottom<=innerHeight &&
          box.height>=44 && el.scrollWidth<=el.clientWidth+1;
      }),width+'px '+name+' login control in view');
      await fits('#connections-panel,.account-row,.account-controls',name+' account');
    }
    async function draft({id,name}){
      await choose(name+(id==='linkedin'?' planen':' Beitrag'),id,'Entwurf');
      await composer.waitFor();
      const selected=composer.locator('#composer-channels input:checked');
      assert.deepEqual(await selected.evaluateAll(nodes=>nodes.map(el=>el.value)),[id],name);
      for(const field of ['post-text','post-title','post-date','post-time']){
        assert.equal(await composer.locator('#'+field).inputValue(),'',name+' '+field);
      }
      assert.equal(await composer.locator('#edit-actions').isVisible(),false);
      await fits('#composer,.composer-body,.channel-choice,#post-title-field,.composer-rail',name+' draft');
      await composer.locator('[data-action=close-composer]').click();
      await composer.waitFor({state:'hidden'});
    }

    await page.goto(origin+'/#calendar');
    await page.locator('#sidebar-channels [data-channel=youtube]').waitFor({state:'attached'});
    await page.evaluate(()=>document.fonts.ready);
    const channels=direct?[...CHANNELS,{id:'x',name:'Twitter'}]:CHANNELS.filter(({id})=>['instagram','facebook'].includes(id));
    for(const [index,channel] of channels.entries()){
      await choose(channel.name,channel.id,'Kanal · Queue');
      await page.waitForURL(/#queue$/);
      assert.equal(await page.locator('#channel-filter').inputValue(),channel.id);
      await account(channel);
      // A stale Queue filter must never preselect an extra channel in a new draft.
      await draft(channels[(index+1)%channels.length]);
    }
    assert.equal((await repository.load(owner)).revision,original.revision);
    assert.deepEqual(failures,[]);
    console.log(width+'px',direct?'all 11 channels and Twitter alias':'Instagram via Facebook',
      'search ranking, account focus and single-channel drafts passed, zero writes');
  }finally{await context.close();DB.sql.close();}
}

const realFetch=globalThis.fetch;
let attempts=0;
globalThis.fetch=async()=>{attempts++;throw Error('Provider requests are disabled');};
try {
  const {default:worker}=await import(process.env.SOCIAL_QA_WORKER||'../dist/server/index.js');
  for(const width of [320,390,1440])for(const direct of [true,false])await check(worker,width,direct);
  assert.equal(attempts,0);
}finally{globalThis.fetch=realFetch;await browser.close();}
