import {test} from 'node:test';
import assert from 'node:assert/strict';
import {batchConnectionsButton,openBatchConnections} from '../../public/queue-batch-connections.js';

const row=(provider,route='start')=>({provider,channelId:provider,postId:'winter-17',revision:6,
  scheduledAt:'2040-01-02T09:00:00.000Z',timezone:'Europe/Berlin',route});
const upgrade={target:'instagram',connectionId:'61d81fbd-3708-4510-a4e8-a54301d8f09e',
  revision:424242,expiresAtMs:2400000000000};
const rows=[row('facebook','linked'),row('instagram',upgrade),row('threads'),row('linkedin','linked'),row('pinterest')];
const flush=()=>new Promise(setImmediate);

function harness(start=async()=>true) {
  const calls=[],closed=[],controls=new Map();
  const doc=Object.assign(new EventTarget(),{hidden:false,defaultView:new EventTarget(),body:{}});
  const dialog=Object.assign(new EventTarget(),{ownerDocument:doc,open:false,innerHTML:'',
    querySelector(selector){
      if (!controls.has(selector)) controls.set(selector,Object.assign(new EventTarget(),{
        dataset:{},disabled:false,textContent:'',focus(){doc.activeElement=this;},
        click(){this.dispatchEvent(new Event('click'));},
      }));
      return controls.get(selector);
    },
    showModal(){this.open=true;doc.activeElement=this;},
    close(){this.open=false;this.dispatchEvent(new Event('close'));},
    replaceChildren(){this.innerHTML='';controls.clear();}
  });
  const h={doc,dialog,calls,closed,current:true};
  function show(items=rows,returning) {
    openBatchConnections(dialog,items,{returning,current:()=>h.current,
      onLogin:(item,{signal})=>{calls.push({item,signal});return start(item,signal);},
      onClose:()=>closed.push([dialog.open,dialog.innerHTML])});
  }
  const button=id=>dialog.querySelector('[data-batch-connect="'+id+'"]');
  const status=()=>dialog.querySelector('#batch-connections-status').textContent;
  const close=()=>dialog.querySelector('#batch-connections-close').click();
  return Object.assign(h,{show,button,status,close});
}

test('one shortcut counts only missing accounts for the exact saved appointment',()=>{
  const shortcut=batchConnectionsButton(rows);
  assert.match(shortcut,/data-queue-accounts="winter-17" data-revision="6"/);
  assert.match(shortcut,/aria-controls="batch-connections"/);
  assert.match(shortcut,/3 Konten verbinden/);
  assert.match(batchConnectionsButton(rows.slice(0,2)),/1 Konto verbinden/);
  assert.doesNotMatch(shortcut,/61d81fbd|424242|2400000000000/);
  const [first,second]=rows;
  for (const invalid of [null,[],[first],[first,first],[first,rows[3]],[first,row('youtube')],
    [first,row('linkedin','instagram')],[first,row('threads',upgrade)],[first,{...second,route:{...upgrade,revision:0}}],
    ...[{postId:'different'},{revision:5},{timezone:'UTC'},{scheduledAt:'bad'},{channelId:'facebook'}]
      .map(change=>[first,{...second,...change}]),
    rows.map(item=>({...item,postId:'" onclick="bad'})),rows.map(item=>({...item,revision:'6'}))
  ]) {
    assert.equal(batchConnectionsButton(invalid),'');
    const h=harness();
    h.show(invalid);
    assert.equal(h.dialog.open,false);
    assert.deepEqual(h.calls,[]);
  }
});

test('the overview includes local time, progress and recognizable providers but no grant data or automatic login',()=>{
  const h=harness();
  h.show();
  const html=h.dialog.innerHTML;
  assert.match(html,/id="batch-connections-title"[^>]*>Konten verbinden/);
  assert.match(html,/datetime="2040-01-02T09:00:00.000Z" title="Europe\/Berlin"/);
  assert.match(html,/10:00/);
  assert.match(html,/2 von 5 verbunden/);
  assert.equal((html.match(/data-batch-account=/g)??[]).length,5);
  assert.equal((html.match(/data-batch-connect=/g)??[]).length,3);
  for (const {provider,route} of rows) {
    assert.ok(html.includes('takt-icons.svg#'+provider));
    assert.equal(html.includes('data-batch-connect="'+provider+'"'),route!=='linked');
  }
  assert.doesNotMatch(html,/winter-17|61d81fbd|424242|2400000000000|connectionId|expiresAtMs|https?:/);
  assert.deepEqual(h.calls,[]);
  h.close();
  assert.deepEqual(h.closed,[[false,'']]);
});

