import assert from 'node:assert/strict';
import test from 'node:test';
import {approvePinSlot,previewPinSlot,readBatchBoards} from '../../public/queue-batch-pinterest.js';
import {batchRequest} from '../../public/queue-batch-request.js';
import {scheduleIssueMessage} from '../../public/schedule-feedback.js';

const start = Date.parse('2030-05-01T10:00:00.000Z');
const iso = value => new Date(value).toISOString();
const ready = '/api/providers/social/readiness';
const root = '/api/providers/pinterest/publishing/';
const boards = root+'boards', source = root+'source', preview = root+'preview', schedule = root+'schedule';
const id = 'a'.repeat(43), targetLabel = '@atelier_42';
const board = {id:'1234567890123456789',name:'Plakate 🌷'};
const other = {id:'6789',name:'Winter'};
const safe = error => error instanceof Error && !!error.message && !/PRIVATE|SOCIAL_|PIN_|Bearer|http/.test(error.message);

function fixture({title='  Mai 🌷 ',text='  Frühling\n🌱 ',alt='Plakat vor einer Wand',type='image/png',delay=600000}={}) {
  const media = {id:'poster',name:'Plakat.png',url:'/api/planner/media/poster',type,alt};
  const slot = {scheduledAt:iso(start+delay),timezone:'Europe/Berlin'};
  const ref = {postId:'news',channelId:'pins',revision:4};
  const item = {provider:'pinterest',...ref,...slot,media,imageSize:2097152,title,text};
  const account = {provider:'pinterest',publishingEnabled:true,stage:'linked',connection:{
    id:'b3a19b5c-d784-49c7-972b-fc54885c784d',revision:2,label:targetLabel,expiresAtMs:start+40*86400000
  }};
  const providers = [account,...['threads','tiktok','reddit'].map(provider=>({provider,stage:'not_configured',connection:null}))];
  const saved = {...slot,title,description:text,image:{id:media.id,name:media.name,type,size:item.imageSize,alt}};
  const fields = {boardId:board.id,title,alt,link:null};
  const pin = {...fields,boardName:board.name,description:text,mediaId:media.id,type};
  const base = {id,provider:'pinterest',targetLabel,...slot};
  const review = {...base,state:'review',pin,canSchedule:true,expiresAtMs:start+300000};
  const receipt = {...base,state:'scheduled',boardName:board.name,recordedAt:iso(start),remoteUrl:null,
    postId:item.postId,channelId:item.channelId};
  const responses = {[ready]:{providers},[boards]:{boards:[board],bookmark:null},[source]:saved,[preview]:review,[schedule]:receipt};
  const calls = [];
  const options = {now:()=>start,fetcher:async (path,init) => {
    calls.push({path,...init});
    const data = responses[path];
    return typeof data === 'function' ? data(init) : Response.json(data);
  }};
  const page = previousPage => readBatchBoards(previousPage?.bookmark??null,{...options,previousPage});
  const load = async selected => previewPinSlot(item,{...options,board:selected??(await page()).boards[0]});
  return {item,ref,fields,options,calls,responses,review,receipt,account,saved,page,load,
    paths:()=>calls.map(call=>call.path),approve:value=>approvePinSlot(item,value,options)};
}

test('importing Pin helpers on the planner page does not mount the standalone form',async t=>{
  globalThis.document = {querySelector:()=>null,getElementById:()=>assert.fail('standalone page mounted')};
  t.after(()=>delete globalThis.document);
  await import('../../public/pinterest-publish.js?planner-import');
});

test('a Pin approval preserves the saved fields without trimming, falling back or adding a link',async()=>{
  for (const patch of [{},{type:'image/jpeg',title:'',text:''},{alt:''},
      {title:'🌷'.repeat(100),text:'🌱'.repeat(800),alt:'🌼'.repeat(500)}]) {
    const h = fixture(patch);
    const page = await h.page();
    assert.deepEqual(page,{boards:[board],bookmark:null,targetLabel});
    const chosen = page.boards[0];
    const review = await h.load(chosen);
    assert.deepEqual(review,{id,board,targetLabel,expiresAtMs:start+300000});
    assert.equal(review.board,chosen);
    assert.ok([review,chosen,page,page.boards].every(Object.isFrozen));
    assert.deepEqual(h.paths(),[ready,boards,source,preview,ready]);
    assert.deepEqual(JSON.parse(h.calls[2].body),{source:h.ref});
    assert.deepEqual(JSON.parse(h.calls[3].body),{source:h.ref,...h.fields});
    const result = await Promise.all([h.approve(review),approvePinSlot(structuredClone(h.item),review,h.options)]);
    assert.deepEqual(result,[{state:'scheduled'},{state:'scheduled'}]);
    assert.deepEqual(h.paths(),[ready,boards,source,preview,ready,schedule]);
    assert.deepEqual(JSON.parse(h.calls.at(-1).body),{id,confirm:true});
    for (const call of h.calls) {
      assert.equal(call.method,[ready,boards].includes(call.path)?'GET':'POST');
      assert.equal(call.credentials,'same-origin');
      assert.equal(call.redirect,'error');
      assert.equal(call.cache,'no-store');
      assert.equal(call.headers['X-Planner-Request'],'1');
      assert.equal(call.headers['Content-Type'],call.method==='POST'?'application/json':undefined);
    }
  }
});

