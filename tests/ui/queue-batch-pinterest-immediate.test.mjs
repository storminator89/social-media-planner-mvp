import test from 'node:test';
import assert from 'node:assert/strict';
import {readBatchBoards,previewPinNow,publishPinNow,previewPinSlot,approvePinSlot} from '../../public/queue-batch-pinterest.js';

const time = Date.parse('2030-03-04T10:00:00.000Z');
const iso = ms => new Date(ms).toISOString();
const id = 'a'.repeat(43), targetLabel = '@team';
const source = {postId:'news',channelId:'pins',revision:7};
const appointment = {scheduledAt:iso(time+600000),timezone:'Europe/Berlin'};
const board = {id:'1234567890123456789',name:'Frühling 🌷'};
const ready = '/api/providers/social/readiness';
const root = '/api/providers/pinterest/publishing/';
const boards = root+'boards', saved = root+'source', preview = root+'preview', publish = root+'publish';
const safe = error => error instanceof Error && !!error.message && !/PRIVATE|SOCIAL_|PIN_|Bearer|http/.test(error.message);

function fixture() {
  const grant = {id:'b3a19b5c-d784-49c7-972b-fc54885c784d',revision:2,label:targetLabel,expiresAtMs:time+86400000};
  const account = {provider:'pinterest',stage:'linked',publishingEnabled:true,connection:grant};
  const providers = [account,...['threads','tiktok','reddit'].map(provider=>({provider,stage:'not_configured',connection:null}))];
  const media = {id:'photo',name:'Foto.png',type:'image/png',url:'/api/planner/media/photo',alt:'  Gelbe Tulpen '};
  const timing = {scheduledAt:null,timezone:null};
  const item = {mode:'immediate',provider:'pinterest',...source,...timing,media,imageSize:400,title:' März ',text:' Blumen 🌷\n'};
  const image = {id:media.id,name:media.name,type:media.type,alt:media.alt,size:item.imageSize};
  const fields = {boardId:board.id,title:item.title,alt:media.alt,link:null};
  const pin = {...fields,boardName:board.name,description:item.text,mediaId:media.id,type:media.type};
  const base = {id,provider:'pinterest',targetLabel,...timing};
  const review = {...base,state:'review',expiresAtMs:time+300000,pin,canSchedule:false};
  const receipt = {...base,state:'published',postId:source.postId,channelId:source.channelId,recordedAt:iso(time),
    boardName:board.name,remoteUrl:'https://www.pinterest.com/pin/123/'};
  const responses = {[ready]:{providers},[boards]:{boards:[board],bookmark:null},
    [saved]:{...timing,title:item.title,description:item.text,image},[preview]:review,[publish]:receipt};
  const calls = [];
  const options = {now:()=>time,fetcher:async (path,init)=>{
    calls.push({path,body:init.body&&JSON.parse(init.body)});
    const result = responses[path];
    return typeof result==='function'?result():Response.json(result);
  }};
  const select = async () => (await readBatchBoards(null,options)).boards[0];
  const load = async selected => previewPinNow(item,{...options,board:selected??await select()});
  return {item,options,receipt,review,responses,calls,select,load,account,fields,
    publish:value=>publishPinNow(item,value,options),paths:()=>calls.map(call=>call.path)};
}

test('the selected board and exact saved image, title, alt and description authorize one Pin only',async()=>{
  const h = fixture();
  const chosen = await h.select();
  const review = await h.load(chosen);
  assert.deepEqual(review,{id,board,targetLabel,expiresAtMs:h.review.expiresAtMs});
  assert.equal(review.board,chosen);
  assert.ok(Object.isFrozen(review));
  assert.deepEqual(h.paths(),[ready,boards,saved,preview,ready]);
  assert.deepEqual(h.calls[2].body,{source});
  assert.deepEqual(h.calls[3].body,{source,...h.fields});
  const result = await Promise.all([h.publish(review),publishPinNow(structuredClone(h.item),review,h.options)]);
  assert.deepEqual(result,[{state:'published'},{state:'published'}]);
  assert.deepEqual(h.calls.at(-1),{path:publish,body:{id,confirm:true}});
  assert.equal(h.calls.length,6);
});

