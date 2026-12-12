import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  journalRows,loadYouTubeHistory,publicationRecordHref,publicationRecords,readYouTubeHistory,renderPublicationJournal
} from '../../public/publication-journal.js';
import {queueDeliveryRenderer,queueDestinationMatch,queuedLogin,queuedLoginReview} from '../../public/queue-delivery.js';

const recordedAt='2026-07-07T10:00:00.000Z';
const now=Date.parse(recordedAt)+3600000;
const receipt={id:'_-a'+'b'.repeat(40),provider:'youtube',postId:'film',channelId:'video',state:'uploaded',
  privacyStatus:'private',sourceMatches:true,recordedAt};
const data={schemaVersion:1,receipts:[receipt],hasMore:false};
const video={id:'clip',name:'Zitronenbaum.mp4',type:'video/mp4',url:'/api/planner/media/clip',alt:''};
const post={id:'film',channels:['x','video'],title:'Morgen <Plan>',text:'Trailer',tags:['Sommer'],
  status:'scheduled',scheduledAt:'2026-07-07T10:00',scheduledInstant:recordedAt,timeZone:'UTC',
  mediaItems:[],channelMediaItems:{x:[],video:[video]}};
const state={revision:17,settings:{timezone:'UTC'},posts:[post],
  channels:[{id:'x',name:'X'},{id:'video',platform:'youtube',name:'YouTube'}]};
const journal={phase:'ready',youtube:[receipt],historyCoverage:{manual:true,youtube:true},now,channel:'video'};
const getStoredMediaSize=()=>1024;
const delivery=info=>queueDeliveryRenderer(state,{hosted:true,journal:info,channel:'video',getStoredMediaSize})(post);
const button={dataset:{queueConnect:post.id,queueDeliveryChannel:'video',revision:'17'}};
const ref={postId:post.id,channelId:'video',provider:'youtube',revision:17};
const select=info=>queuedLogin(state,{...info,loginRoutes:{youtube:'start'}},button,getStoredMediaSize);
const review=info=>queuedLoginReview(state,{...info,loginRoutes:{youtube:'linked'}},ref,getStoredMediaSize);
const link='href="#youtube-upload='+receipt.id+'"';

test('strict YouTube receipts retain planner references without remote links, credentials or inferred publication',()=>{
  const parsed=readYouTubeHistory(data);
  assert.deepEqual(parsed,{receipts:[receipt],hasMore:false});
  assert.notEqual(parsed.receipts[0],receipt);
  assert.deepEqual(publicationRecords({youtube:parsed.receipts}),[{...receipt,source:'youtube'}]);
  assert.equal(readYouTubeHistory({...data,hasMore:true}).hasMore,true);
  for(const patch of [{schemaVersion:2},{schemaVersion:'1'},{extra:null},{hasMore:null},{receipts:null},
    {receipts:new Array(1)},{receipts:[receipt,receipt]},
    {receipts:Array.from({length:101},(_,i)=>({...receipt,id:String(i).padStart(43,'a')}))}]){
    assert.throws(()=>readYouTubeHistory({...data,...patch}));
  }
  for(const patch of [{id:receipt.id+'0'},{id:'a'.repeat(42)},{id:'a'.repeat(42)+'/'},{provider:'tiktok'},
    {postId:null},{channelId:'bad/id'},{state:'published'},{state:'scheduled'},{state:'upload_accepted'},
    {privacyStatus:'__proto__'},{privacyStatus:['public']},{privacyStatus:'friends'},{sourceMatches:1},
    {sourceMatches:null},{recordedAt:null},{recordedAt:'2026-02-31T12:00:00.000Z'},
    {videoId:'hidden'},{remoteUrl:'https://example.invalid'},{token:'hidden'}]){
    assert.throws(()=>readYouTubeHistory({...data,receipts:[{...receipt,...patch}]}));
  }
  for(const key of Object.keys(receipt)){
    const row={...receipt};
    delete row[key];
    assert.throws(()=>readYouTubeHistory({...data,receipts:[row]}));
  }
  for(const patch of [{id:receipt.id+'#other'},{id:'https://evil.invalid'},{source:'social'},{provider:'x'}]){
    assert.equal(publicationRecordHref({...receipt,source:'youtube',...patch}),null);
  }
});

test('YouTube history uses a single bounded same-origin GET and rejects failed or redirected responses',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(data));
  assert.deepEqual(await loadYouTubeHistory(),{receipts:[receipt],hasMore:false});
  assert.equal(fetch.mock.calls.length,1);
  const [path,options]=fetch.mock.calls[0].arguments;
  assert.equal(path,'/api/providers/youtube/planner/receipts');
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
    await assert.rejects(loadYouTubeHistory());
  }
});

