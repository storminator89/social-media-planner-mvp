import test from 'node:test';
import assert from 'node:assert/strict';
import {accountHint,createComposerAccounts} from '../../public/composer-accounts.js';

const now=1796000000000;
const grant={state:'ready',label:'@studio',expiresAtMs:now+1000};
const ids=['threads','pinterest','tiktok','reddit','linkedin','mastodon','youtube','x','facebook','instagram','bluesky'];

test('hints describe account scope without implying automatic posting',()=>{
  assert.equal(accountHint('threads',grant,now).text,'@studio');
  assert.match(accountHint('tiktok',grant,now).description,/Postfach/);
  assert.match(accountHint('youtube',grant,now).description,/Upload/);
  const profile=accountHint('reddit',{...grant,state:'profile'},now);
  assert.equal(profile.text,'Nur Profil');
  assert.ok(profile.description.includes('@studio'));
  assert.equal(accountHint('x',grant,now).state,'manual');
  assert.equal(accountHint('threads',grant,grant.expiresAtMs).state,'renew');
  assert.equal(accountHint('threads',grant,grant.expiresAtMs).label,'');
  assert.equal(accountHint('threads',{state:'ready'},now).state,'unknown');
  assert.equal(accountHint('threads',{state:'__proto__'},now).state,'unknown');
  for(const label of ['<tag>','demo\u202eabc','\udfff','y'.repeat(256)]){
    assert.equal(accountHint('threads',{...grant,label},now).state,'unknown');
  }
  for(const state of ['renew','login','choose','setup','unknown','manual']){
    const hint=accountHint('instagram',{state,label:'hidden user'},now);
    assert.ok(!JSON.stringify(hint).includes('hidden user'));
  }
});

function harness(t,{timeoutMs=1000,nowFn=()=>now}={}){
  const calls=[],selected=[],count={},preview={},captions=[],inputs=[];
  for(const id of ids){
    const row={removeAttribute(name){delete this[name];}};
    captions.push({dataset:{composerAccount:id},closest:()=>row,setAttribute(key,value){this[key]=value;},
      removeAttribute(key){delete this[key];}});
    inputs.push({value:id,checked:id==='tiktok',disabled:id==='pinterest'});
  }
  const get=id=>captions[ids.indexOf(id)];
  const root={querySelectorAll:selector=>selector.startsWith('input')?inputs:captions};
  const bulk={querySelector:()=>count,addEventListener(key,fn){this[key]=fn;}};
  const fetcher=async(path,options)=>{
    calls.push([path,options]);
    if(path==='/api/providers/social/readiness')return Response.json({providers:
      ['threads','tiktok','pinterest','reddit'].map(provider=>({provider,stage:'linked',
        publishingEnabled:provider!=='reddit',
        connection:{id:'eb64d661-f732-41e6-bb58-87e0505c6319',label:'@'+provider,revision:1,expiresAtMs:now+1000}}))});
    return new Response(null,{status:503});
  };
  const ui=createComposerAccounts({root,bulk,preview,siteOrigin:'https://planner.example',allowed:id=>id!=='mastodon',
    onSelect:fields=>selected.push(fields.map(input=>input.value)),fetcher,now:nowFn,timeoutMs});
  t.after(()=>ui.close());
  return {ui,get,calls,selected,bulk,count,preview,inputs};
}

test('invalid site origins never start a read',()=>{
  for(const siteOrigin of [null,'','http://planner.example','https://user@planner.example','https://planner.example/path']){
    assert.equal(createComposerAccounts({siteOrigin}),null);
  }
});

test('bulk selection respects existing, unavailable, locked, profile-only and disabled channels',async t=>{
  const h=harness(t);
  h.ui.updateSelection('threads');
  await h.ui.open(Promise.resolve({state:'ready',label:'@gruen'}));
  assert.equal(h.preview.textContent,'@threads');
  assert.equal(h.get('reddit').dataset.accountState,'profile');
  assert.equal(h.get('linkedin').dataset.accountState,'unknown');
  assert.equal(h.get('mastodon').dataset.accountState,'ready');
  assert.equal(h.count.textContent,'1');
  assert.equal(h.bulk.hidden,false);
  h.bulk.click();
  assert.deepEqual(h.selected,[['threads']]);
  assert.ok(h.calls.every(([path,options])=>path.startsWith('/api/providers/')&&!path.includes('mastodon')&&
    options.method==='GET'&&options.credentials==='same-origin'&&options.redirect==='error'&&options.body===undefined));
  const reads=h.calls.length;
  h.inputs[0].checked=true;
  h.ui.updateSelection('reddit');
  assert.equal(h.bulk.hidden,true);
  assert.equal(h.preview.textContent,'@reddit');
  h.bulk.click();
  assert.equal(h.selected.length,1);
  assert.equal(h.calls.length,reads);
  h.ui.close();
  assert.equal(h.preview.textContent,'');
  for(const id of ids){
    const node=h.get(id);
    assert.equal(node.textContent,'');
    assert.equal(node['aria-label'],undefined);
    assert.equal(node.closest().title,undefined);
    assert.equal(node.dataset.accountState,undefined);
  }
});

test('late responses cannot add a label to a new editor or after close',async t=>{
  const h=harness(t),gate=Promise.withResolvers();
  h.ui.updateSelection('mastodon');
  const first=h.ui.open(gate.promise);
  assert.equal(h.bulk.hidden,true);
  await h.ui.open(Promise.resolve({state:'ready',label:'@neu'}));
  await first;
  gate.resolve({state:'ready',label:'@alt'});
  await new Promise(setImmediate);
  assert.equal(h.preview.textContent,'@neu');
  assert.equal(h.get('mastodon').textContent,'@neu');
  const after=h.ui.open(new Promise(()=>{}));
  h.ui.close();
  await after;
  assert.equal(h.preview.textContent,'');
  assert.ok(h.bulk.hidden);
});

test('a timer removes expired labels even without editor input and rechecks on selection',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const h=harness(t,{nowFn:Date.now});
  h.ui.updateSelection('threads');
  await h.ui.open({state:'setup'});
  t.mock.timers.tick(1000);
  assert.equal(h.get('threads').dataset.accountState,'renew');
  assert.ok(h.preview.hidden);
  assert.equal(h.preview.textContent,'');
  assert.equal(h.bulk.hidden,true);
  h.bulk.click();
  assert.deepEqual(h.selected,[]);
});

test('a stalled group times out independently without losing other verified results',async t=>{
  const h=harness(t,{timeoutMs:100});
  await h.ui.open(new Promise(()=>{}));
  assert.equal(h.get('mastodon').dataset.accountState,'unknown');
  assert.equal(h.get('threads').dataset.accountState,'ready');
  assert.equal(h.bulk.hidden,false);
  h.bulk.click();
  assert.deepEqual(h.selected,[['threads']]);
});
