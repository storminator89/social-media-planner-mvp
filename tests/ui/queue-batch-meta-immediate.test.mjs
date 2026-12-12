import test from 'node:test';
import assert from 'node:assert/strict';
import {previewMetaNow,publishMetaNow,previewMetaSlot,approveMetaSlot} from '../../public/queue-batch-meta.js';

const start=Date.parse('2030-05-01T10:00:00.000Z'),id='e'.repeat(64);
const ready='/api/providers/meta/oauth/readiness',directReady='/api/providers/instagram/oauth/readiness';
const preview='/api/providers/meta/publishing/preview',submit='/api/providers/meta/publishing/submit';
const image={id:'img',url:'/api/planner/media/img',type:'image/jpeg',name:'Bild.jpg',alt:'Garten'};
const reel={...image,type:'video/mp4',name:'Film.mp4'};
const timing={scheduledAt:new Date(start+3600000).toISOString(),timezone:'Europe/Berlin'};
const safe=error=>error instanceof Error && !/SECRET/.test(error.message);

function fixture(provider='facebook',media=null,direct=false) {
  const instagram=provider==='instagram',text='  Im Garten 🌱\n';
  const item={mode:'immediate',postId:'news',channelId:provider,revision:7,provider,text,media,scheduledAt:null,timezone:null};
  const grant={id:'b3a19b5c-d784-49c7-972b-fc54885c784d',revision:2,expiresAtMs:start+86400000};
  const meta={schemaVersion:1,provider:'meta',stage:'linked',canStart:false,canDisconnect:true,
    publishingEnabled:true,instagramPublishingEnabled:!direct,directInstagram:direct,
    connection:{...grant,pageId:'1234',pageName:'Studio Nord',
      instagramAccountId:direct?null:'5678',instagramUsername:direct?null:'studio.nord'}};
  const ig={provider:'instagram',stage:'linked',publishingEnabled:true,
    connection:{...grant,subject:'5678',label:'@studio.nord'}};
  const target=instagram?{id:'5678',label:'@studio.nord'}:{id:'1234',label:'Studio Nord'};
  const review={id,provider,state:'review',target,text,expiresAtMs:start+300000,
    media:media?{id:media.id,name:media.name,...(media.type==='video/mp4'?{kind:'reel'}:{})}:null};
  const receipt={id,provider,...(instagram?{state:'processing'}:{state:'published',remoteId:'1234_987'})};
  const replies={[ready]:meta,[directReady]:ig,[preview]:review,[submit]:receipt};
  const calls=[];
  const options={now:()=>start,fetcher:async (path,init)=>{
    calls.push({path,...init});
    return typeof replies[path]==='function'?replies[path]():Response.json(replies[path]);
  }};
  return {item,options,meta,ig,review,receipt,replies,calls,paths:()=>calls.map(call=>call.path),
    load:()=>previewMetaNow(item,options),send:r=>publishMetaNow(item,r,options)};
}

test('a saved draft needs explicit approval, rechecks its grant once and never advances Instagram automatically',async()=>{
  for (const config of [[],['facebook',image],['instagram',image],['instagram',reel,true]]) {
    const h=fixture(...config);
    const {provider,postId,channelId,revision,text,media}=h.item;
    const reads=config[2]?[ready,directReady]:[ready];
    if (config[2]) Object.assign(h.meta,{stage:'not_configured',canDisconnect:false,publishingEnabled:false,connection:null});
    const review=await h.load();
    assert.ok(Object.isFrozen(review));
    assert.deepEqual(review,{id,targetLabel:h.review.target.label,expiresAtMs:start+300000});
    assert.deepEqual(h.paths(),[...reads,preview]);
    assert.deepEqual(JSON.parse(h.calls.at(-1).body),{provider,text,mediaId:media?.id??null,source:{postId,channelId,revision}});
    const [result,again]=await Promise.all([h.send(review),publishMetaNow(structuredClone(h.item),review,h.options)]);
    assert.equal(result.state,provider==='instagram'?'processing':'published');
    assert.deepEqual(again,result);
    assert.deepEqual(await h.send(review),result);
    assert.deepEqual(h.paths(),[...reads,preview,...reads,submit]);
    const call=h.calls.at(-1);
    assert.equal(call.method,'POST');
    assert.equal(call.credentials,'same-origin');
    assert.equal(call.redirect,'error');
    assert.equal(call.headers['X-Planner-Request'],'1');
    assert.deepEqual(JSON.parse(call.body),{id,confirm:true});
  }
});

