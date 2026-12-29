import test from 'node:test';
import assert from 'node:assert/strict';
import {approveMetaSlot,previewMetaSlot,previewMetaWeekSlot} from '../../public/queue-batch-meta.js';
import {batchRequest} from '../../public/queue-batch-request.js';
import {scheduleIssueMessage} from '../../public/schedule-feedback.js';

const start = Date.parse('2030-05-01T10:00:00.000Z');
const iso = time => new Date(time).toISOString();
const reviewId = 'c'.repeat(64);
const ready = '/api/providers/meta/oauth/readiness';
const directReady = '/api/providers/instagram/oauth/readiness';
const preview = '/api/providers/meta/publishing/preview';
const schedule = '/api/providers/meta/publishing/schedule';
const picture = {id:'image',url:'/api/planner/media/image',name:'Bild.jpg',type:'image/jpeg',alt:'Garten'};
const video = {...picture,name:'Clip.mp4',type:'video/mp4'};
const rejectSecret = error => error instanceof Error && !/SECRET/.test(error.message) && error.message.length > 10;

function fixture({provider='facebook',media=null,direct=false,due=start+600000}={}) {
  const instagram = provider === 'instagram';
  const item = {provider,postId:'news',channelId:'page-'+provider,revision:7,text:'  Heute 🌱\n',media,
    scheduledAt:iso(due),timezone:'Europe/Berlin'};
  const {postId,channelId,text,scheduledAt,timezone} = item;
  const grant = {id:'b3a19b5c-d784-49c7-972b-fc54885c784d',revision:2,expiresAtMs:start+40*86400000};
  const meta = {schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,
    publishingEnabled:true,instagramPublishingEnabled:!direct,connection:{...grant,pageId:'1234',pageName:'Studio Nord',
      instagramAccountId:direct?null:'5678',instagramUsername:direct?null:'studio.nord'},...(direct?{directInstagram:true}:{})};
  const ig = {provider:'instagram',stage:'linked',publishingEnabled:true,
    connection:{...grant,subject:'9999',label:'@studio.direct'}};
  const target = instagram ? direct ? {id:'9999',label:'@studio.direct'} : {id:'5678',label:'@studio.nord'} :
    {id:'1234',label:'Studio Nord'};
  const review = {id:reviewId,provider,state:'review',text,expiresAtMs:start+300000,target,schedule:{scheduledAt,timezone},
    media:media ? {id:media.id,name:media.name,...(media.type==='video/mp4'?{kind:'reel'}:{})} : null};
  const receipt = {id:reviewId,provider,state:'scheduled',scheduled:true,scheduledAt,timezone,postId,channelId,
    targetLabel:target.label,variantId:'variant',recordedAt:iso(start)};
  const responses = {[ready]:meta,[directReady]:ig,[preview]:review,[schedule]:receipt};
  const calls = [];
  const options = {now:()=>start,fetcher:async (path,init) => {
    calls.push({path,...init});
    const data = responses[path];
    return typeof data === 'function' ? data(init) : Response.json(data);
  }};
  return {item,options,calls,responses,review,receipt,meta,ig,load:()=>previewMetaSlot(item,options),
    approve:value=>approveMetaSlot(item,value,options)};
}

test('a weekly Facebook Reel requires a sealed preview and the full native lead at confirmation',async()=>{
  const h=fixture({media:video,due:start+11*60000});
  h.review.schedule.nativeFacebook=true;
  h.receipt.nativeFacebook=true;
  await assert.rejects(h.load(),rejectSecret);
  assert.equal(h.calls.length,0);
  const result=await previewMetaWeekSlot(h.item,h.options);
  assert.equal(result.nativeFacebook,true);
  assert.equal((await approveMetaSlot(h.item,result,{...h.options,now:()=>start+1})).state,'blocked');
  assert.deepEqual(h.calls.map(c=>c.path),[ready,preview]);
  assert.deepEqual(await h.approve(result),{state:'scheduled'});
  assert.equal(h.calls[2].keepalive,true);
  const mismatch=fixture({media:video,due:start+3600000});
  mismatch.review.schedule.nativeFacebook=true;
  const other=await previewMetaWeekSlot(mismatch.item,mismatch.options);
  assert.equal((await mismatch.approve(other)).state,'unconfirmed');
});

test('hourly and native Meta schedules are exclusive and bound to the reviewed provider',async()=>{
  const h=fixture({provider:'instagram',media:picture});
  h.review.schedule.hourly=true;
  const result=await previewMetaWeekSlot(h.item,h.options);
  assert.equal(result.hourly,true);
  assert.equal(result.nativeFacebook,undefined);
  assert.deepEqual(await h.approve(result),{state:'scheduled'});
  h.review.schedule.nativeFacebook=true;
  await assert.rejects(previewMetaWeekSlot(h.item,h.options),rejectSecret);
  delete h.review.schedule.hourly;
  await assert.rejects(previewMetaWeekSlot(h.item,h.options),rejectSecret);
  const fb=fixture({due:start+3600000});
  Object.assign(fb.review.schedule,{hourly:true,nativeFacebook:true});
  await assert.rejects(previewMetaWeekSlot(fb.item,fb.options),rejectSecret);
});

