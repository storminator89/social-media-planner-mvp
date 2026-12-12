import test from 'node:test';
import assert from 'node:assert/strict';
import {batchCandidates,batchConnections,createBatchConnectionsReader,immediateCandidates} from '../../public/queue-batch-candidates.js';

const now=Date.parse('2026-10-24T12:00:00.000Z');
const postId='winter',scheduledAt='2026-10-26T14:00:00.000Z',timezone='Europe/Berlin';
const due=Date.parse(scheduledAt);
const photo={id:'photo',url:'/api/planner/media/photo',name:'Winter.jpg',type:'image/jpeg',alt:'Schnee'};
const upgrade={target:'instagram',connectionId:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,expiresAtMs:now+60000};
const all=['linkedin','instagram','pinterest','facebook','threads'];
const options={now,getStoredMediaSize:id=>id===photo.id?2048:null};
const receipt=(provider,state,extra={})=>({id:'2'.repeat(64),postId,provider,channelId:provider,state,
  sourceMatches:true,recordedAt:'2026-10-23T12:00:00.000Z',...extra});

function fixture(channels=all) {
  const post={id:postId,channels:[...channels],status:'scheduled',title:'Zum Winter',text:'Frost',
    variantTexts:{instagram:'Schnee!',threads:'Schnee im Garten'},
    scheduledAt:'2026-10-26T15:00',scheduledInstant:scheduledAt,timeZone:timezone,scheduleBinding:null,
    channelMediaItems:Object.fromEntries(channels.map(id=>[id,['instagram','pinterest'].includes(id)?[{...photo}]:[]]))};
  post.mediaItems=structuredClone(post.channelMediaItems[channels[0]]??[]);
  const state={revision:8,posts:[post],channels:channels.map(id=>({id,platform:id,name:id,enabled:true}))};
  const journal={phase:'ready',plannerState:state,batchLoaded:true,errors:[],historyPartial:false,
    historyCoverage:{manual:true,meta:true,schedule:true,social:true},manual:[],social:[],meta:[],
    schedule:{enabled:true,runnerReady:true,hasMore:false,jobs:[]},
    readyProviders:['linkedin'],renewableProviders:[],accountIssues:{},
    loginRoutes:{facebook:'linked',instagram:'instagram',threads:'start',pinterest:'start'}};
  const read=(settings={})=>batchConnections(state,journal,postId,{...options,...settings});
  return {state,post,journal,read};
}

test('all five accounts keep their saved order and exact routes without exposing content or granting approval',()=>{
  const {state,journal,read}=fixture();
  const before=structuredClone({state,journal});
  const sizes=[];
  assert.deepEqual(read({getStoredMediaSize:id=>{sizes.push(id);return 2048;}}),
    all.map(provider=>({provider,channelId:provider,postId,revision:8,scheduledAt,timezone,
      route:journal.loginRoutes[provider]??'linked'})));
  assert.deepEqual(sizes,[photo.id]);
  assert.deepEqual(batchCandidates(state,journal,postId,options).map(row=>row.provider),['linkedin','facebook']);
  assert.deepEqual({state,journal},before);
});

test('a pair can be entirely pending or entirely linked, without requiring unrelated services',()=>{
  const {state,journal,read}=fixture(['threads','linkedin']);
  journal.schedule=null;
  journal.historyCoverage={manual:true,social:true,youtube:false,mastodon:false};
  journal.historyPartial=true;
  journal.errors=['YouTube-Uploads'];
  journal.readyProviders=[];
  journal.loginRoutes={threads:'start',linkedin:'start'};
  assert.deepEqual(read().map(row=>row.route),['start','start']);
  assert.deepEqual(batchCandidates(state,journal,postId,options),[]);
  journal.loginRoutes={};
  journal.readyProviders=['linkedin','threads'];
  assert.deepEqual(read().map(row=>row.route),['linked','linked']);
  assert.equal(batchCandidates(state,journal,postId,options).length,2);
});

