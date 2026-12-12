import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createConnectionsPanel} from '../../public/connections.js';
import {loadYoutubePlannerVideo} from '../../public/youtube-planner.js';
import {createYouTubeUploadClient} from '../../public/youtube-upload-data.js';
import {createYouTubeUploadController,renderYouTubeUpload} from '../../public/youtube-upload.js';
import {NOW,ORIGIN,deferred,draft,flush,metadata,readiness,snapshot,upload} from './youtube-fixtures.mjs';

const id='A'.repeat(43),path='/api/providers/youtube/uploads/';
const reference={postId:'clip',channelId:'team-youtube',revision:17};
const hash=createHash('sha256').update('abc').digest('hex');
function operation(stage='upload_accepted',revision=2,operationId=id){
  const op=upload(stage,revision);
  op.operationId=op.operation.operationId=operationId;
  op.media.sha256=op.operation.media.sha256=hash;
  return op;
}

test('the validated planner reference is snapshotted before reads and sent only with its own preparation',async t=>{
  const ref={...reference};
  const media={id:'video',filename:'test.mp4',mimeType:'video/mp4',url:'/api/planner/media/video',size:3};
  const state={schemaVersion:3,revision:17,media:[media],channels:[{id:'team-youtube',platform:'youtube',enabled:true}],
    posts:[{id:'clip',stage:'draft',title:'Privater Test',body:'Notiz',cover:null,variants:[
      {channelId:'team-youtube',format:'post',status:'draft',mediaIds:['video'],inheritsBody:true}]}]};
  const writes=[];
  const fetcher=async(url,options)=>{
    if(url==='/api/planner/state')return Response.json(state);
    if(url==='/api/providers/youtube/oauth/readiness')return Response.json(readiness());
    if(url===media.url)return new Response('abc',{headers:{'Content-Type':media.mimeType,'Content-Length':'3'}});
    if(url===path.slice(0,-1))return Response.json({schemaVersion:1,uploads:[]});
    if(url==='/api/providers/youtube/media')return Response.json({schemaVersion:1,media:[operation().media]});
    writes.push({url,method:options.method,body:JSON.parse(options.body)});
    return Response.json({schemaVersion:1,upload:operation('prepared',0)});
  };
  const pending=loadYoutubePlannerVideo(ref,{fetcher,signal:new AbortController().signal,now:()=>NOW});
  ref.revision++;
  const {draft:planner}=await pending;
  assert.deepEqual(planner.source,reference);
  assert.ok(Object.isFrozen(planner.source));
  const c=createYouTubeUploadController({client:createYouTubeUploadClient({fetcher}),now:()=>NOW});
  t.after(()=>c.destroy());
  c.setReadiness(snapshot());
  for(const input of [planner,{...planner,source:undefined},null]){
    if(input)assert.equal(await c.showPlanner(input),true);
    else {c.show();await flush();}
    c.patch({...draft(),source:'changed'});
    if(input===planner)c.snapshot.draft.source.revision=50;
    await c.prepare();
    assert.equal(c.snapshot.confirm,true);
    c.hide();
    assert.equal(c.snapshot.draft.source,undefined);
  }
  const ordinary={url:path+'prepare',method:'POST',body:{mediaId:'media_1',metadata:metadata()}};
  assert.deepEqual(writes,[{...ordinary,body:{...ordinary.body,source:reference}},ordinary,ordinary]);
});

test('invalid planner references cannot be silently submitted as standalone uploads',async()=>{
  let calls=0;
  const client=createYouTubeUploadClient({fetcher:async()=>{calls++;throw Error();}});
  for(const source of [null,{...reference,postId:'../clip'},{...reference,channelId:''},{...reference,revision:-1},
      {...reference,revision:1.5},{...reference,revision:'17'},{...reference,token:'private'}]){
    await assert.rejects(client.prepare({mediaId:'video',metadata:metadata(),source}));
  }
  assert.equal(calls,0);
});

function panelFixture(t,read){
  const dialog=new EventTarget();
  Object.assign(dialog,{open:false,querySelector:()=>null,setAttribute(){},contains:()=>false,remove(){},
    showModal(){this.open=true;},close(){this.open=false;this.dispatchEvent(new Event('close'));}});
  const ownerDocument=Object.assign(new EventTarget(),{createElement:()=>dialog,body:{append(){}},querySelector:()=>null});
  const container=Object.assign(new EventTarget(),{ownerDocument,hidden:true,contains:()=>false,setAttribute(){}});
  const panel=createConnectionsPanel({container,siteOrigin:ORIGIN,now:()=>NOW,youtubeUploadClient:{read}});
  t.after(()=>panel.destroy());
  return {panel,dialog};
}

