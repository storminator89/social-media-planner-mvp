import test from 'node:test';
import assert from 'node:assert/strict';
import {previewSocialSlot,approveSocialSlot,readLinkedInPages,previewLinkedInPageSlot} from '../../public/queue-batch-social.js';
import {scheduleIssueMessage} from '../../public/schedule-feedback.js';

const time = Date.parse('2026-12-10T09:30:00.000Z');
const now = () => time;
const iso = ms => new Date(ms).toISOString();
const id = 'a'.repeat(43);
const item = {provider:'threads',postId:'winter-1',channelId:'studio',revision:7,text:'Dezember 🌱',media:null,
  scheduledAt:iso(time+3600000),timezone:'Europe/Berlin'};
const slot = {id,provider:item.provider,targetLabel:'@studio',scheduledAt:item.scheduledAt,timezone:item.timezone};
const review = {...slot,state:'review',text:item.text,expiresAtMs:time+300000,canSchedule:true};
const receipt = {...slot,state:'scheduled',recordedAt:iso(time),postId:item.postId,channelId:item.channelId,remoteUrl:null};
const options = (data,status=200) => ({now,fetcher:async()=>Response.json(data,{status})});
const safe = error => error instanceof Error && !!error.message && !/PRIVATE|SOCIAL_|Bearer|http/.test(error.message);

test('importing social validators on the planner page does not mount a standalone publishing form',async t=>{
  globalThis.document = {querySelector:()=>null,getElementById:()=>assert.fail('standalone page mounted')};
  t.after(()=>delete globalThis.document);
  await import('../../public/social-publish.js?planner-import');
});

for (const provider of ['threads','linkedin']) test(provider+' previews the saved reference and schedules only the approved review',async()=>{
  const input = {...item,provider};
  const targetLabel = provider === 'threads' ? '@studio' : 'Atelier Nord';
  const calls = [];
  const fetcher = async (path,init) => {
    calls.push([path,JSON.parse(init.body)]);
    assert.equal(init.method,'POST');
    assert.equal(init.credentials,'same-origin');
    assert.equal(init.redirect,'error');
    assert.equal(init.cache,'no-store');
    assert.equal(init.headers['X-Planner-Request'],'1');
    assert.equal(init.headers['Content-Type'],'application/json');
    return Response.json({...(calls.length === 1 ? review : receipt),provider,targetLabel});
  };
  const result = await previewSocialSlot(input,{fetcher,now});
  assert.deepEqual(result,{id,targetLabel,expiresAtMs:review.expiresAtMs});
  assert.ok(Object.isFrozen(result));
  assert.equal(calls.length,1);
  assert.deepEqual(await approveSocialSlot({...input},result,{fetcher,now}),{state:'scheduled'});
  assert.deepEqual(await approveSocialSlot(input,result,{fetcher,now}),{state:'scheduled'});
  const base = '/api/providers/'+provider+'/publishing/';
  assert.deepEqual(calls,[
    [base+'preview',{source:{postId:'winter-1',channelId:'studio',revision:7}}],
    [base+'schedule',{id,confirm:true}]
  ]);
});

test('Page reviews reject copied choices, a changed organization and any implicit member fallback',async()=>{
  const org={id:'945',name:'Atelier'},other={id:'773',name:'Stadtgarten'};
  const connected={configured:true,connected:true,pages:[org,other]};
  for(const payload of [{...connected,connected:false},{...connected,configured:false},{...connected,pages:[org,org]},
      {...connected,pages:[{id:'member',name:'Falsch'}]},{...connected,pages:[{id:'4',name:'<b>Kanal</b>'}]}]){
    await assert.rejects(readLinkedInPages(options(payload)));
  }
  const {pages}=await readLinkedInPages(options(connected));
  assert.equal(pages.length,2);
  assert.ok(Object.isFrozen(pages[0]));
  const input={...item,provider:'linkedin'};
  const data={...review,provider:'linkedin',organizationId:org.id,targetLabel:'Unternehmensseite · '+org.name,hourly:true};
  assert.throws(()=>previewLinkedInPageSlot(input,org,options(data)));
  assert.throws(()=>previewLinkedInPageSlot(item,pages[0],options(data)));
  await assert.rejects(previewLinkedInPageSlot(input,pages[1],options(data)),safe);
  for(const patch of [{organizationId:other.id},{targetLabel:'Atelier'},{organizationId:undefined},{state:'scheduled'}]){
    await assert.rejects(previewLinkedInPageSlot(input,pages[0],options({...data,...patch})),safe);
  }
  await assert.rejects(previewSocialSlot(input,options(data)),safe);
  const selected=await previewLinkedInPageSlot(input,pages[0],options(data));
  assert.equal(selected.page.id,org.id);
  assert.equal(selected.hourly,true);
  assert.equal((await approveSocialSlot(input,{...selected,page:pages[1]},options(receipt))).state,'blocked');
});

const changes = [{provider:'linkedin'},{postId:'other'},{channelId:'other'},{revision:8},
  {text:'Changed'},{media:{id:'asset'}},{timezone:'UTC'},{scheduledAt:iso(time+7200000)}];

test('malformed items never leave the browser, modified or copied reviews never authorize a schedule',async()=>{
  let calls = 0;
  const local = {now,fetcher:async()=>{calls++;return Response.json(receipt);}};
  for (const patch of [{provider:'facebook'},{provider:['threads']},{channelId:'../x'},{postId:''},
      {revision:-1},{revision:'7'},{media:undefined},{media:[]},{text:'🌱'.repeat(126)},{text:' '},
      {timezone:'+01:00'},{timezone:'invalid'},{scheduledAt:'2026-12-10T11:30:00+01:00'},{scheduledAt:null}]) {
    await assert.rejects(previewSocialSlot({...item,...patch},local),safe);
  }
  const result = await previewSocialSlot(item,options(review));
  for (const patch of changes) assert.equal((await approveSocialSlot({...item,...patch},result,local)).state,'blocked');
  assert.equal((await approveSocialSlot(item,{...result},local)).state,'blocked');
  assert.equal((await approveSocialSlot(item,result,{...local,now:()=>result.expiresAtMs})).state,'blocked');
  assert.equal(calls,0);
});

