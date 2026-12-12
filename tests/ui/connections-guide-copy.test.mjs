import assert from 'node:assert/strict';
import test from 'node:test';
import {createGuideCopy} from '../../public/account-guide-copy.js';

const origin='https://planner.example';
const address=service=>origin+'/api/providers/'+service+'/oauth/callback';
const flush=()=>new Promise(setImmediate);

function harness({siteOrigin=origin,writeText,timeoutMs=500}={}) {
  const nodes=new Map(),writes=[];
  const doc=Object.assign(new EventTarget(),{defaultView:new EventTarget(),hidden:false,hasFocus:()=>true});
  const dialog=Object.assign(new EventTarget(),{open:true,isConnected:true,ownerDocument:doc,
    querySelector:selector=>nodes.get(selector)??null});
  const rows=[0,1].map(index=>{
    const field={value:'https://wrong.example/',readOnly:false,selected:0,
      focus(){doc.activeElement=this;},
      select(){this.selected++;this.selectionStart=0;this.selectionEnd=this.value.length;}};
    const button={disabled:false},feedback={textContent:''};
    nodes.set('textarea[data-guide-address="'+index+'"]',field);
    nodes.set('button[data-guide-copy="'+index+'"]',button);
    nodes.set('[data-guide-feedback="'+index+'"]',feedback);
    return {field,button,feedback};
  });
  doc.activeElement=rows[0].button;
  const copyText=writeText===null?null:value=>{
    writes.push(value);
    return writeText?writeText(value):Promise.resolve();
  };
  const actions=createGuideCopy({dialog,siteOrigin,writeText:copyText,timeoutMs});
  return {...actions,doc,dialog,nodes,rows,writes};
}

test('a click restores and copies only the canonical route, including both Mastodon callbacks',async()=>{
  const h=harness();
  await flush();
  assert.deepEqual(h.writes,[]);
  for (const [provider,route,index,service] of [
    ['instagram','direct',0,'instagram'],['instagram','facebook',0,'meta'],
    ['mastodon','direct',0,'mastodon'],['mastodon','direct',1,'mastodon/publishing']
  ]) {
    const {button,field,feedback}=h.rows[index];
    h.doc.activeElement=button;
    field.value='not the callback';
    const copying=h.copy(provider,route,index);
    assert.equal(field.value,address(service));
    field.value='tampered during the write';
    await copying;
    assert.deepEqual(h.writes.splice(0),[address(service)]);
    assert.equal(field.value,address(service));
    assert.equal(field.readOnly,true);
    assert.equal(field.selected,0);
    assert.equal(h.doc.activeElement,button);
    assert.equal(feedback.textContent,'Adresse kopiert.');
    assert.equal(h.rows[1-index].feedback.textContent,'');
  }
});

test('unknown, out-of-range or inactive controls never write to the clipboard',async()=>{
  const h=harness();
  for (const index of [-1,1,1.5,NaN,'0',null,Infinity,'0"]']) await h.copy('youtube','direct',index);
  for (const [id,route] of [['not-a-channel','direct'],['x','facebook'],['facebook','other'],['youtube',undefined]]) {
    await h.copy(id,route,0);
  }
  assert.deepEqual(h.writes,[]);
  for (const change of [h=>{h.doc.hidden=true;},h=>{h.dialog.open=false;},h=>{h.dialog.isConnected=false;},
    h=>{h.rows[0].button.disabled=true;},h=>{h.rows[0].button.checkVisibility=()=>false;},
    h=>h.nodes.delete('textarea[data-guide-address="0"]')]) {
    const sample=harness();
    change(sample);
    await sample.copy('threads','direct',0);
    assert.deepEqual(sample.writes,[]);
  }
  const local=harness({siteOrigin:'http://localhost:3000'});
  await local.copy('threads','direct',0);
  assert.deepEqual(local.writes,[]);
});

test('an absent, denied or unconfirmed write selects the correct field for manual copying',async()=>{
  for (const writeText of [null,()=>undefined,()=>{throw Error('private');},async()=>{throw Error('private');},async()=>false]) {
    const h=harness({writeText}),{field,button,feedback}=h.rows[1];
    h.doc.activeElement=button;
    await h.copy('mastodon','direct',1);
    assert.equal(h.doc.activeElement,field);
    assert.equal(field.value,address('mastodon/publishing'));
    assert.equal(field.selected,1);
    assert.deepEqual([field.selectionStart,field.selectionEnd],[0,field.value.length]);
    assert.equal(feedback.textContent,'Adresse markiert. Bitte kopieren.');
    assert.equal(h.writes.length,writeText?1:0);
    assert.equal(h.rows[0].field.selected,0);
  }
});

test('a clipboard timeout neither retries nor reports late success, and never steals focus',async()=>{
  for (const moved of [false,true]) {
    const pending=Promise.withResolvers();
    const h=harness({writeText:()=>pending.promise,timeoutMs:5});
    const copying=h.copy('pinterest','direct',0);
    if (moved) h.doc.activeElement=h.rows[1].button;
    await copying;
    const {field,feedback}=h.rows[0];
    assert.equal(feedback.textContent,moved?'Bitte die Adresse im Feld kopieren.':'Adresse markiert. Bitte kopieren.');
    assert.equal(h.doc.activeElement,moved?h.rows[1].button:field);
    pending.resolve();
    await flush();
    assert.equal(field.selected,moved?0:1);
    assert.doesNotMatch(feedback.textContent,/kopiert/);
    assert.deepEqual(h.writes,[address('pinterest')]);
  }
});

test('the first operation is discarded on rerender, cancellation, navigation or a brief tab switch',async()=>{
  for (const change of [h=>h.invalidate(),h=>h.dialog.dispatchEvent(new Event('cancel')),
    h=>h.doc.defaultView.dispatchEvent(new Event('pagehide')),
    h=>{h.dialog.open=false;h.dialog.dispatchEvent(new Event('close'));h.dialog.open=true;},
    h=>{h.doc.hidden=true;h.doc.dispatchEvent(new Event('visibilitychange'));h.doc.hidden=false;},
    h=>h.nodes.set('textarea[data-guide-address="0"]',h.rows[1].field)]) {
    for (const denied of [true,false]) {
      const pending=Promise.withResolvers();
      const h=harness({writeText:()=>pending.promise});
      const copying=h.copy('linkedin','direct',0);
      change(h);
      h.rows[0].field.value='different selection';
      h.rows[0].feedback.textContent='Other view';
      if (denied) pending.reject(Error('denied'));
      else pending.resolve();
      await copying;
      assert.equal(h.rows[0].field.selected,0);
      assert.equal(h.rows[0].field.value,'different selection');
      assert.equal(h.rows[0].feedback.textContent,'Other view');
    }
  }
});

test('a second choice cancels feedback for a pending first write without waiting for the OS',async()=>{
  const pending=Promise.withResolvers();
  const h=harness({writeText:value=>value===address('instagram')?pending.promise:Promise.resolve()});
  const first=h.copy('instagram','direct',0);
  await h.copy('instagram','facebook',0);
  await first;
  pending.reject(Error('late response'));
  await flush();
  assert.deepEqual(h.writes,[address('instagram'),address('meta')]);
  assert.equal(h.rows[0].field.value,address('meta'));
  assert.equal(h.rows[0].field.selected,0);
  assert.equal(h.rows[0].feedback.textContent,'Adresse kopiert.');
});
