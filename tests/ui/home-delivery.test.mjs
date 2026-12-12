import test from 'node:test';
import assert from 'node:assert/strict';
import {homeDeliveries} from '../../public/home-delivery.js';
import {journalRows} from '../../public/publication-journal.js';

const early='2026-07-07T10:00:00.000Z',later='2026-07-08T10:00:00.000Z',today='2026-07-09T10:00:00.000Z';
const now=Date.parse(today);
const coverage={manual:true,meta:true,schedule:true,social:true,bluesky:true,youtube:true};
const scheduled=(id,channels,instant=early)=>({
  id,channels,title:'Beitrag '+id,text:'Meine Variante',status:'scheduled',tags:['Sommer'],
  scheduledInstant:instant,scheduledAt:instant.slice(0,16),timeZone:'UTC'
});
function fixture(posts) {
  const channels=[...new Set(posts.flatMap(post=>post.channels))].map(id=>({
    id,platform:id==='film'?'youtube':id,name:'Kanal '+id,enabled:id!=='disabled'
  }));
  const state={settings:{timezone:'UTC'},channels,posts};
  const journal={phase:'ready',plannerState:state,historyCoverage:coverage};
  return {state,journal,read:(options={})=>homeDeliveries(state,{...journal,...options},now)};
}
function receipt(channelId,state,patch={}) {
  const provider=channelId==='film'?'youtube':channelId;
  const meta=['instagram','facebook'].includes(channelId);
  return {provider,id:'a'.repeat(meta?64:43),postId:'a',channelId,state,sourceMatches:true,recordedAt:later,...patch};
}
const job=(state,patch={})=>receipt('facebook',state,{scheduled:true,scheduledAt:early,timezone:'UTC',...patch});
const manual=(channelId,confirmedAt=today)=>({postId:'a',channelId,confirmedAt});

test('only a current, ready journal can contribute home delivery actions',()=>{
  const {state,journal,read}=fixture([scheduled('a',['x'])]);
  const before=structuredClone({state,journal});
  for(const phase of ['idle','loading','error'])assert.deepEqual(read({phase}),[]);
  assert.deepEqual(read({plannerState:{...state}}),[]);
  assert.deepEqual(homeDeliveries(state,undefined,now),[]);
  assert.deepEqual(read({channel:'other',tag:'other',query:'other'}),[{
    kind:'waiting',postId:'a',channelId:'x',provider:'x',title:'Beitrag a',channelName:'Kanal x',
    state:'waiting',recordedAt:early,href:null
  }]);
  assert.deepEqual({state,journal},before);
});

test('handoffs require complete channel-specific evidence and an actual due time',()=>{
  const {read}=fixture([scheduled('a',['x','facebook','threads','bluesky','film'],today),
    scheduled('future',['x'],'2026-07-09T10:01:00.000Z'),{...scheduled('draft',['x']),status:'draft'}]);
  assert.equal(read().length,5);
  for(const historyCoverage of [null,undefined,{}, {...coverage,manual:false}])assert.deepEqual(read({historyCoverage}),[]);
  const partial={historyCoverage:{manual:true,meta:true,schedule:false,social:false,bluesky:true},
    errors:['Meta-Termine'],historyPartial:true};
  assert.deepEqual(read(partial).map(r=>r.channelId).sort(),['bluesky','x']);
  const failed=read({...partial,social:[receipt('threads','unconfirmed')]});
  assert.equal(failed[0].kind,'attention');
  assert.equal(failed[0].channelId,'threads');
  assert.equal(failed.length,3);
});

test('errors come first, newest first, followed by oldest pending handoffs including TikTok inbox',()=>{
  const {read}=fixture([scheduled('a',['facebook','instagram','tiktok','x','threads']),scheduled('b',['x'],today)]);
  const rows=read({
    schedule:{jobs:[job('blocked',{recordedAt:null})]},
    meta:[receipt('instagram','rejected',{id:'c'.repeat(64),recordedAt:today})],
    social:[receipt('threads','expired'),receipt('tiktok','inbox',{id:'t'.repeat(43)})]
  });
  assert.deepEqual(rows.map(row=>[row.kind,row.channelId,row.state]),[
    ['attention','instagram','rejected'],['attention','threads','expired'],['attention','facebook','blocked'],
    ['waiting','x','waiting'],['waiting','tiktok','inbox'],['waiting','x','waiting']
  ]);
  assert.equal(rows[2].href,'/meta.html#receipt='+'a'.repeat(64));
  assert.equal(rows[2].recordedAt,early);
  assert.equal(rows[4].href,'/tiktok-upload.html#receipt='+'t'.repeat(43));
});

test('each variant has only its current action and only a safe internal receipt link',()=>{
  const {read}=fixture([scheduled('a',['threads','film','bluesky','pinterest'])]);
  const rows=read({
    social:[
      receipt('threads','blocked',{recordedAt:early}),receipt('threads','expired',{id:'b'.repeat(43)}),
      receipt('pinterest','blocked',{id:'https://example.invalid/',remoteUrl:'https://example.invalid/'})
    ],
    youtube:[receipt('film','blocked',{privacyStatus:'private',sourceMatches:false})],
    bluesky:[receipt('bluesky','unconfirmed',{remoteUrl:'https://example.invalid/'})]
  });
  assert.equal(rows.length,4);
  const byChannel=Object.fromEntries(rows.map(row=>[row.channelId,row]));
  assert.equal(byChannel.threads.href,'/social-publish.html?provider=threads#receipt='+'b'.repeat(43));
  assert.equal(byChannel.threads.state,'expired');
  assert.equal(byChannel.film.provider,'youtube');
  assert.equal(byChannel.film.href,'#youtube-upload='+'a'.repeat(43));
  assert.equal(byChannel.bluesky.href,'/bluesky-publish.html#receipt='+'a'.repeat(43));
  assert.equal(byChannel.pinterest.href,null);
  assert.doesNotMatch(JSON.stringify(rows),/https?:|example\.invalid|privacyStatus|sourceMatches/);
});

