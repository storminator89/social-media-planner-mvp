import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {plannerKey} from '../../public/planner-keys.js';

const app=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../../public/index.html',import.meta.url),'utf8');

export function verifyModalKeys(id){
  assert.ok(html.includes('<dialog id="'+id+'"'),id);
  assert.match(app,/addEventListener\('keydown',event=>plannerKey\(event,document,view,openComposer,openIdea\)\)/);
  const dialog={id,open:true},calls=[];
  const search={getClientRects:()=>[{}],focus:()=>calls.push('search')};
  const doc={
    activeElement:{closest:()=>null},
    querySelector(selector){
      if(selector==='dialog[open]')return dialog.open?dialog:null;
      if(selector==='#search')return search;
      assert.fail('Unexpected selector '+selector);
    }
  };
  function press(key,view='calendar'){
    plannerKey({key,preventDefault:()=>calls.push('prevent')},doc,view,()=>calls.push('composer'),()=>calls.push('idea'));
  }
  press('n');press('/');press('n','ideas');
  assert.deepEqual(calls,[]);
  dialog.open=false;
  press('n');press('/');press('n','ideas');
  assert.deepEqual(calls,['prevent','composer','prevent','search','prevent','idea']);
}
