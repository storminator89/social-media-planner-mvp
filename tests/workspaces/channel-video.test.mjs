import test from 'node:test';
import assert from 'node:assert/strict';
import {handleHostedWorkspaces} from '../../modules/workspaces/runtime.mjs';
import {payloadSnapshot,saveSnapshot,discardSnapshot} from '../../modules/workspaces/workspace-domain.mjs';
import {createWorkspaceClient,normalizeWorkspacePayload} from '../../public/workspace-client.js';
import {captureWorkspaceChannelMedia,projectWorkspaceChannelMedia} from '../../public/workspace-channel-media.js';
import {restoredWorkspacePayload,workspaceRestoreMedia} from '../../public/workspace-restore.js';
import {setup,payload,saveInput,discardInput,uuid,row,errorCode} from './support.mjs';

const image={kind:'planner_image',id:'image-1',name:'My image.png',alt:'Original alt',type:'image/png'};
const mp4={kind:'planner_video',id:'video-1',name:'Clip.mp4',alt:'Original alt',type:'video/mp4'};
const webm={kind:'planner_video',id:'video-2',name:'Kurzfilm.webm',alt:'Bühne',type:'video/webm'};
const local={kind:'local_omitted',name:'Skizze.png',alt:'Skizze',type:'image/png'};
const clone=value=>JSON.parse(JSON.stringify(value));
function mixed(){
  const {media,localMediaOmitted,...fields}=payload();
  return {...fields,schemaVersion:5,channels:['linkedin','instagram','tiktok','youtube','facebook'],
    mediaItems:[{...mp4},{...image},{...webm}],channelMediaRefs:{linkedin:[1],instagram:[0],tiktok:[2],youtube:[0],facebook:[]}};
}
const input=(options={})=>saveInput({schemaVersion:5,payload:mixed(),...options});
const update=(p=mixed())=>input({expectedRevision:1,writeId:uuid(101),payload:p});
const discard=()=>discardInput({schemaVersion:5});
function prior(schemaVersion) {
  if(schemaVersion===1)return payload();
  const {channelMediaRefs,...fields}=mixed();
  return {...fields,schemaVersion,mediaItems:[],...(schemaVersion===4?{channelMediaRefs:Object.fromEntries(fields.channels.map(id=>[id,[]]))}:{})};
}
function fixture(t) {
  const result=setup(),{db}=result;
  t.after(()=>db.sql.close());
  db.sql.prepare("UPDATE planner_media SET filename=? WHERE owner_id='alice' AND id=?").run(mp4.name,mp4.id);
  db.sql.prepare('INSERT INTO planner_media VALUES(?,?,?,?,?,?,?,?)')
    .run('alice',webm.id,'alice/'+webm.id,webm.name,webm.type,32,webm.alt,'2026-01-01');
  return result;
}

test('v5 hosted save, read, list and discard preserve sharing, ownership and canonical video references',async t=>{
  const {db}=fixture(t),origin='https://planner.example',base=origin+'/api/planner/workspaces';
  const env={DB:db,TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin};
  const request=(method,path,body,owner='alice')=>handleHostedWorkspaces(new Request(base+path,{method,headers:{
    Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1','oai-authenticated-user-id':owner
  },body:body&&JSON.stringify(body)}),env);
  const {workspaceId,...save}=input(),path='/'+workspaceId;
  const response=await request('PUT',path,save);
  assert.equal(response.status,200);
  const saved=await response.json();
  assert.equal(saved.schemaVersion,5);
  assert.equal(saved.workspace.mediaMetadataConflict,false);
  assert.deepEqual(saved.workspace.payload,mixed());
  assert.deepEqual(saved.workspace.resolvedMediaItems,[mp4,image,webm].map(({id,type,name,alt})=>({id,type,name,alt,url:'/api/planner/media/'+id})));
  assert.equal(row(db).schema_version,1);
  assert.equal(row(db).media_id,null);
  assert.deepEqual(await (await request('GET',path)).json(),saved);
  assert.equal((await request('GET',path,null,'bob')).status,404);
  const list=await (await request('GET','')).json();
  assert.equal(list.schemaVersion,2);
  assert.deepEqual(list.workspaces.map(w=>w.workspaceId),[workspaceId]);
  assert.equal('payload' in list.workspaces[0],false);
  const {workspaceId:ignored,...remove}=discard();
  assert.equal((await request('POST',path+'/discard',{...remove,schemaVersion:4})).status,409);
  const closed=await (await request('POST',path+'/discard',remove)).json();
  assert.equal(closed.schemaVersion,5);
  assert.equal(closed.workspace.state,'discarded');
  assert.equal((await request('GET',path)).status,410);
});

