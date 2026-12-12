import test from 'node:test';
import assert from 'node:assert/strict';
import {createComposerLogin} from '../../public/composer-login.js';

const ticket=(provider='threads',route='start')=>({provider,route,current:()=>true});
const mastodon=route=>({...ticket('mastodon',route),verify:async()=>true});
const intent=text=>({...ticket('x','intent'),matchesText:value=>value===text});
const disclosure='X erhält den Text über die URL. Erst auf X veröffentlichen.';
const upgrade={target:'instagram',connectionId:'61d81fbd-3708-4510-a4e8-a54301d8f09e',revision:4,expiresAtMs:1900000000000};

function harness(xNote={id:'composer-x-note',textContent:disclosure,isConnected:true}) {
  const handlers={},calls=[],label={},attributes=new Map();
  const button={
    isConnected:true,ownerDocument:{hidden:false},open:true,visible:true,
    addEventListener(type,listener){handlers[type]=listener;},
    setAttribute(name,value){attributes.set(name,value);},
    removeAttribute(name){attributes.delete(name);},
    getAttribute(name){return attributes.get(name)??null;},
    closest(selector){return selector==='#composer[open]' && this.open?{}:null;},
    matches(){return false;},
    checkVisibility(){return this.visible;}
  };
  const controls=createComposerLogin({button,label,xNote,onSelect:(...args)=>calls.push(args)});
  function fire(type,extra={}) {
    handlers[type]({isTrusted:true,button:0,detail:0,isPrimary:true,...extra});
  }
  const pointer={pointerType:'mouse',pointerId:6,detail:1};
  const down=()=>fire('pointerdown',pointer);
  const click=(extra={})=>fire('click',{...pointer,...extra});
  return {...controls,button,label,xNote,calls,fire,down,click};
}

test('only explicit posting routes show a save or plan action with the login provider',()=>{
  const h=harness();
  assert.equal(h.button.hidden,true);
  const cases=[
    ...Object.entries({facebook:'Facebook',linkedin:'LinkedIn',youtube:'YouTube',threads:'Threads',tiktok:'TikTok',
      reddit:'Reddit',pinterest:'Pinterest',bluesky:'Bluesky'}).map(([id,name])=>[ticket(id),'mit '+name+' verbinden']),
    [ticket('instagram','instagram'),'mit Instagram verbinden'],
    [ticket('instagram'),'Instagram über Facebook verbinden'],
    [ticket('instagram',upgrade),'Instagram über Facebook hinzufügen']
  ];
  for (const [choice,action] of cases) for (const scheduled of [false,true]) {
    h.update(choice,scheduled);
    assert.equal(h.button.hidden,false);
    assert.equal(h.label.textContent,(scheduled?'Planen':'Speichern')+' & '+action);
    assert.ok(!JSON.stringify(h.button).includes(upgrade.connectionId));
    h.down();
    assert.equal(h.calls.length,0);
    h.click();
    assert.equal(h.calls.length,1);
    const [selected,planned]=h.calls.pop();
    assert.equal(selected,choice);
    assert.equal(planned,scheduled);
  }
  h.clear();
  assert.equal(h.button.hidden,true);
  assert.equal(h.label.textContent,'');
});

test('Mastodon offers one internal consent step and leaves verification to the saved-post transition',()=>{
  const h=harness();
  let checks=0;
  for (const [route,action] of [['profile','Mastodon einrichten'],['writing','Mastodon-Schreibzugriff prüfen']]) {
    for (const scheduled of [false,true]) {
      const choice={...mastodon(route),verify:async()=>{checks++;return true;}};
      h.update(choice,scheduled);
      assert.equal(h.button.hidden,false);
      assert.equal(h.label.textContent,(scheduled?'Planen':'Speichern')+' & '+action);
      h.down();
      h.click();
      assert.deepEqual(h.calls.splice(0),[[choice,scheduled]]);
      assert.equal(checks,0);
    }
  }
});

