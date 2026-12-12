import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readTikTokRoute,readTikTokLibrary,readTikTokResult,tikTokRequest,verifiedTikTokVideo,
  validTikTokMetadata} from '../../public/tiktok-upload.js';

const source={postId:'clip_1',channelId:'tiktok',revision:4};
const id='R_'.repeat(21)+'2',now=1796000300000;
const bytes=new Uint8Array([0x1a,0x45,0xdf,0xa3,0x12]);
const digest=createHash('sha256').update(bytes).digest('hex');
const video={id:'video1',name:'Spirale.webm',size:bytes.length,type:'video/webm',digest};
const targetLabel='Studio Néon 💡',text='Farben\n#Nordlicht';
const review={id,provider:'tiktok',state:'review',targetLabel,expiresAtMs:now+300000,video,text};
const receipt={id,provider:'tiktok',state:'processing',targetLabel,text,postId:'clip_1',channelId:'tiktok',
  recordedAt:'2026-12-24T11:30:00.000Z',scheduledAt:null,timezone:null,remoteUrl:null,canCheck:true,canCancel:true};

test('TikTok opens a library, an exact saved planner version or a receipt, never arbitrary video URLs',()=>{
  const hash='#planner=clip_1&channel=tiktok&revision=4';
  assert.deepEqual(readTikTokRoute('',''),{});
  assert.deepEqual(readTikTokRoute('',hash),{source});
  assert.deepEqual(readTikTokRoute('','#receipt='+id),{receipt:id});
  assert.equal(readTikTokRoute('?video=https://example.com',hash),null);
  for (const bad of [hash+'&mediaId=x',hash+'&channel=x',hash+'x',hash+'0'.repeat(22),hash+'&upload=1',
    '#receipt=x','#receipt='+id+'&confirm=true','#planner=../&channel=tt&revision=0','#planner=a&channel=b&revision=-1']) {
    assert.equal(readTikTokRoute('',bad),null);
  }
});

test('TikTok library allows only one valid private video per ID, ignores public URL fields',()=>{
  const asset={id:video.id,filename:video.name,mimeType:video.type,size:bytes.length,url:'https://wrong.example/test'};
  const {digest,...file}=video;
  const items=readTikTokLibrary([asset,{...asset,id:'img',mimeType:'image/jpeg'},{...asset,id:'../foo'},
    {...asset,id:'huge',size:8388609},{...asset,id:'empty',size:0},{...asset,id:'ok',size:8388608,mimeType:'video/mp4'}]);
  assert.deepEqual([...items.keys()],['video1','ok']);
  assert.deepEqual(items.get('video1'),file);
  assert.throws(()=>readTikTokLibrary([asset,asset]));
  assert.throws(()=>readTikTokLibrary('wrong'));
});

test('TikTok review binds the account, selected video, receipt and unexpired approval',()=>{
  const read=(patch={},options={})=>readTikTokResult({...review,...patch},{expectedId:id,target:targetLabel,selected:video,now,...options});
  assert.deepEqual(read({extra:'hidden',video:{...video,url:'https://wrong.example/'}}),review);
  assert.throws(()=>read({expiresAtMs:now}),/SOCIAL_REVIEW_EXPIRED/);
  assert.throws(()=>read({targetLabel:'Anderes Konto'}),/TIKTOK_ACCOUNT_CHANGED/);
  for (const patch of [{id:'a'.repeat(43)},{provider:'youtube'},{targetLabel:'💡\n'},{targetLabel:'\u202eName'},
    {video:null},{text:'🌸'.repeat(2201)},{text:'\udc00'},{text:'\x00'},{expiresAtMs:Infinity}]) assert.throws(()=>read(patch));
  for (const patch of [{id:'anderes'},{name:'anders.webm'},{size:3},{type:'video/mp4'},{type:'image/png'},
    {digest:'xx'},{id:'../test'},{size:0},{name:'\udfff'}]) assert.throws(()=>read({video:{...video,...patch}}));
  assert.equal(read({text:'🌸'.repeat(2200)}).text.length,4400);
});