test('a shared Facebook login, direct Instagram and a still valid grant upgrade remain distinct',()=>{
  const {journal,read}=fixture(['facebook','instagram']);
  journal.loginRoutes={facebook:'start',instagram:'start'};
  assert.deepEqual(read().map(row=>row.route),['start','start']);
  journal.loginRoutes={facebook:'linked',instagram:'start'};
  assert.deepEqual(read(),[]);
  journal.loginRoutes={facebook:'start',instagram:upgrade};
  assert.deepEqual(read(),[]);
  journal.loginRoutes={facebook:'linked',instagram:'instagram'};
  assert.deepEqual(read().map(row=>row.route),['linked','instagram']);
  journal.loginRoutes.instagram=upgrade;
  assert.equal(read()[1].route,upgrade);
  assert.deepEqual(read({now:upgrade.expiresAtMs}),[]);
  for(const route of [{...upgrade,revision:0},{...upgrade,connectionId:'unknown'},{...upgrade,target:'facebook'},
      {...upgrade,redirect:'https://example.invalid'},{...upgrade,expiresAtMs:null},'upgrade',null]){
    journal.loginRoutes.instagram=route;
    assert.deepEqual(read(),[]);
  }
  journal.loginRoutes.instagram='linked';
  assert.deepEqual(read().map(row=>row.route),['linked','linked']);
});

test('the reader isolates posts and a fresh check sees every new receipt and variant change',()=>{
  const {state,post,journal,read}=fixture();
  state.posts.push({...structuredClone(post),id:'next'});
  const first=createBatchConnectionsReader(state,journal,options);
  assert.deepEqual(first('missing'),[]);
  assert.deepEqual(first(postId),read());
  assert.equal(first('next').length,all.length);
  journal.manual.push({postId,channelId:'threads',confirmedAt:scheduledAt});
  const second=createBatchConnectionsReader(state,journal,options);
  assert.deepEqual(second(postId),[]);
  assert.equal(second('next').length,all.length);
  state.posts[1].variantTexts.threads=' ';
  assert.deepEqual(batchConnections(state,journal,'next',options),[]);
});

test('no account collection for subsets, aliases, disabled, missing or ambiguous channels',()=>{
  for(const ids of [[],['linkedin'],['threads','threads'],['linkedin','threads','youtube'],[...all,'x'],
      ['facebook','custom'],['linkedin','threads','reddit']]) assert.deepEqual(fixture(ids).read(),[]);
  for(const change of [
    ({state})=>state.channels.push({...state.channels[0]}),
    ({state})=>state.posts.push({...state.posts[0]}),
    ({state})=>state.channels.pop(),
    ({state})=>state.channels[1].platform='facebook',
    ({state})=>state.channels[0].enabled=false,
    ({state})=>state.channels[3].enabled='yes',
    ({state})=>state.revision='8',
    ({post})=>post.channels[1]='threads',
    ({post})=>post.channels.extra=true
  ]) {
    const f=fixture();
    change(f);
    assert.deepEqual(f.read(),[],String(change));
  }
  assert.deepEqual(fixture().read({channel:'facebook'}),[]);
});

test('the saved instant must match the local plan and the same inclusive scheduling window as approval',()=>{
  const {read}=fixture();
  for(const time of [due-60000,due-30*86400000]) assert.equal(read({now:time}).length,all.length);
  for(const time of [due-59999,due-30*86400000-1,due,due+60000,NaN]) assert.deepEqual(read({now:time}),[]);
  for(const patch of [{status:'draft'},{planningStatus:{kind:'review'}},{scheduleBinding:{schemaVersion:0}},
      {scheduledAt:'2026-10-26T14:00'},{scheduledInstant:'2026-10-26T14:00:00Z'},{timeZone:'Europe/Nowhere'},
      {calendarTime:{instant:'2026-10-26T13:00:00.000Z'}},{publishedAt:scheduledAt},{publishedUrl:'https://example.invalid'}]){
    const f=fixture();
    Object.assign(f.post,patch);
    assert.deepEqual(f.read(),[],JSON.stringify(patch));
  }
});

