import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS} from '../../public/model.js';
import {composerLoginSelection,composerReviewHref,queuedLogin,sameComposerRoute} from '../../public/queue-delivery.js';

const image={id:'img',url:'/api/planner/media/img',type:'image/jpeg',name:'Morgen.jpg',alt:'Sonnenaufgang'};
const video={id:'film',url:'/api/planner/media/film',type:'video/mp4',name:'Morgen.mp4',alt:'Zeitraffer'};
const plan={status:'scheduled',scheduledAt:'2040-01-02T10:00',scheduledInstant:'2040-01-02T09:00:00.000Z',timeZone:'Europe/Berlin'};
const upgrade=Object.freeze({target:'instagram',connectionId:'df51333b-bd96-4bb5-b166-553701ac580d',
  revision:4,expiresAtMs:Date.parse('2041-01-01T00:00:00.000Z')});
const size=()=>1024;
const providers=['facebook','instagram','bluesky','linkedin','youtube','threads','tiktok','pinterest','reddit'];

function setup(provider,route='start') {
  const mediaItems=['youtube','tiktok'].includes(provider)?[video]:['instagram','pinterest'].includes(provider)?[image]:[];
  const post={id:'post',title:'Morgen',text:'Sonnenaufgang am Meer',channels:[provider],status:'draft',mediaItems};
  const state={revision:12,posts:[post],channels:CHANNELS.map(channel=>({...channel,platform:channel.id,enabled:true}))};
  const journal={phase:'ready',plannerState:state,manual:[],meta:[],schedule:{jobs:[],hasMore:false},social:[],
    bluesky:[],youtube:[],mastodon:[],readyProviders:[],renewableProviders:[],loginRoutes:{[provider]:structuredClone(route)},
    historyCoverage:{manual:true,meta:true,schedule:true,social:true,bluesky:true,youtube:true,mastodon:true}};
  const reference={provider,postId:post.id,channelId:provider,revision:state.revision};
  return {state,post,journal,reference,select:(getSize=size)=>composerLoginSelection(state,journal,reference,route,getSize)};
}

