import test from 'node:test';
import assert from 'node:assert/strict';
import {youtubePlannerReference,youtubePlannerSource,loadYoutubePlannerVideo} from '../../public/youtube-planner.js';
import {displayTitle,validatePost} from '../../public/model.js';
import {readiness,NOW} from './youtube-fixtures.mjs';

const route='#youtube-planner=spring&channel=youtube&revision=17';
const ref={postId:'spring',channelId:'youtube',revision:17};
const media={id:'a',mimeType:'video/webm',altText:'Blumen blühen',filename:'Frühling.webm',size:4,url:'/api/planner/media/a'};
const bytes=Uint8Array.of(26,69,223,163);
const state=()=>({schemaVersion:3,revision:17,channels:[{id:'youtube',platform:'youtube',enabled:true}],media:[{...media}],
  posts:[{id:'spring',title:'Im Frühling',body:'Gemeinsam',stage:'draft',cover:null,scheduleBinding:null,
    variants:[{channelId:'youtube',body:'Kanaltext',format:'post',inheritsBody:false,status:'draft',mediaIds:['a']}]}]});

test('YouTube queue references transfer only the exact planner identity and revision',()=>{
  assert.deepEqual(youtubePlannerReference(route),ref);
  for(const hash of [null,'','?'+route,route+'&title=x',route+'&revision=17',route+'&channel=youtube',
    route.replace('spring','../a'),route.replace('youtube&','a/b&'),route+'x',route.replace('17','017'),route+'0'.repeat(20)]){
    assert.equal(youtubePlannerReference(hash),null);
  }
  const plan=state();
  assert.deepEqual(youtubePlannerSource(plan,ref),{media,title:'Im Frühling',description:'Kanaltext'});
  plan.posts[0].variants[0].inheritsBody=true;
  plan.posts[0].title='';
  plan.posts[0].body='🌸'.repeat(110);
  assert.deepEqual(youtubePlannerSource(plan,ref),{media,title:'🌸'.repeat(100),description:'🌸'.repeat(110)});
  plan.posts[0].body='';
  assert.deepEqual(youtubePlannerSource(plan,ref),{media,title:'Frühling',description:''});
});

test('a titled, described video needs no extra caption for a YouTube draft',()=>{
  const {id,url,filename:name,altText:alt,mimeType:type}=media;
  const post={id:'spring',title:'Im Frühling',status:'draft',text:'',channels:['youtube'],mediaItems:[{id,url,name,type,alt}],
    scheduleBinding:null,scheduledAt:null,scheduledInstant:null,timeZone:'UTC'};
  assert.equal(displayTitle(post),post.title);
  assert.deepEqual(validatePost(post),[]);
  assert.ok(validatePost({...post,title:''}).length);
  assert.ok(validatePost({...post,channels:['youtube','instagram']}).length);
});

test('stale, unavailable, mixed or non-YouTube variants cannot load any file',()=>{
  for (const change of [s=>s.revision++,s=>s.channels[0].enabled=false,s=>s.channels[0].platform='x',
    s=>s.posts[0].stage='archived',s=>s.posts[0].cover='nature',s=>s.posts[0].scheduleBinding={},
    s=>s.posts[0].variants[0].mediaIds.push('b'),s=>s.posts[0].variants[0].status='published',
    s=>s.posts[0].variants[0].format='story',s=>s.media[0].size=8388609,s=>s.media[0].mimeType='image/png',
    s=>s.media[0].url='https://other.example/a',s=>s.media[0].id='other',s=>s.media=[]]) {
    const plan=state();
    change(plan);
    assert.throws(()=>youtubePlannerSource(plan,ref),/VIDEO_NOT_AVAILABLE/);
  }
});

function harness({headers={},body=bytes,account=readiness(),status=200,abort=false}={}) {
  const calls=[];
  const controller=new AbortController();
  const client={async load(){calls.push('readiness');return account;}};
  const fetcher=async(path,options)=>{
    assert.equal(options.credentials,'same-origin');
    assert.equal(options.cache,'no-store');
    assert.equal(options.method,undefined);
    assert.equal(options.redirect,'error');
    calls.push(path);
    if (path==='/api/planner/state') return Response.json(state());
    assert.equal(path,media.url);
    if (abort) controller.abort();
    return new Response(body,{status,headers:{'Content-Type':media.mimeType,'Content-Length':'4',...headers}});
  };
  return {calls,run:()=>loadYoutubePlannerVideo(ref,{signal:controller.signal,fetcher,client,now:()=>NOW})};
}

test('the queue reads a private file only for a currently authorized target and performs no writes',async()=>{
  for (const account of [readiness('expired'),readiness('linked',false),{...readiness(),targetConfirmed:false}]) {
    const h=harness({account});
    await assert.rejects(h.run(),/YOUTUBE_NOT_READY/);
    assert.deepEqual(h.calls,['/api/planner/state','readiness']);
  }
  const h=harness(),{draft}=await h.run();
  assert.deepEqual(h.calls,['/api/planner/state','readiness',media.url]);
  assert.equal(draft.title,'Im Frühling');
  assert.equal(draft.description,'Kanaltext');
  assert.equal(draft.file.name,media.filename);
  assert.equal(draft.file.type,media.mimeType);
  assert.deepEqual(new Uint8Array(await draft.file.arrayBuffer()),bytes);
});

test('a cancelled or incomplete video cannot reach the upload dialog',async()=>{
  for (const options of [{status:206},{headers:{'Content-Type':'text/html'}},{headers:{'Content-Length':'8'}},
    {body:bytes.slice(0,3)},{body:Uint8Array.of(1,2,3,4,5)},{abort:true}]) {
    await assert.rejects(harness(options).run());
  }
});