test('a missing, partial or failed history or shared Meta scheduler blocks the whole group before login',()=>{
  for(const patch of [{phase:'loading'},{plannerState:{}},{batchLoaded:false},
      {manual:undefined},{meta:undefined},{social:null},{readyProviders:null},{schedule:null}]) {
    const {journal,read}=fixture();
    Object.assign(journal,patch);
    assert.deepEqual(read(),[],JSON.stringify(patch));
  }
  for(const key of ['manual','meta','schedule','social']){
    const {journal,read}=fixture();
    journal.errors.push(key);
    journal.historyCoverage[key]=false;
    assert.deepEqual(read(),[],key);
    delete journal.historyCoverage[key];
    assert.deepEqual(read(),[],key);
  }
  for(const patch of [{enabled:false},{runnerReady:false},{hasMore:true},{hasMore:undefined},{jobs:null}]){
    const {journal,read}=fixture(['instagram','linkedin']);
    Object.assign(journal.schedule,patch);
    assert.deepEqual(read(),[],JSON.stringify(patch));
  }
});

test('a known route is mandatory for each pending account and must agree with the actual grant',()=>{
  for(const change of [
    j=>delete j.loginRoutes.pinterest,
    j=>j.loginRoutes=Object.assign(Object.create({facebook:'linked'}),{instagram:'instagram',threads:'start',pinterest:'start'}),
    j=>j.loginRoutes.linkedin='start',
    j=>j.loginRoutes.threads='linked',
    j=>j.loginRoutes.facebook='instagram',
    j=>j.loginRoutes.pinterest=upgrade,
    j=>j.loginRoutes.threads='https://example.invalid',
    j=>j.readyProviders.push('linkedin'),
    j=>j.readyProviders.push('threads'),
    j=>j.accountIssues.facebook='setup',
    j=>j.accountIssues.instagram='storage',
    j=>j.accountIssues.threads='unknown',
    j=>j.renewableProviders.push({provider:'pinterest'})
  ]) {
    const {journal,read}=fixture();
    change(journal);
    assert.deepEqual(read(),[],String(change));
  }
});

test('neither pending nor linked channels bypass conflicting jobs, hidden receipts or manual publication',()=>{
  for(const provider of all){
    const {journal,read}=fixture();
    const history=['facebook','instagram'].includes(provider)?'meta':'social';
    journal.manual.push({postId,channelId:provider,confirmedAt:scheduledAt});
    assert.deepEqual(read(),[]);
    journal.manual=[];
    for(const state of ['scheduled','processing','published','unconfirmed','blocked','rejected','unknown']){
      journal[history]=[receipt(provider,state)];
      assert.deepEqual(read(),[],provider+' '+state);
    }
    journal[history]=[receipt(provider,'cancelled',{sourceMatches:false})];
    assert.equal(read().length,all.length);
    journal[history].push(receipt(provider,'published',{sourceMatches:false}));
    assert.deepEqual(read(),[]);
  }
  const {journal,read}=fixture();
  journal.schedule.jobs=[receipt('instagram','cancelled')];
  journal.meta=[receipt('instagram','unconfirmed',{sourceMatches:false})];
  assert.deepEqual(read(),[]);
});

test('invalid saved material prevents any shortcut, including before the first account login',()=>{
  for(const change of [
    p=>p.attachments=[{name:'a.jpg'}],
    p=>p.variantTexts.threads='a'.repeat(501),
    p=>p.channelMediaItems.linkedin=[photo],
    p=>p.channelMediaItems.instagram=[],
    p=>p.channelMediaItems.instagram[0].url='blob:photo',
    p=>p.channelMediaItems.pinterest[0].name='\n.jpg',
    p=>p.channelMediaItems.pinterest[0].alt='a'.repeat(501),
    p=>p.variantTexts.pinterest='a'.repeat(801),
    p=>p.title='a'.repeat(101)
  ]){
    const {post,read}=fixture();
    change(post);
    assert.deepEqual(read(),[],String(change));
  }
  const {read}=fixture();
  for(const bytes of [null,0,1.5,2*1024*1024+1]) assert.deepEqual(read({getStoredMediaSize:()=>bytes}),[]);
  const f=fixture(['instagram','facebook']);
  f.journal.loginRoutes.instagram='linked';
  assert.deepEqual(f.read({getStoredMediaSize:undefined}),[]);
  assert.deepEqual(f.read({getStoredMediaSize(){throw Error('offline');}}),[]);
});

