import assert from 'node:assert/strict';
import test from 'node:test';
import {channelMediaNotes,loadedImageSize,renderChannelMediaReview} from '../../public/channel-media-review.js';

const jpg={type:'image/jpeg',alt:'Der Eingang des Studios'};
const png={...jpg,type:'image/png'};
const webp={...jpg,type:'image/webp'};
const video={type:'video/mp4',alt:''};
const channels=[{id:'instagram',name:'Instagram'},{id:'facebook',name:'Facebook'},{id:'mastodon',name:'Mastodon'}];

test('only the current successfully loaded image supplies dimensions',()=>{
  const image={complete:true,naturalWidth:400,naturalHeight:500,getAttribute:()=>'/current'};
  assert.deepEqual(loadedImageSize(image,'/current'),{width:400,height:500});
  assert.equal(loadedImageSize(image,'/previous'),null);
  assert.equal(loadedImageSize({...image,complete:false},'/current'),null);
  assert.equal(loadedImageSize({...image,naturalWidth:0},'/current'),null);
  assert.equal(loadedImageSize(null,'/current'),null);
});

test('Instagram gives separate reasons for shape and file format with one edit action for the specific image',()=>{
  const size=()=>({width:200,height:100});
  const [note]=channelMediaNotes('instagram',[png],{size});
  assert.match(note.message,/JPG für die Meta-Übergabe/);
  assert.match(note.message,/200 × 100 px/);
  assert.equal(note.index,0);
  assert.equal(note.action,'edit-image');
  assert.deepEqual(channelMediaNotes('instagram',[jpg]),[]);
  assert.deepEqual(channelMediaNotes('instagram',[jpg],{size:()=>({width:400,height:500})}),[]);
  assert.deepEqual(channelMediaNotes('instagram',[jpg],{size:()=>({width:191,height:100})}),[]);
  assert.match(channelMediaNotes('instagram',[jpg],{size:()=>({width:399,height:500})})[0].message,/Seitenverhältnis/);
  assert.deepEqual(channelMediaNotes('facebook',[png],{size}),[]);
  assert.match(channelMediaNotes('facebook',[webp])[0].message,/JPG oder PNG/);
});

test('media guidance distinguishes local descriptions and the supported Meta handoff',()=>{
  assert.equal(channelMediaNotes('instagram',[])[0].action,'add-image');
  assert.deepEqual(channelMediaNotes('facebook',[]),[]);
  assert.match(channelMediaNotes('facebook',[jpg,jpg])[0].message,/ein einzelnes Bild/);
  const notes=channelMediaNotes('facebook',[video]);
  assert.equal(notes[0].action,'edit-description');
  assert.match(notes[0].message,/Video: Beschreibung fehlt/);
  assert.match(notes[1].message,/Meta-Übergabe/);
  assert.equal(channelMediaNotes('mastodon',[{...video,id:'saved-video'}])[0].action,null);
  assert.equal(channelMediaNotes('mastodon',[{...png,alt:' '}])[0].index,0);
});

test('review follows explicit channel media, renders no edit buttons for locked collections and escapes names',()=>{
  const post={channels:['instagram','facebook'],mediaItems:[png],channelMediaItems:{instagram:[png],facebook:[jpg]}};
  const output=renderChannelMediaReview(post,channels,{editable:false});
  assert.match(output,/Instagram/);
  assert.doesNotMatch(output,/Facebook|<button/);
  const safe=renderChannelMediaReview({channels:['instagram'],mediaItems:[png]},[{id:'instagram',name:'<target>"'}]);
  assert.match(safe,/&lt;target&gt;&quot;/);
  assert.match(safe,/data-attachment-review-index="0"/);
  assert.doesNotMatch(safe,/<target>/);
});

test('empty composing stays quiet, while a text-only Instagram variant gets its existing handoff hint',()=>{
  const post={channels:['instagram'],mediaItems:[],text:'',variantTexts:{}};
  assert.equal(renderChannelMediaReview(post,channels),'');
  assert.match(renderChannelMediaReview({...post,text:'Ein Beitrag'},channels),/gespeichertes JPG/);
  assert.equal(renderChannelMediaReview({...post,text:'Ein Beitrag',variantTexts:{instagram:''}},channels),'');
});