test('batch preview and explicit approval bind the saved source, Page or direct target and exact appointment',async () => {
  for (const config of [{},{media:picture,direct:true},{provider:'instagram',media:picture},
    {provider:'instagram',media:video,direct:true}]) {
    const h = fixture(config);
    const {provider,postId,channelId,revision,text,media} = h.item;
    if (provider === 'instagram' && config.direct) Object.assign(h.meta,{stage:'not_configured',canDisconnect:false,
      publishingEnabled:false,connection:null});
    const review = await h.load();
    assert.deepEqual(review,{id:reviewId,targetLabel:h.review.target.label,expiresAtMs:start+300000});
    assert.ok(Object.isFrozen(review));
    const reads = config.direct && provider==='instagram' ? [ready,directReady] : [ready];
    assert.deepEqual(h.calls.map(request=>request.path),[...reads,preview]);
    assert.deepEqual(JSON.parse(h.calls.at(-1).body),{provider,text,mediaId:media?.id??null,source:{postId,channelId,revision}});
    const approvals = await Promise.all([h.approve(review),approveMetaSlot(structuredClone(h.item),review,h.options)]);
    assert.deepEqual(approvals,[{state:'scheduled'},{state:'scheduled'}]);
    assert.deepEqual(h.calls.map(request=>request.path),[...reads,preview,schedule]);
    assert.deepEqual(JSON.parse(h.calls.at(-1).body),{id:reviewId,confirm:true});
    for (const call of h.calls) {
      assert.equal(call.method,reads.includes(call.path)?'GET':'POST');
      assert.equal(call.headers['Content-Type'],call.method==='POST'?'application/json':undefined);
      assert.equal(call.headers['X-Planner-Request'],'1');
      assert.equal(call.credentials,'same-origin');
      assert.equal(call.cache,'no-store');
      assert.equal(call.redirect,'error');
    }
  }
});

test('invalid saved inputs and unsupported formats never reach the network',async () => {
  for (const patch of [{provider:'threads'},{provider:'instagram'},{provider:'instagram',media:{...picture,type:'image/png'}},
    {media:video},{media:{...picture,url:'https://example.test/SECRET'}},{media:{...picture,dataUrl:'SECRET'}},
    {postId:''},{channelId:'../'},{revision:-1},{text:'\0'},{text:' '},{text:'a'.repeat(5001)},
    {timezone:'+02:00'},{timezone:'Invalid'},{scheduledAt:'2030-02-31T12:00:00.000Z'}]) {
    const h = fixture();
    Object.assign(h.item,patch);
    await assert.rejects(h.load(),rejectSecret);
    assert.equal(h.calls.length,0);
  }
});

test('invalid, expired or non-publishing grants are stopped before submitting any saved content',async () => {
  for (const mutate of [h=>h.meta.connection.expiresAtMs=start,h=>h.meta.connection=null,h=>h.meta.schemaVersion=2,
    h=>h.meta.instagramPublishingEnabled=false,h=>h.responses[ready]=()=>{throw Error('SECRET');}]) {
    const h = fixture({provider:'instagram',media:video});
    mutate(h);
    await assert.rejects(h.load(),rejectSecret);
    assert.deepEqual(h.calls.map(call=>call.path),[ready]);
  }
  const h = fixture({provider:'instagram',media:picture,direct:true});
  Object.assign(h.ig,{publishingEnabled:false,mediaUnavailable:true});
  await assert.rejects(h.load(),/Medienspeicher/);
  assert.deepEqual(h.calls.map(call=>call.path),[ready,directReady]);
});

test('a mismatched preview never yields an approval, including wrong Instagram source or Reel metadata',async () => {
  for (const patch of [{state:'scheduled'},{provider:'facebook'},{id:'invalid'},{expiresAtMs:start},{text:'Heute 🌱'},
    {target:{id:'5678',label:'@studio.nord'}},{target:{id:'9999',label:'@other'}},{media:null},
    {media:{id:video.id,name:video.name}},{media:{id:video.id,name:'other',kind:'reel'}},
    {media:{id:'other',name:video.name,kind:'reel'}},{scheduleIssue:'too_soon'},{unexpected:'SECRET'},
    {schedule:{scheduledAt:iso(start+600001),timezone:'Europe/Berlin'}},{schedule:{scheduledAt:iso(start+600000),timezone:'UTC'}}]) {
    const h = fixture({provider:'instagram',media:video,direct:true});
    Object.assign(h.review,patch);
    await assert.rejects(h.load(),rejectSecret);
    assert.equal(h.calls.at(-1).path,preview);
  }
  const h = fixture();
  h.review.target.label = h.meta.connection.pageName = '<script>SECRET</script>';
  await assert.rejects(h.load(),rejectSecret);
});

