import test from 'node:test';
import assert from 'node:assert/strict';
import {readRedditRoute,readRedditCommunity,readRedditResult,redditRequest} from '../../public/reddit-publish.js';

const id='R_'.repeat(21)+'2';
const now=1796000300000;
const community={
  name:'Garten',nsfw:false,rules:[{title:'Standort',description:'Bitte mit Lichtverhältnissen.'}],
  flairs:[{id:'fr-1',text:'Frage'}],
  requirements:{flairRequired:true,titleMin:5,titleMax:120,body:'required',
    titleRequired:['Balkon','Beet'],titleForbidden:['Spam'],textForbidden:['Werbung']}
};
const policy={community,policyId:'a'.repeat(64)};
const post={community:'Garten',title:'Nordbalkon',text:'Was wächst im Schatten?',
  flairId:'fr-1',flairText:'Frage',nsfw:false,spoiler:true};
const review={id,provider:'reddit',state:'review',targetLabel:'u/studio',policyId:policy.policyId,expiresAtMs:now+300000,post};
const receipt={id,provider:'reddit',state:'published',targetLabel:'u/studio',community:'Garten',
  recordedAt:'2026-12-24T11:30:00.000Z',scheduledAt:null,timezone:null,
  postId:null,channelId:null,remoteUrl:'https://www.reddit.com/comments/x124/'};

test('Reddit handoffs only allow a versioned planner source or one receipt ID',()=>{
  const hash='#planner=abc&channel=reddit&revision=13';
  assert.deepEqual(readRedditRoute('',''),{});
  assert.deepEqual(readRedditRoute('',hash),{source:{postId:'abc',channelId:'reddit',revision:13}});
  assert.deepEqual(readRedditRoute('','#receipt='+id),{receipt:id});
  assert.equal(readRedditRoute('?community=Garten',hash),null);
  for (const bad of [hash+'&title=hi',hash+'&channel=other',hash+'&community=Garten',hash+'x',hash+'0'.repeat(22),
    '#receipt=x','#receipt='+id+'&publish=1','#planner=../&channel=abc&revision=0','#planner=a&channel=b&revision=-1']) {
    assert.equal(readRedditRoute('',bad),null);
  }
});

test('community response binds the exact subreddit to a valid policy, rules and selectable flairs',()=>{
  const read=patch=>readRedditCommunity({...policy,community:{...community,...patch}},'garten');
  assert.deepEqual(read({}),policy);
  for (const patch of [{name:'Andere'},{name:'r/Garten'},{nsfw:null},{rules:[{}]},{flairs:[]},
    {flairs:[...community.flairs,...community.flairs]},{requirements:{...community.requirements,titleMax:301}}]) {
    assert.throws(()=>read(patch),/SOCIAL_UNAVAILABLE/);
  }
  for (const policyId of ['a'.repeat(63),'Z'.repeat(64),undefined]) {
    assert.throws(()=>readRedditCommunity({...policy,policyId},'Garten'));
  }
});

test('a review must match the account format, ID, policy and current community restrictions',()=>{
  const read=(patch={},changes={})=>readRedditResult({...review,...patch},{id,policy,now,...changes});
  assert.deepEqual(read({private:'hidden',post:{...post,extra:'hidden'}}),review);
  assert.throws(()=>read({expiresAtMs:now}),/SOCIAL_REVIEW_EXPIRED/);
  assert.throws(()=>read({policyId:'d'.repeat(64)}),/REDDIT_POLICY_CHANGED/);
  for (const patch of [{targetLabel:'u/foo/bar'},{targetLabel:'studio'},{id:'r'.repeat(43)},{provider:'threads'},{post:null}]) {
    assert.throws(()=>read(patch));
  }
  for (const patch of [{community:'andere'},{title:'Beet'},{title:'Blumen'},{title:'Balkon\nBeet'},{title:'Balkon Spam'},
    {title:'Balkon'+'a'.repeat(115)},{text:''},{text:'werbung'},{text:'a'.repeat(20001)},{text:'\u0000'},
    {flairId:null,flairText:null},{flairId:'fr-2'},{flairText:'Andere'},{nsfw:'false'},{spoiler:undefined}]) {
    assert.throws(()=>read({post:{...post,...patch}}));
  }
  const adult={...policy,community:{...community,nsfw:true}};
  assert.throws(()=>read({},{policy:adult}));
  assert.equal(read({post:{...post,nsfw:true}},{policy:adult}).post.nsfw,true);
});

