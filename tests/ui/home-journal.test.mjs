import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createManualPublicationClient} from '../../public/manual-publication.js';
import {homeDeliveries} from '../../public/home-delivery.js';
import {loadMetaHistory,loadMetaSchedule,loadBlueskyHistory,loadMastodonHistory,loadSocialHistory,loadYouTubeHistory,socialProviders} from '../../public/publication-journal.js';

const app=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8');
const source=app.slice(app.indexOf('async function refreshJournal('),app.indexOf('\nfunction openEditorialHandoff('));
const paths={
  manual:'/api/planner/publications/manual',
  meta:'/api/providers/meta/publishing/history',
  schedule:'/api/providers/meta/publishing/schedule',
  bluesky:'/api/providers/bluesky/publishing/history',
  mastodon:'/api/providers/mastodon/publishing/history',
  social:'/api/providers/social/publishing/history',
  youtube:'/api/providers/youtube/planner/receipts'
};
const replies={
  manual:{receipts:[]},
  meta:{receipts:[],hasMore:false},
  schedule:{jobs:[],enabled:true,runnerReady:true,hasMore:false},
  bluesky:{receipts:[],hasMore:false},
  mastodon:{receipts:[],hasMore:false},
  social:{receipts:[],hasMore:false,readyProviders:['linkedin']},
  youtube:{schemaVersion:1,receipts:[],hasMore:false}
};
const social=['linkedin','threads','reddit','tiktok','pinterest'];
const meta=['instagram','facebook'];
const all=[...meta,...social,'youtube','bluesky','mastodon','x'];
const plan=(providers)=>({
  settings:{timezone:'UTC'},channels:providers.map(id=>({id,name:id})),
  posts:[{id:'one',title:'Termin',text:'Hallo',status:'scheduled',tags:[],channels:providers,
    scheduledAt:'2026-07-07T10:00',scheduledInstant:'2026-07-07T10:00:00.000Z',timeZone:'UTC'}]
});

function setup(t,{hosted=true,reply=key=>Response.json(replies[key])}={}) {
  const calls=[],routes=[];
  t.mock.method(globalThis,'fetch',async(path,options={})=>{
    calls.push([options.method??'GET',path]);
    return reply(Object.keys(paths).find(key=>paths[key]===path));
  });
  const ctx=vm.createContext({
    config:{enableHostedProviderCallbacks:hosted},state:plan(all),journalRequest:0,journal:{phase:'idle'},
    fetch,manualPublications:createManualPublicationClient(),socialProviders,
    loadMetaHistory,loadMetaSchedule,loadBlueskyHistory,loadMastodonHistory,loadSocialHistory,loadYouTubeHistory,
    renderJournalChange(){},loadQueueRoutes(snapshot){routes.push(snapshot);}
  });
  vm.runInContext(source,ctx);
  const expectReads=(...keys)=>assert.deepEqual(calls.splice(0).sort(),keys.map(key=>['GET',paths[key]]).sort());
  return {ctx,expectReads,routes};
}

test('Home reads manual confirmations and exactly one copy of each required local history',async t=>{
  const {ctx,expectReads,routes}=setup(t);
  for (const [ids,expected] of [
    [['x'],[]],[['mastodon','x'],['mastodon']],
    ...meta.map(id=>[[id],['meta','schedule']]),
    ...social.map(id=>[[id],['social']]),
    [['youtube'],['youtube']],[['bluesky'],['bluesky']],
    [[...meta,...social],['meta','schedule','social']]
  ]) {
    const state=plan(ids);
    const snapshot=await ctx.readJournalSnapshot(state,ids);
    expectReads('manual',...expected);
    assert.equal(snapshot.plannerState,state);
    assert.equal(snapshot.phase,'ready');
    assert.equal(snapshot.errors.length,0);
    assert.equal(snapshot.historyPartial,false);
    for(const key of ['manual',...expected]) assert.equal(snapshot.historyCoverage[key],true);
  }
  assert.equal(routes.length,0);
  assert.equal(ctx.journal.phase,'idle');
});

test('manual-only installations read no hosted endpoints even for a multi-platform plan',async t=>{
  const {ctx,expectReads}=setup(t,{hosted:false});
  const snapshot=await ctx.readJournalSnapshot(ctx.state,all);
  expectReads('manual');
  assert.equal(snapshot.historyCoverage.manual,true);
  assert.equal(snapshot.errors.length,0);
  assert.equal(homeDeliveries(ctx.state,snapshot,Date.UTC(2026,6,8)).length,all.length);
});

