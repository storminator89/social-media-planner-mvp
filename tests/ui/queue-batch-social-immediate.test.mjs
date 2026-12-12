import test from 'node:test';
import assert from 'node:assert/strict';
import {previewSocialNow,publishSocialNow,previewSocialSlot,approveSocialSlot} from '../../public/queue-batch-social.js';

const time = Date.parse('2030-03-04T10:00:00.000Z');
const iso = ms => new Date(ms).toISOString();
const id = 'a'.repeat(43);
const source = {postId:'news',channelId:'team',revision:7};
const appointment = {scheduledAt:iso(time+600000),timezone:'Europe/Berlin'};
const safe = error => error instanceof Error && !!error.message && !/PRIVATE|SOCIAL_|Bearer|http/.test(error.message);

function fixture(provider='threads') {
  const item = {mode:'immediate',provider,...source,text:'  Frühling 🌷\n',media:null,scheduledAt:null,timezone:null};
  const base = {id,provider,targetLabel:provider==='threads'?'@team':'Atelier Nord',scheduledAt:null,timezone:null};
  const review = {...base,state:'review',expiresAtMs:time+300000,text:item.text,canSchedule:false};
  const receipt = {...base,state:'published',postId:source.postId,channelId:source.channelId,recordedAt:iso(time),
    remoteUrl:provider==='threads'?null:'https://www.linkedin.com/feed/update/urn:li:share:123/'};
  const calls = [];
  const root = '/api/providers/'+provider+'/publishing/';
  const responses = {[root+'preview']:review,[root+'publish']:receipt};
  const options = {now:()=>time,fetcher:async (path,init)=>{
    calls.push({path,body:JSON.parse(init.body),init});
    const result = responses[path];
    return typeof result==='function'?result():Response.json(result);
  }};
  return {item,review,receipt,root,responses,calls,options,
    preview:()=>previewSocialNow(item,options),publish:value=>publishSocialNow(item,value,options)};
}

for (const provider of ['threads','linkedin']) test(provider+' requires a separate click for a saved draft, even with no scheduler',async()=>{
  const h = fixture(provider);
  const review = await h.preview();
  assert.ok(Object.isFrozen(review));
  assert.deepEqual(review,{id,targetLabel:h.review.targetLabel,expiresAtMs:h.review.expiresAtMs});
  assert.equal(h.calls.length,1);
  const results = await Promise.all([h.publish(review),publishSocialNow({...h.item},review,h.options)]);
  assert.deepEqual(results,[{state:'published'},{state:'published'}]);
  assert.deepEqual(await h.publish(review),{state:'published'});
  assert.deepEqual(h.calls.map(({path,body})=>[path,body]),[
    [h.root+'preview',{source}],[h.root+'publish',{id,confirm:true}]
  ]);
  for (const {init} of h.calls) {
    assert.equal(init.method,'POST');
    assert.equal(init.credentials,'same-origin');
    assert.equal(init.cache,'no-store');
    assert.equal(init.redirect,'error');
    assert.equal(init.headers['X-Planner-Request'],'1');
  }
});

test('immediate and scheduled consents cannot be mixed, even for the same text and review id',async()=>{
  const h = fixture();
  for (const patch of [{mode:undefined},{mode:'scheduled'},appointment,{timezone:'UTC'},{scheduledAt:undefined},
      {scheduledInstant:appointment.scheduledAt},{provider:'instagram'},{postId:''},{revision:-1},{text:' '},{media:[]}]) {
    await assert.rejects(previewSocialNow({...h.item,...patch},h.options),safe);
  }
  await assert.rejects(previewSocialSlot({...h.item,...appointment},h.options),safe);
  assert.equal(h.calls.length,0);
  const draft = await h.preview();
  const scheduled = {...h.item,...appointment};
  delete scheduled.mode;
  Object.assign(h.review,appointment,{canSchedule:true});
  const slot = await previewSocialSlot(scheduled,h.options);
  for (const item of [h.item,scheduled]) {
    assert.equal((await approveSocialSlot(item,draft,h.options)).state,'blocked');
    assert.equal((await publishSocialNow(item,slot,h.options)).state,'blocked');
  }
  assert.equal(h.calls.length,2);
});

test('stale, inconsistent or altered drafts never become eligible for immediate consent',async()=>{
  for (const patch of [{provider:'linkedin'},{state:'published'},{targetLabel:'Bearer PRIVATE'},{text:'changed'},
      {canSchedule:true},{scheduleIssue:'offline'},appointment,{expiresAtMs:time},{media:['PRIVATE']}]) {
    const h = fixture();
    Object.assign(h.review,patch);
    await assert.rejects(h.preview(),safe);
  }
  const h = fixture();
  const controller = new AbortController();
  const review = await previewSocialNow(h.item,{...h.options,signal:controller.signal});
  for (const patch of [{mode:undefined},appointment,{timeZone:'UTC'},{postId:'other'},{channelId:'other'},
      {provider:'linkedin'},{revision:8},{text:'updated'},{media:{id:'photo'}}]) {
    assert.equal((await publishSocialNow({...h.item,...patch},review,h.options)).state,'blocked');
  }
  assert.equal((await h.publish({...review})).state,'blocked');
  assert.equal((await publishSocialNow(h.item,review,{...h.options,now:()=>h.review.expiresAtMs})).state,'blocked');
  controller.abort();
  assert.equal((await h.publish(review)).state,'blocked');
  assert.equal(h.calls.length,1);
});

test('only an exact published receipt is success and a lost response never retries',async()=>{
  const refusal = code => ()=>Response.json({error:{code}},{status:409});
  const failures = [{state:'unconfirmed'},{state:'scheduled',...appointment},{targetLabel:'@other'},
    {provider:'linkedin'},{id:'b'.repeat(43)},{postId:'other'},{channelId:'other'},{recordedAt:'bad'},appointment,
    {remoteUrl:'https://PRIVATE'},{unknown:'PRIVATE'},refusal('SOCIAL_DUPLICATE'),refusal('SOCIAL_SCHEDULE_UNAVAILABLE'),
    ()=>{throw Error('PRIVATE');}];
  const refusals = [{state:'rejected'},refusal('SOCIAL_SOURCE_CHANGED'),refusal('SOCIAL_REVIEW_EXPIRED')];
  for (const patch of [...failures,...refusals]) {
    const h = fixture();
    h.responses[h.root+'publish'] = typeof patch==='function'?patch:{...h.receipt,...patch};
    const review = await h.preview();
    const [first,second] = await Promise.all([h.publish(review),h.publish(review)]);
    assert.equal(first.state,failures.includes(patch)?'unconfirmed':'blocked');
    assert.doesNotMatch(first.message,/PRIVATE|SOCIAL_/);
    assert.deepEqual(second,first);
    assert.deepEqual(await h.publish(review),first);
    assert.deepEqual(h.calls.map(call=>call.path),[h.root+'preview',h.root+'publish']);
  }
});
