import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS} from '../../public/model.js';
import {composerLoginSelection,composerReviewHref,composerXChoice,matchingComposerSelection,queuedLogin} from '../../public/queue-delivery.js';

const image={id:'img',url:'/api/planner/media/img',type:'image/jpeg',name:'Morgen.jpg',alt:'Sonnenaufgang'};
const video={id:'film',url:'/api/planner/media/film',type:'video/mp4',name:'Morgen.mp4',alt:'Zeitraffer'};
const plan={status:'scheduled',scheduledAt:'2040-01-02T10:00',scheduledInstant:'2040-01-02T09:00:00.000Z',timeZone:'Europe/Berlin'};
const ids=CHANNELS.map(channel=>channel.id);
const instagramUpgrade={target:'instagram',connectionId:'df51333b-bd96-4bb5-b166-553701ac580d',
  revision:4,expiresAtMs:Date.parse('2041-01-01T00:00:00.000Z')};

function setup(provider='threads',channels=['instagram',provider],route='start') {
  const media=id=>['youtube','tiktok'].includes(id)?[video]:['instagram','pinterest'].includes(id)?[image]:[];
  const post={id:'post',title:'Morgen',text:'Allgemein',channels:[...channels],status:'draft',
    mediaItems:media(channels[0]),channelMediaItems:Object.fromEntries(channels.map(id=>[id,media(id)])),
    variantTexts:{[provider]:'Eigener Text 🌱'}};
  const state={revision:12,posts:[post],channels:CHANNELS.map(channel=>({...channel,platform:channel.id,enabled:true}))};
  const journal={phase:'ready',plannerState:state,manual:[],meta:[],schedule:{jobs:[],hasMore:false},social:[],
    bluesky:[],youtube:[],mastodon:[],readyProviders:[],renewableProviders:[],loginRoutes:provider==='mastodon'?{}:{[provider]:structuredClone(route)},
    historyCoverage:{manual:true,meta:true,schedule:true,social:true,bluesky:true,youtube:true,mastodon:true}};
  const ref={provider,postId:post.id,channelId:provider,revision:state.revision,selection:[...channels].reverse()};
  const sizes=[];
  const size=id=>{sizes.push(id);return 1234;};
  return {state,post,journal,ref,sizes,matches:()=>matchingComposerSelection(state,post,ref),
    login:(getSize=size)=>composerLoginSelection(state,journal,ref,route,getSize),
    review:()=>composerReviewHref(state,journal,ref,size)};
}

test('one active tab can log in against the entire reordered saved selection without affecting other variants',()=>{
  for (const provider of ids.filter(id=>!['x','mastodon'].includes(id))) {
    const h=setup(provider,ids);
    Object.freeze(h.ref.selection);
    for (const timing of [{},plan]) {
      Object.assign(h.post,timing);
      const before=structuredClone(h.journal);
      assert.equal(h.matches(),true,provider);
      const login=h.login();
      assert.equal(login?.provider,provider);
      assert.equal(login.route,'start');
      assert.ok(login.href.endsWith('planner=post&channel='+provider+'&revision=12'));
      assert.deepEqual(h.sizes.splice(0),h.post.channelMediaItems[provider].map(file=>file.id));
      const button={dataset:{queueConnect:'post',queueDeliveryChannel:provider,revision:'12'}};
      assert.deepEqual(login,queuedLogin(h.state,h.journal,button,()=>1234));
      assert.deepEqual(h.journal,before);
    }
    h.journal.loginRoutes[provider]='linked';
    h.journal.readyProviders=[provider];
    assert.equal(h.review(),null);
  }
});

test('the tab uses only its own text and stored media, never the first variant or another provider’s file',()=>{
  const h=setup();
  h.post.text='';
  h.post.variantTexts.instagram='a'.repeat(2500);
  h.state.channels=CHANNELS;
  assert.equal(h.login().provider,'threads');
  assert.deepEqual(h.sizes,[]);
  h.post.variantTexts.threads='🌱'.repeat(126);
  assert.equal(h.login(),null);
  h.post.variantTexts.threads='Neuer Text';
  h.post.channelMediaItems.threads=[image];
  assert.equal(h.login(),null);
  const reel=setup('instagram',['pinterest','instagram'],'instagram');
  reel.post.channelMediaItems.instagram=[video];
  assert.equal(reel.login().route,'instagram');
  assert.deepEqual(reel.sizes,['film']);
  assert.equal(reel.login(()=>8388609),null);
  reel.post.channelMediaItems.instagram=[];
  assert.equal(reel.login(),null);
  reel.post.channelMediaItems.instagram=[image];
  reel.post.mediaItems=[];
  assert.equal(reel.login(),null);
});