for (const [failed,message,affected] of [
  ['manual','Manuelle Veröffentlichungen',all],
  ['meta','Meta-Verlauf',meta],
  ['schedule','Geplanter Meta-Versand',meta],
  ['social','Verlauf für LinkedIn, Threads, Pinterest, Reddit und TikTok',social],
  ['youtube','YouTube-Uploads',['youtube']],
  ['mastodon','Mastodon-Verlauf',['mastodon']],
  ['bluesky','Bluesky-Verlauf',['bluesky']]
]) test('Home suppresses false handoff reminders only where evidence is missing after a failed '+failed+' GET',async t=>{
  const {ctx,expectReads}=setup(t,{reply:key=>key===failed?Response.json({}, {status:503}):Response.json(replies[key])});
  const snapshot=await ctx.readJournalSnapshot(ctx.state,all);
  expectReads(...Object.keys(paths));
  assert.equal(snapshot.phase,'ready');
  assert.deepEqual([...snapshot.errors],[message]);
  for(const key of Object.keys(paths)) assert.equal(snapshot.historyCoverage[key],key!==failed,key);
  const tasks=homeDeliveries(ctx.state,snapshot,Date.UTC(2026,6,8));
  assert.deepEqual(tasks.map(row=>row.provider).sort(),all.filter(id=>!affected.includes(id)).sort());
});

test('a clipped history still shows saved failures while withholding unproven due reminders',async t=>{
  const receipt={id:'a'.repeat(64),provider:'instagram',postId:'one',channelId:'instagram',variantId:'one-instagram',
    state:'rejected',sourceMatches:true,targetLabel:'Studio',remoteId:null,recordedAt:'2026-07-07T10:01:00.000Z'};
  const {ctx,expectReads}=setup(t,{reply:key=>Response.json(key==='meta'?{receipts:[receipt],hasMore:true}:replies[key])});
  const state=plan([...meta,'youtube']);
  const snapshot=await ctx.readJournalSnapshot(state,state.posts[0].channels);
  expectReads('manual','meta','schedule','youtube');
  assert.equal(snapshot.historyPartial,true);
  assert.equal(snapshot.historyCoverage.meta,false);
  assert.equal(snapshot.errors.length,0);
  const tasks=homeDeliveries(state,snapshot,Date.UTC(2026,6,8));
  assert.deepEqual(tasks.map(row=>[row.provider,row.kind]),[['instagram','attention'],['youtube','waiting']]);
  assert.equal(tasks[0].href,'/meta.html#receipt='+receipt.id);
});

test('a clipped Mastodon history keeps unconfirmed attempts without suggesting other Mastodon posts are due',async t=>{
  const receipt={id:'a'.repeat(64),provider:'mastodon',postId:'one',channelId:'mastodon',account:'studio',
    state:'unconfirmed',sourceMatches:false,remoteUrl:null,visibility:'direct',recordedAt:'2026-07-07T10:01:00.000Z'};
  const {ctx,expectReads}=setup(t,{reply:key=>Response.json(key==='mastodon'?{receipts:[receipt],hasMore:true}:replies[key])});
  const state=plan(['mastodon','x']);
  state.posts.push({...state.posts[0],id:'two',channels:['mastodon']});
  const snapshot=await ctx.readJournalSnapshot(state,state.posts[0].channels);
  expectReads('manual','mastodon');
  assert.equal(snapshot.historyPartial,true);
  assert.equal(snapshot.historyCoverage.mastodon,false);
  assert.equal(snapshot.errors.length,0);
  const tasks=homeDeliveries(state,snapshot,Date.UTC(2026,6,8));
  assert.deepEqual(tasks.map(row=>[row.provider,row.kind]),[['mastodon','attention'],['x','waiting']]);
  assert.equal(tasks[0].href,'/mastodon-publish.html#receipt='+receipt.id);
});

test('a late partial Home response cannot replace the complete Queue journal or restart login checks',async t=>{
  const delayed=Promise.withResolvers();
  let first=true;
  const {ctx,expectReads,routes}=setup(t,{reply:key=>{
    if(key==='manual' && first){first=false;return delayed.promise;}
    return Response.json(replies[key]);
  }});
  const state=ctx.state=plan(['youtube']);
  const home=ctx.readJournalSnapshot(state,['youtube']);
  expectReads('manual','youtube');
  await ctx.refreshJournal();
  expectReads(...Object.keys(paths));
  const queue=ctx.journal;
  assert.equal(queue.phase,'ready');
  assert.equal(queue.plannerState,state);
  assert.deepEqual([...queue.readyProviders],['linkedin']);
  delayed.resolve(Response.json({}, {status:503}));
  const partial=await home;
  assert.equal(partial.historyCoverage.manual,false);
  assert.equal(ctx.journal,queue);
  assert.equal(queue.historyCoverage.manual,true);
  assert.equal(queue.errors.length,0);
  assert.equal(routes.length,1);
  assert.equal(routes[0],queue);
  expectReads();
});
