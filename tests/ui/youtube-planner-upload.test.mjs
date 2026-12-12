import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createYouTubeUploadController,renderYouTubeUpload} from '../../public/youtube-upload.js';
import {NOW,deferred,draft,flush,media,snapshot,upload} from './youtube-fixtures.mjs';

const file=()=>new File(['abc'],'Teaser.mp4',{type:'video/mp4'});
const hash=createHash('sha256').update('abc').digest('hex');
const match=(fields={})=>({...media(),sha256:hash,...fields});
const input=(fields={})=>({file:file(),title:'Morgenlicht ☀',description:'Ein Film\nüber Licht.',...fields});

function setup(t,overrides={}){
 const calls=[];
 const client={
  list:async()=>[],listMedia:async()=>[],saveMedia:async()=>match({filename:file().name}),
  prepare:async()=>{throw Error();},step:async()=>{throw Error();},...overrides
 };
 for(const [name,fn] of Object.entries(client))client[name]=(...args)=>{calls.push(name);return fn(...args);};
 let time=NOW;
 const controller=createYouTubeUploadController({client,now:()=>time});
 t.after(()=>controller.destroy());
 controller.setReadiness(snapshot());
 return {controller,calls,expire:()=>time+=601000};
}

test('the planner video stays in memory until a separate save, all YouTube choices remain empty',async t=>{
 const {controller:c,calls}=setup(t);
 const source=input({description:'',privacyStatus:'public',madeForKids:'yes',containsSyntheticMedia:'no'});
 assert.equal(await c.showPlanner(source),true);
 assert.deepEqual(calls,['list','listMedia']);
 assert.deepEqual(c.snapshot.fileSummary,{name:'Teaser.mp4',type:'video/mp4',size:3});
 assert.deepEqual(c.snapshot.draft,{title:source.title,description:'',mediaId:'',tagsText:'',categoryId:'',
  privacyStatus:'',madeForKids:'',containsSyntheticMedia:''});
 const html=renderYouTubeUpload(c.snapshot);
 assert.match(html,/Privat speichern/);
 assert.doesNotMatch(html,/type="radio"[^>]*checked|data-yt="start"|type="file"/);
 await c.prepare();
 await c.step('start');
 assert.deepEqual(calls,['list','listMedia']);
 await c.ingest();
 await c.ingest();
 assert.deepEqual(calls,['list','listMedia','saveMedia']);
 assert.equal(c.snapshot.draft.mediaId,'media_1');
 assert.equal(c.snapshot.fileSummary,null);
 assert.equal(c.snapshot.confirm,false);
 assert.equal(c.snapshot.uploadConsent,null);
 assert.doesNotMatch(renderYouTubeUpload(c.snapshot),/data-yt="ingest"/);
});

test('one byte-identical video is reused across filenames even at quota, without another write',async t=>{
 const others=Array.from({length:19},(_,i)=>({...media(),mediaId:'other_'+i,filename:'Teaser.mp4'}));
 const {controller:c,calls}=setup(t,{listMedia:async()=>[...others,match()]});
 assert.equal(await c.showPlanner(input()),true);
 assert.equal(c.snapshot.fileSummary,null);
 assert.equal(c.snapshot.draft.mediaId,'media_1');
 assert.equal(c.snapshot.draft.description,input().description);
 assert.match(renderYouTubeUpload(c.snapshot),/<option value="media_1" selected>test.mp4/);
 await c.ingest();
 await c.step('start');
 assert.deepEqual(calls,['list','listMedia']);
});

test('multiple identical copies require a choice and never create another copy',async t=>{
 const {controller:c,calls}=setup(t,{listMedia:async()=>[match(),match({mediaId:'copy_2'})]});
 assert.equal(await c.showPlanner(input()),true);
 assert.equal(c.snapshot.draft.mediaId,'');
 assert.equal(c.snapshot.fileSummary,null);
 await c.ingest();
 await c.prepare();
 assert.deepEqual(calls,['list','listMedia']);
 assert.match(renderYouTubeUpload(c.snapshot),/<option value="copy_2"/);
});

test('a different digest, size or MIME type never selects an unrelated video',async t=>{
 for(const other of [media(),match({byteSize:4}),match({mimeType:'video/webm'})]){
  const {controller:c,calls}=setup(t,{listMedia:async()=>[other]});
  assert.equal(await c.showPlanner(input()),true);
  assert.equal(c.snapshot.draft.mediaId,'');
  assert.equal(c.snapshot.fileSummary.name,'Teaser.mp4');
  c.patch(draft());
  await c.prepare();
  assert.deepEqual(calls,['list','listMedia']);
 }
});

test('a changed server digest leaves an uncertain save locked, even after closing the dialog',async t=>{
 const {controller:c,calls}=setup(t,{saveMedia:async()=>media()});
 await c.showPlanner(input());
 await c.ingest();
 c.hide();
 assert.equal(await c.showPlanner(input()),false);
 assert.equal(c.snapshot.uncertain,true);
 assert.equal(c.snapshot.draft.mediaId,'');
 await c.ingest();
 await c.prepare();
 assert.deepEqual(calls,['list','listMedia','saveMedia']);
});

