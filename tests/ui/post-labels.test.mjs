import {renderMediaPanel} from '../../public/composer-media-view.js';
import {composerSubmission} from './composer-submission-fixture.mjs';
import {cardsFor} from './planner-render-fixture.mjs';
import {postLabels} from '../../public/planner-presentation.js';
import {preservationContext} from './preservation-context.mjs';
import {videoContext} from './video-context.mjs';
import {createComposerMedia} from '../../public/composer-media.js';
import {focusComposerErrors} from '../../public/composer-feedback.js';
import {calendarTime} from '../../public/calendar-model.js';
import {createEditorTiming} from '../../public/editor-timing.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {postLabelOptions,editedPostLabels,imageAltIsReadOnly} from '../../public/post-labels.js';
import {formatIdeaTags} from '../../public/workflows/ideas.mjs';
import {filterPosts,normalizeState,validatePost} from '../../public/model.js';
import {selectedVariantTexts} from '../../public/variants.js';
import {duplicateTaktDraft} from '../../public/workflows/queue.mjs';
const source=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8');
function fn(name){const start=source.search(new RegExp(`(?:async )?function ${name}\\(`));assert.ok(start>=0);const end=source.slice(start+1).search(/\n(?:async )?function /);return source.slice(start,end<0?undefined:start+1+end);}
const post=(extra={})=>({id:'p1',title:'Titel',tags:['Tipps'],text:'Beitrag',variantTexts:{linkedin:'Eigene Fassung'},channels:['linkedin'],status:'draft',scheduledAt:null,timeZone:'Europe/Berlin',mediaItems:[],cover:null,createdAt:'2026-11-07T00:00:00.000Z',updatedAt:'2026-11-07T00:00:00.000Z',...extra});
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function harness(p=post(),extra={}){
 const fields={'#post-tags':{value:formatIdeaTags(p.tags),focus(){}},'#post-date':{value:'2027-01-15'},'#post-time':{value:'10:00'},'#post-zone':{value:p.timeZone},'#composer-actions':{open:false},'#form-errors':{hidden:true,focus(){this.focused=true},scrollIntoView(options){this.scrollOptions=options}},'#search':{value:''}};
 const c={composerImages:createComposerMedia(),focusComposerErrors,composerTiming:createEditorTiming(),fields,$:id=>fields[id],$$:()=>p.channels.map(value=>({value})),state:{schemaVersion:3,settings:{timezone:p.timeZone},posts:[p]},editingId:p.id,composerMissingMedia:false,composerLabelState:null,workspaceUI:null,currentComposerRawTags:()=>fields['#post-tags'].value,composerBaseText:p.text,composerVariantTexts:structuredClone(p.variantTexts),composerMedia:p.mediaItems[0],composerCover:p.cover,composerIdeaFingerprint:null,initialEditor:JSON.stringify({tags:fields['#post-tags'].value}),selectedVariantTexts,editedPostLabels,Date,crypto:{randomUUID:()=> 'new-id'},validatePost,esc:escape,saving:false,mediaLoading:false,view:'drafts',postTag:'',editorSnapshot:()=>JSON.stringify({text:c.composerBaseText,tags:fields['#post-tags'].value}),setComposerBusy:()=>{},notify:()=>{},render:()=>{},closed:0,closeComposer:()=>c.closed++,persist:async next=>{c.sent=next;return true},...extra};c.composerImages.reset(p.mediaItems);c.composerMedia=c.composerImages.selected;vm.createContext(Object.assign(c,{...composerSubmission,...preservationContext(),savedAltEdit:null,cancelSavedAlt(){}}));vm.runInContext(fn('savePost'),c);return c;
}
test('label options are exact, sorted, distinct and limited to actual posts',()=>{assert.deepEqual(postLabelOptions([post(),post({id:'b',tags:['all','<x>','Tipps']}),post({id:'idea',status:'idea',tags:['Idee allein']})]),['<x>','all','Tipps']);});
test('unchanged displayed labels preserve canonical CRLF, whitespace, duplicates and Unicode',()=>{const labels=[' Tag ','A\r\nB','A','a','A','\ud800'];const rendered=formatIdeaTags(labels).replaceAll('\r\n','\n');assert.deepEqual(editedPostLabels(labels,rendered,rendered),labels);});
test('explicit edits normalize through existing parser and deliberate clearing yields an empty list',()=>{assert.deepEqual(editedPostLabels(['Old'],'  Tipps, tipps, "A, B", "Sie sagt ""ja"""','Old'),['Tipps','A, B','Sie sagt "ja"']);assert.deepEqual(editedPostLabels(['Old'],'','Old'),[]);assert.throws(()=>editedPostLabels([], '"not closed',''));});
test('label filter composes with channel, status, text and channel variants without mutating posts',()=>{const a=post(),b=post({id:'b',tags:['Andere']}),c=post({id:'c',status:'scheduled',scheduledAt:'2027-01-15T10:00'}),all=[a,b,c],before=JSON.stringify(all);assert.deepEqual(filterPosts(all,{tag:'Tipps',channel:'linkedin',status:'draft',query:'eigene'}),[a]);assert.deepEqual(filterPosts(all,{tag:'Tipps',channel:'instagram'}),[]);assert.equal(JSON.stringify(all),before);});
test('empty filter sentinel does not collide with a real label named all',()=>{const a=post({tags:['all']}),b=post({id:'b',tags:['other']});assert.deepEqual(filterPosts([a,b],{tag:'all'}),[a]);assert.deepEqual(filterPosts([a,b],{tag:''}),[a,b]);});
test('actual label filter encodes control characters and HTML safely without URI encoding',()=>{for(const tag of ['all','A\r\nB','\ud800','<img src=x onerror=alert(1)>','A,"B"']){const fields={'#post-label-filter-wrap':{},'#post-label-filter':{}};const c=vm.createContext({...composerSubmission,...preservationContext(),...videoContext(),savedAltEdit:null,cancelSavedAlt(){},state:{posts:[post({tags:[tag]})]},postTag:tag,view:'calendar',postLabelOptions,$:id=>fields[id],esc:escape});vm.runInContext(fn('renderPostLabelFilter'),c);c.renderPostLabelFilter();const html=fields['#post-label-filter'].innerHTML;assert.doesNotMatch(html,/<img/);const value=html.match(/<option value="([^"]+)" selected/)[1].replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');assert.equal(JSON.parse(value),tag);}});
test('idea view hides but does not overwrite independent post label selection',()=>{const fields={'#post-label-filter-wrap':{},'#post-label-filter':{}};const c=vm.createContext({...composerSubmission,...preservationContext(),...videoContext(),savedAltEdit:null,cancelSavedAlt(){},state:{posts:[post()]},postTag:'Tipps',view:'ideas',postLabelOptions,$:id=>fields[id],esc:escape});vm.runInContext(fn('renderPostLabelFilter'),c);c.renderPostLabelFilter();assert.equal(fields['#post-label-filter-wrap'].hidden,true);assert.equal(c.postTag,'Tipps');c.view='drafts';c.renderPostLabelFilter();assert.equal(fields['#post-label-filter-wrap'].hidden,false);assert.equal(c.postTag,'Tipps');});
test('actual composer saves edited labels while preserving title, own text, media and zone',async()=>{const p=post({mediaItems:[{id:'m1',url:'/api/planner/media/m1',alt:'Original',name:'one.png',type:'image/png'}]}),c=harness(p);c.fields['#post-tags'].value='Neue, "A, B"';await c.savePost('draft');const saved=c.sent.posts[0];assert.deepEqual([...saved.tags],['Neue','A, B']);for(const k of ['title','text','variantTexts','mediaItems','timeZone','createdAt'])assert.deepEqual(saved[k],p[k]);assert.equal(c.closed,1);});
test('actual composer leaves untouched canonical tags unchanged on ordinary text edit',async()=>{const p=post({tags:[' Label ','A\r\nB','A','A','\ud800']}),c=harness(p);c.fields['#post-tags'].value=c.fields['#post-tags'].value.replaceAll('\r\n','\n');c.initialEditor=JSON.stringify({tags:c.fields['#post-tags'].value});c.composerBaseText='Text geändert';await c.savePost('draft');assert.deepEqual([...c.sent.posts[0].tags],p.tags);});
test('invalid labels block save and retain the exact input',async()=>{let writes=0;const c=harness(post(),{persist:async()=>{writes++;return true}});c.fields['#post-tags'].value='"Offen';await c.savePost('draft');assert.equal(writes,0);assert.equal(c.fields['#post-tags'].value,'"Offen');assert.equal(c.fields['#composer-actions'].open,true);assert.equal(c.fields['#form-errors'].hidden,false);assert.equal(c.fields['#form-errors'].focused,true);assert.equal(c.fields['#form-errors'].scrollOptions.block,'start');assert.equal(c.closed,0);});
test('failed or conflicting save retains label edits and repeated pending clicks write once',async()=>{let finish,writes=0;const c=harness(post(),{persist:()=>{writes++;return new Promise(r=>finish=r)}});c.fields['#post-tags'].value='Bearbeitet';const active=c.savePost('draft');await c.savePost('draft');assert.equal(writes,1);finish(false);await active;assert.equal(c.closed,0);assert.equal(c.fields['#post-tags'].value,'Bearbeitet');assert.deepEqual(c.state.posts[0].tags,['Tipps']);});
test('newer label edits are not closed over by an earlier delayed save',async()=>{let finish;const c=harness(post(),{persist:()=>new Promise(r=>finish=r)});c.fields['#post-tags'].value='Gesendet';const pending=c.savePost('draft');c.fields['#post-tags'].value='Neuere Eingabe';finish(true);await pending;assert.equal(c.closed,0);assert.equal(c.fields['#post-tags'].value,'Neuere Eingabe');});
test('dirty snapshot includes labels and duplicate helper preserves metadata without reusing a schedule',()=>{const c=harness();c.fields['#post-tags'].value='Vorher';vm.runInContext(fn('editorSnapshot'),c);const before=c.editorSnapshot();c.fields['#post-tags'].value='Nachher';assert.notEqual(c.editorSnapshot(),before);const p=post({status:'scheduled',scheduledAt:'2027-01-15T10:00',tags:[' A ','A\r\nB']});const copy=duplicateTaktDraft(p,{id:'copy'});assert.deepEqual(copy.tags,p.tags);assert.equal(copy.status,'draft');assert.equal(copy.scheduledAt,null);assert.equal(p.status,'scheduled');});
test('stored image alternative text is readonly with explanation, replacement image remains editable',()=>{
  for(const stored of [true,false]){
    const media=stored?{id:'m1',url:'/api/planner/media/m1',alt:'Gespeichert'}:{dataUrl:'data:image/png;base64,TEST',alt:'Neu'};
    const fields={'#media-editor':{},'#media-strip':{},'#media-total':{}},images=createComposerMedia();
    images.reset([media]);
    renderMediaPanel({images,query:id=>fields[id],mediaSource:m=>m.url||m.dataUrl,videoURLs:{clear(){}}});
    const html=fields['#media-editor'].innerHTML;
    assert.equal(/\breadonly\b/.test(html),stored);
    assert.equal(html.includes('(schreibgeschützt)'),stored);
    assert.doesNotMatch(html,/media-alt-hint/);
    assert.match(html,/Bild bearbeiten/);
  }
});
test('label badges escape markup and retain full accessible descriptions',()=>{const html=postLabels(post({tags:['<script>','A & B','Drittes']}));assert.doesNotMatch(html,/<script>/);assert.match(html,/&lt;script&gt;/);assert.match(html,/Redaktionelle Labels:/);assert.match(html,/\+1/);});

test('card and agenda button names include their visible editorial labels for screen readers',()=>{
 const p=post({status:'scheduled',scheduledAt:'2027-01-15T10:00',tags:['Kampagne','<A & B>']});const c=cardsFor({view:'calendar',currentZone:()=> 'Europe/Berlin'});
 for(const html of [c.postCard(p),c.renderAgenda([{...p,calendarTime:calendarTime(p,'Europe/Berlin')}])])assert.match(html,/aria-label="Beitrag, [^"]*Labels: Kampagne, &lt;A &amp; B&gt;"/);
});
