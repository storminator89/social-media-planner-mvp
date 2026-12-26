import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {origin,settings,weeklyFixture} from './weekly-fixture.mjs';

export async function inspectEditorial({test,user=()=>'alice',fixture={},widths=[320,390,1440],confirm=()=>false,allow=()=>false}){
  const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
  const {default:worker}=await import('../../dist/server/index.js');
  const screenshots=process.env.SOCIAL_QA_SCREENSHOTS;
  const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
    args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']});
  const original=globalThis.fetch;
  try{
    for(const width of widths){
      const ctx=await browser.newContext({locale:'de-DE',timezoneId:settings.zone,viewport:{width,height:940},serviceWorkers:'block'});
      const app=await weeklyFixture(fixture),errors=[];
      globalThis.fetch=async()=>{errors.push('Live request');throw Error('Live requests disabled')};
      try{
        const page=await ctx.newPage();
        page.setDefaultTimeout(11000);
        page.on('pageerror',error=>errors.push(error.message));
        page.on('dialog',async dialog=>{
          if(confirm(dialog.message()))await dialog.accept();
          else{errors.push('Unexpected prompt');await dialog.dismiss()}
        });
        await ctx.route('**/*',async route=>{
          const req=route.request(),url=new URL(req.url());
          if(url.origin!==origin||!(req.method()==='GET'||(req.method()==='PUT'&&url.pathname==='/api/planner/state')||
               allow(req.method(),url.pathname))){
            errors.push(req.method()+' '+url.pathname);return route.abort();
          }
          const request=new Request(url,{method:req.method(),headers:{...await req.allHeaders(),
            'oai-authenticated-user-id':user()},body:req.postDataBuffer()??undefined});
          const response=url.pathname.startsWith('/api/ai/')?await app.fetch(request):await worker.fetch(request,app.env);
          return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
        });
        async function capture(tag,selector='dialog.ed-dialog[open]'){
          const target=page.locator(selector);
          assert.equal(await target.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.getBoundingClientRect().right<=window.innerWidth+1&&
            [...node.querySelectorAll('.ed-body')].every(el=>el.scrollWidth<=el.clientWidth+1)),true,tag+' fits '+width);
          if(!screenshots)return;
          mkdirSync(screenshots,{recursive:true});
          await target.screenshot({path:join(screenshots,tag+'-'+width+'.png')});
        }
        try{
          await test({app,page,capture,origin,width});
          assert.deepEqual(errors,[]);
        }catch(error){
          console.log(width,errors,await page.locator('dialog[open]').allTextContents().then(v=>v.join(' ').slice(-420)));
          throw error;
        }
      }finally{await ctx.close();app.close()}
    }
  }finally{globalThis.fetch=original;await browser.close()}
}
