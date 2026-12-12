import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {D1TestAdapter} from '../data/support.mjs';
import {exampleEnv} from './fixture.mjs';
import {readQueueLogins} from '../../public/queue-login.js';

const journal=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8);
const services=['facebook','instagram','linkedin','youtube','bluesky','threads','pinterest','reddit','tiktok'];
const media=['instagram','pinterest','tiktok','youtube'];
const origin='https://planner.example';

for(const direct of [true,false]){
  test('the configured Worker keeps text login routes when storage disappears and restores upload routes without an OAuth attempt · '+(direct?'direct':'Page'),async t=>{
    const DB=new D1TestAdapter();
    t.after(()=>DB.sql.close());
    for(const {tag} of journal)DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
    const env={...exampleEnv(origin),DB};
    if(!direct)delete env.TAKT_INSTAGRAM_LOGIN_ENABLED;
    let writes=0,unexpected=0;
    const stop=()=>{unexpected++;throw Error('No external traffic, authorization or media access expected');};
    t.mock.method(globalThis,'fetch',stop);
    const worker=createSitesHandler({oauthTransport:stop,aiTransport:stop});
    const fetcher=async(path,options)=>{
      if(options.method!=='GET'||options.body||!path.startsWith('/api/providers/')||!/(\/readiness|\/targets)$/.test(path)){
        writes++;throw Error('Unexpected request');
      }
      const headers=new Headers(options.headers);
      headers.set('oai-authenticated-user-id','alice');
      return worker.fetch(new Request(origin+path,{headers}),env);
    };
    const check=async (bucket,blocked)=>{
      env.BUCKET=bucket;
      const issues={};
      const routes=await readQueueLogins(services,{fetcher,siteOrigin:origin,onIssue:(id,issue)=>{issues[id]=issue;}});
      assert.deepEqual(issues,Object.fromEntries(blocked.map(id=>[id,'storage'])));
      assert.deepEqual(routes,Object.fromEntries(services.filter(id=>!blocked.includes(id))
        .map(id=>[id,id==='instagram'&&direct?'instagram':'start'])));
      assert.equal(writes,0);
      assert.equal(unexpected,0);
    };
    await check({get:stop,put:stop},[]);
    await check(undefined,media);
    await check({get:true,put:stop},media);
    await check({get:stop},['youtube']);
    await check({get:stop,put:stop},[]);
  });
}