function draft(channels=all){
  const h=fixture(channels);
  Object.assign(h.post,{status:'draft',scheduledAt:null,scheduledInstant:null,scheduleBinding:null});
  h.journal.readyProviders=['linkedin','threads','pinterest'];
  h.journal.loginRoutes={facebook:'linked',instagram:'linked'};
  // Delivery history matters even when the background scheduler is disabled.
  Object.assign(h.journal.schedule,{enabled:false,runnerReady:false});
  return {...h,immediate:(opts={})=>immediateCandidates(h.state,h.journal,postId,{...options,...opts})};
}

test('the draft chooser has an explicit mode, exact per-channel media and no scheduling dependencies',()=>{
  const {immediate,state,journal,read}=draft();
  assert.deepEqual(read(),[]);
  assert.deepEqual(batchCandidates(state,journal,postId,options),[]);
  const rows=immediate();
  assert.deepEqual(rows.map(row=>row.provider),all);
  for(const item of rows){
    assert.equal(item.mode,'immediate');
    assert.equal(item.scheduledAt,null);
    assert.equal(item.timezone,null);
    assert.equal(item.revision,8);
    assert.equal(item.postId,postId);
    assert.equal(item.channelId,item.provider);
    assert.deepEqual(item.media,['instagram','pinterest'].includes(item.provider)?photo:null);
  }
  assert.equal(rows.find(row=>row.provider==='pinterest').imageSize,2048);
  assert.equal(rows.find(row=>row.provider==='threads').text,'Schnee im Garten');
  assert.deepEqual(immediate({channel:'facebook'}),[]);
});

test('a calendar slot, a stale schedule or incomplete manual history cannot turn into a draft publication',()=>{
  const planned=fixture();
  assert.deepEqual(immediateCandidates(planned.state,planned.journal,postId,options),[]);
  for(const change of [
    h=>h.post.scheduledInstant=scheduledAt,h=>h.post.scheduledAt='2026-10-26T15:00',
    h=>h.post.calendarTime={instant:scheduledAt},h=>h.post.scheduleBinding={},
    h=>h.post.slot=1,h=>h.post.status='idea',h=>h.post.status='scheduled',
    h=>h.post.attachments=['media'],h=>h.post.publishedUrl='https://example.org',
    h=>h.post.planningStatus={kind:'review'},h=>h.journal.batchLoaded=false,
    h=>h.journal.historyCoverage.manual=false,h=>h.state.posts.push({...h.post})
  ]){
    const h=draft();
    change(h);
    assert.deepEqual(h.immediate(),[],String(change));
  }
});

test('blocked, unpublished and already attempted variants keep their individual review path',()=>{
  const {journal,immediate}=draft();
  journal.historyCoverage.schedule=false;
  assert.deepEqual(immediate().map(item=>item.provider),['linkedin','pinterest','threads']);
  journal.manual.push({postId,channelId:'threads',confirmedAt:scheduledAt});
  assert.deepEqual(immediate().map(item=>item.provider),['linkedin','pinterest']);
  journal.social.push(receipt('linkedin','unconfirmed'));
  assert.deepEqual(immediate(),[]);
  journal.historyCoverage.schedule=true;
  journal.accountIssues={instagram:'profile'};
  assert.deepEqual(immediate().map(item=>item.provider),['pinterest','facebook']);
  journal.meta.push(receipt('facebook','published'));
  assert.deepEqual(immediate(),[]);
});