test('one explicit login resolves the Queue review for the saved variant without manufacturing a publishing grant',()=>{
  for (const [provider,route] of [...providers.map(id=>[id,'start']),['instagram','instagram'],['instagram',upgrade]]) {
    const {state,journal,post,reference,select}=setup(provider,route);
    const button={dataset:{queueConnect:post.id,queueDeliveryChannel:provider,revision:'12'}};
    for (const timing of [{},plan]) {
      Object.assign(post,timing);
      const before=structuredClone(journal);
      const selection=select();
      assert.equal(selection?.provider,provider);
      assert.deepEqual(selection.route,route);
      assert.deepEqual(selection,queuedLogin(state,journal,button,size));
      assert.match(selection.href,/^(?:\/[^/]|#youtube-planner=)/);
      assert.ok(selection.href.endsWith('planner=post&channel='+provider+'&revision=12'));
      assert.equal(composerReviewHref(state,journal,reference,size),null);
      assert.deepEqual(journal,before);
    }
  }
});

test('only the exact login provider and original Instagram upgrade grant survive another read',()=>{
  const routes=['start','instagram',upgrade];
  for (const original of routes) {
    const {journal,select}=setup('instagram',original);
    for (const current of routes) {
      journal.loginRoutes.instagram=structuredClone(current);
      assert.equal(sameComposerRoute(original,journal.loginRoutes.instagram),original===current);
      assert.equal(!!select(),original===current);
    }
  }
  const {journal,select}=setup('instagram',upgrade);
  for (const patch of [{connectionId:'2f51333b-bd96-4bb5-b166-553701ac580d'},{revision:5},
    {target:'facebook'},{expiresAtMs:upgrade.expiresAtMs-1},{expiresAtMs:upgrade.expiresAtMs+1}]) {
    journal.loginRoutes.instagram={...upgrade,...patch};
    assert.equal(select(),null);
  }
  for (const route of [null,undefined,'linked','choose','renew','unknown',{},Object.create(upgrade),
    {...upgrade,revision:0},{...upgrade,expiresAtMs:'1'},{...upgrade,connectionId:'invalid'},{...upgrade,extra:true}]) {
    assert.equal(sameComposerRoute(route,route),false);
    const h=setup('instagram',route);
    assert.equal(composerLoginSelection(h.state,h.journal,h.reference,route,size),null);
  }
  for (const id of providers.filter(id=>id!=='instagram')) {
    assert.equal(setup(id,'instagram').select(),null);
    assert.equal(setup(id,upgrade).select(),null);
  }
});

test('linked, renewable, manual, unconfigured and unverified targets do not start a login',()=>{
  for (const provider of ['mastodon','x','other']) assert.equal(setup(provider).select(),null);
  for (const provider of providers) {
    for (const patch of [{loginRoutes:{}},{loginRoutes:null},{loginRoutes:{[provider]:'linked'}},
      {readyProviders:[provider]},{renewableProviders:[{provider}]},{accountIssues:{[provider]:'storage'}},
      {phase:'loading'},{plannerState:{}},{manual:undefined},{historyCoverage:{manual:true}}]) {
      const {journal,select}=setup(provider);
      Object.assign(journal,patch);
      assert.equal(select(),null,provider);
    }
  }
});

test('another post, edited selection or ambiguous planner snapshot invalidates the transition',()=>{
  for (const change of [
    h=>h.reference.provider='facebook',h=>h.reference.channelId='facebook',h=>h.reference.postId='else',
    h=>h.reference.revision='12',h=>h.state.revision++,h=>h.state.posts.push({...h.post}),
    h=>h.post.channels.push('facebook'),h=>h.post.channels.push('threads'),h=>h.state.channels=[],
    h=>h.state.channels=[{id:'threads',enabled:false}],h=>h.state.channels=[{id:'threads',platform:'reddit'}],
    h=>h.post.status='idea',h=>h.post.status='scheduled',h=>h.post.scheduleBinding={},
    h=>Object.assign(h.post,plan,{scheduledAt:'2040-01-02T10:01'}),h=>h.post.planningStatus={kind:'review'},
    h=>h.post.mediaItems=[image],h=>h.post.variantTexts={threads:'🌊'.repeat(126)},h=>h.journal.readyProviders=null
  ]) {
    const h=setup('threads');
    change(h);
    assert.equal(h.select(),null,String(change));
  }
});

test('all relevant histories must be complete and no other receipt may be hidden by a closed job',()=>{
  for (const [provider,group] of [['facebook','schedule'],['instagram','meta'],['threads','social'],
    ['youtube','youtube'],['bluesky','bluesky']]) {
    const {journal,reference,select}=setup(provider);
    const rows=group==='schedule'?journal.schedule.jobs:journal[group];
    journal.historyCoverage[group]=false;
    assert.equal(select(),null);
    journal.historyCoverage[group]=true;
    journal.manual.push({...reference});
    assert.equal(select(),null);
    journal.manual.length=0;
    for (const state of ['scheduled','processing','inbox','unconfirmed','published','uploaded']) {
      rows.splice(0,rows.length,{...reference,id:'first',state,sourceMatches:false},
        {...reference,id:'second',state:'cancelled',sourceMatches:false});
      assert.equal(select(),null);
    }
  }
});

test('stored media are checked again at selection time, including size and format for reels and Bluesky images',()=>{
  for (const [provider,file,limit] of [['instagram',video,8388608],['facebook',image,8388608],
    ['bluesky',image,2_000_000],['pinterest',image,2097152],['tiktok',video,8388608]]) {
    const {post,select}=setup(provider);
    post.mediaItems=[file];
    assert.ok(select(id=>id===file.id?limit:null));
    for (const size of [undefined,0,limit+1]) assert.equal(select(()=>size),null);
    assert.equal(select(()=>{throw Error('offline');}),null);
    post.mediaItems=[{...file,url:'/api/planner/media/other'}];
    assert.equal(select(),null);
    post.mediaItems=[{...file,alt:' '}];
    assert.equal(select(),null);
  }
});
