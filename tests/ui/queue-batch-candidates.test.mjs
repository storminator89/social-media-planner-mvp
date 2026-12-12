import test from 'node:test';
import assert from 'node:assert/strict';
import {batchCandidates,createBatchCandidateReader} from '../../public/queue-batch-candidates.js';
import {createTaktStore} from '../../public/data-client/takt-adapter.mjs';
import {CHANNELS,normalizeState} from '../../public/model.js';

const now=Date.parse('2026-10-24T12:00:00.000Z');
const scheduledAt='2026-10-26T14:00:00.000Z',timezone='Europe/Berlin';
const due=Date.parse(scheduledAt);
const postId='winter';
const photo={id:'photo',url:'/api/planner/media/photo',name:'Winter.jpg',type:'image/jpeg',alt:'Schnee'};
const reel={id:'reel',url:'/api/planner/media/reel',name:'Winter.mp4',type:'video/mp4',alt:'Schneefall'};
const ids=['facebook','instagram','linkedin','threads'];
const pinOptions={getStoredMediaSize:id=>id===photo.id?2*1024*1024:null};
const settings={revision:8,scheduledAt,timezone,postId};
const record=(channelId,state='published',extra={})=>({id:'1'.repeat(64),postId,channelId,provider:channelId,state,
  sourceMatches:true,recordedAt:'2026-10-22T14:00:00.000Z',...extra});

function fixture(channels=ids) {
  const post={id:postId,status:'scheduled',title:'Zum Winter',channels:[...channels],text:'Winter',
    variantTexts:{instagram:'Reel',linkedin:'Unternehmensseite',threads:'Schnee!'},
    scheduledAt:'2026-10-26T15:00',scheduledInstant:scheduledAt,timeZone:timezone,scheduleBinding:null,
    mediaItems:[],channelMediaItems:Object.fromEntries(channels.map(id=>[id,id==='instagram'?[{...reel}]:[]]))};
  post.mediaItems=structuredClone(post.channelMediaItems[channels[0]]);
  const state={revision:8,settings:{timezone:'UTC'},posts:[post],
    channels:channels.map(id=>({id,platform:id,name:id,enabled:true}))};
  const journal={phase:'ready',plannerState:state,manual:[],social:[],meta:[],
    historyCoverage:{manual:true,meta:true,schedule:true,social:true},
    loginRoutes:{facebook:'linked',instagram:'linked'},readyProviders:['linkedin','threads'],
    schedule:{enabled:true,runnerReady:true,hasMore:false,jobs:[]}};
  const read=(options={})=>batchCandidates(state,journal,postId,{now,...options});
  return {state,post,journal,read,providers:options=>read(options).map(row=>row.provider)};
}

function pinFixture() {
  const f=fixture(['linkedin','pinterest','threads']);
  f.journal.readyProviders.push('pinterest');
  f.post.channelMediaItems.pinterest=[{...photo}];
  return f;
}

test('only eligible saved variants share a review, preserving the original timezone, content and channel order',()=>{
  const {post,state,journal,read}=fixture(['facebook','instagram','pinterest','youtube','linkedin','threads','tiktok','reddit','bluesky','mastodon','x']);
  journal.readyProviders.push('pinterest','reddit','tiktok');
  journal.loginRoutes.bluesky='linked';
  post.channelMediaItems.pinterest=[{...photo}];
  const before=structuredClone({state,journal});
  const rows=read({getStoredMediaSize:id=>id===reel.id?8*1024*1024:pinOptions.getStoredMediaSize(id)});
  assert.deepEqual(rows,[
    {...settings,channelId:'facebook',provider:'facebook',text:'Winter',media:null},
    {...settings,channelId:'instagram',provider:'instagram',text:'Reel',media:reel},
    {...settings,channelId:'pinterest',provider:'pinterest',text:'Winter',media:photo,title:'Zum Winter',imageSize:2*1024*1024},
    {...settings,channelId:'linkedin',provider:'linkedin',text:'Unternehmensseite',media:null},
    {...settings,channelId:'threads',provider:'threads',text:'Schnee!',media:null}
  ]);
  assert.notEqual(rows[1].media,post.channelMediaItems.instagram[0]);
  rows[1].media.alt='Geändert';
  rows[2].media.alt='Noch ein Bild';
  assert.deepEqual({state,journal},before);
  assert.deepEqual(read({channel:'facebook'}),[]);
  assert.deepEqual(read({channel:null}),[]);
  assert.deepEqual(batchCandidates(state,journal,'other',{now}),[]);
});

