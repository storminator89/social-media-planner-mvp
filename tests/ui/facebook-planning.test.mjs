import assert from 'node:assert/strict';
import test from 'node:test';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {createPlannerClient} from '../../modules/data/client.mjs';
import {createTaktStore as createServerStore} from '../../modules/data/takt-adapter.mjs';
import {createTaktStore as createBrowserStore} from '../../public/data-client/takt-adapter.mjs';
import {CHANNELS,normalizeState,validatePost} from '../../public/model.js';
import {D1TestAdapter,R2TestAdapter,png} from '../data/support.mjs';

const timezone='Europe/Berlin';
const draft={
  id:'facebook-draft',text:'Ein Blick ins Studio',channels:['facebook'],
  status:'draft',scheduledAt:null,scheduledInstant:null,scheduleBinding:null,timeZone:timezone,
  mediaItems:[],title:'Offenes Studio',tags:[],variantTexts:{facebook:'Besucht unser Studio am Samstag'}
};

test('existing workspaces can add and schedule a Facebook variant through the normal planner save',async t=>{
  const env={DB:new D1TestAdapter(),BUCKET:new R2TestAdapter()};
  t.after(()=>env.DB.sql.close());
  const paths=[];
  const client=createPlannerClient({fetcher:(path,opts={})=>{
    paths.push(path);
    return handlePlannerRequest(new Request('https://planner.example'+path,{
      ...opts,headers:{...opts.headers,'oai-authenticated-user-id':'fixture'}
    }),env);
  }});
  const oldStore=createServerStore({client,timezone,channels:CHANNELS.filter(channel=>channel.id!=='facebook')});
  const old=await oldStore.load();
  const instagram=old.channels.find(channel=>channel.id==='instagram');
  instagram.handle='@saved';
  instagram.enabled=false;
  old.posts.push({...draft,id:'existing',channels:['instagram'],variantTexts:{instagram:'Bestand'}});
  const oldSaved=await oldStore.save(old);
  const before=await client.load();

  const store=createBrowserStore({client,timezone,channels:CHANNELS});
  const loaded=normalizeState(await store.load());
  assert.deepEqual(await client.load(),before);
  assert.deepEqual(loaded.channels.filter(channel=>channel.id!=='facebook'),oldSaved.channels);
  assert.equal(loaded.channels.filter(channel=>channel.id==='facebook').length,1);
  assert.equal(loaded.channels.find(channel=>channel.id==='facebook').connectionStatus,'manual');
  assert.deepEqual(loaded.posts,normalizeState(oldSaved).posts);

  loaded.posts.push({...draft,mediaItems:[{
    dataUrl:'data:image/png;base64,'+Buffer.from(png).toString('base64'),
    type:'image/png',name:'studio.png',alt:'Der Eingang des Studios'
  }]});
  const saved=normalizeState(await store.save(loaded));
  const target=saved.posts.find(post=>post.id===draft.id);
  assert.equal(target.status,'draft');
  assert.equal(target.mediaItems[0].alt,'Der Eingang des Studios');
  assert.deepEqual(target.variantTexts,draft.variantTexts);

  target.status='scheduled';
  target.scheduledAt='2035-02-01T10:00';
  const facebook=saved.channels.find(channel=>channel.id==='facebook');
  facebook.handle='Studio Nord Berlin';
  assert.deepEqual(validatePost(target,new Date('2034-01-01T00:00:00Z')),[]);
  await store.save(saved);
  const canonical=await client.load();
  const planned=canonical.posts.find(post=>post.id===draft.id);
  assert.equal(planned.stage,'planned');
  assert.equal(planned.scheduledAt,'2035-02-01T09:00:00.000Z');
  assert.equal(planned.variants.length,1);
  assert.equal(planned.variants[0].channelId,'facebook');
  assert.equal(planned.variants[0].body,draft.variantTexts.facebook);
  assert.equal(planned.variants[0].publishedAt,null);
  assert.equal(canonical.capabilities.automaticPublishing,false);
  assert.ok(paths.every(path=>!path.includes('/providers/')));

  const reloaded=await createServerStore({client,timezone,channels:CHANNELS}).load();
  assert.equal(reloaded.channels.filter(channel=>channel.id==='facebook').length,1);
  assert.equal(reloaded.channels.find(channel=>channel.id==='facebook').handle,'Studio Nord Berlin');
  assert.equal(reloaded.posts.find(post=>post.id===draft.id).scheduledAt,'2035-02-01T10:00');
});

test('Facebook scheduled text uses the planning text limit and keeps other channel variants independent',()=>{
  const text='x'.repeat(20000);
  const scheduled={...draft,text,channels:['facebook','instagram'],variantTexts:{instagram:'Kurz'},status:'scheduled',scheduledAt:'2035-02-01T10:00'};
  const now=new Date('2034-01-01T00:00:00Z');
  assert.deepEqual(validatePost(scheduled,now),[]);
  assert.deepEqual(validatePost({...scheduled,text:text+'x'},now),[
    'Facebook: maximal 20.000 Zeichen (20.001 vorhanden).'
  ]);
});
