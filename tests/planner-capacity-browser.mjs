// Run after npm run build. A local Worker and fresh in-memory databases only.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {D1TestAdapter} from './data/support.mjs';
import {PlannerRepository} from '../modules/data/repository.mjs';
const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const {default:worker}=await import('../dist/server/index.js');
const origin='https://planner.example',timezone='Europe/Berlin';
const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
const dbJournal=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries;
async function seed(DB){
  for(const {tag} of dbJournal.slice(8))DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const scheduledAt=new Date(Date.now()+3600000).toISOString();
  const posts=Array.from({length:27},(_,i)=>({id:'post-'+i,body:'Rückblick aus dem Atelier',title:i?'Druckwerkstatt '+i:'Bilder aus Köln',
    tags:['Atelier'],stage:i===26?'planned':'archived',scheduledAt:i===26?scheduledAt:null,scheduleBinding:null,
    variants:[{id:'var-'+i,channelId:'facebook',status:i===26?'planned':'draft',body:'Eine Idee',inheritsBody:false}]}));
  await new PlannerRepository(DB).save('alice',{schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:'facebook',platform:'facebook',name:'Facebook',postingSchedule:null}],posts});
  const due=Date.parse(scheduledAt);
  DB.sql.prepare(`INSERT INTO meta_publications(id,owner_id,site_origin,provider,connection_id,connection_revision,
    target_id,target_label,post_text,fingerprint,expires_at_ms,status)
    VALUES ('job','alice',?,'facebook','fixture',1,'1234','Page','Example','hash',?,'review')`).run(origin,due+600000);
  DB.sql.prepare(`INSERT INTO meta_scheduled_publications(id,site_origin,owner_id,scheduled_at,scheduled_at_ms,deadline_at_ms,
    timezone,state,created_at_ms,updated_at_ms) VALUES ('job',?,'alice',?,?,?,'Europe/Berlin','active',?,?)`)
    .run(origin,scheduledAt,due,due+7200000,due-3600000,due-3600000);
}
async function check(context,DB,width){
  await seed(DB);
  const env={DB,TAKT_SITE_ID:'demo',TAKT_SITE_ORIGIN:origin,TAKT_META_ENABLED:'true',TAKT_META_PUBLISHING_ENABLED:'true',TAKT_META_SCHEDULING_ENABLED:'true'};
  const errors=[];
  const page=await context.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror',error=>errors.push(error.message));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin||!(req.method()==='GET'||(req.method()==='POST'&&url.pathname==='/api/planner/archive')||
        (req.method()==='PUT'&&url.pathname==='/api/planner/state'))){
      errors.push(req.method()+' '+url.pathname);
      return route.abort();
    }
    const response=await worker.fetch(new Request(url,{method:req.method(),headers:{...await req.allHeaders(),
      'oai-authenticated-user-id':'alice'},body:req.postDataBuffer()??undefined}),env);
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const capture=async (tag,selector)=>{
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
    if(!screenshots)return;
    mkdirSync(screenshots,{recursive:true});
    await page.locator(selector).screenshot({path:join(screenshots,tag+'-'+width+'.png')});
  };
  await page.goto(origin+'/#home');
  await page.getByText('Zeitdienst nicht erreichbar').waitFor();
  await capture('health','#delivery-watch');
  DB.sql.prepare('INSERT INTO meta_schedule_heartbeats VALUES (?,?)').run(origin,Date.now());
  await page.locator('[data-watch-refresh]').click();
  await page.getByText('1 Termin freigegeben').waitFor();
  await page.goto(origin+'/#archive');
  await page.locator('.archive-pager').waitFor();
  assert.equal(await page.locator('.archive-card').count(),12);
  await page.locator('.takt-storage summary').click();
  await capture('capacity','.takt-storage');
  await page.locator('[data-archive-page="next"]').click();
  await page.getByText('13–24 von 26 Beiträgen').waitFor();
  await page.locator('#search').fill('KÖLN');
  await page.getByText('1 Beitrag',{exact:true}).waitFor();
  await page.getByText('Bilder aus Köln',{exact:true}).waitFor();
  assert.equal(await page.locator('.archive-card').count(),1);
  await capture('archive','#content');
  await page.locator('[data-action="copy-archive"]').click();
  await page.locator('body[data-planner-view="drafts"]').waitFor();
  const full=await new PlannerRepository(DB).load('alice');
  assert.equal(full.posts.filter(p=>p.stage==='archived').length,26);
  assert.equal(full.posts.filter(p=>p.stage==='draft'&&p.title==='Bilder aus Köln').length,1);
  assert.deepEqual(errors,[]);
  console.log(width,'px · monitor, recovery, storage, archive search, paging and copy passed');
}
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
const original=globalThis.fetch;
let outbound=0;
try{
  globalThis.fetch=async()=>{outbound++;throw Error('Live requests disabled')};
  for(const width of [320,390,1440]){
    const context=await browser.newContext({locale:'de-DE',timezoneId:timezone,viewport:{width,height:900},serviceWorkers:'block'});
    const DB=new D1TestAdapter();
    try{await check(context,DB,width);}finally{await context.close();DB.sql.close();}
  }
  assert.equal(outbound,0);
}finally{globalThis.fetch=original;await browser.close();}