test('one render reads the delivery history once, while a later review sees newly accepted jobs',()=>{
  const {state,journal,post}=pinFixture();
  const second={...post,id:'next'};
  state.posts.push(second);
  let histories=0;
  const manual=[];
  Object.defineProperty(journal,'manual',{get(){histories++;return manual;}});
  const read=createBatchCandidateReader(state,journal,{now,...pinOptions});
  assert.equal(read(postId).length,3);
  const count=histories;
  assert.equal(read(second.id).length,3);
  assert.equal(histories,count);
  manual.push(record('threads'),record('pinterest'));
  assert.deepEqual(batchCandidates(state,journal,postId,{now,...pinOptions}),[]);
  assert.equal(batchCandidates(state,journal,second.id,{now,...pinOptions}).length,3);
  state.posts.push({...second});
  assert.deepEqual(createBatchCandidateReader(state,journal,{now,...pinOptions})(second.id),[]);
});

test('Pins use the original title, channel text and the verified byte size without truncation or fallback',()=>{
  const {post,read}=pinFixture();
  const [image]=post.channelMediaItems.pinterest;
  image.type='image/png';
  image.name='Winter.png';
  image.alt='🌨'.repeat(500);
  post.variantTexts.pinterest='🌲'.repeat(800);
  for(const title of ['', '  Winter\nIm Atelier  ', '🎨'.repeat(100)]){
    post.title=title;
    const sizes=[];
    const rows=read({getStoredMediaSize:id=>{sizes.push(id);return 1;}});
    assert.deepEqual(sizes,[photo.id]);
    assert.deepEqual(rows[1],{...settings,provider:'pinterest',channelId:'pinterest',title,
      text:post.variantTexts.pinterest,media:image,imageSize:1});
  }
  post.variantTexts.pinterest='';
  assert.equal(read(pinOptions)[1].text,'');
});

test('invalid Pin fields, unsupported media and missing or oversized stored images leave other channels available',()=>{
  const {post,providers}=pinFixture();
  const others=['linkedin','threads'];
  assert.deepEqual(providers(),others);
  for(const size of [null,undefined,0,-1,1.5,'24',NaN,2*1024*1024+1]){
    assert.deepEqual(providers({getStoredMediaSize:()=>size}),others);
  }
  for(const images of [[],[reel],[{...photo,type:'image/webp'}],[photo,{...photo,id:'two',url:'/api/planner/media/two'}],
    [{...photo,name:' '}],[{...photo,name:'a\n.jpg'}],[{...photo,alt:'a'.repeat(501)}],[{...photo,alt:'\udfff'}],[{...photo,alt:'\u0000'}]]){
    post.channelMediaItems.pinterest=images;
    assert.deepEqual(providers(pinOptions),others);
  }
  post.channelMediaItems.pinterest=[photo];
  for(const title of [undefined,null,'a'.repeat(101),'\u001f','\ud800']){
    post.title=title;
    assert.deepEqual(providers(pinOptions),others);
  }
  post.title='';
  for(const text of ['a'.repeat(801),'\u007f','\ud800']){
    post.variantTexts.pinterest=text;
    assert.deepEqual(providers(pinOptions),others);
  }
});

test('only a connected Pinterest channel without conflicting history can supply the second approval',()=>{
  const {state:plan,post,journal,providers}=fixture(['facebook','pinterest']);
  post.channelMediaItems.pinterest=[photo];
  assert.deepEqual(providers(pinOptions),[]);
  journal.readyProviders.push('pinterest');
  const both=['facebook','pinterest'];
  assert.deepEqual(providers(pinOptions),both);
  for(const patch of [{loginRoutes:{facebook:'linked',pinterest:'start'}},{renewableProviders:[{provider:'pinterest'}]},
      {historyCoverage:{...journal.historyCoverage,social:false}},{accountIssues:{pinterest:'storage'}},
      {manual:[{postId,channelId:'pinterest',confirmedAt:scheduledAt}]}]){
    assert.deepEqual(batchCandidates(plan,{...journal,...patch},postId,{now,...pinOptions}),[]);
  }
  for(const state of ['scheduled','unconfirmed','blocked','published','rejected','cancelled','expired']){
    journal.social=[record('pinterest',state,{sourceMatches:false})];
    assert.deepEqual(providers(pinOptions),['cancelled','expired'].includes(state)?both:[]);
  }
});