test('editor and hosted runtime negotiate v5, resume exact channel variants and retire the workspace',async t=>{
  const {db}=fixture(t),origin='https://planner.example';
  const env={DB:db,TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin};
  const versions=[];
  const client=createWorkspaceClient({fetcher:async(path,options)=>{
    if(options.body)versions.push(JSON.parse(options.body).schemaVersion);
    const headers={...options.headers,Origin:origin,'oai-authenticated-user-id':'alice'};
    return handleHostedWorkspaces(new Request(origin+path,{...options,headers}),env);
  }});
  const item=({id,name,alt,type})=>({id,name,alt,type,url:'/api/planner/media/'+id});
  const mapped={linkedin:[item(image)],instagram:[item(mp4)],tiktok:[item(webm)],youtube:[item(mp4)],facebook:[]};
  const fields=mixed();
  const draft={...fields,...captureWorkspaceChannelMedia(mapped,fields.channels)};
  assert.equal(draft.schemaVersion,5);
  assert.equal(draft.mediaItems.length,3);
  const {schemaVersion,...create}=input({payload:draft});
  const saved=await client.save(create);
  assert.deepEqual(saved.payload,draft);
  assert.equal((await client.list()).schemaVersion,2);
  const loaded=await client.read(saved.workspaceId);
  assert.deepEqual(loaded,saved);
  const restored=restoredWorkspacePayload(loaded);
  assert.deepEqual(projectWorkspaceChannelMedia(restored,workspaceRestoreMedia(loaded,restored)),mapped);
  const receipt=await client.discard({workspaceId:saved.workspaceId,expectedRevision:saved.revision,writeId:uuid(200)});
  assert.equal(receipt.state,'discarded');
  assert.deepEqual(versions,[5,5]);
  assert.deepEqual((await client.list()).workspaces,[]);
});

test('v5 constrains the projection per channel, including shared videos and omitted image slots',()=>{
  const p=mixed();
  p.mediaItems.push(...Array.from({length:9},()=>({...local})));
  p.channelMediaRefs.linkedin=[11,10,9,8,7,6,5,4,3,1];
  assert.deepEqual(clone(payloadSnapshot(p)),p);
  p.mediaItems.push({...local});
  p.channelMediaRefs.linkedin.push(12);
  assert.throws(()=>payloadSnapshot(p),errorCode('WORKSPACE_INPUT_INVALID'));
  let reads=0;
  for(const change of [
    p=>p.schemaVersion=4,p=>delete p.channelMediaRefs,p=>delete p.channelMediaRefs.facebook,
    p=>p.channelMediaRefs.extra=[],p=>p.channelMediaRefs.tiktok=[],p=>p.channelMediaRefs.youtube=[1,0],
    p=>p.channelMediaRefs.youtube=[0,1],p=>p.channelMediaRefs.youtube=[0,2],p=>p.channelMediaRefs.youtube=[0,0],
    p=>p.channelMediaRefs.instagram=[-1],p=>p.channelMediaRefs.instagram=[3],p=>p.channelMediaRefs.instagram=Array(1),
    p=>p.mediaItems[2].id=mp4.id,p=>p.mediaItems[0].kind='planner_image',p=>p.mediaItems[1].kind='planner_video',
    p=>p.mediaItems[2].type='video/quicktime',p=>delete p.mediaItems[0].id,
    p=>p.mediaItems[0]={...local,type:'video/mp4'},p=>p.mediaItems[2]={...local,type:'video/webm'},
    p=>p.mediaItems[0].dataUrl='data:video/mp4;base64,QQ==',p=>p.mediaItems[0].url='/api/planner/media/video-1',
    p=>Object.defineProperty(p.mediaItems[2],'type',{get(){reads++;return 'video/mp4';}}),
    p=>Object.defineProperty(p.channelMediaRefs,'youtube',{get(){reads++;return [2];}})
  ]) {
    const value=mixed();
    change(value);
    assert.throws(()=>payloadSnapshot(value),errorCode('WORKSPACE_INPUT_INVALID'));
    assert.throws(()=>normalizeWorkspacePayload(value));
  }
  assert.equal(reads,0);
  assert.throws(()=>saveSnapshot(input({schemaVersion:4})),errorCode('WORKSPACE_SCHEMA_CHANGED'));
  assert.throws(()=>saveSnapshot(input({payload:prior(4)})),errorCode('WORKSPACE_SCHEMA_CHANGED'));
  assert.throws(()=>discardSnapshot(discardInput({schemaVersion:6})),errorCode('WORKSPACE_SCHEMA_CHANGED'));
});

