import test from 'node:test';
import assert from 'node:assert/strict';
import {createComposerMedia} from '../../public/composer-media.js';
import {validateImageBatch,prepareImageBatch,decodeComposerImage} from '../../public/composer-image-batch.js';
const file=(name='same.png',extra={})=>({name,type:'image/png',size:42,...extra});
const media=(name='local.png')=>({name,type:'image/png',dataUrl:'data:image/png;base64,AA==',alt:''});
const setup=(items=[])=>{let i=0;const c=createComposerMedia({key:()=>String(++i)});c.reset(items);return c;};
for(const n of [1,2,10])test(`atomic batch ${n} preserves order, selects first new and increments revision once`,()=>{const c=setup(),before=c.checkpoint();const items=Array.from({length:n},(_,i)=>media(String(i)));c.commitMany(c.ticket(),items);assert.deepEqual(c.items,items);assert.equal(c.index,0);assert.equal(c.checkpoint().revision,before.revision+1);items[0].alt='outside';assert.equal(c.selected.alt,'');});
test('saved/local mix remains in exact order and duplicate names have unique editor keys',()=>{const saved={id:'saved',url:'/api/planner/media/saved',alt:'Original',name:'same.png',type:'image/png'};const c=setup([saved,media('old')]);c.commitMany(c.ticket(),[media('same.png'),media('same.png')]);assert.deepEqual(c.items.map(x=>x.name),['same.png','old','same.png','same.png']);assert.equal(c.index,2);assert.equal(new Set(c.rows.map(x=>x.key)).size,4);assert.deepEqual(c.items[0],saved);});
test('capacity and cloning errors cannot partially mutate rows, selection, revision',()=>{const c=setup([media('old')]);let before=c.checkpoint();assert.throws(()=>c.commitMany(c.ticket(),Array.from({length:10},()=>media())));assert.deepEqual(c.checkpoint(),before);assert.throws(()=>c.commitMany(c.ticket(),[media(),{bad(){}}]));assert.deepEqual(c.checkpoint(),before);});
for(const change of ['reset','select','move','remove','updateAlt'])test(`batch ticket cannot commit after ${change}`,()=>{const c=setup([media('one'),media('two')]),ticket=c.ticket();if(change==='reset')c.reset([media('new')]);if(change==='select')c.select(c.rows[1].key);if(change==='move')c.move(1);if(change==='remove')c.remove();if(change==='updateAlt')c.updateAlt('Changed');const before=c.checkpoint();assert.throws(()=>c.commitMany(ticket,[media()]));assert.deepEqual(c.checkpoint(),before);});
test('rollback restores batch only without any intervening mutation',()=>{const c=setup([media('old')]),before=c.checkpoint();c.commitMany(c.ticket(),[media('one'),media('two')]);assert.equal(c.rollback(before),true);assert.deepEqual(c.items,[media('old')]);const next=c.checkpoint();c.commitMany(c.ticket(),[media()]);c.updateAlt('Newer');assert.equal(c.rollback(next),false);assert.equal(c.selected.alt,'Newer');});
test('overflow rejects before any decoder is invoked',async()=>{let calls=0;await assert.rejects(prepareImageBatch([file(),file()],{count:9,current:()=>true,decode:async()=>{calls++;return media();}}));assert.equal(calls,0);});
for(const index of [0,1,2])test(`invalid MIME at position ${index} validates entire batch before reading`,async()=>{const files=[file('one'),file('two'),file('three')];files[index].type='image/svg+xml';let calls=0;await assert.rejects(prepareImageBatch(files,{count:0,current:()=>true,decode:async()=>{calls++;return media();}}));assert.equal(calls,0);});
for(const size of [0,-1,NaN,Infinity,8*1024*1024+1])test(`invalid byte count ${size} rejected`,()=>assert.throws(()=>validateImageBatch([file('bad',{size})],0)));
test('allowed MIME and inclusive size limit accepted',()=>{for(const type of ['image/png','image/jpeg','image/webp'])assert.doesNotThrow(()=>validateImageBatch([file('valid',{type,size:8*1024*1024})],9));});
test('sequential decoding never starts next item until previous completes',async()=>{const calls=[],releases=[];const pending=prepareImageBatch([file('one'),file('two')],{count:0,current:()=>true,decode:f=>new Promise(resolve=>{calls.push(f.name);releases.push(()=>resolve(media(f.name)));})});assert.deepEqual(calls,['one']);releases.shift()();await new Promise(setImmediate);assert.deepEqual(calls,['one','two']);releases.shift()();const result=await pending;assert.deepEqual(result.map(x=>x.name),['one','two']);});
for(const index of [0,1,2])test(`decoder failure at position ${index} rejects entire prepared batch`,async()=>{let count=0;await assert.rejects(prepareImageBatch([file('one'),file('two'),file('three')],{count:0,current:()=>true,decode:async f=>{if(count++===index)throw Error('Failed');return media(f.name);}}));assert.equal(count,index+1);});
test('stale operation returns no prepared batch and does not decode later images',async()=>{let current=true,finish,calls=0;const pending=prepareImageBatch([file(),file()],{count:0,current:()=>current,decode:()=>{calls++;return new Promise(resolve=>finish=resolve);}});current=false;finish(media());assert.equal(await pending,null);assert.equal(calls,1);});