test('only an unscheduled X intent shows the URL disclosure and describes its explicit action',()=>{
  const h=harness(),selection=intent('Entwurf');
  const note=()=>[h.xNote.hidden,h.button.getAttribute('aria-describedby')];
  assert.deepEqual(note(),[true,null]);
  h.update(selection,false);
  assert.equal(h.button.hidden,false);
  assert.equal(h.label.textContent,'Speichern & Text in X öffnen');
  assert.equal(h.xNote.textContent,disclosure);
  assert.deepEqual(note(),[false,'composer-x-note']);
  h.down();
  h.click();
  assert.deepEqual(h.calls.splice(0),[[selection,false]]);
  h.update(ticket(),false);
  assert.deepEqual(note(),[true,null]);
  assert.equal(h.button.hidden,false);
  h.update(selection,false);
  h.down();
  h.update(selection,true);
  h.click();
  assert.deepEqual(h.calls,[]);
  assert.equal(h.button.hidden,true);
  assert.deepEqual(note(),[true,null]);
  h.update(selection,false);
  h.clear();
  assert.deepEqual(note(),[true,null]);
});

test('X never opens without a visible disclosure, a text matcher and the intent route',()=>{
  const selection=intent('Entwurf');
  for (const note of [null,{id:'composer-x-note',textContent:disclosure,isConnected:false},
    {id:'composer-x-note',textContent:' ',isConnected:true},{id:'other',textContent:disclosure,isConnected:true}]) {
    const h=harness(note);
    h.update(selection,false);
    assert.ok(h.button.hidden);
    assert.equal(h.button.getAttribute('aria-describedby'),null);
  }
  for (const bad of [ticket('x','intent'),{...selection,route:'start'},{...selection,route:'profile'},
    {...selection,matchesText:true},{...selection,provider:'threads'}]) {
    const h=harness();
    h.update(bad,false);
    assert.ok(h.button.hidden && h.xNote.hidden);
  }
  for (const change of [h=>{h.xNote.hidden=true;},h=>{h.xNote.isConnected=false;},
    h=>{h.xNote.textContent='';},h=>{h.xNote.checkVisibility=()=>false;},
    h=>h.button.removeAttribute('aria-describedby')]) {
    const h=harness();
    h.update(selection,false);
    h.down();
    change(h);
    h.click();
    assert.deepEqual(h.calls,[]);
  }
});

test('X keeps the original text check through redraws, including keyboard activation',()=>{
  for (const key of [null,'Enter',' ']) {
    const h=harness(),original=intent('Entwurf'),replacement=intent('Geändert');
    const press=()=>key?h.fire('keydown',{key}):h.down();
    const release=()=>key?h.fire('click'):h.click();
    h.update(original,false);
    press();
    h.update(replacement,false);
    release();
    assert.equal(h.calls[0][0],original);
    assert.equal(h.calls[0][0].matchesText('Geändert'),false);
    let active=true;
    h.update({...original,current:()=>active},false);
    press();
    active=false;
    h.update(replacement,false);
    release();
    assert.equal(h.calls.length,1);
    assert.equal(h.button.hidden,false);
    press();
    release();
    assert.equal(h.calls[1][0],replacement);
  }
});

test('unsupported, missing or expired offers never activate the button',()=>{
  const h=harness();
  for (const invalid of [null,{},ticket('x'),ticket('mastodon'),ticket('constructor'),ticket('threads','linked'),
    mastodon('start'),mastodon('linked'),mastodon('instagram'),ticket('mastodon','profile'),
    {...mastodon('writing'),verify:false},ticket('threads','profile'),ticket('facebook','writing'),
    ticket('facebook','instagram'),ticket('linkedin',upgrade),ticket('instagram',{...upgrade,revision:0}),
    {...ticket(),current:()=>false},{...ticket(),current:()=>{throw Error('expired');}}]) {
    h.update(ticket(),false);
    h.update(invalid,false);
    assert.equal(h.button.hidden,true);
    assert.equal(h.label.textContent,'');
    h.down();
    h.click();
  }
  let valid=true;
  h.update({...ticket(),current:()=>valid},false);
  h.down();
  valid=false;
  h.click();
  assert.equal(h.button.hidden,true);
  assert.deepEqual(h.calls,[]);
});

