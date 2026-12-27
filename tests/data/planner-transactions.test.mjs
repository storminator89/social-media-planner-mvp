import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlannerClient} from '../../modules/data/client.mjs';
import {createTaktStore} from '../../modules/data/takt-adapter.mjs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {D1TestAdapter,R2TestAdapter,png} from './support.mjs';

async function setup(t){
  const env={DB:new D1TestAdapter(),BUCKET:new R2TestAdapter()};
  t.after(()=>env.DB.sql.close());
  const client=createPlannerClient({fetcher:(path,opts)=>handlePlannerRequest(
    new Request('https://planner.example'+path,{...opts,headers:{...opts.headers,'oai-authenticated-user-id':'alice'}}),env
  )});
  const store=createTaktStore({client,timezone:'Europe/Berlin',channels:[{id:'instagram',name:'Instagram'}]});
  const ui=await store.load();
  ui.posts.push({
    id:'post-1',scheduleBinding:null,scheduledInstant:null,text:'Original',channels:['instagram'],status:'draft',
    scheduledAt:null,timeZone:'Europe/Berlin',mediaItems:[],createdAt:'2026-11-07T09:00:00Z'
  });
  return {client,store,ui};
}

test('an edit during upload cannot leak into the approved write, including single-channel posts',async t=>{
  const {client,store,ui}=await setup(t);
  const started=Promise.withResolvers(),release=Promise.withResolvers();
  const upload=client.uploadMedia;
  client.uploadMedia=async(...args)=>{
    started.resolve();
    await release.promise;
    return upload(...args);
  };
  ui.posts[0].mediaItems.push({
    dataUrl:'data:image/png;base64,'+Buffer.from(png).toString('base64'),
    name:'test.png',alt:'Original',type:'image/png'
  });
  const result=store.save(ui);
  await started.promise;
  ui.posts[0].text='Later edit';
  ui.posts[0].channels=[];
  ui.posts[0].mediaItems[0].alt='Later edit';
  await assert.rejects(store.save(ui),{code:'BUSY'});
  release.resolve();
  const saved=await result;
  assert.equal(saved.posts[0].text,'Original');
  assert.deepEqual(saved.posts[0].channels,['instagram']);
  assert.equal(saved.posts[0].mediaItems[0].alt,'Original');
  assert.equal(ui.posts[0].text,'Later edit');
});

test('one unknown confirmation blocks other operations until a verified reload',async t=>{
  const {client,store,ui}=await setup(t);
  const state=await store.save(ui);
  const approved=store.previewDraftLabels(state,{postIds:['post-1'],add:['Gelb'],remove:[]});
  const save=client.save;
  client.save=async input=>{
    await save(input);
    throw Error('lost receipt');
  };
  await assert.rejects(store.applyDraftLabels(state,approved),/lost receipt/);
  assert.equal(store.mutationRequiresReload,true);
  assert.throws(()=>store.previewArchiveDrafts(state,{postIds:['post-1']}),{code:'RELOAD_REQUIRED'});
  await assert.rejects(store.splitDraft(state,{postId:'post-1'}),{code:'RELOAD_REQUIRED'});
  await assert.rejects(store.save(state),{code:'RELOAD_REQUIRED'});
  client.save=save;
  const refreshed=await store.load();
  assert.equal(store.mutationRequiresReload,false);
  assert.deepEqual(refreshed.posts[0].tags,['Gelb']);
  await assert.rejects(store.applyDraftLabels(refreshed,approved),{code:'LABELS_PREVIEW_CHANGED'});
});

test('an external gallery upload invalidates the usage snapshot',async t=>{
  const {store}=await setup(t);
  assert.equal(store.usage.mediaCount,0);
  const file={id:'photo',url:'/api/planner/media/photo',filename:'a.png',altText:'A',mimeType:'image/png',size:24};
  store.rememberGalleryImage(file);
  assert.equal(store.usage.mediaCount,1);
  assert.equal(store.usage.mediaTotalBytes,24);
  store.rememberGalleryImage({...file,size:42});
  assert.equal(store.usage.mediaCount,1);
  assert.equal(store.usage.mediaTotalBytes,42);
});