test('Instagram distinguishes direct login, Facebook discovery and the linked Page upgrade',async()=>{
  for (const [route,label] of [['instagram','Mit Instagram verbinden'],['start','Über Facebook verbinden'],
    [upgrade,'Über Facebook hinzufügen']]) {
    const h=harness(),instagram=row('instagram',route);
    h.show([instagram,row('threads')]);
    assert.ok(h.dialog.innerHTML.includes(label));
    const button=h.button('instagram');
    button.dataset.batchConnect='threads';
    button.click();
    await flush();
    assert.equal(h.calls[0].item,instagram);
    assert.equal(h.calls[0].item.route,route);
    assert.equal(h.button('threads').disabled,true);
    h.button('threads').click();
    assert.equal(h.calls.length,1);
    h.doc.defaultView.dispatchEvent(new Event('pagehide'));
    assert.equal(h.calls[0].signal.aborted,false);
    assert.deepEqual(h.closed,[[false,'']]);
  }
});

test('an unfinished login locks every account and failure requires a new explicit click',async()=>{
  const pending=Promise.withResolvers();
  const h=harness(async item=>{
    if (item.provider==='threads') return pending.promise;
    throw Error('private-error');
  });
  h.show();
  const first=h.button('threads'),second=h.button('pinterest');
  first.click();
  first.click();
  second.click();
  assert.equal(h.calls.length,1);
  assert.ok(first.disabled&&second.disabled);
  pending.resolve(false);
  await flush();
  assert.ok(!first.disabled&&!second.disabled);
  assert.match(h.status(),/Threads .*erneut/);
  assert.equal(h.doc.activeElement,first);
  second.click();
  await flush();
  assert.equal(h.calls.length,2);
  assert.notEqual(h.calls[0].signal,h.calls[1].signal);
  assert.match(h.status(),/Pinterest .*erneut/);
  assert.doesNotMatch(h.status(),/private-error/);
  assert.equal(second.disabled,false);
  h.close();
});

test('stale or hidden dialogs cannot start authentication',()=>{
  const h=harness();
  h.current=false;
  h.show();
  assert.equal(h.dialog.open,false);
  h.current=true;
  h.doc.hidden=true;
  h.show();
  assert.equal(h.dialog.open,false);
  h.doc.hidden=false;
  h.show();
  h.current=false;
  h.button('threads').click();
  assert.match(h.status(),/geändert/);
  assert.equal(h.button('instagram').disabled,true);
  assert.deepEqual(h.calls,[]);
  h.close();
});

test('dismissal aborts pending requests once and late responses cannot affect a reopened dialog',async()=>{
  for (const dismiss of [h=>h.close(),h=>h.dialog.close(),
    h=>h.dialog.dispatchEvent(new Event('cancel',{cancelable:true})),
    h=>h.doc.defaultView.dispatchEvent(new Event('pagehide')),
    h=>{h.doc.hidden=true;h.doc.dispatchEvent(new Event('visibilitychange'));}]) {
    const pending=Promise.withResolvers(),h=harness(()=>pending.promise);
    h.show();
    const button=h.button('threads');
    button.click();
    dismiss(h);
    assert.equal(h.calls[0].signal.aborted,true);
    assert.deepEqual(h.closed,[[false,'']]);
    h.doc.hidden=false;
    h.show();
    pending.reject(Error('late'));
    await flush();
    assert.equal(h.status(),'');
    assert.equal(h.button('threads').disabled,false);
    button.click();
    assert.equal(h.calls.length,1);
    h.close();
  }
});

test('a provider return explains only recognized errors for an account still awaiting connection',()=>{
  for (const [outcome,word] of [['cancelled',/abgebrochen/],['failed',/fehlgeschlagen/],
    ['permissions',/Freigabe/],['no_targets',/Facebook-Seite/],['no_instagram',/Instagram-Konto/]]) {
    const h=harness();
    h.show(rows,{provider:'instagram',outcome});
    assert.match(h.status(),/^Instagram/);
    assert.match(h.status(),word);
    assert.deepEqual(h.calls,[]);
    h.close();
  }
  for (const returning of [{provider:'instagram',outcome:'linked'},{provider:'threads',outcome:'private-error'},
    {provider:'facebook',outcome:'cancelled'},{provider:'unknown',outcome:'failed'}]) {
    const h=harness();
    h.show(rows,returning);
    assert.equal(h.status(),'');
    h.close();
  }
});
