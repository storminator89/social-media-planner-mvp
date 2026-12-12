import test from 'node:test';
import assert from 'node:assert/strict';
import {readMastodonReceipt} from '../../public/mastodon-receipt.js';
import {journalRows,loadMastodonHistory,publicationRecordHref,publicationRecords,readMastodonHistory,renderPublicationJournal} from '../../public/publication-journal.js';
import {canHandoffMastodon,queueDeliveryRenderer,queueDestinationMatch} from '../../public/queue-delivery.js';
import {homeDeliveries} from '../../public/home-delivery.js';
import {editorialHandoff,nativePublicationHandoff} from '../../public/editorial-handoff.js';

const recordedAt='2026-07-07T10:00:00.000Z',now=Date.parse(recordedAt)+3600000;
const receipt={id:'a'.repeat(64),provider:'mastodon',postId:'winter',channelId:'mastodon',state:'published',
  account:'Studio_1',visibility:'private',remoteUrl:'https://kanoa.de/@Studio_1/214',recordedAt,sourceMatches:true};
const uncertain={...receipt,id:'b'.repeat(64),state:'unconfirmed',remoteUrl:null};
const data={receipts:[receipt],hasMore:false};
const post={id:'winter',channels:['mastodon','x'],title:'Winter <Nord>',text:'Ein heller Morgen',tags:['Schnee'],mediaItems:[],
  status:'scheduled',scheduledAt:recordedAt.slice(0,16),scheduledInstant:recordedAt,timeZone:'UTC'};
const state={revision:7,settings:{timezone:'UTC'},posts:[post],
  channels:[{id:'mastodon',name:'Mastodon'},{id:'x',name:'X'}]};
const journal={phase:'ready',plannerState:state,manual:[],mastodon:[receipt],historyCoverage:{manual:true,mastodon:true},now,channel:'mastodon'};
const delivery=info=>queueDeliveryRenderer(state,{hosted:true,journal:info,channel:'mastodon'})(post);
const handoff=info=>canHandoffMastodon(state,info,post.id);
const tasks=info=>homeDeliveries(state,info,now).filter(row=>row.channelId==='mastodon');
const href=row=>'/mastodon-publish.html#receipt='+row.id;

test('a saved handoff shows the receipt for a matching or uncertain send, and only that channel',()=>{
  const choices=row=>editorialHandoff(state,post.id,{mastodonEnabled:true,mastodon:[row]});
  for(const item of [receipt,uncertain,{...uncertain,sourceMatches:false}]){
    const [target,x]=choices(item);
    assert.deepEqual(nativePublicationHandoff(target),{href:href(item),label:'Mastodon-Beleg öffnen'});
    assert.equal(target.external,undefined);
    assert.equal(target.mastodonHref,undefined);
    assert.equal(x.mastodonReceipt,undefined);
  }
  for(const item of [{...receipt,sourceMatches:false},{...receipt,postId:'another'},{...receipt,channelId:'x'}]){
    const [target]=choices(item);
    assert.equal(target.mastodonReceipt,undefined);
    assert.match(target.mastodonHref,/#planner=winter&revision=7$/);
  }
});

test('Mastodon history accepts exact owner-safe planner receipts and rejects mismatched originals and extra fields',()=>{
  const parsed=readMastodonHistory(data);
  assert.deepEqual(parsed,data);
  assert.notEqual(parsed.receipts[0],receipt);
  assert.deepEqual(publicationRecords({mastodon:parsed.receipts}),[{...receipt,source:'mastodon'}]);
  assert.deepEqual(readMastodonReceipt(uncertain),uncertain);
  const receipts=Array.from({length:100},(_,i)=>({...receipt,id:i.toString(16).padStart(64,'0')}));
  assert.deepEqual(readMastodonHistory({receipts,hasMore:true}),{receipts,hasMore:true});
  for(const payload of [null,{},[],{...data,extra:true},{...data,receipts:null},{...data,hasMore:0},
    {receipts:new Array(1),hasMore:false},{...data,receipts:[receipt,receipt]},
    {...data,receipts:[...receipts,receipt]}])assert.throws(()=>readMastodonHistory(payload));
  for(const key of Object.keys(receipt)){
    const row={...receipt};
    delete row[key];
    assert.throws(()=>readMastodonReceipt(row));
  }
  for(const patch of [
    {id:'A'.repeat(64)},{id:'a'.repeat(63)},{provider:'bluesky'},{postId:null},{postId:'../x'},
    {channelId:'other'},{state:'rejected'},{sourceMatches:1},{recordedAt:'2026-02-31T12:00:00.000Z'},
    {recordedAt:now},{visibility:'constructor'},{visibility:'friends'},{visibility:['private']},
    {state:'unconfirmed'},{account:'@Studio_1'},{account:'studio_1'},{account:'x'.repeat(101)},{token:'private'},
    ...[null,receipt.remoteUrl+'?id=x',receipt.remoteUrl+'#x',receipt.remoteUrl+'/',receipt.remoteUrl+'a',
      'https://kanoa.de.evil/@Studio_1/214','https://kanoa.de/@Studio_1/'+'9'.repeat(41),
      'https://user@kanoa.de/@Studio_1/214','http://kanoa.de/@Studio_1/214'].map(remoteUrl=>({remoteUrl}))
  ]) assert.throws(()=>readMastodonHistory({...data,receipts:[{...receipt,...patch}]}));
  let touched=false;
  const getter=Object.defineProperty({...receipt},'id',{get(){touched=true;return receipt.id;}});
  assert.throws(()=>readMastodonReceipt(getter));
  assert.equal(touched,false);
  for(const patch of [{id:receipt.id+'#x'},{source:'meta'},{provider:'instagram'},{channelId:'facebook'}]){
    assert.equal(publicationRecordHref({...receipt,source:'mastodon',...patch}),null);
  }
});

test('one bounded authenticated GET loads Mastodon history without querying a remote server',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(data));
  assert.deepEqual(await loadMastodonHistory(7),data);
  assert.equal(fetch.mock.calls.length,1);
  const [path,options]=fetch.mock.calls[0].arguments;
  assert.equal(path,'/api/providers/mastodon/publishing/history');
  assert.equal(options.method,'GET');
  assert.equal(options.body,undefined);
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.equal(options.headers['X-Planner-Request'],'1');
  assert.ok(options.signal instanceof AbortSignal);
  for(const invalid of [Response.json(data,{status:503}),Response.json(data,{status:206}),
    new Response(JSON.stringify(data)),Object.defineProperty(Response.json(data),'redirected',{value:true}),
    Response.json({...data,hasMore:'no'})]){
    fetch.mock.mockImplementation(async()=>invalid);
    await assert.rejects(loadMastodonHistory());
  }
});

