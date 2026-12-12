import test from 'node:test';import assert from 'node:assert/strict';
import {createPlannerClient} from '../../public/data-client/client.mjs';import {createTaktStore} from '../../public/data-client/takt-adapter.mjs';import {CHANNELS} from '../../public/model.js';import {parsePlanningExport,previewPlanningImport,applyPlanningImport} from '../../public/planner-import.js';import {handlePlannerRequest} from '../../modules/data/api.mjs';import {D1TestAdapter,R2TestAdapter} from './support.mjs';
function setup(t){const env={DB:new D1TestAdapter(),BUCKET:new R2TestAdapter()};t.after(()=>env.DB.sql.close());const client=createPlannerClient({fetcher:(path,opts={})=>handlePlannerRequest(new Request('https://planner.example'+path,{...opts,headers:{...opts.headers,'oai-authenticated-user-id':'alice'}}),env)});return{store:createTaktStore({client,timezone:'Europe/Berlin',channels:CHANNELS}),client,env};}
const p=id=>({id,title:'Import',tags:['Label'],text:'base',variantTexts:{mastodon:'own'},channels:['mastodon'],status:'scheduled',scheduledAt:'2030-01-15T12:00',scheduledInstant:null,scheduleBinding:null,timeZone:'Europe/Berlin',cover:null,mediaItems:[],createdAt:'2030-01-01T00:00:00.000Z',updatedAt:'2030-01-01T00:00:00.000Z'});
test('import through actual adapter/API preserves old contents and fixed instant, writes no media',async t=>{const {store,env}=setup(t);const empty=await store.load();const saved=await store.save({...empty,posts:[p('old')]});const incoming=parsePlanningExport(JSON.stringify({...saved,posts:[{...p('new'),scheduledInstant:'2030-01-15T11:00:00.000Z'}]}));const preview=previewPlanningImport(saved,incoming),next=applyPlanningImport(saved,preview);const result=await store.save(next,{expectedInstants:preview.expectedInstants});assert.equal(result.posts.length,2);assert.equal(result.posts.find(p=>p.id==='old').variantTexts.mastodon,'own');assert.equal(result.posts.find(p=>p.id==='new').scheduledInstant,'2030-01-15T11:00:00.000Z');assert.equal(env.BUCKET.data.size,0);assert.deepEqual(result.channels,saved.channels);});
test('server revision conflict rejects entire import without dropping another writer changes',async t=>{const {store,client}=setup(t);const current=await store.load();const incoming=parsePlanningExport(JSON.stringify({...current,posts:[p('new')]}));const next=applyPlanningImport(current,previewPlanningImport(current,incoming));const canonical=await client.load();await client.save({...canonical,settings:{...canonical.settings,timezone:'UTC'}});await assert.rejects(store.save(next));const after=await client.load();assert.equal(after.posts.length,0);assert.equal(after.settings.timezone,'UTC');});
test('canonical expansion over server byte limit is rejected atomically',async t=>{
 const {store,client}=setup(t);
 const current=await store.load();
 // Keep exactly 300 variants so the request reaches the server byte limit.
 const channels=CHANNELS.slice(0,10).map(c=>c.id);
 const posts=Array.from({length:30},(_,i)=>({...p('large'+i),status:'draft',text:'a'.repeat(19000),variantTexts:{},channels,scheduledAt:null,scheduledInstant:null}));
 const incoming=parsePlanningExport(JSON.stringify({...current,posts}));
 const next=applyPlanningImport(current,previewPlanningImport(current,incoming));
 await assert.rejects(store.save(next),{status:413,code:'PAYLOAD_TOO_LARGE'});
 assert.equal((await client.load()).posts.length,0);
});

test('server resolver drift rejects before PUT and keeps exact expected time unchanged',async t=>{
 const {store,client}=setup(t);const current=await store.load(),incoming=parsePlanningExport(JSON.stringify({...current,posts:[{...p('drift'),scheduledInstant:'2030-01-15T11:00:00.000Z'}]}));const preview=previewPlanningImport(current,incoming),next=applyPlanningImport(current,preview);let writes=0;const original=client.save;client.save=(...args)=>{writes++;return original(...args);};client.resolveTime=async()=>({scheduledAt:'2030-01-15T12:00:00.000Z'});
 await assert.rejects(store.save(next,{expectedInstants:preview.expectedInstants}),error=>error.code==='IMPORT_TIME_CHANGED');assert.equal(writes,0);assert.equal((await client.load()).posts.length,0);
});

test('UTC mismatch in a later addition rejects all records before PUT and leaves settings/media untouched',async t=>{
 const {store,client,env}=setup(t);const current=await store.load(),incoming=parsePlanningExport(JSON.stringify({...current,posts:[{...p('first'),status:'draft',scheduledAt:null,scheduledInstant:null},{...p('second'),scheduledInstant:'2030-01-15T11:00:00.000Z'}]}));const preview=previewPlanningImport(current,incoming),next=applyPlanningImport(current,preview);const before=await client.load();let writes=0;client.save=async()=>{writes++;throw Error('must not write');};client.resolveTime=async()=>({scheduledAt:'2030-01-15T12:00:00.000Z'});
 await assert.rejects(store.save(next,{expectedInstants:preview.expectedInstants}),e=>e.code==='IMPORT_TIME_CHANGED');assert.equal(writes,0);assert.deepEqual(await client.load(),before);assert.equal(env.BUCKET.data.size,0);
});
test('invalid expected-time contract rejects before server write and does not unlock a partial import',async t=>{
 const {store,client}=setup(t);const current=await store.load(),next={...current,posts:[{...p('draft'),status:'draft',scheduledAt:null}]};let writes=0;client.save=async()=>{writes++;throw Error('must not write');};
 for(const expectedInstants of [[],{unknown:'2030-01-15T11:00:00.000Z'},{draft:'2030-01-15T11:00:00.000Z'},{draft:123}])await assert.rejects(store.save(next,{expectedInstants}),e=>e.code==='INVALID_IMPORT_EXPECTATION');
 assert.equal(writes,0);assert.equal((await client.load()).posts.length,0);
});