test('both server lead-time boundaries are inclusive, and local times never substitute for saved UTC',()=>{
  const {post,providers}=fixture();
  const max=30*86400000;
  for(const ms of [due-60000,due-max])assert.deepEqual(providers({now:ms}),ids);
  for(const ms of [due-59999,due-max-1,due,due+60000,NaN,null,-1,String(now)])assert.deepEqual(providers({now:ms}),[]);
  for(const patch of [{status:'draft'},{status:'archived'},{planningStatus:{kind:'review'}},{planningStatus:{kind:'past'}},
      {scheduledInstant:null},{scheduledInstant:'2026-10-26T14:00:00Z'},{scheduledInstant:'2026-10-26T15:00:00.000+01:00'},
      {scheduledAt:'2026-10-26T14:00'},{scheduledAt:null},{calendarTime:{instant:'2026-10-26T13:00:00.000Z'}},
      {timeZone:'+01:00'},{timeZone:'Europe/Invalid'},{scheduleBinding:{schemaVersion:0}},{cover:'sunrise'},
      {media:null},{publishedAt:scheduledAt},{publishedUrl:'https://example.invalid'}]) {
    const f=fixture();
    Object.assign(f.post,patch);
    assert.deepEqual(f.read(),[],JSON.stringify(patch));
  }
  post.scheduledAt='2026-10-25T02:30';
  for(const hour of ['00','01']){
    post.scheduledInstant='2026-10-25T'+hour+':30:00.000Z';
    assert.deepEqual(providers(),ids);
  }
});

test('a queue-bound appointment must still match each channel rule and the saved revision',()=>{
  const {state,post,providers}=fixture();
  const policy={timezone,minimumGapMinutes:0,overlapChoice:'reject'};
  for(const item of state.channels)item.postingSchedule={schemaVersion:1,...policy,paused:false,
    slots:[{id:'slot',weekday:1,time:'15:00'}]};
  post.scheduleBinding={schemaVersion:1,mode:'queue',instant:scheduledAt,selectedAt:new Date(now-60000).toISOString(),
    sourceRevision:7,refs:ids.map(channelId=>({channelId,slotId:'slot',local:post.scheduledAt,...policy}))};
  assert.deepEqual(providers(),ids);
  post.scheduleBinding.sourceRevision=9;
  assert.deepEqual(providers(),[]);
  post.scheduleBinding.sourceRevision=7;
  state.channels[0].postingSchedule.paused=true;
  assert.deepEqual(providers(),[]);
});

test('insufficient, ambiguous and stale inputs never create a multi-account action',()=>{
  for(const revision of [-1,'8',8.5,undefined,Number.MAX_SAFE_INTEGER+1]){
    const f=fixture();
    f.state.revision=revision;
    assert.deepEqual(f.read(),[]);
  }
  for(const patch of [{phase:'loading'},{plannerState:{}},{historyCoverage:null},{historyCoverage:{manual:false}},
      {manual:undefined},{historyCoverage:{social:true,meta:true,schedule:true}},
      {readyProviders:[],loginRoutes:{facebook:'linked',instagram:'start'}}]){
    const f=fixture();
    Object.assign(f.journal,patch);
    assert.deepEqual(f.read(),[]);
  }
  const f=fixture();
  assert.deepEqual(batchCandidates(f.state,undefined,postId,{now}),[]);
  assert.deepEqual(batchCandidates({...f.state},f.journal,postId,{now}),[]);
  f.state.posts.push({...f.post});
  assert.deepEqual(f.read(),[]);
  f.state.posts.pop();
  f.state.channels.push({...f.state.channels[0]});
  assert.deepEqual(f.read(),[]);
  f.state.channels.pop();
  f.post.channels.push('facebook');
  assert.deepEqual(f.read(),[]);
  assert.deepEqual(fixture(['facebook']).read(),[]);
});

