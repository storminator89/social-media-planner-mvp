import assert from 'node:assert/strict';
import test from 'node:test';
import {channelMediaNotes,loadedImageSize,renderChannelMediaReview} from '../../public/channel-media-review.js';

const jpg={type:'image/jpeg',alt:'Der Eingang des Studios'};
const png={...jpg,type:'image/png'};
const webp={...jpg,type:'image/webp'};
const video={type:'video/mp4',alt:''};
const mp4={...video,id:'clip',alt:'Der Eingang des Studios'};
const webm={...mp4,type:'video/webm'};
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
  assert.match(note.message,/JPG für den Feed/);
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
  assert.equal(notes.length,1);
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
  assert.match(renderChannelMediaReview({...post,text:'Ein Beitrag'},channels),/JPG für den Feed oder MP4 als Reel/);
  assert.equal(renderChannelMediaReview({...post,text:'Ein Beitrag',variantTexts:{instagram:''}},channels),'');
});

test('an Instagram MP4 is a Reel, never an image needing a crop or a format conversion',()=>{
  const opts={size:()=>assert.fail('never measure the video as a feed photo')};
  assert.deepEqual(channelMediaNotes('instagram',[mp4],opts),[]);
  assert.deepEqual(channelMediaNotes('instagram',[video],opts).map(n=>n.action),['edit-description']);
  const [hint]=channelMediaNotes('instagram',[webm],opts);
  assert.match(hint.message,/Reels MP4/);
  assert.equal(hint.action,null);
  assert.deepEqual(channelMediaNotes('facebook',[mp4]),[]);
  assert.deepEqual(channelMediaNotes('linkedin',[mp4]),[]);
  assert.match(channelMediaNotes('facebook',[webm])[0].message,/Meta-Übergabe/);
});

test('upload and Pin hints match the format supported by the Queue',()=>{
  for (const id of ['youtube','tiktok']) {
    for (const clip of [mp4,webm]) assert.deepEqual(channelMediaNotes(id,[clip]),[]);
    assert.equal(channelMediaNotes(id,[])[0].action,'add-video');
    for (const items of [[jpg],[jpg,png],[mp4,webm]]) {
      const [hint]=channelMediaNotes(id,items);
      assert.match(hint.message,/MP4- oder WebM-Video/);
      assert.equal(hint.action,null);
    }
    const markup=renderChannelMediaReview({channels:[id],text:'Studio',mediaItems:[]},[{id,name:id}]);
    assert.match(markup,/data-attachment-review-action="add-video"/);
  }
  assert.equal(channelMediaNotes('pinterest',[])[0].action,'add-image');
  for(const image of [png,jpg]) assert.deepEqual(channelMediaNotes('pinterest',[image]),[]);
  for(const items of [[jpg,png],[webp],[mp4]]) {
    assert.match(channelMediaNotes('pinterest',items)[0].message,/JPG oder PNG/);
  }
  assert.equal(channelMediaNotes('pinterest',[mp4])[0].action,null);
  assert.equal(channelMediaNotes('pinterest',[webp])[0].action,'edit-image');
});

test('Bluesky accepts up to four images and manual transfers keep their attachments visible',()=>{
  assert.deepEqual(channelMediaNotes('bluesky',[jpg,webp,png,jpg]),[]);
  assert.match(channelMediaNotes('bluesky',[mp4])[0].message,/4 Bilder/);
  assert.match(channelMediaNotes('bluesky',[jpg,jpg,jpg,jpg,jpg])[0].message,/4 Bilder/);
  for (const id of ['threads','linkedin','reddit','x','mastodon']) {
    assert.deepEqual(channelMediaNotes(id,[]),[]);
    if(id!=='linkedin')assert.match(channelMediaNotes(id,[mp4])[0].message,/manuell/);
    assert.equal(channelMediaNotes(id,[jpg,png]).length,1);
  }
});

test('saved media limits use the exact provider byte threshold and only the selected variant',()=>{
  const mib=1024*1024;
  for (const [id,asset,limit] of [
    ['instagram',mp4,8*mib],['instagram',jpg,8*mib],['facebook',png,8*mib],['pinterest',jpg,2*mib],
    ['tiktok',webm,8*mib],['youtube',mp4,8*mib],['bluesky',webp,2_000_000]
  ]) {
    const items=[{...asset,id:'saved'}];
    assert.deepEqual(channelMediaNotes(id,items,{getStoredMediaSize:()=>limit}),[]);
    const [hint]=channelMediaNotes(id,items,{getStoredMediaSize:()=>limit+1});
    assert.match(hint.message,/maximal/);
    assert.equal(hint.action,asset.type.startsWith('video/')?null:'edit-image');
  }
  const post={channels:['instagram','tiktok','pinterest','linkedin'],text:'Studio',mediaItems:[mp4],
    channelMediaItems:{instagram:[mp4],tiktok:[webm],pinterest:[{...jpg,id:'foto'}],linkedin:[]}};
  const definitions=post.channels.map(id=>({id,name:id}));
  assert.equal(renderChannelMediaReview(post,definitions),'');
  const html=renderChannelMediaReview(post,definitions,{getStoredMediaSize:id=>id==='foto'?3*mib:8*mib});
  assert.match(html,/pinterest.*2 MiB/);
  assert.doesNotMatch(html,/instagram|linkedin|tiktok|<button/);
});
