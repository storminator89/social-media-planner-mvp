import test from 'node:test';
import assert from 'node:assert/strict';
import {captureWorkspaceChannelMedia,projectWorkspaceChannelMedia} from '../../public/workspace-channel-media.js';
import {normalizeWorkspacePayload,normalizeWorkspace,workspacePayloadEqual,workspaceReceiptMatches,createWorkspaceClient} from '../../public/workspace-client.js';
import {workspaceRestoreDecision,workspaceRestoreMedia,restoredWorkspacePayload,workspaceHasOmissions} from '../../public/workspace-restore.js';
import {createWorkspaceController} from '../../public/workspace-controller.js';
import {payload,workspace,mutation,wid,writeId,listing,discarded,jsonResponse} from './workspace-fixtures.mjs';

const channels=['linkedin','youtube','tiktok'];
const item=(id,type)=>({id,url:'/api/planner/media/'+id,name:id+'.'+type.split('/')[1],alt:'Beschreibung '+id,type});
const video=item('atelier','video/webm'),second=item('second','video/mp4'),image=item('photo','image/png');
const mixed=()=>({linkedin:[image],youtube:[video],tiktok:[video]});
function draft(map=mixed(),priorVersion) {
  const {media,localMediaOmitted,...base}=payload({channels,variantTexts:{linkedin:'Text',youtube:'Film'}});
  return {...base,...captureWorkspaceChannelMedia(map,channels,priorVersion)};
}
function receipt(p=draft()) {
  const {resolvedMedia,...w}=workspace({payload:p});
  return {...w,resolvedMediaItems:p.mediaItems.map(m=>m.id?item(m.id,m.type):null)};
}
const source={id:'post-1',channels,status:'draft',channelMediaItems:mixed()};
const context=(post=source,revision=7)=>({posts:[post],revision,allowedChannels:channels,
  isTimeZone:()=>true,dateAccepts:()=>true,timeAccepts:()=>true});

test('v5 captures shared stored video once and projects independent references to the original channels',()=>{
  const p=draft();
  assert.equal(p.schemaVersion,5);
  assert.deepEqual(p.mediaItems.map(m=>m.kind),['planner_image','planner_video']);
  assert.deepEqual(p.channelMediaRefs,{linkedin:[0],youtube:[1],tiktok:[1]});
  assert.doesNotMatch(JSON.stringify(p),/dataUrl|base64|\/api\/planner\/media/);
  const w=normalizeWorkspace(receipt(p));
  assert.equal(workspaceRestoreDecision(w,context()).sameSource,true);
  const restored=restoredWorkspacePayload(w);
  const map=projectWorkspaceChannelMedia(restored,workspaceRestoreMedia(w,restored));
  assert.deepEqual(map,mixed());
  map.youtube[0].name='changed';
  assert.equal(map.tiktok[0].name,video.name);
  assert.equal(w.resolvedMediaItems[1].name,video.name);
  const distinct={linkedin:[],youtube:[second],tiktok:[video]};
  assert.deepEqual(projectWorkspaceChannelMedia(draft(distinct),[second,video]),distinct);
});

test('v5 restores changed, archived and reordered sources only as copies and requires explicit metadata acceptance',()=>{
  const w=receipt();
  for (const ctx of [context(source,8),context({...source,status:'archived'}),context({...source,channels:[...channels].reverse()}),context({id:'other'})]) {
    const decision=workspaceRestoreDecision(w,ctx);
    assert.ok(decision.supported && decision.requiresCopy && !decision.sameSource);
  }
  w.mediaMetadataConflict=true;
  w.resolvedMediaItems[1].alt='Neue Beschreibung';
  const loaded=normalizeWorkspace(w);
  assert.throws(()=>restoredWorkspacePayload(loaded));
  const canonical=restoredWorkspacePayload(loaded,{useCanonicalAlt:true});
  assert.equal(canonical.mediaItems[1].alt,'Neue Beschreibung');
  assert.equal(loaded.payload.mediaItems[1].alt,video.alt);
  const map=projectWorkspaceChannelMedia(canonical,workspaceRestoreMedia(loaded,canonical));
  assert.equal(map.youtube[0].alt,map.tiktok[0].alt);
  assert.throws(()=>projectWorkspaceChannelMedia(w.payload,w.resolvedMediaItems));
  w.resolvedMediaItems[1].url='/api/planner/media/different';
  assert.throws(()=>normalizeWorkspace(w));
});