test('the queue can open a single saved receipt without starting, listing or inspecting uploads',async t=>{
  const calls=[];
  const client=createYouTubeUploadClient({fetcher:async(url,{method,body,credentials,redirect,cache})=>{
    calls.push({url,method,body,credentials,redirect,cache});
    return Response.json({schemaVersion:1,upload:operation()});
  }});
  const {panel,dialog}=panelFixture(t,client.read);
  for(const invalid of ['operation_1',id+'A',id.slice(1)+'/',null]){
    assert.equal(await panel.showYoutubeReceipt(readiness(),invalid),false);
  }
  for(const invalid of [readiness('ready'),{...readiness(),token:'private'}]){
    assert.equal(await panel.showYoutubeReceipt(invalid,id),false);
  }
  assert.equal(dialog.open,false);
  assert.equal(await panel.showYoutubeReceipt(readiness(),id),true);
  assert.equal(panel.visible,false);
  assert.equal(dialog.open,true);
  assert.match(dialog.innerHTML,/Privater Test/);
  assert.match(dialog.innerHTML,/data-yt="inspect"/);
  assert.match(dialog.innerHTML,/data-yt="read"/);
  assert.doesNotMatch(dialog.innerHTML,/data-yt="start"|youtube-compose|youtube-history-title/);
  assert.equal(await panel.showYoutubeReceipt(readiness('expired'),id),false);
  assert.equal(await panel.showPlannerUpload(readiness(),{}),false);
  assert.deepEqual(calls,[{url:path+id,method:'GET',body:undefined,credentials:'same-origin',redirect:'error',cache:'no-store'}]);
});

test('expired, disconnected and profile-only receipts expose just the saved status read',async t=>{
  const actions=[];
  const controller=createYouTubeUploadController({now:()=>NOW,client:{
    read:async()=>operation('prepared',0),step:async()=>actions.push('step'),inspect:async()=>actions.push('inspect')
  }});
  t.after(()=>controller.destroy());
  for(const account of [snapshot('expired'),snapshot('disconnected'),snapshot('linked',false)]){
    controller.setReadiness(account);
    assert.equal(await controller.showReceipt(id),true);
    const html=renderYouTubeUpload(controller.snapshot);
    assert.match(html,/data-yt="read"/);
    assert.doesNotMatch(html,/data-yt="(?:review|start|askCancel|cancel|chunk|probe|inspect|prepare)"/);
    controller.review();
    controller.askCancel();
    await controller.step('cancel');
    assert.equal(controller.snapshot.confirm,false);
    controller.hide();
  }
  assert.deepEqual(actions,[]);
});

test('closing a pending read and reopening another receipt drops late, stale and mismatched records',async t=>{
  const pending=deferred(),otherId='B'.repeat(43);
  let current=operation('prepared',4,otherId);
  const {panel,dialog}=panelFixture(t,operationId=>operationId===id?pending.promise:Promise.resolve(current));
  const first=panel.showYoutubeReceipt(readiness(),id);
  dialog.close();
  assert.equal(await panel.showYoutubeReceipt(readiness(),otherId),true);
  const shown=dialog.innerHTML;
  assert.match(shown,/data-yt="review"/);
  assert.doesNotMatch(shown,/data-yt="start"/);
  pending.resolve(operation());
  assert.equal(await first,false);
  assert.equal(dialog.innerHTML,shown);
  dialog.close();
  const wrongChannel=operation('prepared',5,otherId);
  wrongChannel.operation.channelId='UC'+'Z'.repeat(22);
  for(current of [wrongChannel,operation('prepared',3,otherId),operation(),{...operation('prepared',5,otherId),token:'private'}]){
    assert.equal(await panel.showYoutubeReceipt(readiness(),otherId),false);
    assert.doesNotMatch(dialog.innerHTML,/youtube-operation-title|Privater Test/);
    dialog.close();
  }
});

test('account changes during a receipt read cannot bring back actions or erase the existing standalone draft',async t=>{
  const pending=deferred();
  const c=createYouTubeUploadController({now:()=>NOW,client:{read:()=>pending.promise,list:async()=>[],listMedia:async()=>[]}});
  t.after(()=>c.destroy());
  c.setReadiness(snapshot());
  c.show();
  await flush();
  c.patch(draft());
  c.hide();
  const result=c.showReceipt(id);
  const next=snapshot();
  next.readiness.connection.revision++;
  c.setReadiness(next);
  pending.resolve(operation());
  assert.equal(await result,false);
  assert.equal(c.snapshot.selected,null);
  c.hide();
  assert.deepEqual(c.snapshot.draft,draft());
});