test('known issues and legacy unschedulable previews remain informative without enabling approval',async () => {
  for (const code of ['too_soon','too_late','access_expires','disabled','offline','unavailable',undefined,'SECRET']) {
    const h = fixture();
    delete h.review.schedule;
    if (code) h.review.scheduleIssue = code;
    if (code === 'SECRET') {await assert.rejects(h.load(),rejectSecret);continue;}
    const review = await h.load();
    assert.equal(review.issue,scheduleIssueMessage(code??'unavailable'));
    assert.deepEqual(await h.approve(review),{state:'blocked',message:review.issue});
    assert.equal(h.calls.length,2);
  }
  const h = fixture();
  h.meta.connection.expiresAtMs = Date.parse(h.item.scheduledAt);
  assert.equal((await h.load()).issue,scheduleIssueMessage('access_expires'));
});

test('only the unchanged, unexpired slot and its own review are eligible, including the one-minute boundary',async () => {
  const h = fixture({media:picture});
  const review = await h.load();
  for (const patch of [{revision:8},{channelId:'other'},{postId:'other'},{text:'changed'},{provider:'instagram'},
    {media:{...picture,alt:'other'}},{scheduledAt:iso(start+601000)},{timezone:'UTC'}]) {
    assert.equal((await approveMetaSlot({...h.item,...patch},review,h.options)).state,'blocked');
  }
  assert.equal((await h.approve({...review})).state,'blocked');
  h.options.now = ()=>review.expiresAtMs;
  assert.equal((await h.approve(review)).state,'blocked');
  assert.equal(h.calls.length,2);
  for (const delta of [0,1]) {
    const boundary = fixture({due:start+60000});
    const approved = await boundary.load();
    boundary.options.now = ()=>start+delta;
    assert.equal((await boundary.approve(approved)).state,delta?'blocked':'scheduled');
    assert.equal(boundary.calls.length,delta?2:3);
    const far = fixture({due:start+30*86400000+delta});
    assert.equal((await far.load()).issue,delta?scheduleIssueMessage('too_late'):undefined);
  }
});

test('only an exact refusal before acceptance is blocked, all uncertain outcomes stay unconfirmed without retry',async () => {
  for (const [status,code,state] of [[409,'META_SCHEDULE_SOURCE_CHANGED','blocked'],[409,'META_SCHEDULE_ACCESS_EXPIRES','blocked'],
    [400,'META_MEDIA_UNAVAILABLE','blocked'],[503,'META_SCHEDULING_UNAVAILABLE','blocked'],
    [503,'META_REQUEST_UNCONFIRMED','unconfirmed'],[500,'META_REVIEW_EXPIRED','unconfirmed'],[409,'SECRET','unconfirmed']]) {
    const h = fixture();
    h.responses[schedule] = ()=>Response.json({error:{code}},{status});
    const result = await h.approve(await h.load());
    assert.equal(result.state,state);
    assert.doesNotMatch(result.message,/SECRET/);
    assert.equal(h.calls.length,3);
  }
  for (const patch of [{id:'b'.repeat(64)},{state:'published'},{scheduled:false},{provider:'instagram'},
    {targetLabel:'SECRET'},{postId:'other'},{channelId:'different'},{variantId:null},{recordedAt:null},
    {timezone:'UTC'},{scheduledAt:iso(start+700000)},{remoteId:'123_456'},()=>{throw Error('SECRET');},
    ()=>new Response('SECRET'),()=>Response.json({state:'scheduled',error:{code:'META_REVIEW_EXPIRED'}},{status:409})]) {
    const h = fixture();
    h.responses[schedule] = typeof patch==='function' ? patch : {...h.receipt,...patch};
    const review = await h.load();
    for (let i=0;i<2;i++) {
      const result = await h.approve(review);
      assert.equal(result.state,'unconfirmed');
      assert.doesNotMatch(result.message,/SECRET/);
    }
    assert.deepEqual(h.calls.map(call=>call.path),[ready,preview,schedule]);
  }
});

test('batch requests enforce endpoint, method, redirects, cancellation and a deadline even while reading JSON',async () => {
  const h = fixture();
  for (const [path,body] of [['https://example.test'+ready],['/api/providers/meta/publishing/submit',{}],
    [schedule],[ready,{}],['/api/providers/meta/publishing/advance',{}]]) {
    await assert.rejects(batchRequest(path,body,h.options),rejectSecret);
  }
  const controller = new AbortController();
  h.options.signal = controller.signal;
  controller.abort();
  await assert.rejects(h.load(),rejectSecret);
  assert.equal(h.calls.length,0);
  const other = fixture();
  const pending = new AbortController();
  other.options.signal = pending.signal;
  other.responses[ready] = ()=>new Promise(()=>{});
  const attempt = other.load();
  pending.abort();
  await assert.rejects(attempt,rejectSecret);
  assert.equal(other.calls[0].signal.aborted,true);
  const redirect = Response.json({});
  Object.defineProperty(redirect,'redirected',{value:true});
  for (const fetcher of [()=>new Promise(()=>{}),()=>redirect,
    ()=>({headers:new Headers({'Content-Type':'application/json'}),json:()=>new Promise(()=>{})})]) {
    await assert.rejects(batchRequest(ready,undefined,{fetcher,timeoutMs:10}),rejectSecret);
  }
});
