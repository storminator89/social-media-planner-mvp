import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS} from '../../public/model.js';
import {postHandoff} from '../../public/editorial-handoff.js';
import {composerXChoice,composerLoginSelection,composerReviewHistoryReady,composerReviewHref} from '../../public/queue-delivery.js';

function setup() {
  const post={id:'entwurf',channels:['x'],status:'draft',text:'Allgemein',variantTexts:{x:'Guten Morgen 🌱\n#Garten'},
    mediaItems:[],cover:null,scheduledInstant:null,scheduledAt:null,scheduleBinding:null};
  const state={revision:12,posts:[post],channels:CHANNELS.map(channel=>({...channel,platform:channel.id,enabled:true}))};
  const journal={phase:'ready',plannerState:state,manual:[],historyCoverage:{manual:true}};
  const reference={provider:'x',channelId:'x',postId:post.id,revision:state.revision};
  return {state,post,journal,reference,select:()=>composerXChoice(state,journal,reference)};
}

test('the X editor gets only the confirmed text variant and never becomes a login or native review target',()=>{
  const {state,journal,post,reference,select}=setup();
  const before=structuredClone(journal);
  const choice=select();
  assert.deepEqual(choice,postHandoff(post,state.channels,state.revision)[0]);
  assert.equal(choice.xQuick,true);
  assert.equal(choice.text,post.variantTexts.x);
  assert.deepEqual(choice.files,[]);
  assert.deepEqual(journal,before);
  for (const route of ['start','linked']) {
    journal.loginRoutes={x:route};
    assert.equal(composerLoginSelection(state,journal,reference,route),null);
    assert.equal(composerReviewHistoryReady(state,journal,reference),false);
    assert.equal(composerReviewHref(state,journal,reference),null);
  }
  delete post.variantTexts;
  assert.equal(select().text,post.text);
});

test('the planner revision, active target, post and history snapshot must agree',()=>{
  const {state,journal,reference}=setup();
  for (const patch of [{revision:11},{revision:'12'},{provider:'threads'},{channelId:'threads'},{postId:'other'}]) {
    assert.equal(composerXChoice(state,journal,{...reference,...patch}),null);
  }
  assert.equal(composerXChoice(state,journal,null),null);
  assert.equal(composerXChoice(state,null,reference),null);
  for (const change of [
    h=>h.reference.revision=h.state.revision=-1,h=>h.reference.revision=h.state.revision=1.5,
    h=>h.reference.postId=h.post.id='bad?id',h=>h.state.posts.push({...h.post}),h=>h.post.channels=[],
    h=>h.post.channels.push('x'),h=>h.post.channels.push('threads'),h=>h.state.channels=[],
    h=>h.state.channels.push({id:'x'}),h=>h.state.channels=[{id:'x',enabled:false}],
    h=>h.state.channels=[{id:'x',platform:'threads'}],h=>h.journal.phase='loading',
    h=>h.journal.plannerState={...h.state},h=>delete h.journal.historyCoverage,
    h=>h.journal.historyCoverage.manual=false,h=>h.journal.historyCoverage.manual=1,h=>delete h.journal.manual
  ]) {
    const h=setup();
    change(h);
    assert.equal(h.select(),null,String(change));
  }
});

test('only the X receipt for this post blocks manual handoff, even after the text changes',()=>{
  const {journal,post,select}=setup();
  journal.manual.push({postId:post.id,channelId:'threads'},{postId:'other',channelId:'x'});
  journal.historyCoverage.social=false;
  assert.ok(select());
  journal.manual.push({postId:post.id,channelId:'x',confirmedAt:'2026-03-01T10:00:00.000Z',sourceMatches:false});
  post.variantTexts.x='Folgebeitrag';
  assert.equal(select(),null);
});

test('no scheduled or published post, hidden appointment, attachment or unsupported text is transferred',()=>{
  const file={id:'img',url:'/api/planner/media/img',name:'Bild.png',type:'image/png',alt:'Sonnenblume'};
  for (const patch of [{status:'scheduled'},{status:'idea'},{status:'archived'},{planningStatus:{kind:'review'}},
    {planningStatus:{kind:'planned'}},{scheduledAt:'2040-01-02T10:00'},{scheduledInstant:'2040-01-02T09:00:00.000Z'},
    {calendarTime:{instant:'2040-01-02T09:00:00.000Z'}},{scheduleBinding:{}},{slot:{}},
    {publishedAt:'2026-03-01T10:00:00.000Z'},{publishedUrl:'https://example.invalid/'},
    {cover:'nature'},{media:file},{attachments:[file]},{mediaItems:[file]},{channelMediaItems:{x:[file]}},
    {mediaItems:[{name:'Bild.png',type:'image/png',alt:'Sonnenblume',dataUrl:'data:image/png;base64,QUJD'}]}]) {
    const h=setup();
    Object.assign(h.post,patch);
    assert.equal(h.select(),null,JSON.stringify(patch));
  }
  const {post,select}=setup();
  for (const text of ['','  ','🌱'.repeat(281),'a\x00b','\ud800']) {
    post.variantTexts.x=text;
    assert.equal(select(),null);
  }
  post.variantTexts.x='🌱'.repeat(280);
  assert.equal(select().text,post.variantTexts.x);
});