test('v5 verifies each stored video against exact owner, kind, MIME, filename and alt',async t=>{
  const {repo,db}=fixture(t);
  for(const change of [
    p=>p.mediaItems[2].id='absent',p=>p.mediaItems[2].type='video/mp4',p=>p.mediaItems[2].name='Different.webm',
    p=>p.mediaItems[0].alt='Different',p=>p.mediaItems[0]={...image,id:mp4.id},p=>p.mediaItems[1]={...mp4,id:image.id}
  ]) {
    const value=mixed();
    change(value);
    await assert.rejects(repo.save('alice',input({payload:value})),errorCode('WORKSPACE_MEDIA_UNAVAILABLE'));
    assert.equal(row(db),undefined);
  }
  // Bob has no video-2 despite Alice having that ID in the same database.
  await assert.rejects(repo.save('bob',input()),errorCode('WORKSPACE_MEDIA_UNAVAILABLE'));
  assert.equal(row(db,'bob'),undefined);
});

test('v5 canonical metadata drift remains detectable on read and exact replay',async t=>{
  const {repo,db}=fixture(t);
  await repo.save('alice',input());
  const before={...row(db)};
  db.sql.prepare("UPDATE planner_media SET alt_text='new alt' WHERE owner_id='alice' AND id=?").run(webm.id);
  const loaded=await repo.load('alice',uuid(1));
  assert.equal(loaded.workspace.mediaMetadataConflict,true);
  assert.equal(loaded.workspace.payload.mediaItems[2].alt,webm.alt);
  assert.equal(loaded.workspace.resolvedMediaItems[2].alt,'new alt');
  assert.deepEqual(await repo.save('alice',input()),loaded);
  await assert.rejects(repo.save('alice',update()),errorCode('WORKSPACE_MEDIA_UNAVAILABLE'));
  assert.deepEqual({...row(db)},before);
  db.sql.prepare("UPDATE planner_media SET mime_type='image/jpeg' WHERE owner_id='alice' AND id=?").run(webm.id);
  await assert.rejects(repo.load('alice',uuid(1)),errorCode('WORKSPACE_MEDIA_UNAVAILABLE'));
});

for(const field of ['filename','alt_text','mime_type','owner_id','delete'])test('v5 prevents video '+field+' drift inside the atomic save',async t=>{
  const {repo,db}=fixture(t);
  await repo.save('alice',input());
  const before={...row(db)};
  db.afterBatch=()=>field==='delete'
    ?db.sql.prepare("DELETE FROM planner_media WHERE owner_id='alice' AND id=?").run(webm.id)
    :db.sql.prepare("UPDATE planner_media SET "+field+"=? WHERE owner_id='alice' AND id=?")
      .run(field==='mime_type'?'video/mp4':field==='owner_id'?'bob':'different',webm.id);
  await assert.rejects(repo.save('alice',update()),errorCode('WORKSPACE_MEDIA_UNAVAILABLE'));
  assert.deepEqual({...row(db)},before);
});

test('v5 upgrade, removal of last video, exact retries and downgrade fences require no SQL migration',async t=>{
  const {repo,db}=fixture(t);
  await repo.save('alice',input({schemaVersion:4,payload:prior(4)}));
  await repo.save('alice',update());
  const empty=input({expectedRevision:2,writeId:uuid(102),payload:{...prior(4),schemaVersion:5}});
  const receipt=await repo.save('alice',empty);
  assert.equal(receipt.schemaVersion,5);
  assert.deepEqual(await repo.save('alice',empty),receipt);
  const before={...row(db)};
  for(const schemaVersion of [1,2,3,4]) {
    const old=input({schemaVersion,payload:prior(schemaVersion),writeId:uuid(103),expectedRevision:3});
    await assert.rejects(repo.save('alice',old),errorCode('WORKSPACE_SCHEMA_CHANGED'));
    await assert.rejects(repo.discard('alice',discardInput({schemaVersion,expectedRevision:3})),errorCode('WORKSPACE_SCHEMA_CHANGED'));
  }
  assert.deepEqual({...row(db)},before);
  const remove={...discard(),expectedRevision:3};
  assert.deepEqual(await repo.discard('alice',remove),await repo.discard('alice',remove));
  assert.equal(row(db).payload_json,before.payload_json);
});

for(const method of ['save','discard'])test('v4 '+method+' cannot overwrite a concurrent v5 upgrade after preflight',async t=>{
  const {repo,db}=fixture(t);
  const old=input({schemaVersion:4,payload:prior(4)});
  await repo.save('alice',old);
  const upgraded=JSON.stringify(mixed());
  db.afterBatch=()=>db.sql.prepare('UPDATE planner_editor_workspaces SET payload_json=?').run(upgraded);
  const op=method==='save'?repo.save('alice',{...old,expectedRevision:1,writeId:uuid(101)}):repo.discard('alice',discardInput({schemaVersion:4}));
  await assert.rejects(op,errorCode('WORKSPACE_SCHEMA_CHANGED'));
  assert.equal(row(db).payload_json,upgraded);
  assert.equal(row(db).state,'active');
  assert.equal(row(db).revision,1);
});
