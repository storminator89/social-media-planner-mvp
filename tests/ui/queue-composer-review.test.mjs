import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS} from '../../public/model.js';
import {composerReviewHistoryReady,composerReviewHref} from '../../public/queue-delivery.js';

const image={id:'img',url:'/api/planner/media/img',type:'image/jpeg',name:'Morgen.jpg',alt:'Sonnenaufgang'};
const video={id:'film',url:'/api/planner/media/film',type:'video/mp4',name:'Morgen.mp4',alt:'Zeitraffer'};
const scheduled={status:'scheduled',scheduledAt:'2040-01-02T10:00',scheduledInstant:'2040-01-02T09:00:00.000Z',timeZone:'Europe/Berlin'};
const paths={
  facebook:'/meta.html',instagram:'/meta.html',bluesky:'/bluesky-publish.html',
  linkedin:'/social-publish.html?provider=linkedin',threads:'/social-publish.html?provider=threads',
  tiktok:'/tiktok-upload.html',reddit:'/reddit-publish.html',pinterest:'/pinterest-publish.html',
  youtube:'',mastodon:'/mastodon-publish.html'
};
const social=['linkedin','threads','tiktok','pinterest','reddit'];
const size=()=>1000;

function fixture(provider) {
  const mediaItems=['youtube','tiktok'].includes(provider)?[video]:['instagram','pinterest'].includes(provider)?[image]:[];
  const post={id:'beitrag',text:'Sonnenaufgang am Meer',title:'Morgen',status:'draft',channels:[provider],mediaItems};
  const state={revision:17,posts:[post],channels:CHANNELS.map(channel=>({...channel,platform:channel.id,enabled:true}))};
  const journal={phase:'ready',plannerState:state,manual:[],meta:[],schedule:{jobs:[],hasMore:false},social:[],
    bluesky:[],youtube:[],mastodon:[],readyProviders:social.includes(provider)?[provider]:[],
    historyCoverage:{manual:true,meta:true,schedule:true,social:true,bluesky:true,youtube:true,mastodon:true}};
  const reference={provider,postId:post.id,channelId:provider,revision:state.revision};
  const href=paths[provider]+(provider==='youtube'?'#youtube-planner=':'#planner=')+post.id+
    (provider==='mastodon'?'':'&channel='+provider)+'&revision=17';
  return {state,post,journal,reference,href,review:(getSize=size)=>composerReviewHref(state,journal,reference,getSize),
    ready:()=>composerReviewHistoryReady(state,journal,reference)};
}

test('only local native reviews for a saved single draft or fixed appointment, without login routes',()=>{
  for (const provider of Object.keys(paths)) {
    const {state,post,journal,reference,href,review,ready}=fixture(provider);
    const before=structuredClone(journal);
    assert.equal(ready(),true,provider);
    assert.equal(review(),href,provider);
    assert.deepEqual(journal,before);
    Object.assign(post,scheduled);
    assert.equal(review(),href,provider);
    journal.loginRoutes={[provider]:'linked'};
    assert.equal(composerReviewHref(state,journal,{...reference,href:'https://example.invalid/'},size),href);
    for (const blocker of [{loginRoutes:{[provider]:'start'}},{accountIssues:{[provider]:'profile'}},
      {renewableProviders:[{provider}]}]) {
      assert.equal(composerReviewHistoryReady(state,{...journal,...blocker},reference),false);
      assert.equal(composerReviewHref(state,{...journal,...blocker},reference,size),null);
    }
  }
  assert.equal(fixture('x').review(),null);
  assert.equal(fixture('other').ready(),false);
});

test('only the exact saved revision, post and enabled unique target can enter review',()=>{
  const {state,journal,reference,post,review}=fixture('facebook');
  for (const patch of [{revision:16},{revision:'17'},{postId:'other'},{postId:'beitrag&channel=x'},
    {provider:'instagram'},{channelId:'instagram'},{channelId:'instagram',provider:'instagram'}]) {
    assert.equal(composerReviewHref(state,journal,{...reference,...patch}),null);
  }
  assert.equal(composerReviewHref(state,null,reference),null);
  assert.equal(composerReviewHref(state,journal,null),null);
  for (const patch of [{phase:'loading'},{phase:undefined},{plannerState:{...state}},{plannerState:null}]) {
    assert.equal(composerReviewHref(state,{...journal,...patch},reference),null);
  }
  for (const patch of [{status:'idea'},{status:'archived'},{planningStatus:{kind:'review'}},{scheduleBinding:{}},
    {channels:['facebook','facebook']},{publishedAt:scheduled.scheduledInstant},{publishedUrl:'https://example.invalid/'}]) {
    state.posts=[{...post,...patch}];
    assert.equal(review(),null);
  }
  state.posts=[post,{...post}];
  assert.equal(review(),null);
  state.posts=[post];
  for (const patch of [{enabled:false},{enabled:0},{platform:null},{platform:'instagram'}]) {
    state.channels=[{id:'facebook',...patch}];
    assert.equal(review(),null);
  }
  state.channels=[{id:'facebook'},{id:'facebook'}];
  assert.equal(review(),null);
});

test('every multichannel target has its own guard and none opens an individual review',()=>{
  const {state,journal,post,review,ready}=fixture('facebook');
  Object.assign(post,scheduled,{channels:['facebook','threads']});
  const threads={postId:'beitrag',channelId:'threads',provider:'threads',revision:17};
  assert.equal(ready(),true);
  assert.equal(review(),null);
  assert.equal(composerReviewHistoryReady(state,journal,threads),false);
  journal.readyProviders=['threads'];
  assert.equal(composerReviewHistoryReady(state,journal,threads),true);
  assert.equal(composerReviewHref(state,journal,threads),null);
  journal.manual=[{postId:'beitrag',channelId:'threads'}];
  assert.equal(composerReviewHistoryReady(state,journal,threads),false);
  assert.equal(ready(),true);
});

