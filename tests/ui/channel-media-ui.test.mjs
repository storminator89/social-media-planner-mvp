import test from 'node:test';
import assert from 'node:assert/strict';
import {createChannelMediaUI} from '../../public/channel-media-ui.js';
import {channelMediaEligible,prepareChannelMedia,channelMediaMatches,channelMediaRecovery,validateChannelMediaSelection,decodeChannelVideo} from '../../public/channel-media.js';
const image=id=>({id,url:'/api/planner/media/'+id,type:'image/png',name:id+'.png',alt:'Alt '+id});
const video=(id='clip',format='mp4')=>({id,url:'/api/planner/media/'+id,type:'video/'+format,name:id+'.'+format,alt:'Atelier '+id});
const post=()=>({id:'p',status:'draft',channels:['instagram','linkedin'],text:'Text',variantTexts:{linkedin:''},mediaItems:[image('a'),image('b')],scheduledAt:null,scheduledInstant:null,scheduleBinding:null,cover:null});
const context=()=>({state:{revision:7,posts:[post(),{...post(),id:'library',mediaItems:[image('c')]}]},postId:'p',revision:7,savedRevision:7,generation:2,editor:'clean',initialEditor:'clean',open:true});
const settle=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function harness(options={}){
 const ctx=context(),listeners={},fields={},calls=[],results=[],failures=[];
 const content={html:'',buttons:[],setAttribute(){},addEventListener(type,fn){listeners[type]=fn;},get innerHTML(){return this.html;},set innerHTML(value){if(this.buttons.includes(globalThis.document.activeElement))globalThis.document.activeElement=globalThis.document.body;this.html=value;this.buttons=[...value.matchAll(/<button\b([^>]+)>/g)].map(([,attrs])=>{const dataset={};for(const [,key,val] of attrs.matchAll(/data-([a-z-]+)="([^"]*)"/g))dataset[key.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=val;return {dataset,disabled:/\bdisabled\b/.test(attrs),focus(){this.focused=true;globalThis.document.activeElement=this;}};});for(const [,id] of value.matchAll(/id="([^"]+)"/g))fields['#'+id]={id,value:'',disabled:new RegExp('<[^>]+id="'+id+'"[^>]*\\bdisabled\\b').test(value),focus(){this.focused=true;globalThis.document.activeElement=this;},select(){this.selected=true;}};},querySelectorAll(){return this.buttons;},querySelector(id){return fields[id];}};
 const dialog={open:false,addEventListener(type,fn){listeners['dialog-'+type]=fn;},querySelector(){return content;},showModal(){this.open=true;},close(){this.open=false;}};
 const previous=globalThis.document;globalThis.document={body:{tagName:'BODY'},activeElement:{isConnected:true,focus(){}}};
 const ui=createChannelMediaUI({dialog,getContext:()=>ctx,channels:[{id:'instagram',name:'Instagram'},{id:'linkedin',name:'LinkedIn'}],save:async(state,request)=>{calls.push(structuredClone({state,request}));return options.save?options.save(state,request):{...state,revision:8};},onSaved:(value,preview,target)=>results.push({value,preview,target}),onFailure:e=>failures.push(e),decode:options.decode||(async()=>{}),decodeVideo:options.decodeVideo||(async()=>{})});
 const click=(action,index)=>{const button=content.buttons.find(b=>b.dataset.channelMediaAction===action&&(index===undefined||b.dataset.index===String(index)));assert.ok(button,action);if(!button.disabled)button.focus();listeners.click({target:{closest:()=>button}});};
 return {ui,ctx,content,dialog,fields,calls,results,failures,click,change(id){listeners.change({target:{id:'channel-media-target',value:id}});},escape(){let prevented=false;listeners['dialog-cancel']({preventDefault(){prevented=true;}});assert.equal(prevented,true);},cleanup(){globalThis.document=previous;}};
}
test('saved-draft gate rejects pending, dirty, restored, scheduled and local sources and retains explicit emptiness',()=>{
 const c=context();assert.equal(channelMediaEligible(c),true);for(const extra of [{busy:true},{restored:true},{open:false},{editor:'dirty'},{savedRevision:6}])assert.equal(channelMediaEligible({...c,...extra}),false);
 for(const extra of [{status:'scheduled'},{channels:['instagram']},{mediaItems:[{...image('v'),type:'video/ogg'}]},
   {mediaItems:[video(),image('a')]},{mediaItems:[{dataUrl:'data:video/mp4;base64,AA==',alt:'A',name:'a',type:'video/mp4'}]},
   {mediaItems:[{dataUrl:'data:image/png;base64,AA==',alt:'A',name:'a',type:'image/png'}]}])assert.equal(channelMediaEligible({...c,state:{...c.state,posts:[{...post(),...extra}]}}),false);
 const p=prepareChannelMedia(c);assert.equal(channelMediaMatches(p,c),true);assert.equal(channelMediaMatches(p,{...c,generation:3}),false);const map={instagram:[],linkedin:[image('b'),image('a')]};assert.deepEqual(channelMediaRecovery(p,map).channelMediaItems,map);
});
test('open is read-only; reorder/remove affects only chosen channel; full map save exactly once',async t=>{
 const h=harness();t.after(h.cleanup);assert.equal(h.ui.open(),true);assert.equal(h.calls.length,0);h.change('linkedin');h.click('left',1);h.click('remove',1);h.click('save');h.click('save');await settle();assert.equal(h.calls.length,1);assert.deepEqual(h.calls[0].request.channelMediaItems,{instagram:[image('a'),image('b')],linkedin:[image('b')]});assert.equal(h.results.length,1);assert.equal(h.dialog.open,false);
});
test('dirty Escape offers discard, retains copy, and never sends until explicit save',t=>{
 const h=harness();t.after(h.cleanup);h.ui.open();h.click('remove',0);h.escape();assert.equal(h.dialog.open,true);assert.match(h.content.html,/Änderungen verwerfen/);h.click('keep');h.click('copy');assert.match(h.content.html,/channelMediaItems/);assert.match(h.content.html,/linkedin/);h.click('cancel');h.click('discard');assert.equal(h.dialog.open,false);assert.equal(h.calls.length,0);
});
test('explicit use for all removes divergence without an inheritance marker',async t=>{
 const h=harness();t.after(h.cleanup);h.ui.open();h.click('remove',0);h.click('remove',0);h.click('all');h.click('save');await settle();assert.deepEqual(h.calls[0].request.channelMediaItems,{instagram:[],linkedin:[]});assert.equal(JSON.stringify(h.calls[0]).includes('inherit'),false);
});
test('saved catalog addition is decoded then owned references adopted; stale decode cannot attach',async t=>{
 const held=deferred(),h=harness({decode:()=>held.promise});t.after(h.cleanup);h.ui.open();h.fields['#channel-media-image'].value='c';h.click('add');assert.equal(h.ui.hasUnsavedInput,true);h.escape();assert.equal(h.dialog.open,false);held.resolve();await settle();assert.equal(h.calls.length,0);assert.equal(h.ui.open(),true);h.fields['#channel-media-image'].value='c';h.click('add');await settle();h.click('save');await settle();assert.deepEqual(h.calls[0].request.channelMediaItems.instagram.map(x=>x.id),['a','b','c']);
});
test('revision/editor changes reject dialog save without discarding staged arrays',async t=>{
 const h=harness();t.after(h.cleanup);h.ui.open();h.click('remove',0);h.ctx.state.revision++;h.click('save');await settle();assert.equal(h.calls.length,0);assert.match(h.content.html,/Entwurf geändert/);h.click('copy');assert.match(h.content.html,/channelMediaItems/);
});
test('pending write cannot close/repeat; failed receipt retains raw recovery and fences another send',async t=>{
 const held=deferred(),h=harness({save:()=>held.promise});t.after(h.cleanup);h.ui.open();h.click('remove',0);h.click('save');h.escape();assert.equal(h.dialog.open,true);assert.equal(h.ui.pending,true);h.click('save');assert.equal(h.calls.length,1);held.reject(Error('Speicherung unklar. Neu laden.'));await settle();assert.equal(h.failures.length,1);assert.equal(h.ui.pending,false);assert.equal(h.dialog.open,true);h.click('save');assert.equal(h.calls.length,1);h.click('copy');assert.match(h.content.html,/channelMediaItems/);assert.match(h.content.html,/linkedin/);
});
test('move-to-first and move-to-last focus surviving controls on the moved row',t=>{
 const h=harness();t.after(h.cleanup);h.ui.open();h.click('left',1);assert.equal(document.activeElement.dataset.channelMediaAction,'right');assert.equal(document.activeElement.dataset.index,'0');assert.equal(document.activeElement.disabled,false);h.click('right',0);assert.equal(document.activeElement.dataset.channelMediaAction,'left');assert.equal(document.activeElement.dataset.index,'1');assert.equal(document.activeElement.disabled,false);
});
test('removing focuses next surviving image, then usable image picker when empty',t=>{
 const h=harness();t.after(h.cleanup);h.ui.open();h.click('remove',0);assert.equal(document.activeElement.dataset.channelMediaAction,'remove');assert.equal(document.activeElement.dataset.index,'0');h.click('remove',0);assert.equal(document.activeElement.id,'channel-media-image');assert.equal(document.activeElement.disabled,false);
});
test('adding final catalog image focuses its Remove control when Add becomes disabled',async t=>{
 const h=harness();t.after(h.cleanup);h.ui.open();h.fields['#channel-media-image'].value='c';h.click('add');await settle();assert.equal(document.activeElement.dataset.channelMediaAction,'remove');assert.equal(document.activeElement.dataset.index,'2');assert.equal(document.activeElement.disabled,false);assert.equal(h.content.buttons.find(b=>b.dataset.channelMediaAction==='add').disabled,true);
});
test('explicit copy-to-all preserves focus on its surviving action',t=>{
 const h=harness();t.after(h.cleanup);h.ui.open();h.click('all');assert.equal(document.activeElement.dataset.channelMediaAction,'all');assert.equal(document.activeElement.disabled,false);
});

for (const format of ['mp4','webm']) test('explicit '+format+' replacement only affects the selected channel and needs a separate save',async t=>{
  const decoded=[];
  const h=harness({decodeVideo:async item=>decoded.push(item)});
  t.after(h.cleanup);
  const clip=video('new',format);
  h.ctx.state.posts.push({...post(),id:'film',mediaItems:[],channelMediaItems:{instagram:[],linkedin:[clip]}});
  const before=structuredClone(h.ctx.state);
  assert.ok(h.ui.open());
  h.change('linkedin');
  assert.match(h.content.html,/id="channel-media-video"/);
  assert.match(h.content.html,/Durch Video ersetzen/);
  h.fields['#channel-media-video'].value='new';
  assert.equal(h.ui.hasUnsavedInput,false);
  h.click('add-video');
  h.click('add-video');
  await settle();
  assert.deepEqual(decoded,[clip]);
  assert.match(h.content.html,/<video src="\/api\/planner\/media\/new" muted controls playsinline/);
  assert.doesNotMatch(h.content.html,/<img|autoplay|data-channel-media-action="left"/);
  assert.match(h.content.html,/Durch Bild ersetzen/);
  assert.equal(h.calls.length,0);
  assert.deepEqual(h.ctx.state,before);
  h.change('instagram');
  assert.match(h.content.html,/<img/);
  assert.doesNotMatch(h.content.html,/<video/);
  h.click('save');
  await settle();
  assert.deepEqual(h.calls[0].request,{postId:'p',channelMediaItems:{instagram:post().mediaItems,linkedin:[clip]}});
  assert.equal(h.results.length,1);
});

test('common saved video becomes empty, image gallery and separate video in three variants',async t=>{
  const h=harness();
  t.after(h.cleanup);
  const clip=video();
  h.ctx.state.posts[0]={...post(),channels:['instagram','linkedin','youtube'],mediaItems:[clip]};
  assert.ok(h.ui.open());
  assert.match(h.content.html,/<video /);
  h.click('remove',0);
  h.change('linkedin');
  h.fields['#channel-media-image'].value='c';
  h.click('add');
  await settle();
  assert.match(h.content.html,/<img src="\/api\/planner\/media\/c"/);
  assert.doesNotMatch(h.content.html,/<video /);
  h.change('youtube');
  assert.match(h.content.html,/<video /);
  h.click('copy');
  assert.match(h.content.html,/clip\.mp4/);
  h.click('back');
  h.click('save');
  await settle();
  assert.deepEqual(h.calls[0].request.channelMediaItems,{instagram:[],linkedin:[image('c')],youtube:[clip]});
});

test('copy video to all is explicit and staged until save, authored text and canonical media stay unchanged',async t=>{
  const h=harness();
  t.after(h.cleanup);
  const clip=video();
  h.ctx.state.posts[0].channelMediaItems={instagram:post().mediaItems,linkedin:[clip]};
  const before=structuredClone(h.ctx.state);
  h.ui.open();
  h.change('linkedin');
  h.click('all');
  assert.ok(h.ui.hasUnsavedInput);
  h.change('instagram');
  assert.match(h.content.html,/<video /);
  assert.equal(h.calls.length,0);
  assert.deepEqual(h.ctx.state,before);
  h.click('save');
  await settle();
  assert.deepEqual(h.calls[0].request.channelMediaItems,{instagram:[clip],linkedin:[clip]});
});

test('catalog rejects conflicting IDs, local data and changed reference metadata',()=>{
  const ctx=context(),clip=video();
  ctx.state.posts.push({...post(),id:'clip',mediaItems:[clip]});
  const selection={instagram:[],linkedin:[clip]};
  const preview=prepareChannelMedia(ctx);
  assert.deepEqual(validateChannelMediaSelection(preview,selection),selection);
  for (const change of [{name:'other.mp4'},{id:'stale'},{url:'https://example.invalid'},{alt:'stale'},{type:'video/webm'},{dataUrl:'data:video/mp4;base64,QUJD'}]){
    assert.throws(()=>validateChannelMediaSelection(preview,{...selection,linkedin:[{...clip,...change}]}));
  }
  for(const conflict of [image('clip'),{...clip,name:'different'},{...clip,url:'/untrusted'},{...clip,alt:''},{...clip,dataUrl:'data:video/mp4;base64,QUJD'}]){
    ctx.state.posts.push({...post(),id:'conflict',mediaItems:[conflict]});
    const snapshot=prepareChannelMedia(ctx);
    assert.equal(snapshot.catalog.has(clip.id),false);
    assert.throws(()=>validateChannelMediaSelection(snapshot,selection));
    ctx.state.posts.pop();
  }
  assert.throws(()=>validateChannelMediaSelection(preview,{...selection,linkedin:[clip,image('a')]}));
  assert.throws(()=>validateChannelMediaSelection(preview,{...selection,linkedin:[clip,clip]}));
});

for(const outcome of ['failed','changed','closed','dirty-discard']) test('video read '+outcome+' never drops the previous image list',async t=>{
  const held=deferred();
  let signal;
  const h=harness({decodeVideo:(item,options)=>{signal=options.signal;return held.promise;}});
  t.after(h.cleanup);
  h.ctx.state.posts.push({...post(),id:'clip',mediaItems:[video()]});
  h.ui.open();
  if (outcome==='dirty-discard') h.click('remove',1);
  h.fields['#channel-media-video'].value='clip';
  h.click('add-video');
  assert.equal(h.ui.hasUnsavedInput,true);
  if (outcome==='closed'||outcome==='dirty-discard') {
    h.escape();
    assert.ok(signal.aborted);
    if(outcome==='closed') assert.ok(h.ui.open());
    else h.click('keep');
  }
  if (outcome==='changed') h.ctx.state.posts.at(-1).mediaItems[0].alt='Neue Beschreibung';
  if (outcome==='failed') held.reject(Error('Lesefehler'));
  else held.resolve();
  await settle();
  assert.match(h.content.html,/<img /);
  assert.doesNotMatch(h.content.html,/<video /);
  assert.equal(h.calls.length,0);
  assert.equal(h.ui.hasUnsavedInput,outcome==='dirty-discard');
  if (outcome==='changed') assert.match(h.content.html,/Entwurf geändert/);
  if (outcome==='failed') assert.match(h.content.html,/Lesefehler/);
});

test('a saved video needs a decodable frame, and the media element is released on every outcome',async()=>{
  for (const trigger of ['loaded','empty','aborted','error','timeout']) {
    const element={
      removeAttribute(key){delete this[key];},
      load(){this.released=true;}
    };
    const doc={createElement(tag){assert.equal(tag,'video');return element;}};
    const controller=new AbortController();
    const pending=decodeChannelVideo(video(),{doc,signal:controller.signal,timeoutMs:trigger==='timeout'?1:5000});
    assert.equal(element.src,video().url);
    assert.equal(element.muted,true);
    if (trigger==='loaded') Object.assign(element,{videoWidth:1080,videoHeight:1920});
    if (trigger==='loaded'||trigger==='empty') element.onloadeddata();
    else if (trigger==='aborted') controller.abort();
    else if (trigger==='error') element.onerror();
    if (trigger==='loaded') await pending;
    else await assert.rejects(pending);
    assert.equal(element.src,undefined);
    assert.equal(element.onloadeddata,null);
    assert.equal(element.onerror,null);
    assert.ok(element.released);
  }
  const doc={createElement(){assert.fail('never load local or unverified media');}};
  for (const invalid of [image('photo'),{...video(),url:'https://example.invalid/video'}, {type:'video/mp4',name:'x',alt:'',dataUrl:'data:video/mp4;base64,QUJD'}]) {
    assert.throws(()=>decodeChannelVideo(invalid,{doc}));
  }
});

const selectedChannel=h=>h.content.html.match(/<option value="([^"]+)" selected>/)?.[1];

test('a channel shortcut focuses the requested saved variant with its own preview and edits only that list',async t=>{
  const h=harness();
  t.after(h.cleanup);
  const clip=video();
  h.ctx.state.posts[0].channelMediaItems={instagram:post().mediaItems,linkedin:[clip]};
  assert.equal(h.ui.open('linkedin'),true);
  assert.equal(selectedChannel(h),'linkedin');
  assert.equal(document.activeElement,h.fields['#channel-media-target']);
  assert.match(h.content.html,/aria-label="Medien für LinkedIn"/);
  assert.match(h.content.html,/<video src="\/api\/planner\/media\/clip"/);
  assert.doesNotMatch(h.content.html,/<img /);
  assert.equal(h.ui.hasUnsavedInput,false);
  h.click('remove',0);
  assert.equal(document.activeElement,h.fields['#channel-media-image']);
  assert.equal(h.calls.length,0);
  h.click('save');
  await settle();
  assert.deepEqual(h.calls[0].request,{postId:'p',channelMediaItems:{instagram:post().mediaItems,linkedin:[]}});
  assert.equal(h.results[0].target,'linkedin');
  assert.equal(h.dialog.open,false);
});

test('missing or stale shortcuts never fall through to another channel or move focus',t=>{
  const h=harness();
  t.after(h.cleanup);
  const trigger=document.activeElement;
  for (const id of [null,'','base','Instagram',' linkedin','youtube',['linkedin'],{}]) {
    assert.equal(h.ui.open(id),false);
  }
  h.ctx.savedRevision--;
  assert.equal(h.ui.open('linkedin'),false);
  h.ctx.savedRevision++;
  h.ctx.state.posts[0].channels=['instagram','youtube'];
  assert.equal(h.ui.open('linkedin'),false);
  assert.equal(document.activeElement,trigger);
  assert.equal(h.content.html,'');
  assert.equal(h.dialog.open,false);
  assert.equal(h.ui.hasUnsavedInput,false);
  assert.equal(h.ui.open(),true);
  assert.equal(selectedChannel(h),'instagram');
  assert.equal(document.activeElement,h.fields['#channel-media-target']);
  assert.equal(h.calls.length,0);
});

test('saving restores the target at confirmation, preserving the original editor snapshot across a late reply',async t=>{
  const held=deferred(),h=harness({save:()=>held.promise});
  t.after(h.cleanup);
  assert.equal(h.ui.open('linkedin'),true);
  h.change('instagram');
  assert.equal(document.activeElement,h.fields['#channel-media-target']);
  h.click('remove',0);
  h.click('save');
  h.change('linkedin');
  assert.equal(selectedChannel(h),'instagram');
  assert.equal(h.ui.open('linkedin'),false);
  assert.equal(h.ui.close(),false);
  assert.equal(h.results.length,0);
  h.ctx.generation++;
  h.ctx.editor='newer';
  held.resolve({...h.ctx.state,revision:8});
  await settle();
  assert.equal(h.calls.length,1);
  assert.equal(h.results.length,1);
  const {preview,target}=h.results[0];
  assert.equal(preview.generation,2);
  assert.equal(preview.editor,'clean');
  assert.equal(target,'instagram');
});

test('a late decode after cancellation cannot change the active shortcut, its preview or its focus',async t=>{
  const held=deferred(),h=harness({decode:()=>held.promise});
  t.after(h.cleanup);
  const trigger={isConnected:true,focus(){document.activeElement=this;}};
  document.activeElement=trigger;
  h.ctx.state.posts[0]={...post(),mediaItems:[video()],channelMediaItems:{instagram:[video()],linkedin:[]}};
  assert.equal(h.ui.open('linkedin'),true);
  h.fields['#channel-media-image'].value='c';
  h.click('add');
  h.escape();
  assert.equal(document.activeElement,trigger);
  assert.ok(h.ui.open('instagram'));
  const focused=document.activeElement;
  const before=h.content.html;
  held.resolve();
  await settle();
  assert.equal(document.activeElement,focused);
  assert.equal(h.content.html,before);
  assert.equal(selectedChannel(h),'instagram');
  assert.match(before,/<video /);
  assert.equal(h.ui.hasUnsavedInput,false);
  assert.equal(h.calls.length,0);
});