test('communities can allow a title without body or flair',()=>{
  const rules={...community.requirements,flairRequired:false,body:'forbidden'};
  const options={id,policy:{...policy,community:{...community,flairs:[],requirements:rules}},now};
  const titleOnly={...post,flairId:null,flairText:null,text:''};
  assert.deepEqual(readRedditResult({...review,post:titleOnly},options).post,titleOnly);
  assert.throws(()=>readRedditResult({...review,post:{...titleOnly,text:'Text'}},options));
});

test('only a confirmed Reddit receipt may link to the original post, never to a schedule or another site',()=>{
  const read=patch=>readRedditResult({...receipt,...patch},{id});
  assert.deepEqual(read({extra:'hidden'}),receipt);
  assert.equal(read({postId:'mock',channelId:'reddit'}).postId,'mock');
  for (const state of ['rejected','unconfirmed']) {
    assert.equal(read({state,remoteUrl:null}).state,state);
    assert.throws(()=>read({state}));
  }
  for (const remoteUrl of ['https://www.reddit.com.evil/comments/11/','http://www.reddit.com/comments/11/',
    receipt.remoteUrl+'?id=x','https://www.reddit.com/comments/12/other']) assert.throws(()=>read({remoteUrl}));
  for (const patch of [{postId:'a'},{state:'scheduled',remoteUrl:null},{scheduledAt:receipt.recordedAt},{timezone:'UTC'},
    {id:'x'.repeat(43)},{recordedAt:'bad'},{community:'r/hallo'},{state:'unknown'},{provider:'linkedin'}]) {
    assert.throws(()=>read(patch));
  }
});

test('Reddit calls stay same-origin, send no tokens and never retry an interrupted write',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    calls.push({path,options});
    if (path.endsWith('/publish')) throw Error('interrupted');
    if (path.endsWith('/community')) return Response.json(policy);
    if (path.endsWith('/source')) return Response.json({error:{code:'SOCIAL_SOURCE_CHANGED',message:'PRIVATE'}},{status:409});
    if (path.endsWith('/preview')) return Response.json({error:{code:'unknown',message:'PRIVATE'}},{status:409});
    return Response.json(receipt);
  });
  const base='/api/providers/reddit/publishing/';
  assert.deepEqual(await redditRequest('community',{community:'Garten'}),policy);
  assert.equal(calls[0].path,base+'community');
  assert.equal(calls[0].options.method,'POST');
  assert.deepEqual(JSON.parse(calls[0].options.body),{community:'Garten'});
  await assert.rejects(redditRequest('publish',{id,confirm:true}),/interrupted/);
  assert.deepEqual(await redditRequest('status',id),receipt);
  assert.equal(calls[2].path,base+'status?id='+id);
  assert.equal(calls[2].options.method,'GET');
  assert.equal(calls[2].options.body,undefined);
  await assert.rejects(redditRequest('source',{source:{}}),/SOCIAL_SOURCE_CHANGED/);
  await assert.rejects(redditRequest('preview',{}),/SOCIAL_UNAVAILABLE/);
  for (const action of ['schedule','cancel','publish?confirm=1']) await assert.rejects(redditRequest(action,{id,confirm:true}));
  await assert.rejects(redditRequest('publish',{id,confirm:false}));
  await assert.rejects(redditRequest('publish',{id,confirm:true,extra:true}));
  await assert.rejects(redditRequest('status',id+'&publish=true'));
  await assert.rejects(redditRequest('community',{community:'r/hallo'}));
  await assert.rejects(redditRequest('community',{community:'Garten',post}));
  assert.equal(calls.length,5);
  const {path,options}=calls[1];
  assert.equal(path,base+'publish');
  assert.equal(options.method,'POST');
  assert.equal(options.headers['X-Planner-Request'],'1');
  assert.equal(options.headers['Content-Type'],'application/json');
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.deepEqual(JSON.parse(options.body),{id,confirm:true});
});