test('only an authentic previous page can advance a cursor, without repeats or mixed accounts',async()=>{
  const h = fixture();
  const bookmark = 'a+z/&=3', next = boards+'?bookmark=a%2Bz%2F%26%3D3';
  h.responses[boards].bookmark = bookmark;
  const page = await h.page();
  for (const previousPage of [undefined,{...page}]) {
    await assert.rejects(readBatchBoards(bookmark,{...h.options,previousPage}),safe);
  }
  await assert.rejects(readBatchBoards('substitute',{...h.options,previousPage:page}),safe);
  assert.deepEqual(h.paths(),[ready,boards]);
  for (const data of [{boards:[other],bookmark},{boards:[board],bookmark:null},{boards:[other,other],bookmark:null},
    {boards:[{id:'98',name:'<PRIVATE>'}],bookmark:null},{boards:[],bookmark:'\n'}]) {
    h.responses[next] = data;
    await assert.rejects(h.page(page),safe);
  }
  h.responses[next] = {boards:[other],bookmark:null};
  assert.deepEqual(await h.page(page),{boards:[other],bookmark:null,targetLabel});
  assert.equal(h.paths().at(-1),next);
  h.account.connection.revision++;
  await assert.rejects(h.page(page),safe);
  assert.equal(h.paths().at(-1),ready);
});

test('profile-only, stale, malformed or replaced grants cannot authorize a board or review',async()=>{
  for (const patch of [{label:'Bearer PRIVATE'},{label:'@not-a-handle'},{expiresAtMs:start},{revision:0},{id:'invalid'}]) {
    const h = fixture();
    Object.assign(h.account.connection,patch);
    await assert.rejects(h.page(),safe);
    assert.deepEqual(h.paths(),[ready]);
  }
  for (const change of [h=>h.account.publishingEnabled=false,h=>h.account.connection.revision++,
    h=>h.account.connection.id=crypto.randomUUID(),h=>h.account.connection.label='@new_name']) {
    const h = fixture();
    const page = await h.page();
    h.responses[preview] = ()=>{change(h);return Response.json(h.review);};
    await assert.rejects(h.load(page.boards[0]),safe);
    assert.deepEqual(h.paths(),[ready,boards,source,preview,ready]);
  }
});

test('unsaved, oversized or altered media, fields and board copies cannot create a review',async()=>{
  const h = fixture();
  const selected = (await h.page()).boards[0];
  await assert.rejects(h.load({...selected}),safe);
  const media = h.item.media;
  for (const patch of [{provider:'instagram'},{postId:'../1'},{channelId:''},{revision:-1},{timezone:'+01:00'},
    {scheduledAt:null},{title:'🌷'.repeat(101)},{text:'x'.repeat(801)},{link:'https://PRIVATE'},
    {imageSize:0},{imageSize:2097153},{media:null},{media:{...media,alt:'x'.repeat(501)}},
    {media:{...media,type:'image/webp'}},{media:{...media,url:'https://PRIVATE'}},{media:{...media,dataUrl:'PRIVATE'}}]) {
    await assert.rejects(previewPinSlot({...h.item,...patch},{...h.options,board:selected}),safe);
  }
  assert.deepEqual(h.paths(),[ready,boards]);
  for (const patch of [{title:'Mai'},{description:'changed'},{timezone:'UTC'},{scheduledAt:iso(start+600001)},
      ...[{id:'other'},{type:'image/jpeg'},{size:1},{name:'other'},{alt:'other'}].map(value=>({image:{...h.saved.image,...value}}))]) {
    h.responses[source] = {...h.saved,...patch};
    await assert.rejects(h.load(selected),safe);
  }
  assert.ok(!h.paths().includes(preview));
});

test('only a matching account, board, saved appointment and exact fields can be reviewed',async()=>{
  const h = fixture(), chosen = (await h.page()).boards[0];
  for (const patch of [{provider:'threads'},{state:'scheduled'},{targetLabel:'@other'},{expiresAtMs:start},
      {timezone:'UTC'},{scheduledAt:iso(start+601000)},{extra:'PRIVATE'},{scheduleIssue:'offline'},
      {canSchedule:false,scheduleIssue:'PRIVATE'},
      ...[{alt:'other'},{title:'other'},{description:'other'},{boardId:other.id},{boardName:other.name},{mediaId:'other'},
        {type:'image/jpeg'},{link:'https://PRIVATE'},{extra:'PRIVATE'}].map(fields=>({pin:{...h.review.pin,...fields}}))]) {
    h.responses[preview] = {...h.review,...patch};
    await assert.rejects(h.load(chosen),safe);
  }
  h.responses[preview] = ()=>{h.item.media.alt='changed';return Response.json(h.review);};
  await assert.rejects(h.load(chosen),safe);
  assert.ok(!h.paths().includes(schedule));
});