test('manual and provider histories must both exist and be complete for the requested target',()=>{
  for (const provider of Object.keys(paths)) {
    const {state,journal,reference,review,href}=fixture(provider);
    const groups=['facebook','instagram'].includes(provider)?['meta','schedule']:[social.includes(provider)?'social':provider];
    for (const group of ['manual',...groups]) {
      for (const flag of [false,undefined,1]) {
        const historyCoverage={...journal.historyCoverage,[group]:flag};
        assert.equal(composerReviewHref(state,{...journal,historyCoverage},reference,size),null);
      }
      assert.equal(composerReviewHref(state,{...journal,[group]:undefined},reference,size),null);
    }
    if (groups.includes('schedule')) {
      assert.equal(composerReviewHref(state,{...journal,schedule:{jobs:[],hasMore:true}},reference,size),null);
    }
    if (social.includes(provider)) {
      for (const readyProviders of [[],['other'],provider,undefined]) {
        assert.equal(composerReviewHref(state,{...journal,readyProviders},reference,size),null);
      }
    }
    journal.historyCoverage[provider==='youtube'?'social':'youtube']=false;
    journal.historyPartial=true;
    journal.errors=['other'];
    assert.equal(review(),href);
    journal.manual.push({postId:reference.postId,channelId:reference.channelId});
    assert.equal(review(),null);
  }
});

test('closed jobs never hide earlier confirmed, active or ambiguous attempts on the same variant',()=>{
  for (const [provider,group,states] of [
    ['facebook','schedule',['scheduled','processing','published','unconfirmed']],
    ['instagram','meta',['published','processing','unconfirmed']],
    ['bluesky','bluesky',['published','unconfirmed']],
    ['mastodon','mastodon',['published','unconfirmed']],
    ['youtube','youtube',['uploaded','unconfirmed']],
    ['tiktok','social',['processing','inbox','published','unconfirmed']],
    ['linkedin','social',['scheduled','published','unconfirmed']]
  ]) {
    const {journal,reference,ready}=fixture(provider);
    const rows=group==='schedule'?journal.schedule.jobs:journal[group];
    for (const state of states) {
      for (const sourceMatches of [true,false]) {
        rows.splice(0,rows.length,{...reference,id:'first',state,sourceMatches},{...reference,id:'next',state:'cancelled',sourceMatches:false});
        assert.equal(ready(),false,provider+' '+state);
      }
    }
  }
  const {journal,reference,ready}=fixture('facebook');
  journal.schedule.jobs=[{...reference,id:'same',state:'blocked'}];
  journal.meta=[{...reference,id:'same',state:'unconfirmed',sourceMatches:false}];
  assert.equal(ready(),false);
  journal.meta[0].state='rejected';
  assert.equal(ready(),true);
  journal.meta[0].remoteId='123';
  assert.equal(ready(),false);
});

test('saved appointment and variant must remain unambiguous and supported by the native review',()=>{
  const {state,post,review}=fixture('facebook');
  for (const patch of [{scheduledAt:scheduled.scheduledAt},{...scheduled,scheduledInstant:null},
    {...scheduled,planningStatus:{kind:'past'}},{...scheduled,scheduledInstant:'2040-01-02T10:00:00+01:00'},
    {...scheduled,scheduledAt:'2040-01-02T09:00'},{...scheduled,timeZone:'invalid'},
    {...scheduled,calendarTime:{instant:'other'}},{cover:'nature'},{media:null},{attachments:[image]},
    {variantTexts:{facebook:'a'.repeat(5001)}},{channelMediaItems:{facebook:[image]}},{mediaItems:[image,image]}]) {
    state.posts=[{...post,...patch}];
    assert.equal(review(),null);
  }
  for (const provider of ['threads','linkedin','reddit','mastodon','youtube','tiktok']) {
    const item=fixture(provider);
    item.post.mediaItems=[image];
    if(provider==='linkedin'){
      assert.match(item.review(),/provider=linkedin/);
      item.post.mediaItems=[image,{...image,id:'second',url:'/api/planner/media/second'}];
    }
    assert.equal(item.review(),null);
  }
});

test('media review checks the actual saved file, type and byte limit, including Instagram MP4 reels',()=>{
  const mib=1024*1024;
  for (const [provider,file,limit] of [
    ['facebook',video,8*mib],['facebook',{...image,type:'image/png'},8*mib],['instagram',image,8*mib],['instagram',video,8*mib],
    ['bluesky',image,2_000_000],['pinterest',image,2*mib],['tiktok',video,8*mib]
  ]) {
    const {state,post,reference,journal,review,href}=fixture(provider);
    post.mediaItems=[file];
    assert.equal(review(id=>id===file.id?limit:null),href);
    assert.equal(composerReviewHref(state,journal,reference),null);
    for (const bytes of [null,NaN,0,-1,1.5,limit+1]) assert.equal(review(()=>bytes),null);
    assert.equal(review(()=>{throw Error('offline');}),null);
    for (const patch of [{url:'/api/planner/media/other'},{alt:' '},{name:'\n'}, {type:'video/webm',id:null}]) {
      post.mediaItems=[{...file,...patch}];
      assert.equal(review(),null);
    }
  }
  for (const [provider,file] of [['facebook',{...video,type:'video/webm'}],['instagram',{...image,type:'image/png'}],
    ['instagram',{...video,type:'video/webm'}],['pinterest',{...image,type:'image/webp'}]]) {
    const item=fixture(provider);
    item.post.mediaItems=[file];
    assert.equal(item.review(),null);
  }
});
