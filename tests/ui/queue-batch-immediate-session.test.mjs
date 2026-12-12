import assert from 'node:assert/strict';
import test from 'node:test';
import {createBatchSession} from '../../public/queue-batch-session.js';
import {batchShortcut,immediateShortcut,openBatchImmediate,openBatchSchedule} from '../../public/queue-batch.js';

const start=Date.parse('2030-10-25T10:00:00.000Z');
const appointment={scheduledAt:new Date(start+3600000).toISOString(),timezone:'Europe/Berlin'};
const providers=['facebook','instagram','linkedin','threads','pinterest'];
const board={id:'1234567890123456789',name:'Herbst'};
const image={id:'art',name:'Herbst.jpg',type:'image/jpeg',url:'/api/planner/media/art',alt:'Laub'};
const draft=provider=>({provider,channelId:provider,postId:'autumn',revision:4,text:'Neue Kollektion',
  media:['instagram','pinterest'].includes(provider)?image:null,
  ...(provider==='pinterest'?{title:'Herbst',imageSize:300}:{}),
  mode:'immediate',scheduledAt:null,timezone:null});
const id=provider=>provider==='instagram'?'a'.repeat(64):provider==='facebook'?'f'.repeat(64):provider[0].repeat(43);
const proof=({provider},{board})=>Object.freeze({id:id(provider),expiresAtMs:start+300000,targetLabel:'@studio',...(board&&{board})});
const slot=provider=>{
  const {mode,...source}=draft(provider);
  return {...source,...appointment};
};

function setup(t,{targets=providers,preview=proof,submit=item=>({state:item.provider==='instagram'?'processing':'published'}),
  boards=[board]}={}){
  const items=targets.map(draft);
  const h={items,time:start,current:true,reads:[],calls:[],updates:[]};
  const session=createBatchSession(items,{
    mode:'immediate',now:()=>h.time,current:()=>h.current,
    readBoards:()=>({targetLabel:'@studio',boards,bookmark:null}),
    preview(item,options){
      h.reads.push({item,options});
      return preview(item,options);
    },
    approve(item,review,options){
      h.calls.push({item,review});
      return submit(item,review,options);
    },
    onChange:view=>{h.view=view;h.updates.push(view);}
  });
  t.after(()=>session.close());
  return Object.assign(h,session);
}

test('only an explicit draft review opens immediate delivery, never a broken or mixed schedule',()=>{
  const drafts=providers.map(draft),slots=providers.map(slot);
  assert.match(immediateShortcut(drafts),/data-queue-now="autumn" data-revision="4"/);
  assert.match(immediateShortcut(drafts),/Sofortversand für 5 Kanäle prüfen/);
  assert.match(batchShortcut(slots),/data-queue-batch="autumn"/);
  assert.equal(batchShortcut(drafts),'');
  assert.equal(immediateShortcut(slots),'');
  const options={current:()=>true};
  const dialog={open:false};
  openBatchImmediate(dialog,slots,options);
  openBatchSchedule(dialog,drafts,options);
  for(const mode of [undefined,'schedule','now','publish',null,true]){
    assert.throws(()=>createBatchSession(drafts,{mode}),/Kanalwahl/);
  }
  const [first,second]=drafts;
  for(const invalid of [null,[],[first],[first,first],slots,[first,slots[1]],
    drafts.map(item=>({...item,...appointment})),
    ...[{mode:undefined},{mode:'schedule'},{scheduledAt:undefined},{timezone:'UTC'},
      {postId:'another'},{revision:5},{provider:'youtube'},{channelId:first.channelId}]
      .map(change=>[first,{...second,...change}]),
    drafts.map(item=>({...item,postId:'" onclick="bad'})),drafts.map(item=>({...item,revision:'4'}))
  ]){
    assert.equal(immediateShortcut(invalid),'');
    assert.throws(()=>createBatchSession(invalid,{mode:'immediate'}),/Kanalwahl/);
    openBatchImmediate(dialog,invalid,options);
  }
  assert.deepEqual(dialog,{open:false});
});