test('every selected visibility stays distinct from a confirmed publication in history and queue',()=>{
  for(const [privacyStatus,label] of [['private','Privat'],['unlisted','Nicht gelistet'],['public','Öffentlich']]){
    const {receipts:youtube}=readYouTubeHistory({...data,receipts:[{...receipt,privacyStatus}]});
    const options={...journal,youtube,filter:'uploaded',tag:'Sommer',query:'hochgeladen '+label+' zitronenbaum'};
    const {counts}=journalRows(state,options);
    assert.equal(counts.uploaded,1);
    assert.equal(counts.published,0);
    assert.equal(journalRows(state,{...options,query:''}).counts.waiting,0);
    assert.equal(journalRows(state,{...options,channel:'x'}).counts.all,0);
    const html=renderPublicationJournal(state,options);
    assert.match(html,/value="uploaded" selected>Hochgeladen · 1/);
    assert.match(html,/journal-state-uploaded/);
    assert.match(html,/Upload-Status/);
    assert.match(html,/Morgen &lt;Plan&gt;/);
    assert.doesNotMatch(renderPublicationJournal(state,{...options,filter:'published'}),/journal-state-uploaded/);
    for(const result of [html,delivery(options)]){
      assert.ok(result.includes(link));
      assert.ok(result.includes('Gewählt · '+label));
      assert.doesNotMatch(result,/journal-state-published|queue-delivery-published|data-journal-handoff|data-queue-handoff|data-youtube-planner|target="_blank"|https?:|>Original</);
    }
    assert.equal(queueDestinationMatch(options,'video',label)(post),true);
    assert.equal(queueDestinationMatch(options,'x',label)(post),false);
    assert.equal(select(options),null);
    assert.equal(review(options),null);
  }
});

test('processing, uncertain and blocked uploads open the existing operation even after edits',()=>{
  for(const [status,filter] of [['processing','processing'],['unconfirmed','attention'],['blocked','attention']]){
    const {receipts:youtube}=readYouTubeHistory({...data,receipts:[{...receipt,state:status,sourceMatches:false}]});
    const options={...journal,youtube,filter,loginRoutes:{youtube:'start'}};
    const {counts}=journalRows(state,options);
    assert.equal(counts[filter],1);
    assert.equal(counts.waiting+counts.uploaded+counts.published,0);
    assert.match(renderPublicationJournal(state,options),/Frühere Fassung/);
    const action=delivery(options);
    assert.ok(action.includes(link));
    assert.match(action,/Frühere Fassung/);
    assert.doesNotMatch(action,/data-queue-connect|data-youtube-planner|data-queue-handoff|Veröffentlicht/);
    assert.equal(select(options),null);
    assert.equal(review(options),null);
  }
});

test('only an uploaded previous version restores a fresh review for the saved variant',()=>{
  const options={...journal,youtube:[{...receipt,sourceMatches:false}]};
  const {counts}=journalRows(state,options);
  assert.equal(counts.waiting,1);
  assert.equal(counts.uploaded,1);
  const history=renderPublicationJournal(state,options);
  assert.match(history,/Frühere Fassung/);
  assert.ok(history.includes(link));
  const html=delivery(options);
  assert.match(html,/Frühere Fassung hochgeladen/);
  assert.match(html,/data-youtube-planner/);
  assert.doesNotMatch(html,/veröffentlicht|#youtube-upload|Gewählt/);
  assert.equal(queueDestinationMatch(options,'all','Privat')(post),false);
  assert.equal(select(options).href,'#youtube-planner=film&channel=video&revision=17');
  assert.equal(review(options),select(options).href);
  const concurrent={...options,youtube:[...options.youtube,{...receipt,id:'Y'.repeat(43),state:'processing'}]};
  assert.equal(review(concurrent),null);
  assert.match(delivery(concurrent),/#youtube-upload=Y{43}/);
});

test('incomplete YouTube history affects only that channel, confirmed uploads stay read-only during refresh',()=>{
  for(const historyCoverage of [{manual:true,youtube:false},{manual:true}]){
    const options={...journal,youtube:[],historyCoverage,channel:'all'};
    const {visible}=journalRows(state,options);
    assert.deepEqual(visible.map(row=>row.channelId),['x']);
    assert.equal(select(options),null);
    assert.equal(review(options),null);
    assert.doesNotMatch(delivery(options),/data-youtube-planner|data-queue-connect/);
  }
  const html=renderPublicationJournal(state,{...journal,phase:'loading'});
  assert.match(html,/journal-state-uploaded/);
  assert.doesNotMatch(html,/data-post-id|#youtube-upload|data-journal-handoff/);
});