test('delivery to the TikTok inbox is distinct from confirmed publication and never invents remote links',()=>{
  const read=patch=>readTikTokResult({...receipt,...patch},{expectedId:id});
  assert.deepEqual(read({publishId:'sensitive',ticket:'sensitive'}),receipt);
  assert.equal(read({state:'inbox',canCancel:false}).state,'inbox');
  assert.equal(read({state:'processing',canCancel:false}).canCheck,true);
  for (const state of ['published','rejected','cancelled','unconfirmed']) {
    assert.equal(read({state,canCheck:false,canCancel:false}).state,state);
    assert.throws(()=>read({state,canCancel:false}));
  }
  for (const patch of [{state:'inbox'},{state:'scheduled'},{recordedAt:'bad'},{canCheck:0},{canCancel:1},{canCheck:false},
    {postId:null},{channelId:null},{timezone:'UTC'},{scheduledAt:receipt.recordedAt},{remoteUrl:'https://www.tiktok.com/'}]) {
    assert.throws(()=>read(patch));
  }
});

test('preview bytes must exactly match the Worker digest, type, status and length',async t=>{
  let payload=bytes,status=200,headers={'Content-Type':video.type};
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(payload,{status,headers}));
  const blob=await verifiedTikTokVideo(video);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),bytes);
  const [path,options]=fetch.mock.calls[0].arguments;
  assert.equal(path,'/api/planner/media/video1');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.headers['X-Planner-Request'],'1');
  await assert.rejects(verifiedTikTokVideo({...video,id:'../media'}));
  assert.equal(fetch.mock.callCount(),1);
  const reject=()=>assert.rejects(verifiedTikTokVideo(video),/SOCIAL_SOURCE_CHANGED/);
  payload=bytes.slice(1); await reject();
  payload=Uint8Array.of(...bytes,1); await reject();
  payload=bytes.slice().reverse(); await reject();
  payload=bytes;
  status=206; await reject();
  status=200;
  headers={'Content-Type':'video/mp4'}; await reject();
  headers={'Content-Type':video.type,'Content-Length':'500000'}; await reject();
});

test('preview enforces TikTok dimensions and duration while supporting WebM with no final timestamp yet',()=>{
  const info={videoWidth:360,videoHeight:4096,duration:600};
  assert.equal(validTikTokMetadata(info,'video/mp4'),true);
  assert.equal(validTikTokMetadata({...info,duration:Infinity},'video/webm'),true);
  for (const patch of [{videoWidth:359},{videoHeight:4097},{duration:600.1},{duration:0},{duration:Infinity},{duration:NaN}]) {
    assert.equal(validTikTokMetadata({...info,...patch},'video/mp4'),false);
  }
});

test('only explicit upload and cancellation approvals are sent, with no automatic retry after a lost response',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    calls.push({path,options});
    if (path.endsWith('/upload')) throw Error('offline');
    if (path.endsWith('/check')) return Response.json({error:{code:'TIKTOK_RATE_LIMIT',detail:'hidden'}},{status:429});
    return Response.json(receipt);
  });
  for (const [action,input] of [['preview',{mediaId:'../media'}],['preview',{source:{...source,confirm:true}}],
    ['preview',{source,mediaId:'video1'}],['upload',{id}],['upload',{id,confirm:false}],['upload',{id,confirm:true,text}],
    ['check',{id,confirm:true}],['cancel',{id}],['publish',{id,confirm:true}],['status',id+'#fragment']]) {
    await assert.rejects(tikTokRequest(action,input));
  }
  assert.equal(calls.length,0);
  await tikTokRequest('preview',{source});
  await assert.rejects(tikTokRequest('upload',{id,confirm:true}),/offline/);
  await tikTokRequest('status',id);
  await assert.rejects(tikTokRequest('check',{id}),/TIKTOK_RATE_LIMIT/);
  await tikTokRequest('cancel',{id,confirm:true});
  assert.deepEqual(calls.map(c=>c.path),['preview','upload','status?id='+id,'check','cancel'].map(path=>'/api/providers/tiktok/publishing/'+path));
  for (const {options} of calls) {
    assert.equal(options.credentials,'same-origin');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers['X-Planner-Request'],'1');
    assert.equal(options.headers.Authorization,undefined);
  }
  assert.deepEqual(JSON.parse(calls[0].options.body),{source});
  assert.deepEqual(JSON.parse(calls[1].options.body),{id,confirm:true});
  assert.equal(calls[2].options.method,'GET');
  assert.equal(calls[2].options.body,undefined);
  assert.deepEqual(JSON.parse(calls[3].options.body),{id});
  assert.deepEqual(JSON.parse(calls[4].options.body),{id,confirm:true});
});
