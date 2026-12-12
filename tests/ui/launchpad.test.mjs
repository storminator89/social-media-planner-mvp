import test from 'node:test';
import assert from 'node:assert/strict';
import {dialMinute,clockValue,quickText,defaultSlot,launchpad} from '../../public/launchpad.js';
import {draftProjection} from '../../public/draft-viewer.js';
import {snapshotLaunchFiles} from '../../public/composer-file-drop.js';
import {CHANNELS} from '../../public/model.js';

test('dial covers all 96 quarter hours including the midnight wrap',()=>{
  for(let i=0;i<96;i++){
    const angle=i*Math.PI/48;
    assert.equal(dialMinute(Math.sin(angle),-Math.cos(angle)),15*i);
  }
  assert.equal(clockValue(dialMinute(-1,0)),'18:00');
  assert.equal(clockValue(3),'00:03');
  assert.equal(clockValue(1439),'23:59');
});
test('first suggested time rolls to the next planner day at 18:00 including DST and New Year',()=>{
  const slot=iso=>defaultSlot('Europe/Berlin',new Date(iso));
  assert.deepEqual(slot('2026-03-29T15:59Z'),{day:'2026-03-29',minute:1080});
  assert.deepEqual(slot('2026-03-29T16:00Z'),{day:'2026-03-30',minute:1080});
  assert.deepEqual(slot('2026-12-31T17:00Z'),{day:'2027-01-01',minute:1080});
});
test('all supported channels can be selected and a handoff owns its text snapshot',()=>{
  const editor=quickText(),html=launchpad('','UTC');
  for(const {id} of CHANNELS){
    assert.ok(html.includes('data-pick-network="'+id+'"'));
    editor.toggle(id);
  }
  editor.toggle('__proto__');
  assert.deepEqual(editor.channels,CHANNELS.map(c=>c.id));
  editor.input('Original');
  editor.select('linkedin');
  assert.equal(editor.value,'Original');
  editor.input('Only LinkedIn');
  editor.select('facebook');
  editor.input('');
  const snapshot=editor.snapshot();
  editor.select('base');
  editor.input('Second');
  editor.select('facebook');
  assert.equal(editor.value,'');
  editor.inherit();
  assert.equal(editor.value,'Second');
  editor.toggle('linkedin');
  assert.equal(editor.own('linkedin'),false);
  assert.equal(snapshot.text,'Original');
  assert.deepEqual(snapshot.variantTexts,{linkedin:'Only LinkedIn',facebook:''});
});
test('draft viewer keeps each channel’s actual media order and explicit empty captions',()=>{
  const image=id=>({id,url:'/api/planner/media/'+id,type:'image/png',alt:'Foto',name:'Test'});
  const a=image('a'),b=image('b');
  const draft={channels:['instagram','facebook','linkedin'],text:'Common',variantTexts:{facebook:''},mediaItems:[a,b],channelMediaItems:{instagram:[a,b],facebook:[b,a],linkedin:[]}};
  assert.deepEqual(draftProjection(draft,'facebook'),{media:[b,a],text:'',missing:false});
  assert.deepEqual(draftProjection(draft,'linkedin'),{media:[],text:'Common',missing:false});
  assert.throws(()=>draftProjection({mediaItems:[{...a,url:'https://remote.example/photo.png'}]},null));
});
test('home drop accepts a single movie or images, rejects mixed files, folders and URLs',()=>{
  const movie=new File(['a'],'clip.mp4',{type:'video/mp4'});
  const image=new File(['a'],'cover.png',{type:'image/png'});
  const drag=(...files)=>({types:['Files'],files,items:files.map(file=>({kind:'file',getAsFile:()=>file}))});
  assert.deepEqual(snapshotLaunchFiles(drag(movie)),[movie]);
  assert.deepEqual(snapshotLaunchFiles(drag(image)),[image]);
  assert.throws(()=>snapshotLaunchFiles(drag(movie,image)));
  assert.throws(()=>snapshotLaunchFiles({...drag(movie),types:['Files','text/uri-list']}));
  const directory=drag(movie);
  directory.items[0].webkitGetAsEntry=()=>({isDirectory:true});
  assert.throws(()=>snapshotLaunchFiles(directory));
});