import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8');
const batchBody=app.slice(app.indexOf('async function readMediaBatch('),app.indexOf('\nasync function readMedia(',app.indexOf('async function readMediaBatch(')));
function appHarness(extra={}){
 const fields={'#composer':{open:true},'#workspace-missing-media':{hidden:false},'#media-alt':{focus(){c.focused=true}}};
 const events=[],notifications=[];const images=setup([media('original')]);
 const c=vm.createContext({composerImages:images,composerMedia:images.selected,composerCover:{name:'cover'},composerMissingMedia:true,composerGeneration:1,mediaGeneration:0,mediaBatchGeneration:null,mediaLoading:false,saving:false,$:selector=>fields[selector],cancelSavedAlt(){},updateSaveAvailability(){},updateDraftSplitAvailability(){},prepareImageBatch:(files,options)=>prepareImageBatch(files,{...options,decode:async f=>media(f.name)}),renderMediaEditor(){events.push('render');},renderPreview(){events.push('preview');c.workspaceUI?.captureChanged();},workspaceUI:{captureChanged(){events.push('capture');}},notify:m=>notifications.push(m),...extra});vm.runInContext(batchBody,c);return {c,fields,events,notifications};
}
test('actual app commits once, clears warnings/cover, renders/captures once and focuses first added alt',async()=>{const {c,fields,events}=appHarness();assert.equal(await c.readMediaBatch([file('one'),file('two')]),true);assert.deepEqual(c.composerImages.items.map(x=>x.name),['original','one','two']);assert.equal(c.composerMedia.name,'one');assert.equal(c.composerCover,null);assert.equal(c.composerMissingMedia,false);assert.equal(fields['#workspace-missing-media'].hidden,true);assert.deepEqual(events,['render','preview','capture']);assert.equal(c.focused,true);assert.equal(c.mediaLoading,false);});
for(const location of ['render','preview','workspace'])test(`actual app ${location} throw restores exact list, selection, cover and warnings`,async()=>{const {c,fields}=appHarness();const before=c.composerImages.checkpoint(),cover=c.composerCover;const fail=()=>{throw Error('fixture');};if(location==='render')c.renderMediaEditor=fail;if(location==='preview')c.renderPreview=fail;if(location==='workspace')c.workspaceUI.captureChanged=fail;assert.equal(await c.readMediaBatch([file('one'),file('two')]),false);assert.deepEqual(c.composerImages.items,before.rows.map(x=>x.media));assert.equal(c.composerImages.selectedKey,before.selected);assert.equal(c.composerCover,cover);assert.equal(c.composerMissingMedia,true);assert.equal(fields['#workspace-missing-media'].hidden,false);assert.equal(c.mediaLoading,false);});
test('render callback mutation prevents unsafe rollback over newer image state',async()=>{const {c}=appHarness();c.renderMediaEditor=()=>{c.composerImages.updateAlt('Newer edit');throw Error('fixture');};await c.readMediaBatch([file('one')]);assert.deepEqual(c.composerImages.items.map(x=>x.name),['original','one']);assert.equal(c.composerImages.selected.alt,'Newer edit');});
test('newer batch retains pending lock after old batch resolves',async()=>{const releases=[];const {c}=appHarness({prepareImageBatch:()=>new Promise(resolve=>releases.push(resolve))});const old=c.readMediaBatch([file('old')]);const newer=c.readMediaBatch([file('new')]);releases[0]([media('old')]);assert.equal(await old,false);assert.equal(c.mediaLoading,true);releases[1]([media('new')]);assert.equal(await newer,true);assert.equal(c.mediaLoading,false);assert.deepEqual(c.composerImages.items.map(x=>x.name),['original','new']);});
for(const change of ['close','reopen','select','move','remove','alt'])test(`actual app late batch after ${change} leaves current editor untouched`,async()=>{let finish;const {c,events}=appHarness({prepareImageBatch:()=>new Promise(resolve=>finish=resolve)});const pending=c.readMediaBatch([file('late')]);if(change==='close'){c.$('#composer').open=false;c.mediaGeneration++;c.mediaLoading=false;}if(change==='reopen'){c.composerGeneration++;c.mediaGeneration++;c.composerImages.reset([media('new session')]);c.mediaLoading=false;}if(change==='select')c.composerImages.select(c.composerImages.selectedKey);if(change==='move'){c.composerImages.commit(c.composerImages.ticket(),media('other'));c.composerImages.move(-1);}if(change==='remove')c.composerImages.remove();if(change==='alt')c.composerImages.updateAlt('New alt');const before=c.composerImages.checkpoint();finish([media('late')]);assert.equal(await pending,false);assert.deepEqual(c.composerImages.checkpoint(),before);assert.deepEqual(events,[]);});
test('failed item leaves application warnings, cover, selection and rows unchanged with safe filename text',async()=>{const {c,fields,events,notifications}=appHarness();const before=c.composerImages.checkpoint(),cover=c.composerCover;await c.readMediaBatch([file('<img onerror=bad>',{type:'text/html'})]);assert.deepEqual(c.composerImages.checkpoint(),before);assert.equal(c.composerCover,cover);assert.equal(c.composerMissingMedia,true);assert.equal(fields['#workspace-missing-media'].hidden,false);assert.deepEqual(events,[]);assert.match(notifications[0],/<img onerror=bad>/);assert.match(app,/function notify\([^]*?\.textContent=/);});
test('dedicated multiple input snapshots before reset and studio input remains singular',()=>{const html=readFileSync(new URL('../../public/index.html',import.meta.url),'utf8');assert.match(html,/<input[^>]*id="media-files"[^>]*multiple/);assert.doesNotMatch(html.match(/<input[^>]*id="media-file"[^>]*>/)[0],/multiple/);assert.match(app,/const files=Array\.from\(e\.target\.files\|\|\[\]\);e\.target\.value='';[^]*?readMediaBatch\(files\)/);});
function decoderHarness(){const readers=[],images=[],timers=new Map();let timer=0;const c=vm.createContext({FileReader:class{readAsDataURL(){readers.push(this);}abort(){this.aborted=true;}},Image:class{naturalWidth=100;naturalHeight=100;set src(value){this.value=value;if(value)images.push(this);}},setTimeout:fn=>{timers.set(++timer,fn);return timer;},clearTimeout:id=>timers.delete(id)});c.decodeComposerImage=(file,options)=>decodeComposerImage(file,{runtime:c,...options});return {c,readers,images,timers};}
for(const mode of ['abort','read error','read timeout','decode timeout','decode error','oversize','pixel cap','zero dimension'])test(`real decoder rejects ${mode} and clears handlers/timers`,async()=>{const {c,readers,images,timers}=decoderHarness();const pending=c.decodeComposerImage(file());const rejection=assert.rejects(pending);const reader=readers[0];if(mode==='abort')reader.onabort();else if(mode==='read error')reader.onerror();else if(mode==='read timeout')[...timers.values()][0]();else{reader.result='data:image/png;base64,AA==';reader.onload();await new Promise(setImmediate);const image=images[0];if(mode==='decode timeout')[...timers.values()][0]();else if(mode==='decode error')image.onerror();else{if(mode==='oversize')image.naturalWidth=16385;if(mode==='pixel cap'){image.naturalWidth=10000;image.naturalHeight=4001;}if(mode==='zero dimension')image.naturalWidth=0;image.onload();}assert.equal(image.onload,null);assert.equal(image.onerror,null);}await rejection;assert.equal(reader.onload,null);assert.equal(reader.onerror,null);assert.equal(reader.onabort,null);assert.equal(timers.size,0);if(mode==='read timeout')assert.equal(reader.aborted,true);});

test('invalidating a pending batch immediately unlocks save and stale finalizer cannot clear newer pending',async()=>{const releases=[];const {c}=appHarness({prepareImageBatch:()=>new Promise(resolve=>releases.push(resolve))});const start=app.indexOf('function invalidatePendingImageBatch(');vm.runInContext(app.slice(start,app.indexOf('\nasync function readMediaBatch(',start)),c);const old=c.readMediaBatch([file('old')]);assert.equal(c.mediaLoading,true);c.invalidatePendingImageBatch();assert.equal(c.mediaLoading,false);assert.equal(c.mediaBatchGeneration,null);const newer=c.readMediaBatch([file('new')]);const generation=c.mediaBatchGeneration;releases[0]([media('old')]);await old;assert.equal(c.mediaLoading,true);assert.equal(c.mediaBatchGeneration,generation);releases[1]([media('new')]);await newer;assert.equal(c.mediaLoading,false);assert.equal(c.mediaBatchGeneration,null);});

test('actual renderPreview owns exactly one workspace capture, with no extra capture in batch',()=>{const start=app.indexOf('function renderPreview('),next=app.slice(start+1).search(/\n(?:async )?function /);const body=app.slice(start,start+1+next);assert.equal((body.match(/workspaceUI\?\.captureChanged\(\)/g)||[]).length,1);assert.equal((batchBody.match(/workspaceUI\?\.captureChanged\(\)/g)||[]).length,0);});

test('native-like bubbled file input cancel leaves composer open; genuine dialog Escape asks discard',()=>{
 let handler,discard=0,prevented=0;
 const composer={open:true,addEventListener(type,fn){assert.equal(type,'cancel');handler=fn;}};
 const c=vm.createContext({$:()=>composer,askDiscard(){discard++;}});
 const registration=app.match(/\$\('#composer'\)\.addEventListener\('cancel',e=>\{[^\n]*?\}\);/)[0];
 vm.runInContext(registration,c);
 for(const id of ['media-files','media-file'])handler({target:{id},bubbles:true,preventDefault(){prevented++;}});
 assert.equal(discard,0);assert.equal(prevented,0);assert.equal(composer.open,true);
 handler({target:composer,preventDefault(){prevented++;}});
 assert.equal(discard,1);assert.equal(prevented,1);assert.equal(composer.open,true);
});
test('native-like file change resets selection immediately and accepts the same file again',()=>{
 let handler;const selected=[];const input={files:[],addEventListener(type,fn){assert.equal(type,'change');handler=fn;},set value(value){assert.equal(value,'');this.files.length=0;}};
 const c=vm.createContext({$:()=>input,readMediaBatch:files=>selected.push(files)});
 const registration=app.match(/\$\('#media-files'\)\.addEventListener\('change',e=>\{[^\n]*?\}\);/)[0];vm.runInContext(registration,c);
 const same=file('same.png');for(let i=0;i<2;i++){input.files.push(same);handler({target:input});assert.equal(input.files.length,0);}
 assert.equal(selected.length,2);assert.equal(selected[0][0],same);assert.equal(selected[1][0],same);
});

for(const stage of ['read','decode'])test('cancelling during '+stage+' releases decoder handlers and timers',async()=>{
  const {c,readers,images,timers}=decoderHarness();
  const controller=new AbortController();
  const pending=c.decodeComposerImage(file(),{signal:controller.signal});
  if(stage==='decode'){
    readers[0].result='data:image/png;base64,AA==';
    readers[0].onload();
    await new Promise(setImmediate);
  }
  controller.abort();
  await assert.rejects(pending,/abgebrochen/);
  assert.equal(timers.size,0);
  assert.equal(readers[0].onload,null);
  if(stage==='read')assert.ok(readers[0].aborted);
  else{
    assert.equal(images[0].onload,null);
    assert.equal(images[0].value,'');
  }
});

test('a stale file never starts a fresh image decode',async()=>{
  const {c,readers,images}=decoderHarness();
  let active=true;
  const pending=c.decodeComposerImage(file(),{current:()=>active});
  active=false;
  readers[0].onload();
  assert.equal(await pending,null);
  assert.equal(images.length,0);
});

test('media additions do not deep copy previous image bytes just to check the video rule',()=>{
  const gallery=setup([media()]);
  const item=gallery.selected;
  let reads=0;
  Object.defineProperty(item,'dataUrl',{get(){reads++;return 'data:image/png;base64,AA==';},enumerable:true});
  const checkpoint=gallery.checkpoint({retainMedia:true});
  gallery.commit(gallery.ticket(),media('new.png'));
  assert.equal(reads,0);
  assert.ok(gallery.rollback(checkpoint));
  assert.equal(gallery.selected,item);
  assert.notEqual(gallery.items[0],item);
  assert.equal(reads,1);
});

test('a selection change during a single copy never lets an older file replace it',()=>{
  const gallery=setup([media('a.png'),media('b.png')]);
  const ticket=gallery.ticket('replace');
  const stale={...media('old.png'),get alt(){gallery.select(gallery.rows[1].key);return 'old'}};
  assert.throws(()=>gallery.commit(ticket,stale),/geändert/);
  assert.equal(gallery.selected.name,'b.png');
  assert.equal(gallery.rows[0].media.name,'a.png');
});