const historyPath='/api/providers/mastodon/publishing/history';
const currentPath='/api/providers/mastodon/publishing/current/';
const page=offset=>Array.from({length:100},(_,i)=>({...receipt,postId:'p'+(offset+i),id:(offset+i).toString(16).padStart(64,'0')}));

test('a clipped history checks current drafts once per revision and uses fresher receipts without duplicates',async t=>{
  const recent=page(0),current=page(100);
  recent[0]=uncertain;
  recent[1]={...receipt,sourceMatches:false};
  current[0]={...receipt,id:uncertain.id};
  current[1]={...current[1],sourceMatches:false};
  current[2]={...uncertain,id:current[2].id,postId:current[2].postId,sourceMatches:false};
  const fetch=t.mock.method(globalThis,'fetch',async path=>Response.json(path===historyPath?
    {receipts:recent,hasMore:true}:{receipts:current,hasMore:false}));
  const result=await loadMastodonHistory(7);
  assert.deepEqual(fetch.mock.calls.map(call=>call.arguments[0]),[historyPath,currentPath+'7']);
  const options=fetch.mock.calls[1].arguments[1];
  assert.equal(options.method,'GET');
  assert.equal(options.body,undefined);
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.equal(options.headers['X-Planner-Request'],'1');
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(result,{receipts:[...current,...recent.slice(1)],hasMore:true,activeComplete:true});
  const info={...journal,mastodon:result.receipts};
  assert.deepEqual(tasks(info),[]);
  assert.match(delivery(info),/Veröffentlicht/);
  assert.doesNotMatch(delivery(info),/Ausgang offen|#planner=/);
});

test('only nonnegative safe planner revisions enable the additional Mastodon read',async t=>{
  const partial={...data,hasMore:true};
  const fetch=t.mock.method(globalThis,'fetch',async path=>Response.json(path===historyPath?partial:{receipts:[],hasMore:false}));
  for(const revision of [undefined,null,'0',-1,1.2,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
    assert.deepEqual(await loadMastodonHistory(revision),partial);
  }
  assert.deepEqual(fetch.mock.calls.map(call=>call.arguments[0]),Array(8).fill(historyPath));
  for(const revision of [0,Number.MAX_SAFE_INTEGER]){
    assert.deepEqual(await loadMastodonHistory(revision),{...partial,activeComplete:true});
    assert.deepEqual(fetch.mock.calls.slice(-2).map(call=>call.arguments[0]),[historyPath,currentPath+revision]);
  }
});

test('missing, ambiguous or invalid current receipts preserve only the valid partial Mastodon history',async t=>{
  const partial={receipts:page(0),hasMore:true};
  const fetch=t.mock.method(globalThis,'fetch');
  for(const failed of [
    null,new Response('invalid'),Response.json(data,{status:409}),Response.json(data,{status:206}),
    new Response(JSON.stringify(data)),Object.defineProperty(Response.json(data),'redirected',{value:true}),
    Response.json({...data,hasMore:true}),Response.json({...data,activeComplete:true}),
    Response.json({...data,receipts:[...page(100),receipt]}),
    Response.json({...data,receipts:[receipt,receipt]}),Response.json({...data,receipts:[receipt,uncertain]}),
    Response.json({...data,receipts:[{...receipt,id:partial.receipts[0].id}]}),
    Response.json({...data,receipts:[receipt,{...uncertain,postId:'other',account:'@studio'}]})
  ]){
    fetch.mock.mockImplementation(async path=>{
      if(path===historyPath)return Response.json(partial);
      if(!failed)throw Error('offline');
      return failed;
    });
    const before=fetch.mock.calls.length;
    assert.deepEqual(await loadMastodonHistory(7),partial);
    assert.deepEqual(fetch.mock.calls.slice(before).map(call=>call.arguments[0]),[historyPath,currentPath+'7']);
  }
});

test('confirmed Mastodon receipts replace due and delivery actions, show their account and exact visibility',()=>{
  for(const [visibility,label] of [['public','Öffentlich'],['private','Nur Follower'],['direct','Direkt'],['unlisted','Nicht gelistet']]){
    const options={...journal,mastodon:[readMastodonReceipt({...receipt,visibility})]};
    const {counts}=journalRows(state,options);
    assert.equal(counts.published,1);
    assert.equal(counts.waiting,0);
    assert.deepEqual(tasks(options),[]);
    assert.equal(handoff(options),false);
    assert.equal(journalRows(state,{...options,query:'@studio_1 '+label,tag:'Schnee'}).counts.published,1);
    assert.equal(queueDestinationMatch(options,'mastodon',label)(post),true);
    assert.equal(queueDestinationMatch(options,'x','@Studio_1')(post),false);
    const html=renderPublicationJournal(state,{...options,filter:'published'});
    assert.match(html,/Mastodon-Beleg/);
    assert.ok(html.includes('href="'+receipt.remoteUrl+'" target="_blank" rel="noopener noreferrer"'));
    for(const result of [html,delivery(options)]){
      assert.ok(result.includes('href="'+href(receipt)+'"'));
      assert.ok(result.includes('@Studio_1 · '+label));
      assert.match(result,/Winter &lt;Nord&gt;/);
      assert.doesNotMatch(result,/#planner=|data-queue-handoff|data-journal-handoff|Übergabe offen|Meta-Beleg/);
    }
    const invalid=renderPublicationJournal(state,{...options,mastodon:[{...receipt,remoteUrl:'https://evil.invalid'}]});
    assert.doesNotMatch(invalid,/evil\.invalid|>Original</);
  }
});

test('unconfirmed attempts stay locked after edits, even when the rest of the history is unavailable',()=>{
  for(const sourceMatches of [true,false]){
    const options={...journal,mastodon:[{...uncertain,sourceMatches}],filter:'attention',
      historyPartial:true,historyCoverage:{manual:true,mastodon:false}};
    assert.equal(journalRows(state,options).counts.waiting,0);
    assert.equal(handoff(options),false);
    assert.deepEqual(tasks(options).map(row=>[row.kind,row.href]),[['attention',href(uncertain)]]);
    for(const result of [renderPublicationJournal(state,options),delivery(options)]){
      assert.match(result,/Ausgang offen/);
      assert.ok(result.includes(href(uncertain)));
      assert.equal(result.includes('Frühere Fassung'),!sourceMatches);
      assert.doesNotMatch(result,/data-queue-handoff|data-queue-manual|#planner=|>Original<|https:\/\/kanoa/);
    }
  }
});

test('only an earlier confirmed variant reopens a native review, subject to complete evidence',()=>{
  const prior={...receipt,sourceMatches:false};
  const options={...journal,mastodon:[prior]};
  assert.equal(journalRows(state,options).counts.waiting,1);
  assert.deepEqual(tasks(options).map(row=>[row.kind,row.href]),[['waiting',null]]);
  assert.match(renderPublicationJournal(state,options),/Frühere Fassung veröffentlicht/);
  assert.ok(renderPublicationJournal(state,options).includes(href(receipt)));
  assert.match(delivery(options),/Frühere Fassung veröffentlicht[^>]*href="\/mastodon-publish\.html#planner=winter&amp;revision=7"/);
  assert.doesNotMatch(delivery(options),/Studio_1|Nur Follower|#receipt=/);
  assert.ok(handoff(options));
  assert.equal(queueDestinationMatch(options,'all','Studio_1')(post),false);
  for(const patch of [{mastodon:[prior,uncertain]},{manual:[{postId:'winter',channelId:'mastodon',confirmedAt:recordedAt}]},
      {historyCoverage:{manual:false,mastodon:true}},{historyCoverage:{manual:true}},{historyCoverage:{manual:true,mastodon:false}},
      {phase:'loading'},{plannerState:{...state}},{mastodon:undefined},{historyCoverage:null}]){
    const info={...options,...patch};
    assert.equal(handoff(info),false);
    assert.doesNotMatch(delivery(info),/#planner=/);
  }
  assert.equal(handoff(undefined),false);
  assert.doesNotMatch(delivery(undefined),/#planner=/);
  const partial={...journal,channel:'all',mastodon:[],historyCoverage:{manual:true,mastodon:false}};
  assert.deepEqual(journalRows(state,partial).visible.map(row=>row.channelId),['x']);
  assert.deepEqual(tasks(partial),[]);
  assert.equal(handoff({...partial,historyCoverage:{manual:true,mastodon:true,social:false},historyPartial:true}),true);
});
