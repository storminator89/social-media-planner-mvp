import test from 'node:test';
import assert from 'node:assert/strict';
import {pinRequest,readBoards,readPinImage,readPinResult,readPinRoute,solePinBoard,validPinLink} from '../../public/pinterest-publish.js';

const id = 'x_1'.repeat(14)+'-';
const now = 1796000300000;
const scheduledAt = '2026-12-24T11:30:00.000Z';
const timezone = 'Europe/Berlin';
const image = {id:'m_2',name:'Winter.jpg',type:'image/jpeg',alt:'Schnee',size:2097152};
const pin = {boardId:'1234',boardName:'Januar',title:'Winter',alt:image.alt,description:'Schnee im Park',
  link:'https://example.org/park?year=2026',mediaId:image.id,type:image.type};
const review = {id,provider:'pinterest',state:'review',targetLabel:'@studio',scheduledAt,timezone,
  canSchedule:true,expiresAtMs:now+300000,pin};
const receipt = {id,provider:'pinterest',state:'published',targetLabel:'@studio',scheduledAt:null,timezone:null,
  boardName:pin.boardName,recordedAt:scheduledAt,postId:null,channelId:null,remoteUrl:'https://www.pinterest.com/pin/9812/'};

test('Pinterest handoffs accept an exact saved version or receipt, never post fields or a destination',()=>{
  const hash = '#planner=abc&channel=pinterest&revision=13';
  assert.deepEqual(readPinRoute('',''),{});
  assert.deepEqual(readPinRoute('',hash),{source:{postId:'abc',channelId:'pinterest',revision:13}});
  assert.deepEqual(readPinRoute('','#receipt='+id),{receipt:id});
  assert.equal(readPinRoute('?boardId=123',hash),null);
  for (const bad of [hash+'&title=hi',hash+'&channel=other',hash+'&board=1',hash+'x',hash+'0'.repeat(22),
      '#receipt=x','#receipt='+id+'&publish=1','#planner=../&channel=abc&revision=0','#planner=a&channel=b&revision=-1']) {
    assert.equal(readPinRoute('',bad),null);
  }
});

test('image picker supports saved JPG and PNG up to 2 MiB, including editable empty alt text',()=>{
  assert.deepEqual(readPinImage({...image,objectKey:'private'}),image);
  assert.equal(readPinImage({...image,type:'image/png',alt:''}).alt,'');
  assert.equal(readPinImage({...image,alt:'a'.repeat(501)}).alt.length,501);
  for (const patch of [{id:'../secret'},{id:''},{size:0},{size:2097153},{size:1.5},{name:null},
      {type:'image/webp'},{type:'video/mp4'},{alt:null}]) assert.equal(readPinImage({...image,...patch}),null);
});

test('board pages use numeric IDs, safe names and opaque bookmarks',()=>{
  const board = {id:'41',name:'Küche'};
  const page = {boards:[board],bookmark:'a+z/&=3'};
  assert.deepEqual(readBoards({...page,boards:[{...board,extra:'private'}]}),page);
  assert.deepEqual(readBoards({boards:[],bookmark:null}),{boards:[],bookmark:null});
  for (const patch of [{boards:null},{boards:[null]},{boards:[board,board]},{boards:[{...board,id:41}]},
      {boards:[{...board,id:'04'}]},{boards:[{...board,name:'\u202eabc'}]},{bookmark:'a b'},{bookmark:'x'.repeat(2049)}]) {
    assert.throws(()=>readBoards({...page,...patch}),/SOCIAL_UNAVAILABLE/);
  }
});

test('only an unambiguous complete first page preselects a public board',()=>{
  const board = {id:'41',name:'Küche'};
  const one = readBoards({boards:[board],bookmark:null});
  assert.deepEqual(solePinBoard(one),board);
  assert.equal(solePinBoard({...one,bookmark:'page2'}),null);
  assert.equal(solePinBoard({...one,boards:[]}),null);
  assert.equal(solePinBoard({...one,boards:[board,{id:'42',name:'Bad'}]}),null);
});

test('destination must be optional or an HTTPS URL without embedded credentials',()=>{
  for (const link of [null,'https://example.org','https://münchen.de/regen#heute','https://example.org/?x=@studio']) {
    assert.ok(validPinLink(link));
  }
  for (const link of [undefined,'','http://example.org','https://user@example.com','https://@example.org',
      'https:///a','https:\\example.org','javascript:alert(1)','https://example.org/\ta','https://x/'+ 'x'.repeat(2048)]) {
    assert.equal(validPinLink(link),false);
  }
});