test('schedule constraints are rechecked after the preview, including grant expiry and minimum lead time',async()=>{
  for (const [delay,reason] of [[59999,'too_soon'],[60000],[30*86400000],[30*86400000+1,'too_late']]) {
    const h = fixture({delay});
    const review = await h.load();
    assert.equal(review.issue,reason?scheduleIssueMessage(reason):undefined);
    h.options.now = ()=>start+(delay===60000?1:300000);
    assert.equal((await h.approve(review)).state,'blocked');
    assert.ok(!h.paths().includes(schedule));
  }
  for (const reason of ['offline','disabled','access_expires',undefined]) {
    const h = fixture();
    Object.assign(h.review,{canSchedule:false,scheduleIssue:reason});
    const review = await h.load();
    assert.equal(review.issue,scheduleIssueMessage(reason??'unavailable'));
    assert.deepEqual(await h.approve(review),{state:'blocked',message:review.issue});
  }
  const h = fixture();
  h.account.connection.expiresAtMs = Date.parse(h.item.scheduledAt);
  assert.equal((await h.load()).issue,scheduleIssueMessage('access_expires'));
});

test('a copied review, changed item or discarded board selection cannot be approved',async()=>{
  const h = fixture(), controller = new AbortController();
  h.options.signal = controller.signal;
  const review = await h.load();
  assert.equal((await h.approve({...review})).state,'blocked');
  for (const patch of [{postId:'new'},{channelId:'new'},{revision:5},{timezone:'UTC'},{scheduledAt:iso(start+71000)},
    {title:'new'},{text:'new'},{imageSize:12},{media:{...h.item.media,alt:'changed'}}]) {
    assert.equal((await approvePinSlot({...h.item,...patch},review,h.options)).state,'blocked');
  }
  controller.abort();
  assert.equal((await h.approve(review)).state,'blocked');
  assert.ok(!h.paths().includes(schedule));
});

test('only definite refusals are blocked, inconsistent or lost receipts never trigger another request',async()=>{
  const refusal = (code,status=409) => ()=>Response.json({error:{code,message:'PRIVATE'}},{status});
  for (const code of ['SOCIAL_SOURCE_CHANGED','SOCIAL_SCHEDULE_UNAVAILABLE','SOCIAL_REVIEW_EXPIRED','PIN_BOARD_INVALID','PIN_MEDIA_INVALID']) {
    const h = fixture();
    h.responses[schedule] = refusal(code);
    const response = await h.approve(await h.load());
    assert.equal(response.state,'blocked');
    assert.doesNotMatch(response.message,/PRIVATE|SOCIAL_|PIN_/);
  }
  for (const patch of [{boardName:'other'},{targetLabel:'@other'},{postId:'other'},{channelId:'other'},{state:'published'},
    {scheduledAt:iso(start+600001)},{timezone:'UTC'},{recordedAt:'bad'},{extra:'PRIVATE'},{remoteUrl:'https://PRIVATE'},
    refusal('SOCIAL_DUPLICATE'),refusal('SOCIAL_REVIEW_EXPIRED',503),refusal('PRIVATE'),()=>{throw Error('PRIVATE');}]) {
    const h = fixture();
    h.responses[schedule] = typeof patch==='function'?patch:{...h.receipt,...patch};
    const review = await h.load();
    for (const result of await Promise.all([h.approve(review),h.approve(review)])) {
      assert.equal(result.state,'unconfirmed');
      assert.doesNotMatch(result.message,/PRIVATE|SOCIAL_|PIN_/);
    }
    assert.deepEqual(h.paths(),[ready,boards,source,preview,ready,schedule]);
  }
});

test('cancellation stops a pending source read and the transport rejects unrelated paths and methods',async()=>{
  const h = fixture();
  for (const [path,body] of [[root+'publish',{}],[root+'cancel',{}],[boards,{}],[source],[ready,{}],
    [boards+'?bookmark=valid&extra=PRIVATE'],[boards+'?boardId=123'],[boards+'#fragment']]) {
    await assert.rejects(batchRequest(path,body,h.options),safe);
  }
  const chosen = (await h.page()).boards[0];
  const abort = new AbortController();
  h.options.signal = abort.signal;
  h.responses[source] = ()=>new Promise(()=>{});
  const pending = h.load(chosen);
  abort.abort();
  await assert.rejects(pending,safe);
  assert.deepEqual(h.paths(),[ready,boards,source]);
  assert.equal(h.calls.at(-1).signal.aborted,true);
});