test('Pin drafts cannot be converted into scheduled consents or the reverse',async()=>{
  const h = fixture();
  const options = {...h.options,board:await h.select()};
  for (const patch of [{mode:undefined},{mode:'scheduled'},appointment,{timezone:'UTC'},{scheduledAt:undefined},
      {timeZone:'UTC'},{scheduledInstant:appointment.scheduledAt},{provider:'threads'},{imageSize:0},{link:'https://PRIVATE'}]) {
    await assert.rejects(previewPinNow({...h.item,...patch},options),safe);
  }
  await assert.rejects(previewPinSlot({...h.item,...appointment},options),safe);
  assert.deepEqual(h.paths(),[ready,boards]);
  const draft = await h.load(options.board);
  const scheduled = {...h.item,...appointment};
  delete scheduled.mode;
  Object.assign(h.responses[saved],appointment);
  Object.assign(h.review,appointment,{canSchedule:true});
  const slot = await previewPinSlot(scheduled,options);
  for (const item of [h.item,scheduled]) {
    assert.equal((await approvePinSlot(item,draft,options)).state,'blocked');
    assert.equal((await publishPinNow(item,slot,options)).state,'blocked');
  }
  assert.deepEqual(h.paths(),[ready,boards,saved,preview,ready,saved,preview,ready]);
});

test('unverified boards, replaced grants and altered draft or review data cannot be approved',async()=>{
  const h = fixture();
  await assert.rejects(h.load({...await h.select()}),safe);
  assert.deepEqual(h.paths(),[ready,boards]);
  for (const change of [
    f=>f.account.connection.revision++,f=>f.account.publishingEnabled=false,
    f=>f.account.connection.expiresAtMs=time+30000,f=>f.responses[saved].description='changed',
    f=>Object.assign(f.responses[saved],appointment),f=>f.responses[saved].image.alt='changed',
    f=>f.review.canSchedule=true,f=>Object.assign(f.review,appointment),f=>f.review.scheduleIssue='offline',
    f=>f.review.targetLabel='@other',f=>f.review.pin.boardId='12',f=>f.review.pin.link='https://PRIVATE',
    f=>f.review.pin.mediaId='changed',f=>f.review.expiresAtMs=time
  ]) {
    const f = fixture();
    const chosen = await f.select();
    change(f);
    await assert.rejects(f.load(chosen),safe);
    assert.ok(!f.paths().includes(publish));
  }
  const controller = new AbortController();
  const review = await previewPinNow(h.item,{...h.options,board:await h.select(),signal:controller.signal});
  for (const patch of [{mode:undefined},appointment,{calendarTime:{}},{revision:8},{title:'changed'},{imageSize:100},
      {media:{...h.item.media,alt:'changed'}}]) {
    assert.equal((await publishPinNow({...h.item,...patch},review,h.options)).state,'blocked');
  }
  assert.equal((await h.publish({...review})).state,'blocked');
  assert.equal((await publishPinNow(h.item,review,{...h.options,now:()=>review.expiresAtMs})).state,'blocked');
  controller.abort();
  assert.equal((await h.publish(review)).state,'blocked');
  assert.ok(!h.paths().includes(publish));
});

test('lost and conflicting Pin receipts stay unconfirmed, only exact refusals block delivery',async()=>{
  const refusal = code => ()=>Response.json({error:{code}},{status:409});
  const failures = [{id:'b'.repeat(43)},{provider:'threads'},{state:'unconfirmed',remoteUrl:null},
    {state:'scheduled',remoteUrl:null,...appointment},{targetLabel:'@other'},{postId:'other'},{channelId:'other'},
    {boardName:'other'},appointment,{remoteUrl:'https://PRIVATE'},{unknown:'PRIVATE'},refusal('SOCIAL_DUPLICATE'),
    refusal('SOCIAL_SCHEDULE_UNAVAILABLE'),()=>{throw Error('PRIVATE');}];
  const refusals = [{state:'rejected',remoteUrl:null},refusal('SOCIAL_SOURCE_CHANGED'),refusal('SOCIAL_REVIEW_EXPIRED'),
    refusal('PIN_BOARD_INVALID'),refusal('PIN_MEDIA_INVALID')];
  for (const patch of [...failures,...refusals]) {
    const h = fixture();
    h.responses[publish] = typeof patch==='function'?patch:{...h.receipt,...patch};
    const review = await h.load();
    const [first,second] = await Promise.all([h.publish(review),h.publish(review)]);
    assert.equal(first.state,failures.includes(patch)?'unconfirmed':'blocked');
    assert.doesNotMatch(first.message,/PRIVATE|SOCIAL_|PIN_/);
    assert.deepEqual(second,first);
    assert.deepEqual(await h.publish(review),first);
    assert.deepEqual(h.paths(),[ready,boards,saved,preview,ready,publish]);
  }
});