test('review validates Pin, receipt, time zone and Unicode code-point limits',()=>{
  const read = patch=>readPinResult({...review,...patch},id,now);
  assert.deepEqual(read({extra:'hidden',pin:{...pin,extra:'hidden'}}),review);
  assert.ok(read({pin:{...pin,title:'',description:'',alt:'',link:null},scheduledAt:null,timezone:null,canSchedule:false}));
  for (const [field,count] of Object.entries({title:100,description:800,alt:500})) {
    const text='🌱'.repeat(count);
    assert.equal(read({pin:{...pin,[field]:text}}).pin[field],text);
    assert.throws(()=>read({pin:{...pin,[field]:text+'a'}}));
  }
  for (const patch of [{boardId:'../1'},{boardName:' '},{mediaId:'../path'},{type:'image/webp'},
      {title:'\ud800'},{alt:'\x00'},{link:'http://example.org'}]) assert.throws(()=>read({pin:{...pin,...patch}}));
  for (const patch of [{id:'a'.repeat(43)},{provider:'threads'},{timezone:'invalid'},{timezone:null},
      {scheduledAt:'2026-12-32T00:00:00.000Z'},{scheduledAt:null,timezone:null},{canSchedule:'true'},{targetLabel:''}]) {
    assert.throws(()=>read(patch));
  }
  assert.throws(()=>read({expiresAtMs:now}),/SOCIAL_REVIEW_EXPIRED/);
});

test('receipt permits only an exact Pinterest link after publication and a coherent source',()=>{
  const read = patch=>readPinResult({...receipt,...patch},id);
  assert.deepEqual(read({extra:'hidden'}),receipt);
  for (const state of ['scheduled','cancelled','blocked','rejected','unconfirmed','expired']) {
    const data={state,scheduledAt,timezone,postId:'a',channelId:'pinterest'};
    assert.equal(read({...data,remoteUrl:null}).state,state);
    assert.throws(()=>read(data));
  }
  for (const remoteUrl of ['https://www.pinterest.com.evil/pin/11/','http://www.pinterest.com/pin/11/',
      receipt.remoteUrl+'?id=x','https://www.pinterest.com/pin/12/other']) assert.throws(()=>read({remoteUrl}));
  for (const patch of [{postId:'a'},{state:'scheduled',remoteUrl:null},{recordedAt:'bad'},{boardName:null},
      {state:'unknown'},{provider:'linkedin'}]) assert.throws(()=>read(patch));
});

test('requests encode cursors, scope reads and require explicit consent without retrying lost writes',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    calls.push({path,options});
    if (path.endsWith('/publish')) throw Error('interrupted');
    if (path.endsWith('/source')) return Response.json({error:{code:'PIN_MEDIA_INVALID',message:'PRIVATE'}},{status:409});
    if (path.endsWith('/preview')) return Response.json({error:{code:'unknown',message:'PRIVATE'}},{status:409});
    return Response.json(receipt);
  });
  const base='/api/providers/pinterest/publishing/';
  await pinRequest('boards','a+z/&=3');
  assert.equal(calls[0].path,base+'boards?bookmark=a%2Bz%2F%26%3D3');
  assert.deepEqual(await pinRequest('status',id),receipt);
  assert.equal(calls[1].path,base+'status?id='+id);
  assert.equal(calls[1].options.method,'GET');
  assert.equal(calls[1].options.body,undefined);
  await assert.rejects(pinRequest('publish',{id,confirm:true}),/interrupted/);
  await assert.rejects(pinRequest('source',{source:{}}),/PIN_MEDIA_INVALID/);
  await assert.rejects(pinRequest('preview',{}),/SOCIAL_UNAVAILABLE/);
  for (const action of ['publish','schedule','cancel']) {
    await assert.rejects(pinRequest(action,{id,confirm:false}));
    await assert.rejects(pinRequest(action,{id,confirm:true,extra:true}));
  }
  await assert.rejects(pinRequest('status',id+'&publish=true'));
  await assert.rejects(pinRequest('boards?secret=true'));
  assert.equal(calls.length,5);
  const {path,options}=calls[2];
  assert.equal(path,base+'publish');
  assert.equal(options.method,'POST');
  assert.equal(options.headers['X-Planner-Request'],'1');
  assert.equal(options.headers['Content-Type'],'application/json');
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.deepEqual(JSON.parse(options.body),{id,confirm:true});
});
