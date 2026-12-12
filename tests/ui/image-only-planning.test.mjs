import test from 'node:test';import assert from 'node:assert/strict';
import {createDemoState,displayTitle,filterPosts,validatePost,zonedInstant,CHANNELS} from '../../public/model.js';
import {createTaktStore} from '../../public/data-client/takt-adapter.mjs';
import {imageOnlyPlanningAllowed} from '../../public/image-only-planning.js';
import {channelTextReview,renderChannelTextReview} from '../../public/channel-text-review.js';
import {savedMastodonText} from '../../public/mastodon-handoff.js';
import {batchDraftProblem} from '../../public/draft-batch-ui.js';
const now=new Date('2030-01-01T00:00:00Z');
const image=(id='one',extra={})=>({id,url:'/api/planner/media/'+id,name:'image.png',type:'image/png',alt:'Blue square',...extra});
const post=(patch={})=>({...createDemoState(now).posts[0],id:'image-plan',channels:['mastodon'],text:'',variantTexts:{},status:'scheduled',scheduledAt:'2030-04-06T09:00',scheduledInstant:null,scheduleBinding:null,timeZone:'Europe/Berlin',cover:null,mediaItems:[image()],...patch});
test('Mastodon image-only editorial plan accepted without claiming publishing',()=>{const p=post();assert.deepEqual(validatePost(p,now),[]);assert.equal(imageOnlyPlanningAllowed(p,'mastodon'),true);assert.match(channelTextReview(p,CHANNELS).items[0].reason,/nur Planung/);assert.equal(channelTextReview(p,CHANNELS).problemCount,0);assert.throws(()=>savedMastodonText({revision:1,posts:[p]},{id:p.id,revision:1}),/nur Text/);});
test('a captionless secondary TikTok variant uses its own filename in the queue and search',()=>{
  const clip=image('clip',{name:'Sommertag.mp4',type:'video/mp4',alt:'Eine Wiese im Wind'});
  const entry=post({channels:['pinterest','tiktok'],title:'',channelMediaItems:{pinterest:[image()],tiktok:[clip]}});
  assert.deepEqual(validatePost(entry,now),[]);
  assert.equal(displayTitle(entry),'Sommertag');
  assert.deepEqual(filterPosts([entry],{query:'sommertag.mp4'}),[entry]);
  const youtube={...entry,channels:['pinterest','youtube'],title:'Sommer',channelMediaItems:{pinterest:[image()],youtube:[clip]}};
  assert.deepEqual(filterPosts([youtube],{query:'sommertag'}),[youtube]);
});
test('TikTok drafts and plans accept a single described video without title or caption',()=>{
  const clip=image('clip',{name:'Sommertag.mp4',type:'video/mp4',alt:'Eine Wiese im Wind'});
  const scheduled=post({channels:['tiktok'],title:'',mediaItems:[clip]});
  const draft={...scheduled,status:'draft',scheduledAt:null};
  for (const entry of [scheduled,draft]) {
    for (const type of ['video/mp4','video/webm']){
      const current={...entry,mediaItems:[{...clip,type}]};
      assert.deepEqual(validatePost(current,now),[]);
      assert.equal(imageOnlyPlanningAllowed(current,'tiktok'),true);
      assert.equal(displayTitle(current),'Sommertag');
      assert.equal(channelTextReview(current,CHANNELS).summary,'Video ohne Beitragstext');
    }
    const local={name:'Test.mp4',type:'video/mp4',alt:'Wiese',dataUrl:'data:video/mp4;base64,QUJD'};
    assert.deepEqual(validatePost({...entry,mediaItems:[local]},now),[]);
    for (const patch of [{mediaItems:[]},{mediaItems:[clip,image()]},{mediaItems:[{...clip,alt:' '}]},
        {mediaItems:[{...clip,url:'https://example.test/clip.mp4'}]},{mediaItems:[{...clip,type:'video/mpeg'}]},
        {cover:'nature'},{channels:['tiktok','linkedin']}]){
      assert.ok(validatePost({...entry,...patch},now).length);
    }
  }
  assert.equal(imageOnlyPlanningAllowed({...scheduled,mediaItems:[image()]},'tiktok'),false);
  assert.deepEqual(validatePost({...scheduled,text:'😀'.repeat(2200)},now),[]);
  assert.match(validatePost({...scheduled,text:'😀'.repeat(2201)},now).join(' '),/TikTok: maximal 2\.200/);
  assert.deepEqual(validatePost({...scheduled,channels:['tiktok','youtube'],title:'Titel für YouTube'},now),[]);
  const channels=createDemoState(now).channels.map(c=>({...c,postingSchedule:{slots:[{}],paused:false}}));
  assert.equal(batchDraftProblem(draft,channels),'Video einzeln planen');
});
test('a titled YouTube video can be planned without a public description',()=>{
  const video=image('clip',{name:'Film.mp4',type:'video/mp4',alt:'Hinter den Kulissen'});
  const plan=post({channels:['youtube'],title:'Vom ersten Entwurf bis zur Premiere',mediaItems:[video]});
  for(const type of ['video/mp4','video/webm']){
    const planned={...plan,mediaItems:[{...video,type}]};
    assert.deepEqual(validatePost(planned,now),[]);
    assert.equal(channelTextReview(planned,CHANNELS).summary,'Video ohne Beschreibung');
    const channels=createDemoState(now).channels.map(c=>({...c,postingSchedule:{slots:[{}],paused:false}}));
    assert.equal(batchDraftProblem({...planned,status:'draft',scheduledAt:null},channels),'Video einzeln planen');
  }
  for(const patch of [{title:' '},{mediaItems:[]},{mediaItems:[image()]},{mediaItems:[video,image()]},
      {mediaItems:[{...video,alt:' '}]},{cover:'nature'}]){
    assert.equal(imageOnlyPlanningAllowed({...plan,...patch},'youtube'),false);
    assert.ok(validatePost({...plan,...patch},now).length);
  }
  assert.deepEqual(validatePost({...plan,text:'Ein kurzer Text'},now),[]);
  assert.deepEqual(validatePost({...plan,text:'B'.repeat(5000)},now),[]);
  assert.match(validatePost({...plan,text:'B'.repeat(5001)},now).join(' '),/maximal 5\.000/);
});
test('Reddit accepts a title-only saved variant without changing other channels or using another target’s media',()=>{
  const planned=post({channels:['reddit'],title:'Frage <heute>',mediaItems:[]});
  const draft={...planned,status:'draft',scheduledAt:null};
  for(const entry of [planned,draft]){
    assert.deepEqual(validatePost(entry,now),[]);
    assert.equal(displayTitle(entry),entry.title);
    const review=channelTextReview(entry,CHANNELS);
    assert.equal(review.problemCount,0);
    assert.equal(review.summary,'Nur Titel');
    assert.equal(review.items[0].imageOnly,false);
    assert.match(renderChannelTextReview(entry,CHANNELS).items,/Frage &lt;heute&gt;/);
    for(const patch of [{title:' '},{title:'x'.repeat(201)},{title:'x\0y'},{title:'x\ny'},{title:'\ud800'},
      {title:'\u202eabc'},{cover:'nature'},{channels:['linkedin']},{channels:['reddit','threads']}]){
      assert.ok(validatePost({...entry,...patch},now).length);
    }
  }
  assert.ok(validatePost({...planned,mediaItems:[image()]},now).length);
  const mixed={...planned,channels:['linkedin','reddit'],text:'Basis',variantTexts:{reddit:''},
    mediaItems:[image()],channelMediaItems:{linkedin:[image()],reddit:[]}};
  assert.deepEqual(validatePost(mixed,now),[]);
  assert.ok(validatePost({...mixed,channelMediaItems:{linkedin:[image()],reddit:[image()]}},now).length);
  const channels=createDemoState(now).channels.map(c=>({...c,postingSchedule:{slots:[{}],paused:false}}));
  assert.equal(batchDraftProblem(draft,channels),'Titelbeitrag einzeln planen');
});
test('a Reddit title-only draft survives saving, scheduling and reloading with an empty body',async()=>{
  let data={schemaVersion:3,revision:0,settings:{timezone:'UTC'},channels:[],posts:[],media:[]};
  const store=createTaktStore({timezone:'UTC',channels:CHANNELS,client:{
    load:async()=>structuredClone(data),
    resolveTime:async(local,zone)=>({scheduledAt:zonedInstant(local,zone).toISOString()}),
    save:async payload=>(data={...structuredClone(payload),revision:data.revision+1,media:[]})
  }});
  const planned=post({channels:['reddit'],title:'Wie wächst euer Garten?',mediaItems:[]});
  const draft={...planned,status:'draft',scheduledAt:null};
  const saved=await store.save({...await store.load(),posts:[draft]});
  assert.equal(saved.posts[0].title,planned.title);
  assert.equal(saved.posts[0].text,'');
  await store.save({...saved,posts:[planned]});
  const [reloaded]=(await store.load()).posts;
  assert.deepEqual(validatePost(reloaded,now),[]);
  assert.equal(reloaded.status,'scheduled');
  assert.equal(reloaded.title,planned.title);
  assert.equal(reloaded.text,'');
  assert.deepEqual(reloaded.mediaItems,[]);
  assert.equal(data.posts[0].variants[0].body,'');
});
test('Pinterest accepts a single described JPEG or PNG and counts up to 800 description code points',()=>{
  const pin=post({channels:['pinterest']});
  for(const type of ['image/png','image/jpeg']){
    const planned={...pin,mediaItems:[image('pin',{type})]};
    assert.deepEqual(validatePost(planned,now),[]);
    assert.equal(channelTextReview(planned,CHANNELS).items[0].reason,'Bildbeitrag ohne Text');
  }
  for(const patch of [{mediaItems:[]},{mediaItems:[image(),image('two')]},{mediaItems:[image('pin',{type:'image/webp'})]},
    {mediaItems:[image('pin',{alt:''})]},{cover:'nature'}]){
    assert.equal(imageOnlyPlanningAllowed({...pin,...patch},'pinterest'),false);
  }
  assert.deepEqual(validatePost({...pin,text:'🌿'.repeat(800)},now),[]);
  assert.match(validatePost({...pin,text:'🌿'.repeat(801)},now).join(' '),/maximal 800/);
});
test('Bluesky plans up to four described images without a caption',()=>{
  const mediaItems = Array.from({length:4},(_,index) => image(`photo-${index}`));
  const draft = post({channels:['bluesky'],mediaItems});
  assert.equal(imageOnlyPlanningAllowed(draft,'bluesky'),true);
  assert.deepEqual(validatePost(draft,now),[]);
  assert.equal(channelTextReview(draft,CHANNELS).items[0].reason,'Bildbeitrag ohne Text');

  draft.mediaItems.push(image('fifth'));
  assert.equal(imageOnlyPlanningAllowed(draft,'bluesky'),false);
  assert.ok(validatePost(draft,now).length);

  draft.mediaItems = [image('undescribed',{alt:''})];
  assert.equal(imageOnlyPlanningAllowed(draft,'bluesky'),false);
  assert.ok(validatePost(draft,now).length);
});
for(const channel of ['linkedin','instagram','unknown'])test(`${channel} has no new capability assumption`,()=>{const p=post({channels:[channel]});assert.equal(imageOnlyPlanningAllowed(p,channel),false);assert.ok(validatePost(p,now).length);});
for(const mediaItems of [[],[image('one',{alt:''})],[image('one',{type:'video/mp4'})],[{...image(),url:'https://example.com/image.png'}]])test('missing, undescribed, video or external media cannot replace text '+JSON.stringify(mediaItems),()=>{assert.equal(imageOnlyPlanningAllowed(post({mediaItems}),'mastodon'),false);assert.ok(validatePost(post({mediaItems}),now).length);});
test('mixed channels use effective text/media, never another channel image',()=>{const p=post({channels:['mastodon','linkedin'],variantTexts:{linkedin:'LinkedIn caption'},channelMediaItems:{mastodon:[image()],linkedin:[]}});assert.deepEqual(validatePost(p,now),[]);p.variantTexts.linkedin='';assert.match(validatePost(p,now).join(' '),/LinkedIn: Ergänze/);assert.doesNotMatch(validatePost(p,now).join(' '),/Mastodon: Ergänze/);p.mediaItems=[];p.channelMediaItems={mastodon:[],linkedin:[image()]};assert.match(validatePost(p,now).join(' '),/Mastodon: Ergänze/);});
test('removing last image invalidates next save even if previously planned',()=>{const p=post();assert.deepEqual(validatePost(p,now),[]);p.mediaItems=[];assert.match(validatePost(p,now).join(' '),/Mastodon: Ergänze/);});
test('time, alt and existing text length guards remain',()=>{assert.match(validatePost(post({scheduledAt:'2029-04-06T09:00'}),now).join(' '),/Zukunft/);assert.match(validatePost(post({text:'X'.repeat(501)}),now).join(' '),/maximal 500/);assert.match(validatePost(post({mediaItems:[image('one',{alt:''})]}),now).join(' '),/Alternativtext/);});
test('batch remains conservative and points to individual planning',()=>{const channels=createDemoState(now).channels.map(c=>({...c,postingSchedule:{slots:[{}],paused:false}}));const p=post({status:'draft',scheduledAt:null});assert.equal(batchDraftProblem(p,channels),'Bildbeitrag einzeln planen');});

test('whitespace beyond channel limit is still a text-review problem',()=>{const p=post({text:' '.repeat(501)});const review=channelTextReview(p,CHANNELS);assert.equal(review.problemCount,1);assert.equal(review.items[0].imageOnly,false);assert.match(review.items[0].reason,/Zeichen zu lang/);assert.match(validatePost(p,now).join(' '),/maximal 500/);});
