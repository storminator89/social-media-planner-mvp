import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerKey} from '../../public/planner-keys.js';

const unexpected=()=>assert.fail('Shortcut intercepted another control');
test('new-post and search shortcuts preserve text entry and handled or modified events',()=>{
  const doc={querySelector:id=>id==='#search'?{getClientRects:()=>[{}],focus:unexpected}:null};
  for(const key of ['n','/']){
    const run=event=>plannerKey({key,preventDefault:unexpected,...event},doc,'calendar',unexpected,unexpected);
    for(const name of ['isComposing','altKey','ctrlKey','metaKey','defaultPrevented'])run({[name]:true});
    doc.activeElement={isContentEditable:true};
    run({});
    for(const input of ['input','textarea','select']){
      doc.activeElement={closest:selector=>selector.split(', ').includes(input)};
      run({});
    }
    doc.activeElement=null;
  }
});
test('a view without a visible search field leaves slash alone',()=>{
  for(const search of [null,{getClientRects:()=>[],focus:unexpected}]){
    const doc={querySelector:id=>id==='#search'?search:null};
    plannerKey({key:'/',preventDefault:unexpected},doc,'home',unexpected,unexpected);
  }
});