test('opening the queue editor preserves the ordinary dialog draft and never inherits its consent',async t=>{
 const {controller:c,calls}=setup(t);
 c.show();
 await flush();
 c.patch(draft());
 assert.equal(await c.showPlanner(input()),false);
 c.hide();
 assert.equal(await c.showPlanner(input()),true);
 assert.equal(c.snapshot.draft.title,input().title);
 assert.equal(c.snapshot.draft.privacyStatus,'');
 assert.equal(await c.showPlanner(input({title:'Nicht ersetzen'})),false);
 assert.equal(c.snapshot.draft.title,input().title);
 c.hide();
 assert.deepEqual(c.snapshot.draft,draft());
 assert.equal(c.snapshot.fileSummary,null);
 assert.equal(c.snapshot.plannerVideo,null);
 assert.deepEqual(calls,['list','listMedia','list','listMedia']);
});

test('invalid file, missing readiness, quota and incomplete history prevent staging',async t=>{
 for(const stage of ['disconnected','expired','ready']){
  const {controller:c,calls}=setup(t);
  c.setReadiness(snapshot(stage));
  assert.equal(await c.showPlanner(input()),false);
  assert.deepEqual(calls,[]);
 }
 for(const source of [input({file:new File(['abc'],'x',{type:'text/plain'})}),input({file:null}),input({title:'\u0000'})]){
  const {controller:c,calls}=setup(t);
  assert.equal(await c.showPlanner(source),false);
  assert.deepEqual(calls,[]);
 }
 const fail=async()=>{throw Error('SECRET');};
 for(const options of [{list:fail},{listMedia:fail},{listMedia:async()=>Array.from({length:20},(_,i)=>({...media(),mediaId:'other_'+i}))}]){
  const {controller:c,calls}=setup(t,options);
  assert.equal(await c.showPlanner(input()),false);
  assert.equal(c.snapshot.error,true);
  assert.equal(c.snapshot.fileSummary,null);
  assert.equal(c.snapshot.draft.title,'');
  assert.doesNotMatch(renderYouTubeUpload(c.snapshot),/SECRET|data-yt="ingest"/);
  assert.deepEqual(calls,['list','listMedia']);
 }
});

test('closing, expiry and account changes during reads cannot adopt late media',async t=>{
 for(const action of ['close','expire','reconnect','revision']){
  const history=deferred();
  const {controller:c,calls,expire}=setup(t,{list:()=>history.promise});
  const pending=c.showPlanner(input());
  assert.equal(c.snapshot.fileSummary,null);
  if(action==='close')c.hide();
  else if(action==='expire')expire();
  else {
   const next=snapshot();
   if(action==='revision')next.readiness.connection.revision++;
   else next.readiness.connection.id='other';
   c.setReadiness(next);
  }
  history.resolve([]);
  assert.equal(await pending,false);
  assert.equal(c.snapshot.fileSummary,null);
  assert.equal(c.snapshot.draft.title,'');
  await c.ingest();
  assert.deepEqual(calls,['list','listMedia']);
 }
});

test('late hash completion cannot replace a different planner video after reopen',async t=>{
 const hashing=deferred(),started=deferred();
 const source=input();
 Object.defineProperty(source.file,'arrayBuffer',{value:()=>{started.resolve();return hashing.promise;}});
 const {controller:c,calls}=setup(t);
 const old=c.showPlanner(source);
 await started.promise;
 c.hide();
 assert.equal(await c.showPlanner(input({title:'Aktueller Beitrag'})),true);
 hashing.resolve(await file().arrayBuffer());
 assert.equal(await old,false);
 assert.equal(c.snapshot.draft.title,'Aktueller Beitrag');
 assert.deepEqual(calls,['list','listMedia','list','listMedia']);
});

test('an existing operation on this video is never restarted or overwritten',async t=>{
 for(const state of ['prepared','in_flight','unknown','upload_accepted','cancelled']){
  const op=upload(state);
  op.media=match();
  op.operation.media.sha256=hash;
  if(state==='cancelled')op.nextAction='manual_reconciliation_no_reupload';
  const {controller:c,calls}=setup(t,{list:async()=>[op],listMedia:async()=>[match()]});
  assert.equal(await c.showPlanner(input()),false);
  assert.match(c.snapshot.message,/bereits einen Vorgang/);
  assert.equal(c.snapshot.draft.mediaId,'');
  assert.equal(c.snapshot.confirm,false);
  assert.equal(c.snapshot.uploadConsent,null);
  await c.ingest();
  await c.prepare();
  await c.step('start');
  assert.deepEqual(calls,['list','listMedia']);
 }
});

test('category suggestions use channel IDs without a preselection and retain nonstandard IDs',async t=>{
 const {controller:c}=setup(t,{listMedia:async()=>[match()]});
 await c.showPlanner(input());
 const picker=()=>renderYouTubeUpload(c.snapshot).split('id="youtube-category-choice"')[1].split('</select>')[0];
 assert.doesNotMatch(picker(),/selected/);
 assert.match(picker(),/value="22"[^>]*>Menschen und Blogs/);
 c.patch({categoryId:'22'});
 assert.match(picker(),/value="22" selected/);
 c.patch({categoryId:'999'});
 assert.match(picker(),/value="custom" selected/);
 assert.match(renderYouTubeUpload(c.snapshot),/name="categoryId" value="999"/);
});