test('invalid draft sources, mixed modes and lingering schedule data cannot request a review',async()=>{
  for (const patch of [{mode:undefined},{mode:'schedule'},timing,{scheduledAt:timing.scheduledAt},{timezone:timing.timezone},
    {timezone:undefined},{scheduleBinding:{}},{scheduledInstant:timing.scheduledAt},{publishedAt:timing.scheduledAt},
    {provider:'threads'},{channelId:'instagram'},{postId:'../'},{revision:-1},{text:'\0'},{media:reel},
    {media:{...image,url:'https://example.test/SECRET'}},{provider:'instagram',channelId:'instagram'}]) {
    const h=fixture();
    Object.assign(h.item,patch);
    await assert.rejects(h.load(),safe);
    assert.deepEqual(h.paths(),[]);
  }
});

test('the preview must match the saved draft, exact account, format and purpose',async()=>{
  for (const patch of [{id:'wrong'},{state:'scheduled'},{provider:'facebook'},{expiresAtMs:start},{text:'Im Garten 🌱'},
    {media:{id:reel.id,name:reel.name}},{target:{id:'7777',label:'@studio.nord'}},
    {target:{id:'5678',label:'@other'}},{schedule:timing},{schedule:null},{scheduleIssue:'disabled'},
    {scheduledAt:timing.scheduledAt},{unexpected:'SECRET'}]) {
    const h=fixture('instagram',reel,true);
    Object.assign(h.review,patch);
    await assert.rejects(h.load(),safe);
    assert.deepEqual(h.paths(),[ready,directReady,preview]);
  }
});

test('scheduled and immediate approvals cannot be exchanged even for the same source and review ID',async()=>{
  const h=fixture();
  const draft=await h.load();
  const slot={...h.item,...timing};
  delete slot.mode;
  h.review.schedule=timing;
  const scheduled=await previewMetaSlot(slot,h.options);
  await assert.rejects(previewMetaSlot({...slot,mode:'immediate'},h.options),safe);
  assert.equal((await h.send(scheduled)).state,'blocked');
  assert.equal((await approveMetaSlot(slot,draft,h.options)).state,'blocked');
  assert.equal((await h.send({...draft})).state,'blocked');
  for (const patch of [{revision:8},{postId:'other'},{channelId:'other'},{text:'changed'},{media:image},timing,{mode:undefined}]) {
    assert.equal((await publishMetaNow({...h.item,...patch},draft,h.options)).state,'blocked');
  }
  assert.deepEqual(h.paths(),[ready,preview,ready,preview]);
});

test('a disconnected, changed or stale grant blocks the POST even with the same account name',async()=>{
  for (const change of [h=>h.ig.connection.revision++,h=>h.ig.connection.id='b3a19b5c-d784-49c7-972b-fc54885c784e',
    h=>h.ig.connection.subject='789',h=>h.ig.connection.expiresAtMs++,h=>h.ig.publishingEnabled=false,
    h=>h.replies[ready]=fixture('instagram',image).meta,h=>h.replies[directReady]=()=>{throw Error('SECRET');}]) {
    const h=fixture('instagram',image,true);
    const review=await h.load();
    change(h);
    const result=await h.send(review);
    assert.equal(result.state,'blocked');
    assert.doesNotMatch(result.message,/SECRET/);
    assert.ok(!h.paths().includes(submit));
  }
  const h=fixture();
  h.meta.connection.expiresAtMs=start+3000;
  const review=await h.load();
  assert.equal(review.expiresAtMs,start+3000);
  h.options.now=()=>start+3000;
  assert.equal((await h.send(review)).state,'blocked');
  assert.deepEqual(h.paths(),[ready,preview]);
});