test('a pointer, Enter or Space press cannot be redirected by a provider, mode or grant change',()=>{
  for (const key of [null,'Enter',' ']) {
    for (const [before,after,scheduled] of [
      [ticket(),ticket('pinterest'),false],[ticket(),ticket(),true],
      [intent('Entwurf'),ticket('facebook'),false],
      [mastodon('profile'),mastodon('writing'),false],
      [ticket('instagram'),ticket('instagram','instagram'),false],
      [ticket('instagram',upgrade),ticket('instagram',{...upgrade,revision:5}),false],
      [ticket('instagram',upgrade),ticket('instagram',{...upgrade,connectionId:crypto.randomUUID()}),false],
      [ticket('instagram',upgrade),ticket('instagram',{...upgrade,expiresAtMs:upgrade.expiresAtMs+1}),false]
    ]) {
      const h=harness();
      const press=()=>key?h.fire('keydown',{key}):h.down();
      const release=()=>key?h.fire('click'):h.click();
      h.update(before,false);
      press();
      h.update(after,scheduled);
      release();
      press();
      h.clear();
      h.update(after,scheduled);
      release();
      press();
      h.update(before,false);
      h.update(after,scheduled);
      release();
      assert.deepEqual(h.calls,[]);
      press();
      // Another provider finishing its readiness read can redraw this same offer.
      const latest={...after};
      h.update(latest,scheduled);
      release();
      assert.equal(h.calls.length,1);
      assert.equal(h.calls[0][0],latest);
      assert.equal(h.calls[0][1],scheduled);
    }
  }
});

test('only a genuine activation in the visible, active editor can proceed',()=>{
  const h=harness(),selection=ticket();
  h.update(selection,false);
  for (const [property,off] of [['disabled',true],['hidden',true],['visible',false],['open',false],['isConnected',false]]) {
    h.down();
    h.button[property]=off;
    h.click();
    h.button[property]=!off;
  }
  h.down();
  h.button.ownerDocument.hidden=true;
  h.click();
  h.button.ownerDocument.hidden=false;
  h.click();
  h.down();
  h.fire('pointercancel');
  h.click();
  h.down();
  h.click({pointerId:7});
  h.down();
  h.click({isTrusted:false});
  h.fire('click',{isTrusted:false});
  h.fire('keydown',{key:' ',repeat:true});
  h.fire('click');
  h.fire('keydown',{key:' '});
  h.fire('blur');
  h.fire('click');
  h.fire('keydown',{key:' '});
  h.down();
  h.update(ticket('reddit'),false);
  h.click();
  h.fire('click');
  assert.deepEqual(h.calls,[]);
  // An assistive device can emit a trusted, non-pointer activation on its own.
  h.update(selection,false);
  h.fire('click');
  assert.deepEqual(h.calls,[[selection,false]]);
});

test('a tab login press is bound to the entire selection even if its label stays the same',()=>{
  const h=harness();
  const choice={...ticket(),selection:Object.freeze(['threads','x'])};
  const changed={...ticket(),selection:Object.freeze(['threads','reddit'])};
  h.update(choice,false);
  h.down();
  h.update(changed,false);
  h.update(choice,false);
  h.click();
  h.fire('keydown',{key:' '});
  h.update(changed,false);
  h.fire('click');
  assert.deepEqual(h.calls,[]);
  h.down();
  h.update({...changed,selection:Object.freeze([...changed.selection])},false);
  h.click();
  assert.equal(h.calls.length,1);
  assert.deepEqual(h.calls[0][0].selection,['threads','reddit']);
});

test('a multi-channel tab never offers X or an ambiguous selection',()=>{
  const h=harness();
  for(const selection of [null,[],['threads'],['threads','threads'],['threads','unknown'],['facebook','x']]){
    h.update({...ticket(),selection},false);
    assert.ok(h.button.hidden);
  }
  h.update({...intent('Freitag'),selection:['threads','x']},false);
  assert.ok(h.button.hidden&&h.xNote.hidden);
  h.fire('click');
  assert.deepEqual(h.calls,[]);
});