test('multiple channels on one platform require individual review, and two distinct providers must remain',()=>{
  const f=fixture([...ids,'second']);
  f.state.channels.at(-1).platform='facebook';
  assert.deepEqual(f.providers(),ids.slice(1));
  f.state.channels.find(row=>row.id==='instagram').enabled=false;
  assert.deepEqual(f.providers(),['linkedin','threads']);
  f.state.channels.find(row=>row.id==='linkedin').enabled=false;
  assert.deepEqual(f.providers(),[]);
});

test('history, scheduler and connection evidence are independent for each provider',()=>{
  for(const patch of [{enabled:false},{runnerReady:false},{hasMore:true},{jobs:undefined}]){
    const {journal,providers}=fixture();
    Object.assign(journal.schedule,patch);
    assert.deepEqual(providers(),['linkedin','threads']);
  }
  for(const key of ['meta','schedule','social']){
    const {journal,providers}=fixture();
    journal.historyCoverage[key]=false;
    assert.deepEqual(providers(),key==='social'?['facebook','instagram']:['linkedin','threads']);
  }
  const {journal,providers}=fixture();
  journal.historyPartial=true;
  journal.historyCoverage.bluesky=false;
  assert.deepEqual(providers(),ids);
  journal.accountIssues={instagram:'storage',threads:'profile'};
  assert.deepEqual(providers(),['facebook','linkedin']);
  journal.accountIssues={};
  journal.loginRoutes.instagram='instagram';
  journal.readyProviders=['threads'];
  assert.deepEqual(providers(),['facebook','threads']);
  journal.renewableProviders=[{provider:'threads'}];
  assert.deepEqual(providers(),[]);
  journal.readyProviders=['linkedin','threads'];
  journal.renewableProviders=[];
  journal.loginRoutes={facebook:'start'};
  assert.deepEqual(providers(),['linkedin','threads']);
});

test('prior attempts require individual review except clearly cancelled or expired reservations',()=>{
  for(const [provider,key] of [['facebook','meta'],['instagram','jobs'],['linkedin','social'],['threads','social']]){
    for (const state of ['scheduled','processing','published','unconfirmed','blocked','rejected','cancelled','expired']){
      const {journal,providers}=fixture();
      const list=key==='jobs'?journal.schedule.jobs:journal[key];
      list.push(record(provider,state,{sourceMatches:false}));
      const closed=['expired','cancelled'].includes(state);
      assert.deepEqual(providers(),closed?ids:ids.filter(id=>id!==provider),provider+' '+state);
      if (closed) {
        list.push(record(provider,'published',{id:'2'.repeat(64),sourceMatches:false}));
        assert.deepEqual(providers(),ids.filter(id=>id!==provider));
      }
    }
  }
  const {journal,providers}=fixture();
  journal.manual=[{postId,channelId:'facebook',confirmedAt:scheduledAt}];
  journal.social=[record('threads'),record('linkedin','unconfirmed',{postId:'another'})];
  assert.deepEqual(providers(),['instagram','linkedin']);
  journal.schedule.jobs=[record('instagram','cancelled')];
  journal.meta=[record('instagram','unconfirmed')];
  assert.deepEqual(providers(),[]);
});

test('only native saved media and provider-specific valid text pass the same checks as individual delivery',()=>{
  const {post,providers,read}=fixture();
  const png={...photo,id:'png',url:'/api/planner/media/png',type:'image/png',name:'Winter.png'};
  post.channelMediaItems.facebook=post.mediaItems=[png];
  post.variantTexts.facebook='';
  post.channelMediaItems.instagram=[photo];
  post.variantTexts.instagram='';
  assert.deepEqual(providers(),ids);
  assert.deepEqual(read().slice(0,2).map(row=>row.media),[png,photo]);
  post.channelMediaItems.instagram=[{...png,id:'two',url:'/api/planner/media/two'}];
  assert.deepEqual(providers(),['facebook','linkedin','threads']);
  post.channelMediaItems.facebook=post.mediaItems=[reel];
  assert.deepEqual(providers(),['linkedin','threads']);
  post.channelMediaItems.instagram=[];
  post.channelMediaItems.facebook=post.mediaItems=[];
  post.variantTexts.facebook='a'.repeat(5001);
  assert.deepEqual(providers(),['linkedin','threads']);
  post.variantTexts.facebook='Text';
  post.variantTexts.threads='🌍'.repeat(126);
  assert.deepEqual(providers(),['facebook','linkedin']);
  post.channelMediaItems.linkedin=[photo];
  assert.deepEqual(providers(),['facebook','linkedin']);
  assert.deepEqual(read().find(row=>row.provider==='linkedin').media,photo);
  post.channelMediaItems.linkedin=[reel];
  assert.deepEqual(providers(),[]);
  post.variantTexts.threads='Text';
  post.channelMediaItems.linkedin=[];
  post.channelMediaItems.instagram=[{...photo,name:''}];
  assert.deepEqual(providers(),['facebook','linkedin','threads']);
  post.channelMediaItems.instagram=[{...photo,url:'https://example.invalid/photo'}];
  assert.deepEqual(providers(),[]);
  post.channelMediaItems.instagram=[{name:'Winter.jpg',alt:'Schnee',type:'image/jpeg',dataUrl:'data:image/jpeg;base64,QQ=='}];
  assert.deepEqual(providers(),[]);
});