test('source edits, cancellation and expiry while reading readiness cannot race the confirmation',async()=>{
  for (const change of ['edit','expire','abort']) {
    const h=fixture('facebook',{...image});
    const review=await h.load();
    const controller=new AbortController();
    h.options.signal=controller.signal;
    let time=start;
    h.options.now=()=>time;
    h.replies[ready]=()=>{
      if (change==='edit') h.item.media.alt='changed';
      if (change==='expire') time=review.expiresAtMs;
      if (change==='abort') controller.abort();
      return Response.json(h.meta);
    };
    assert.equal((await h.send(review)).state,'blocked');
    assert.deepEqual(h.paths(),[ready,preview,ready]);
  }
});

test('closing a preview revokes consent, interruption after POST remains unconfirmed',async()=>{
  for (const before of [true,false]) {
    const h=fixture();
    const dialog=new AbortController();
    h.options.signal=dialog.signal;
    const review=await h.load();
    h.options.signal=new AbortController().signal;
    if (before) dialog.abort();
    else h.replies[submit]=()=>{dialog.abort();return new Promise(()=>{});};
    assert.equal((await h.send(review)).state,before?'blocked':'unconfirmed');
    assert.equal((await h.send(review)).state,before?'blocked':'unconfirmed');
    assert.deepEqual(h.paths(),before?[ready,preview]:[ready,preview,ready,submit]);
  }
});

test('only exact receipts confirm publication, all ambiguous results remain unresolved without retries',async()=>{
  for (const [provider,patch,state] of [
    ['facebook',{id:'a'.repeat(64)}],['facebook',{provider:'instagram'}],['facebook',{remoteId:'9999_987'}],
    ['facebook',{remoteId:'1234_0'}],['facebook',{remoteId:'1234_1_2'}],['facebook',{scheduled:false}],
    ['facebook',{id,provider:'facebook',state:'processing',remoteId:undefined}],['facebook',{state:'rejected',remoteId:undefined},'blocked'],
    ['instagram',{remoteId:'5678'}],['instagram',{state:'published'}],['instagram',{state:'published',remoteId:'1234_5678'}],
    ['instagram',{state:'published',remoteId:'987',warning:'CAPTION_NOT_ATTACHED'},'published'],
    ['instagram',{state:'published',remoteId:'987',warning:'SECRET'}],['instagram',{state:'scheduled',scheduled:true}],
    ['instagram',{state:'unconfirmed'}],['instagram',{state:'review'}],['instagram',{state:'rejected'},'blocked']
  ]) {
    const h=fixture(provider,image);
    Object.assign(h.receipt,patch);
    const review=await h.load();
    const result=await h.send(review);
    assert.equal(result.state,state??'unconfirmed');
    assert.doesNotMatch(result.message??'',/SECRET/);
    assert.deepEqual(await h.send(review),result);
    assert.deepEqual(h.paths(),[ready,preview,ready,submit]);
  }
});

test('known pre-send errors are blocked, transport failures and unexpected errors never imply a safe retry',async()=>{
  for (const [reply,state] of [
    [()=>Response.json({error:{code:'META_CONNECTION_CHANGED'}},{status:409}),'blocked'],
    [()=>Response.json({error:{code:'META_SOURCE_CHANGED'}},{status:409}),'blocked'],
    [()=>Response.json({error:{code:'META_ALREADY_MANUALLY_PUBLISHED'}},{status:409}),'blocked'],
    [()=>Response.json({error:{code:'META_MEDIA_UNAVAILABLE'}},{status:400}),'blocked'],
    [()=>Response.json({error:{code:'META_REQUEST_UNCONFIRMED'}},{status:503})],
    [()=>Response.json({error:{code:'META_REVIEW_EXPIRED'},extra:'SECRET'},{status:409})],
    [()=>Response.json({error:{code:'META_REVIEW_EXPIRED'}},{status:500})],
    [()=>Response.json({error:{code:'SECRET'}},{status:409})],[()=>new Response('SECRET')],[()=>{throw Error('SECRET');}]
  ]) {
    const h=fixture();
    h.replies[submit]=reply;
    const review=await h.load();
    const result=await h.send(review);
    assert.equal(result.state,state??'unconfirmed');
    assert.doesNotMatch(result.message,/SECRET/);
    assert.deepEqual(await h.send(review),result);
    assert.deepEqual(h.paths(),[ready,preview,ready,submit]);
  }
});
