import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, stat, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LocalDatabase, LocalBucket} from '../../server/storage.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {trustedRequestOwner} from '../../modules/oauth/http-primitives.mjs';

const origin='https://planner.example';
const env={TAKT_SITE_ORIGIN:origin,DB:{prepare(){assert.fail('Unexpected DB access')},batch(){assert.fail('Unexpected DB access')}}};
const app=createSitesHandler({assets:{'/index.html':{body:'Takt',type:'text/html'}}});
const setup='/api/automation/setup';
const identity='oai-authenticated-user-id';
const request=(path,headers={},base=origin)=>new Request(base+path,{headers:{[identity]:'alice',...headers}});

test('a Dispatch request identifies exactly one owner before any private data access',async()=>{
  for(const owner of ['', 'alice, bob','a'.repeat(257)]){
    const req=request('/api/planner/state',{[identity]:owner});
    assert.equal((await app.fetch(req,env)).status,401);
    assert.equal((await handlePlannerRequest(req,env)).status,401);
    assert.throws(()=>trustedRequestOwner(req),{status:401});
  }
  assert.equal(trustedRequestOwner(request(setup)),'alice');
});

test('sibling sites, unknown fetch metadata, opaque origins and noncanonical API hosts are rejected',async()=>{
  const nav={'Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'};
  for(const headers of [{Origin:'null'},{Origin:'https://other.example'},{'Sec-Fetch-Site':'same-site',...nav},
    {'Sec-Fetch-Site':'unexpected'},{'Sec-Fetch-Site':'cross-site',...nav}]){
    assert.equal((await app.fetch(request(setup,headers),env)).status,403);
    assert.equal((await handlePlannerRequest(request('/api/planner/state',headers),env)).status,403);
  }
  for(const path of [setup,'/api/planner/state','/api/ai/knowledge','/mcp']){
    assert.equal((await app.fetch(request(path,{},'https://elsewhere.example'),env)).status,403);
  }
  const ok=await app.fetch(request(setup,{'Sec-Fetch-Site':'same-origin',Origin:origin}),env);
  assert.equal(ok.status,200);
  assert.equal((await ok.json()).ownerId,'alice');
  assert.match(ok.headers.get('strict-transport-security'),/^max-age=31536000/);
  assert.match(ok.headers.get('cache-control'),/no-store/);
  const redirect={'Sec-Fetch-Site':'cross-site',...nav};
  assert.equal((await app.fetch(request('/?linkedin=linked',redirect),env)).status,200);
  assert.equal((await app.fetch(request('/?linkedin=linked',{...redirect,'Sec-Fetch-Dest':'iframe'}),env)).status,403);
});

test('local database and upload files are private on POSIX and linked uploads are not served',{skip:process.platform==='win32'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'takt-private-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const root=join(dir,'local'),media=join(root,'media');
  const db=new LocalDatabase(root);
  t.after(()=>db.close());
  const bucket=new LocalBucket(media);
  await bucket.put('first',new Uint8Array([1,2]));
  for(const name of [root,media,join(root,'planner.sqlite'),bucket.path('first')]){
    assert.equal((await stat(name)).mode & 0o077,0);
  }
  await symlink(bucket.path('first'),bucket.path('second'));
  assert.equal(await bucket.head('second'),null);
  assert.equal(await bucket.get('second'),null);
});
