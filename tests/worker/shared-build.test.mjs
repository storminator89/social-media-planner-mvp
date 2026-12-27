import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,symlink,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {syncBrowserModules,browserSources} from '../../scripts/build/shared.mjs';
import {buildHosted} from '../../scripts/build/targets.mjs';
import {createBundle} from '../../scripts/build/bundle.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {D1TestAdapter} from '../data/support.mjs';
import worker from '../../dist/server/index.js';

const origin='https://planner.example';
const request=path=>new Request(origin+path,{headers:{'oai-authenticated-user-id':'alice'}});

test('compiled portable modules match the canonical allowlist and never expose server siblings',async t=>{
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const [from,to,files] of browserSources){
    for(const name of files){
      const response=await worker.fetch(request('/'+to+'/'+name),{DB});
      assert.equal(response.status,200,name);
      assert.match(response.headers.get('Content-Type'),/^text\/javascript/);
      assert.equal(await response.text(),await readFile(join(from,name),'utf8'),name);
    }
  }
  for(const path of ['/data-client/repository.mjs','/data-client/api.mjs','/workflows/morning-time.mjs']){
    assert.equal((await worker.fetch(request(path),{DB})).status,404,path);
  }
});

test('the build refuses unexpected files and linked output directories',async t=>{
  const base=await mkdtemp(join(tmpdir(),'takt-shared-'));
  t.after(()=>rm(base,{force:true,recursive:true}));
  const output=join(base,'public','data-client');
  await mkdir(output,{recursive:true});
  await writeFile(join(output,'foreign.js'),'');
  await assert.rejects(syncBrowserModules(base),/Unexpected file/);
  await rm(output,{recursive:true});
  await symlink(base,output,'dir');
  await assert.rejects(syncBrowserModules(base),/Link in shared/);
});

test('only a recovery build can select a frozen UI and bundles cannot import browser or server-only scripts',async()=>{
  await assert.rejects(buildHosted({frozenPublic:'public'}),/write suspension/);
  await assert.rejects(buildHosted({recovery:'workspace'}),/write suspension/);
  await assert.rejects(buildHosted({recovery:'custom'}),/Unknown recovery/);
  for(const entry of ['public/bootstrap.mjs','scripts/build-worker.mjs','server/dev.mjs']){
    await assert.rejects(createBundle(entry,()=>''),/Unexpected server dependency/);
  }
});

test('static assets bypass provider and planner services after identity and storage gates',async()=>{
  let reads=0;
  const env={DB:{prepare(){reads++},batch(){reads++}}};
  const touched=()=>{reads++;throw Error('unused')};
  const app=createSitesHandler({assets:{'/index.html':{body:'Hello',type:'text/html'}},
    providerStatus:touched,publicTransport:touched,oauthTransport:touched,aiTransport:touched});
  assert.equal((await app.fetch(new Request(origin),env)).status,401);
  assert.equal((await app.fetch(request('/'),{})).status,503);
  assert.equal(await (await app.fetch(request('/'),env)).text(),'Hello');
  assert.equal(reads,0);
});