test('existing Meta photos and reels with empty optional alt text keep their stored metadata',()=>{
  const {post,read,providers}=fixture();
  post.channelMediaItems.facebook=post.mediaItems=[{...photo,alt:''}];
  for (const media of [photo,reel]){
    post.channelMediaItems.instagram=[{...media,alt:''}];
    assert.deepEqual(providers(),ids);
    assert.deepEqual(read().slice(0,2).map(row=>row.media.alt),['','']);
  }
});

test('a shared stored image is checked once and Meta sizes obey the provider limits',()=>{
  const {post,providers,journal}=fixture([...ids,'pinterest']);
  journal.readyProviders.push('pinterest');
  post.channelMediaItems.facebook=post.mediaItems=[photo];
  post.channelMediaItems.pinterest=[photo];
  const lookups=[];
  assert.deepEqual(providers({getStoredMediaSize:id=>{
    lookups.push(id);
    return (id===photo.id?2:8)*1024*1024;
  }}),[...ids,'pinterest']);
  assert.deepEqual(lookups.sort(),[photo.id,reel.id]);
  assert.deepEqual(providers({getStoredMediaSize:id=>(id===photo.id?2:8)*1024*1024+1}),['facebook','linkedin','threads']);
  assert.deepEqual(providers({getStoredMediaSize:()=>8*1024*1024+1}),['linkedin','threads']);
});

test('real planner projection binds the stored media, inherited text and confirmed revision to the same appointment',async()=>{
  const channels=[...ids,'pinterest'];
  const raw={schemaVersion:3,revision:8,settings:{timezone:'UTC'},
    channels:channels.map(id=>({id,platform:id,name:id,handle:'',color:'#123456',enabled:true,postingSchedule:null,connectionStatus:'manual'})),
    media:[{id:photo.id,url:photo.url,filename:photo.name,mimeType:photo.type,size:1024,altText:''}],
    posts:[{id:postId,stage:'planned',title:'Winter',tags:[],body:'Gemeinsam',scheduleBinding:null,scheduledAt,timezone,
      variants:channels.map(channelId=>({id:'v-'+channelId,channelId,format:'post',status:'planned',scheduledAt,timezone,
        publishedAt:null,publishedUrl:null,mediaIds:['instagram','pinterest'].includes(channelId)?[photo.id]:[],
        inheritsBody:channelId!=='threads',body:channelId==='threads'?'Eigener Text':'Gemeinsam'}))}]};
  const store=createTaktStore({timezone:'UTC',channels:CHANNELS,client:{load:async()=>structuredClone(raw)}});
  const state=normalizeState(await store.load());
  const journal={...fixture().journal,plannerState:state};
  journal.readyProviders.push('pinterest');
  const rows=batchCandidates(state,journal,postId,{now,getStoredMediaSize:store.getStoredMediaSize});
  assert.deepEqual(rows.map(row=>row.text),['Gemeinsam','Gemeinsam','Gemeinsam','Eigener Text','Gemeinsam']);
  assert.deepEqual(rows[1],{...settings,provider:'instagram',channelId:'instagram',text:'Gemeinsam',media:{...photo,alt:''}});
  assert.deepEqual(rows[4],{...settings,provider:'pinterest',channelId:'pinterest',text:'Gemeinsam',media:{...photo,alt:''},
    title:'Winter',imageSize:1024});
  Object.assign(raw.posts[0].variants[0],{status:'published',publishedAt:scheduledAt});
  await assert.rejects(store.load());
});