test('only an explicit and complete multichannel selection of unique active standard channels qualifies',()=>{
  for (const change of [
    h=>delete h.ref.selection,h=>h.ref.selection=null,h=>h.ref.selection='threads',h=>h.ref.selection=[],
    h=>h.ref.selection=['threads'],h=>h.ref.selection=['threads','threads'],h=>h.ref.selection=['threads','reddit'],
    h=>h.post.channels=['threads','threads'],h=>h.post.channels.pop(),h=>h.post.channels.push('x'),
    h=>h.ref.selection.push('reddit'),h=>h.ref.selection=[...ids,'extra'],h=>delete h.ref.selection[1],
    h=>Object.defineProperty(h.ref.selection,'0',{get(){throw Error('must not read accessor');}}),
    h=>h.ref.provider='x',h=>h.ref.channelId='instagram',h=>h.ref.provider=h.ref.channelId='reddit',
    h=>h.ref.revision='12',h=>h.state.revision++,h=>h.ref.postId='other',h=>h.state.channels.shift(),
    h=>h.state.channels[0].enabled=false,h=>h.state.channels[0].platform='facebook',
    h=>h.state.channels[0].platform=null,h=>h.state.channels.push({...h.state.channels[0]})
  ]) {
    const h=setup();
    change(h);
    assert.equal(h.matches(),false,String(change));
    assert.equal(h.login(),null,String(change));
  }
  const custom=setup('threads',['custom','threads']);
  custom.state.channels.push({id:'custom',platform:'custom',enabled:true});
  assert.equal(custom.matches(),false);
  assert.equal(custom.login(),null);
  const single=setup('threads',['threads']);
  assert.equal(single.matches(),false);
  assert.equal(single.login(),null);
  delete single.ref.selection;
  assert.equal(single.login().provider,'threads');
});

test('OAuth route, account, planner time, and all prior attempts remain bound to the selected variant',()=>{
  const h=setup('instagram',['x','instagram'],instagramUpgrade);
  h.journal.manual=[{postId:'post',channelId:'x'}];
  assert.deepEqual(h.login().route,instagramUpgrade);
  h.journal.loginRoutes.instagram.revision++;
  assert.equal(h.login(),null);
  for (const change of [
    h=>h.journal.accountIssues={threads:'profile'},h=>h.journal.renewableProviders.push({provider:'threads'}),
    h=>h.journal.historyCoverage.social=false,h=>h.journal.historyCoverage.manual=false,h=>h.journal.phase='loading',
    h=>h.journal.manual.push({...h.ref}),h=>h.journal.social.push({...h.ref,state:'unconfirmed'}),
    h=>h.journal.social.push({...h.ref,state:'published',sourceMatches:false}),h=>h.journal.readyProviders.push('threads'),
    h=>h.post.scheduleBinding={},h=>h.post.cover='nature',h=>h.post.status='archived',
    h=>Object.assign(h.post,plan,{scheduledAt:'2040-01-02T11:00'})
  ]) {
    const fixture=setup();
    change(fixture);
    assert.equal(fixture.login(),null,String(change));
  }
});

test('Mastodon may open only its internal setup for a verified selection and X never opens from a tab',()=>{
  const h=setup('mastodon');
  assert.equal(h.login(),null);
  assert.equal(h.review(),'/mastodon-publish.html#planner=post&revision=12');
  assert.deepEqual(h.sizes,[]);
  h.journal.manual.push({...h.ref});
  assert.equal(h.review(),null);
  h.journal.manual=[];
  h.post.channelMediaItems.mastodon=[image];
  assert.equal(h.review(),null);
  h.post.channelMediaItems.mastodon=[];
  delete h.ref.selection;
  assert.equal(h.review(),null);
  const x=setup('x');
  assert.equal(x.matches(),false);
  assert.equal(x.login(),null);
  assert.equal(x.review(),null);
  assert.equal(composerXChoice(x.state,x.journal,x.ref),null);
});