test('v5 validates ten images per channel independently of a larger shared catalog',()=>{
  const photos=Array.from({length:10},(_,i)=>item('photo'+i,'image/png'));
  const p=draft({linkedin:photos,youtube:[video],tiktok:[second]});
  assert.equal(normalizeWorkspace(receipt(p)).resolvedMediaItems.length,12);
  for (const mutate of [
    q=>q.channelMediaRefs.linkedin.push(10),q=>q.channelMediaRefs.tiktok.push(10),
    q=>q.channelMediaRefs.youtube.push(0),q=>q.channelMediaRefs.youtube.push(10),
    q=>q.channelMediaRefs.youtube=Array(1),q=>delete q.channelMediaRefs.linkedin,
    q=>q.channelMediaRefs.x=[],q=>q.channelMediaRefs.youtube=[],q=>q.channelMediaRefs.tiktok=[12],
    q=>q.mediaItems[10].type='image/png',q=>q.mediaItems[10].kind='planner_image',
    q=>q.mediaItems[11].id=q.mediaItems[10].id,q=>q.schemaVersion=4,
    q=>{const slot=q.mediaItems[10];slot.kind='local_omitted';delete slot.id;}
  ]) {
    const q=structuredClone(p);
    mutate(q);
    assert.throws(()=>normalizeWorkspacePayload(q));
  }
  let hits=0;
  Object.defineProperty(p.mediaItems[10],'kind',{enumerable:true,get(){hits++;return 'planner_video';}});
  assert.throws(()=>normalizeWorkspacePayload(p));
  assert.equal(hits,0);
});

test('image omissions remain distinct and prevent restore, local videos and conflicting aliases are rejected',()=>{
  const local={dataUrl:'data:image/png;base64,eA==',type:'image/png',name:'local.png',alt:'Foto'};
  const p=draft({linkedin:[local],youtube:[video],tiktok:[local]});
  assert.deepEqual(p.channelMediaRefs,{linkedin:[0],youtube:[1],tiktok:[2]});
  const w=normalizeWorkspace(receipt(p));
  assert.ok(workspaceHasOmissions(w.payload));
  assert.equal(workspaceRestoreDecision(w,context()).supported,false);
  assert.throws(()=>restoredWorkspacePayload(w));
  assert.throws(()=>draft({...mixed(),youtube:[{...local,type:'video/mp4',dataUrl:'data:video/mp4;base64,eA=='}]}));
  assert.throws(()=>draft({...mixed(),youtube:[{...video,alt:'Unklar'}]}));
  assert.throws(()=>draft({...mixed(),youtube:[video,second]}));
  assert.throws(()=>draft({...mixed(),youtube:[video,image]}));
});

test('an image-only map stays on v4 unless it replaces a v5 map, and cannot erase a mapped video on restore',()=>{
  const clear={linkedin:[image],youtube:[],tiktok:[]};
  const v4=draft(clear),v5=draft(clear,5);
  assert.equal(v4.schemaVersion,4);
  assert.equal(v5.schemaVersion,5);
  assert.equal(workspaceRestoreDecision(receipt(v4),context()).requiresCopy,true);
  assert.equal(workspacePayloadEqual(v4,v5),false);
  const c=createWorkspaceController({setTimer:()=>1,clearTimer:()=>{}});
  try {
    c.open({payload:draft()},receipt());
    c.changed(v4);
    assert.equal(c.snapshot.phase,'dirty');
    assert.deepEqual(c.snapshot.payload,v5);
    c.changed({...v5,schemaVersion:3,channelMediaRefs:undefined});
    assert.equal(c.snapshot.phase,'invalid');
    const {channelMediaRefs,...withoutMap}=v5;
    c.changed({...withoutMap,schemaVersion:3});
    assert.equal(c.snapshot.phase,'invalid');
    assert.equal(c.canCloseSafely,false);
  } finally { c.destroy(); }
});

test('v5 client uses matching save/read envelopes, v2 lists and accepts discard receipts 1 through 5',async()=>{
  const p=draft(),w=receipt(p);
  const remove={workspaceId:wid,expectedRevision:1,writeId};
  const requests=[];
  const responses=[{...listing(),schemaVersion:2},{schemaVersion:5,workspace:w},{schemaVersion:5,workspace:w},
    {schemaVersion:4,workspace:w},...[1,2,3,4,5,6].map(schemaVersion=>({schemaVersion,workspace:discarded(remove)}))];
  const client=createWorkspaceClient({fetcher:async(path,options)=>{
    requests.push({method:options.method,body:options.body&&JSON.parse(options.body)});
    return jsonResponse(responses.shift());
  }});
  assert.equal((await client.list()).schemaVersion,2);
  const request=mutation({payload:p});
  assert.ok(workspaceReceiptMatches(await client.save(request),request));
  assert.equal(requests[1].method,'PUT');
  assert.equal(requests[1].body.schemaVersion,5);
  assert.deepEqual(requests[1].body.payload,p);
  assert.deepEqual(await client.read(wid),w);
  await assert.rejects(client.read(wid));
  for (let version=1;version<=5;version++) assert.ok(workspaceReceiptMatches(await client.discard(remove),remove,'discard'));
  await assert.rejects(client.discard(remove));
  assert.ok(requests.slice(4).every(r=>r.method==='POST' && r.body.schemaVersion===5));
});