test('one click approves just the chosen drafts, retaining the original Pin board and separate Instagram step',async t=>{
  const h=setup(t,{boards:[board,{id:'42',name:'Frühling'}]});
  await h.start();
  assert.equal(h.view.phase,'ready');
  assert.equal(h.view.rows.at(-1).state,'choose');
  assert.deepEqual(h.calls,[]);
  await h.selectBoard(board.id);
  assert.equal(h.view.rows.at(-1).boardName,board.name);
  h.choose('linkedin',false);
  assert.deepEqual(h.calls,[]);
  await Promise.all([h.confirm(),h.confirm()]);
  assert.equal(h.view.phase,'done');
  assert.deepEqual(h.calls.map(call=>call.item.provider),['facebook','instagram','threads','pinterest']);
  assert.equal(h.calls.at(-1).review.board,board);
  assert.deepEqual(h.view.rows.map(row=>row.state),['published','processing','skipped','published','published']);
  assert.deepEqual(h.view.rows.map(row=>row.href),[
    '/meta.html#receipt='+id('facebook'),'/meta.html#receipt='+id('instagram'),undefined,
    '/social-publish.html?provider=threads#receipt='+id('threads'),'/pinterest-publish.html#receipt='+id('pinterest')
  ]);
  assert.ok(h.calls.every(({item,review})=>item===h.items.find(original=>original.provider===item.provider)&&
    item.mode==='immediate'&&review.id===id(item.provider)));
});

test('uncertain, blocked and cross-mode results never retry, count as publication or trigger scheduling',async t=>{
  const slow=Promise.withResolvers();
  const h=setup(t,{submit:async({provider})=>{
    if(provider==='facebook')throw Error('response lost');
    if(provider==='linkedin')return {state:'processing'};
    if(provider==='threads')return {state:'blocked',message:'Konto geändert.'};
    if(provider==='pinterest')return slow.promise;
    return {state:'scheduled'};
  }});
  await h.start();
  const pending=h.confirm();
  assert.equal(h.close(),false);
  await h.confirm();
  h.choose('threads',false);
  assert.equal(h.view.phase,'saving');
  slow.resolve({state:'unconfirmed'});
  await pending;
  await h.confirm();
  await h.start();
  assert.equal(h.calls.length,5);
  assert.deepEqual(h.view.rows.map(row=>row.state),['unconfirmed','unconfirmed','unconfirmed','blocked','unconfirmed']);
  assert.ok(h.view.rows.every(row=>row.selected&&(row.provider==='threads'?!row.href:row.href.endsWith(id(row.provider)))));
  assert.equal(h.view.rows[3].message,'Konto geändert.');
});

test('a confirmed Instagram warning is kept, and a broken preview cannot authorize a publication',async t=>{
  const h=setup(t,{targets:['facebook','instagram'],
    preview:(item,options)=>item.provider==='facebook'?{...proof(item,options),id:'untrusted'}:proof(item,options),
    submit:()=>({state:'published',message:'Bildunterschrift fehlt.'})});
  await h.start();
  h.choose('facebook',true);
  await h.confirm();
  assert.deepEqual(h.calls.map(call=>call.item.provider),['instagram']);
  assert.deepEqual(h.view.rows.map(row=>row.state),['blocked','published']);
  assert.equal(h.view.rows[1].message,'Bildunterschrift fehlt.');
});

test('draft previews expire independently of scheduling and require a fresh selection after a last-second change',async t=>{
  const h=setup(t,{targets:['linkedin','threads'],preview:(item,options)=>({
    ...proof(item,options),expiresAtMs:start+(item.provider==='threads'?1000:2000)
  })});
  await h.start();
  assert.ok(h.view.rows.every(row=>row.selected));
  h.time+=1000;
  await h.confirm();
  assert.deepEqual(h.calls,[]);
  assert.match(h.view.rows[1].message,/abgelaufen/);
  await h.confirm();
  assert.deepEqual(h.calls.map(call=>call.item.provider),['linkedin']);
});

test('no queued draft can be sent after a change of mode, account or planner revision',async t=>{
  for(const change of [h=>{h.current=false;},h=>{h.items[0].revision++;},
    h=>{h.items[0].mode='schedule';},h=>{Object.assign(h.items[0],appointment);}]){
    const h=setup(t);
    await h.start();
    change(h);
    await h.confirm();
    assert.deepEqual(h.calls,[]);
    assert.ok(h.view.rows.every(row=>row.state==='blocked'&&!row.selected));
  }
});

test('closing a pending draft review aborts all reads and discards late results',async t=>{
  const gate=Promise.withResolvers();
  const h=setup(t,{preview:async(item,options)=>{await gate.promise;return proof(item,options);}});
  const pending=h.start();
  await Promise.resolve();
  await h.confirm();
  assert.equal(h.close(),true);
  const count=h.updates.length;
  assert.equal(h.reads.length,5);
  assert.ok(h.reads.every(({options})=>options.signal.aborted));
  gate.resolve();
  await pending;
  await h.confirm();
  assert.equal(h.updates.length,count);
  assert.deepEqual(h.calls,[]);
});
