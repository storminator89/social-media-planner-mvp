import test from 'node:test';
import assert from 'node:assert/strict';
import {readSocialRoute,readSocialResult,socialRequest} from '../../public/social-publish.js';
import {validSocialText,socialTextLength,validSocialURL} from '../../public/social-text.js';

const id = 'a'.repeat(43);
const now = 1796000300000;
const scheduledAt = '2026-12-24T11:30:00.000Z';
const timezone = 'Europe/Berlin';
const review = {provider:'threads',state:'review',id,targetLabel:'@studio',text:'Advent!',expiresAtMs:now+300000,
  scheduledAt,timezone,canSchedule:true};
const receipt = {provider:'linkedin',state:'published',id,targetLabel:'Studio Nord',postId:'a',channelId:'b',
  remoteUrl:'https://www.linkedin.com/feed/update/urn:li:ugcPost:9721/',recordedAt:scheduledAt,scheduledAt:null,timezone:null};

test('exact provider and opaque reference only, no content or account in handoff URLs',()=>{
  const provider='threads',search='?provider='+provider,hash='#planner=a&channel=b&revision=15';
  assert.deepEqual(readSocialRoute(search,''),{provider});
  assert.deepEqual(readSocialRoute(search,hash),{provider,source:{postId:'a',channelId:'b',revision:15}});
  assert.deepEqual(readSocialRoute('?provider=linkedin','#receipt='+id),{provider:'linkedin',receipt:id});
  for (const bad of ['','?provider=facebook',search+'&provider=threads',search+'&next=http://example.com']) {
    assert.equal(readSocialRoute(bad,hash),null);
  }
  for (const bad of ['#receipt=abc','#receipt='+id+'&post=a',hash+'&channel=b',hash+'&text=abc',
      hash+'4x',hash+'0'.repeat(22),'#planner=a&channel=b&revision=-1','#planner=a&channel=../&revision=1']) {
    assert.equal(readSocialRoute(search,bad),null);
  }
});

test('server review terms bind the exact provider, receipt, current text and time zone',()=>{
  const read = patch=>readSocialResult({...review,...patch},'threads',id,now);
  assert.deepEqual(read({accessToken:'hidden'}),review);
  assert.deepEqual(read({scheduledAt:null,timezone:null,canSchedule:false}),
    {...review,scheduledAt:null,timezone:null,canSchedule:false});
  assert.equal(read({canSchedule:false}).canSchedule,false);
  for (const patch of [{provider:'linkedin'},{targetLabel:''},{targetLabel:'  '},{targetLabel:'abc\u202ed'},
      {id:'x'.repeat(43)},{text:' '},{text:'😃'.repeat(126)},{canSchedule:'true'},{timezone:'invalid'},
      {timezone:null},{scheduledAt:'2026-12-34T00:00:00.000Z'},{scheduledAt:null,timezone:null}]) {
    assert.throws(()=>read(patch));
  }
  assert.throws(()=>read({expiresAtMs:now}),/SOCIAL_REVIEW_EXPIRED/);
});

test('Threads weights emoji and segments graphemes, LinkedIn counts code points, invalid Unicode is rejected',()=>{
  assert.equal(socialTextLength('threads','🌱'),4);
  assert.equal(socialTextLength('threads','a\u0301'),1);
  assert.equal(socialTextLength('linkedin','🌱'),1);
  assert.ok(validSocialText('threads','🌱'.repeat(125)));
  assert.ok(!validSocialText('threads','🌱'.repeat(125)+'!'));
  assert.ok(validSocialText('linkedin','🌱'.repeat(3000)));
  assert.ok(!validSocialText('linkedin','🌱'.repeat(3001)));
  for (const provider of ['threads','linkedin']) {
    for (const invalid of ['',null,'\t  ','\ud800','\x00','\n\r',{}]) assert.equal(validSocialText(provider,invalid),false);
  }
  assert.equal(validSocialText('constructor','hi'),false);
});

test('receipt permits only an exact original link on the matching network and non-ambiguous source identity',()=>{
  const read = patch=>readSocialResult({...receipt,...patch},'linkedin',id);
  assert.deepEqual(read({extra:'hidden'}),receipt);
  assert.equal(read({remoteUrl:null,postId:null,channelId:null}).postId,null);
  for (const state of ['rejected','unconfirmed','cancelled','expired','blocked','scheduled']) {
    assert.equal(read({state,scheduledAt,timezone,remoteUrl:null}).state,state);
    assert.throws(()=>read({state,scheduledAt,timezone}));
  }
  for (const patch of [{id:'a'},{state:'scheduled',remoteUrl:null},{provider:'threads'},{postId:null},{channelId:null},
      {state:'sent'},{recordedAt:'not a date'},{remoteUrl:'https://www.linkedin.com/feed/update/urn:li:share:234/?external'}]) {
    assert.throws(()=>read(patch));
  }
  const link='https://www.threads.com/@studio.nord/post/DgU31-abc';
  assert.ok(validSocialURL('threads',link));
  for (const bad of [link+'?origin=unknown',link.replace('.com/','.com.evil/'),link.replace('https','http'),receipt.remoteUrl]) {
    assert.equal(validSocialURL('threads',bad),false);
  }
  assert.equal(validSocialURL('linkedin',link),false);
});

test('same-origin request sends only the explicit approval and never retries ambiguous writes',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    calls.push({path,options});
    if (path.endsWith('/publish')) throw Error('ambiguous');
    if (path.endsWith('/preview')) return Response.json({error:{code:'unexpected',message:'PRIVATE'}},{status:400});
    return Response.json(receipt);
  });
  assert.deepEqual(await socialRequest('linkedin','status?id='+id),receipt);
  await assert.rejects(socialRequest('linkedin','publish',{id,confirm:true}));
  await assert.rejects(socialRequest('linkedin','preview',{text:'Hello'}),/SOCIAL_UNAVAILABLE/);
  await assert.rejects(socialRequest('facebook','publish',{id,confirm:true}));
  await assert.rejects(socialRequest('threads','status?id='+id+'&force=true'));
  assert.equal(calls.length,3);
  assert.equal(calls[0].options.method,'GET');
  assert.equal(calls[0].options.body,undefined);
  const {path,options}=calls[1];
  assert.equal(path,'/api/providers/linkedin/publishing/publish');
  assert.equal(options.method,'POST');
  assert.equal(options.headers['X-Planner-Request'],'1');
  assert.equal(options.headers['Content-Type'],'application/json');
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.deepEqual(JSON.parse(options.body),{id,confirm:true});
});