test('preview rejects unsafe labels, stale or mismatched content, extra media and invalid server timing',async()=>{
  for (const patch of [{provider:'linkedin'},{id:'invalid'},{state:'scheduled'},{targetLabel:'<PRIVATE>'},
      {targetLabel:'\u202ePRIVATE'},{targetLabel:'Bearer PRIVATE'},{targetLabel:' '},{expiresAtMs:time},
      {expiresAtMs:Number.MAX_SAFE_INTEGER},{text:'December'},{text:' '},{media:['PRIVATE']},
      {scheduledAt:iso(time+7200000)},{scheduledAt:null,timezone:null,canSchedule:false},{timezone:'UTC'},
      {scheduleIssue:'offline'},{canSchedule:false,scheduleIssue:'PRIVATE'}]) {
    await assert.rejects(previewSocialSlot(item,options({...review,...patch})),safe);
  }
  const input = {...item};
  await assert.rejects(previewSocialSlot(input,{now,fetcher:async()=>{
    input.revision++;
    return Response.json(review);
  }}),safe);
  for (const code of ['SOCIAL_DISABLED','SOCIAL_SOURCE_CHANGED','SOCIAL_REVIEW_LIMIT','PRIVATE','toString']) {
    await assert.rejects(previewSocialSlot(item,options({error:{code,message:'PRIVATE'}},409)),safe);
  }
});

test('unavailable slots use trusted hints, including an older server without reason codes',async()=>{
  let calls = 0;
  for (const reason of ['disabled','offline','access_expires','too_soon','too_late','unavailable',undefined]) {
    const result = await previewSocialSlot(item,options({...review,canSchedule:false,scheduleIssue:reason}));
    assert.equal(result.issue,scheduleIssueMessage(reason ?? 'unavailable'));
    const refused = await approveSocialSlot(item,result,{now,fetcher:async()=>calls++});
    assert.deepEqual(refused,{state:'blocked',message:result.issue});
  }
  assert.equal(calls,0);
});

test('one-minute and thirty-day boundaries are inclusive, and the approval rechecks remaining time',async()=>{
  for (const [delay,reason] of [[59999,'too_soon'],[60000],[30*86400000],[30*86400000+1,'too_late']]) {
    const scheduledAt = iso(time+delay);
    const input = {...item,scheduledAt};
    const result = await previewSocialSlot(input,options({...review,scheduledAt}));
    assert.equal(result.issue,reason ? scheduleIssueMessage(reason) : undefined);
    if (delay === 60000) {
      const request = await approveSocialSlot(input,result,{now:()=>time+1,fetcher:()=>assert.fail('too late')});
      assert.deepEqual(request,{state:'blocked',message:scheduleIssueMessage('too_soon')});
    }
  }
});

test('only explicit pre-approval refusals are blocked, conflicting or missing evidence remains unconfirmed',async()=>{
  const refusal = code => ({error:{code,message:'PRIVATE'}});
  for (const code of ['SOCIAL_REVIEW_EXPIRED','SOCIAL_SCHEDULE_UNAVAILABLE','SOCIAL_SOURCE_CHANGED']) {
    const result = await previewSocialSlot(item,options(review));
    const response = await approveSocialSlot(item,result,options(refusal(code),409));
    assert.equal(response.state,'blocked');
    assert.doesNotMatch(response.message,/PRIVATE|SOCIAL_/);
  }
  const conflicts = [{id:'b'.repeat(43)},{provider:'linkedin'},{postId:'other'},{channelId:'other'},
    {targetLabel:'@other'},{state:'published'},{state:'blocked'},{scheduledAt:iso(time+7200000)},
    {timezone:'UTC'},{remoteUrl:'https://PRIVATE'},{recordedAt:'bad'},{error:{code:'SOCIAL_SOURCE_CHANGED'}}];
  for (const request of [options(refusal('SOCIAL_REVIEW_MISSING'),404),options(refusal('SOCIAL_DUPLICATE'),409),
      options(refusal('SOCIAL_SOURCE_CHANGED'),503),options(refusal('PRIVATE'),409),options(receipt,202),
      ...conflicts.map(patch=>options({...receipt,...patch}))]) {
    const result = await previewSocialSlot(item,options(review));
    const response = await approveSocialSlot(item,result,request);
    assert.equal(response.state,'unconfirmed');
    assert.doesNotMatch(response.message,/PRIVATE|SOCIAL_/);
  }
});

test('aborted review and an ambiguous approval cannot trigger retries or immediate publishing',async()=>{
  const abort = new AbortController();
  const waiting = previewSocialSlot(item,{signal:abort.signal,now,fetcher:()=>new Promise(()=>{})});
  abort.abort();
  await assert.rejects(waiting,safe);
  const result = await previewSocialSlot(item,options(review));
  const calls = [];
  const request = {now,fetcher:async path=>{calls.push(path);throw Error('PRIVATE');}};
  const first = approveSocialSlot(item,result,request);
  const parallel = approveSocialSlot(item,result,request);
  for (const response of [await first,await parallel,await approveSocialSlot(item,result,request)]) {
    assert.equal(response.state,'unconfirmed');
    assert.doesNotMatch(response.message,/PRIVATE/);
  }
  assert.deepEqual(calls,['/api/providers/threads/publishing/schedule']);
});
