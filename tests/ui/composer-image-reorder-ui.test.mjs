import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const app=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../../public/composer.css',import.meta.url),'utf8');
import {renderImageReorderControls as render,renderMediaPanel} from '../../public/composer-media-view.js';
for(const n of [0,1])test(`no unnecessary reorder controls for ${n} images`,()=>assert.equal(render(n,0),''));
for(const [count,index] of [[2,0],[2,1],[3,1],[10,9]])test(`carousel ${index+1}/${count} keeps exact boundary guards and accessible actions`,()=>{
 const html=render(count,index),buttons=html.match(/<button[^>]*>/g);
 assert.equal(buttons.length,2);
 assert.equal(buttons[0].includes('disabled'),index===0);
 assert.equal(buttons[1].includes('disabled'),index===count-1);
 assert.match(html,/role="group" aria-label="Bildreihenfolge"/);
 for(const [direction,label] of [['left','links'],['right','rechts']]){
  assert.match(html,new RegExp(`data-action="move-media-${direction}" aria-label="Bild nach ${label} verschieben"`));
  assert.match(html,new RegExp(`title="Bild nach ${label} verschieben"`));
  assert.match(html,new RegExp(`#chevron-${direction}"`));
 }
});
test('composer uses real carousel selection and keeps established focus and handler paths',()=>{
 const rows=['a','b'].map(key=>({key,media:{url:'/api/planner/media/'+key,name:key,type:'image/png',alt:''}}));
 const fields={};
 renderMediaPanel({query:id=>fields[id]??={},images:{length:2,index:1,rows,selected:rows[1].media,selectedKey:'b'},mediaSource:m=>m.url,videoURLs:{clear(){}}});
 assert.ok(fields['#media-editor'].innerHTML.includes(render(2,1)));
 assert.match(fields['#media-strip'].innerHTML,/data-media-key="b"[^>]+aria-pressed="true"/);
 assert.match(app,/function refreshMediaFocus\(action=null\)/);
 assert.match(app,/requested\|\|selected\|\|\$\('#add-media'\)/);
 assert.match(css,/\.media-reorder \.icon-button\{min-width:44px;min-height:44px\}/);
});
test('return focus stays on a visible media action when a carousel becomes a single image',()=>{
 const source=app.slice(app.indexOf('function refreshMediaFocus('),app.indexOf('function editorPost('));
 const focused=[];
 const action=name=>({focus:()=>focused.push(name)});
 const composerImages={length:2,selectedKey:'second'};
 const thumbnail={...action('thumbnail'),dataset:{mediaKey:'second'}};
 const controls={'#media-editor [data-action="edit-image"]':action('edit'),'#add-media':action('add')};
 const harness=vm.createContext({
   composerImages,$:selector=>controls[selector],
   document:{querySelectorAll:()=>composerImages.length?[thumbnail]:[]},
   renderMediaEditor(){},renderPreview(){}
 });
 vm.runInContext(source,harness);
 for(const length of [2,1,0]){composerImages.length=length;harness.refreshMediaFocus();}
 assert.deepEqual(focused,['thumbnail','edit','add']);
});