test('later confirmed results resolve earlier attempts, including uncertain and manually confirmed ones',()=>{
  const {read}=fixture([scheduled('a',['threads','tiktok','film','facebook','instagram','bluesky'])]);
  assert.deepEqual(read({
    social:[receipt('threads','rejected'),receipt('threads','published',{id:'b'.repeat(43),recordedAt:today}),
      receipt('tiktok','inbox'),receipt('tiktok','published',{id:'c'.repeat(43),recordedAt:today})],
    youtube:[receipt('film','unconfirmed'),receipt('film','uploaded',{id:'d'.repeat(43),recordedAt:today})],
    schedule:{jobs:[job('expired')]},
    meta:[receipt('facebook','published',{recordedAt:today}),receipt('instagram','unconfirmed',{id:'e'.repeat(64)})],
    bluesky:[receipt('bluesky','unconfirmed')],manual:[manual('instagram'),manual('bluesky')]
  }),[]);
  const active=read({manual:[manual('threads',early)],social:[receipt('threads','unconfirmed')]});
  assert.equal(active.find(row=>row.channelId==='threads').state,'unconfirmed');
});

test('a later scheduled retry or processing attempt suppresses alerts and duplicate handoffs',()=>{
  const {read}=fixture([scheduled('a',['threads','tiktok','film','facebook'])]);
  assert.deepEqual(read({
    social:[receipt('threads','blocked'),receipt('threads','scheduled',{id:'b'.repeat(43),recordedAt:today}),
      receipt('tiktok','processing')],
    schedule:{jobs:[job('processing')]},youtube:[receipt('film','processing')]
  }),[]);
});

test('closed old versions release the edited post, but ambiguous attempts still need review',()=>{
  const {read}=fixture([scheduled('a',['threads','film','bluesky','pinterest'])]);
  const rows=read({
    social:[receipt('threads','blocked',{sourceMatches:false}),receipt('pinterest','cancelled')],
    youtube:[receipt('film','uploaded',{sourceMatches:false})],
    bluesky:[receipt('bluesky','unconfirmed',{sourceMatches:false})]
  });
  assert.equal(rows.length,4);
  assert.equal(rows[0].state,'unconfirmed');
  assert.ok(rows.slice(1).every(row=>row.state==='waiting'&&row.href===null));
});

test('a rejected previous version stays in history but releases only the edited, due variant',()=>{
  for(const [provider,source] of [['threads','social'],['tiktok','social'],['instagram','meta']]){
    const {state,journal,read}=fixture([scheduled('a',[provider],today)]);
    const previous=receipt(provider,'rejected',{sourceMatches:false});
    const history={[source]:[previous]};
    const rows=journalRows(state,{...journal,...history,now});
    assert.equal(rows.counts.attention,1);
    assert.equal(rows.counts.waiting,1);
    assert.deepEqual(read(history).map(r=>[r.channelId,r.kind,r.state,r.href]),[[provider,'waiting','waiting',null]]);
    assert.deepEqual(homeDeliveries(state,{...journal,...history},now-1),[]);
    assert.deepEqual(read({...history,historyCoverage:{...coverage,[source]:false}}),[]);
    assert.deepEqual(read({...history,manual:[manual(provider)]}),[]);
    const current=receipt(provider,'rejected');
    assert.deepEqual(read({[source]:[current]}).map(r=>r.state),['rejected']);
    const active=receipt(provider,'unconfirmed',{id:'b'.repeat(previous.id.length),sourceMatches:false});
    assert.deepEqual(read({[source]:[previous,active]}).map(r=>r.state),['unconfirmed']);
  }
});

test('an earlier YouTube upload still processing prevents a second handoff after edits',()=>{
  const {state,journal,read}=fixture([scheduled('a',['film','x'])]);
  const youtube=[receipt('film','processing',{sourceMatches:false,privacyStatus:'private'})];
  const rows=journalRows(state,{...journal,youtube,channel:'film',now});
  assert.equal(rows.counts.processing,1);
  assert.equal(rows.counts.waiting,0);
  assert.deepEqual(read({youtube}).map(row=>row.channelId),['x']);
});

test('disabled, removed, archived, standalone and wrong-channel receipts stay out of active planner tasks',()=>{
  const {state,read}=fixture([{...scheduled('a',['disabled','threads','pinterest']),status:'draft'},
    {...scheduled('b',['reddit']),status:'archived'}]);
  state.channels=state.channels.filter(channel=>channel.id!=='pinterest');
  assert.deepEqual(read({
    social:[receipt('disabled','blocked'),receipt('pinterest','blocked'),receipt('threads','blocked',{provider:'reddit'}),
      receipt('threads','blocked',{postId:null,channelId:null,targetLabel:'Standalone'}),
      receipt('reddit','blocked',{postId:'b'}),receipt('threads','blocked',{postId:'removed'})]
  }),[]);
  assert.equal(read({social:[receipt('threads','blocked')]}).length,1);
});

test('schedules needing review and posts without an instant never invent a handoff',()=>{
  const post=scheduled('a',['x']);
  post.scheduleBinding={schemaVersion:1,mode:'queue',instant:early,selectedAt:today,sourceRevision:1,
    refs:[{channelId:'x',slotId:'monday',local:early.slice(0,16),timeZone:'UTC',offset:'+00:00'}]};
  const missing={...scheduled('missing',['x']),scheduledAt:null,scheduledInstant:null};
  assert.deepEqual(fixture([post,missing]).read(),[]);
});
