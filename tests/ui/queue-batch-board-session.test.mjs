import test from 'node:test';
import assert from 'node:assert/strict';
import {createBatchSession} from '../../public/queue-batch-session.js';

const start=Date.parse('2026-10-25T00:00:00Z');
const targetLabel='@studio';
const art={id:'41',name:'Kunst'}, photo={id:'42',name:'Fotografie'};
const page=(boards,bookmark=null)=>({targetLabel,boards,bookmark});
const items=['threads','pinterest'].map(provider=>({
  provider,channelId:provider,postId:'autumn',revision:4,text:'Neue Kollektion',
  media:provider==='pinterest'?{id:'print',type:'image/jpeg',name:'Druck.jpg',alt:'Herbstlaub',url:'/api/planner/media/print'}:null,
  scheduledAt:new Date(start+3600000).toISOString(),timezone:'Europe/Berlin'
}));
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function setup(t,{boards=()=>page([art,photo]),check=proof=>proof,submit=()=>({state:'scheduled'})}={}){
  const h={time:start,current:true,reads:[],pins:[],approvals:[],updates:[],
    get pin(){return this.view.rows.find(row=>row.provider==='pinterest');},
    get picker(){return this.view.picker;}};
  const session=createBatchSession(items,{
    now:()=>h.time,current:()=>h.current,
    readBoards(bookmark=null,{signal,previousPage}){
      h.reads.push({bookmark,signal,previousPage});
      return boards(bookmark);
    },
    preview(item,{board,signal,now}){
      const base={targetLabel,expiresAtMs:now()+300000};
      if(item.provider!=='pinterest')return {...base,id:'t'.repeat(43)};
      const proof=Object.freeze({...base,id:(board.id===art.id?'a':'b').repeat(43),board});
      h.pins.push({board,signal,proof});
      return check(proof);
    },
    approve(item,proof){
      h.approvals.push({provider:item.provider,proof});
      return submit(proof);
    },
    onChange(view){h.view=view;h.updates.push(view);}
  });
  t.after(()=>session.close());
  return Object.assign(h,session);
}

test('one board without a bookmark starts one preview and start waits for the original proof',async t=>{
  const gate=Promise.withResolvers();
  const h=setup(t,{boards:()=>page([art]),check:async proof=>{await gate.promise;return proof;}});
  let done=false;
  const pending=h.start().then(()=>{done=true;});
  await flush();
  assert.equal(done,false);
  assert.equal(h.pin.state,'loading');
  assert.deepEqual(h.pins.map(call=>call.board),[art]);
  await h.confirm();
  assert.deepEqual(h.approvals,[]);
  gate.resolve();
  await pending;
  await h.start();
  assert.equal(h.reads.length,1);
  assert.equal(h.pins.length,1);
  assert.equal(h.picker.boardId,art.id);
  assert.equal(h.picker.targetLabel,targetLabel);
  assert.equal(h.pin.state,'ready');
  assert.equal(h.pin.selected,true);
  assert.deepEqual(h.approvals,[]);
  h.choose('threads',false);
  await h.confirm();
  assert.equal(h.approvals.length,1);
  assert.equal(h.approvals[0].proof,h.pins[0].proof);
  assert.equal(h.pin.href,'/pinterest-publish.html#receipt='+h.pins[0].proof.id);
});

test('an incomplete first page never auto-selects, and pagination carries the previous page exactly once',async t=>{
  const bookmark='opaque+z/&=3',first=page([art],bookmark),next=Promise.withResolvers();
  const h=setup(t,{boards:key=>key===null?first:next.promise});
  await h.start();
  assert.equal(h.pin.state,'choose');
  assert.equal(h.pin.selected,false);
  assert.equal(h.picker.hasMore,true);
  assert.equal(h.reads[0].bookmark,null);
  assert.equal(h.reads[0].previousPage,undefined);
  h.choose('pinterest',true);
  await h.selectBoard(41);
  await h.selectBoard('999');
  assert.equal(h.pins.length,0);
  const pending=h.moreBoards(),duplicate=h.moreBoards();
  await flush();
  assert.equal(h.reads.length,2);
  assert.equal(h.reads[1].bookmark,bookmark);
  assert.equal(h.reads[1].previousPage,first);
  assert.equal(h.picker.loading,true);
  await h.confirm();
  assert.deepEqual(h.approvals,[]);
  next.resolve(page([photo]));
  await Promise.all([pending,duplicate]);
  await h.moreBoards();
  assert.deepEqual(h.picker.boards,[art,photo]);
  assert.notEqual(h.picker.boards[1],photo);
  assert.equal(h.picker.hasMore,false);
  assert.equal(h.reads.length,2);
  assert.equal(h.pins.length,0);
  await h.selectBoard(photo.id);
  assert.equal(h.pins[0].board,photo);
  assert.equal(h.pin.selected,true);
});

test('failed or empty board lists leave other channels available without retrying',async t=>{
  for(const boards of [()=>page([]),()=>{throw Error('Konto nicht verfügbar.');}]){
    const h=setup(t,{boards});
    await h.start();
    assert.equal(h.pin.selected,false);
    assert.equal(h.pin.state,'blocked');
    assert.ok(h.pin.message||h.picker?.error);
    h.choose('pinterest',true);
    await h.confirm();
    await h.confirm();
    assert.deepEqual(h.approvals.map(call=>call.provider),['threads']);
    assert.equal(h.reads.length,1);
    assert.equal(h.pins.length,0);
  }
});

test('a failed next page invalidates the previously checked board and only blocks Pinterest',async t=>{
  const h=setup(t,{boards:key=>{
    if(key)throw Error('Konto geändert.');
    return page([art],'next');
  }});
  await h.start();
  await h.selectBoard(art.id);
  assert.equal(h.pin.selected,true);
  await h.moreBoards();
  assert.equal(h.pin.selected,false);
  assert.equal(h.pin.state,'blocked');
  assert.ok(h.pin.message||h.picker?.error);
  h.choose('pinterest',true);
  await h.confirm();
  assert.equal(h.reads.length,2);
  assert.equal(h.pins.length,1);
  assert.deepEqual(h.approvals.map(call=>call.provider),['threads']);
});

test('a different account on a later page invalidates the list and the old proof',async t=>{
  const h=setup(t,{boards:key=>key?{...page([photo]),targetLabel:'@other'}:page([art],'next')});
  await h.start();
  await h.selectBoard(art.id);
  await h.moreBoards();
  assert.deepEqual(h.picker.boards,[]);
  assert.equal(h.pin.state,'blocked');
  await h.selectBoard(art.id);
  await h.selectBoard(photo.id);
  await h.confirm();
  assert.equal(h.pins.length,1);
  assert.deepEqual(h.approvals.map(call=>call.provider),['threads']);
});

test('a refused, changed or expired replacement cannot reuse the preceding board or silently retry',async t=>{
  for(const change of [{targetLabel:'@other'},{board:art},{board:{...photo,name:'Umbenannt'}},
    {issue:'Zeitdienst pausiert.'},{expiresAtMs:start},null]){
    const h=setup(t,{check:proof=>{
      if(proof.board.id===art.id)return proof;
      if(!change)throw Error('Pinnwand nicht mehr verfügbar.');
      return {...proof,...change};
    }});
    await h.start();
    await h.selectBoard(art.id);
    assert.equal(h.pin.selected,true);
    await h.selectBoard(photo.id);
    assert.equal(h.pin.state,'blocked');
    assert.equal(h.pin.selected,false);
    assert.ok(h.pin.message);
    h.choose('pinterest',true);
    h.recheck();
    await h.confirm();
    assert.equal(h.pins.length,2);
    assert.deepEqual(h.approvals.map(call=>call.provider),['threads']);
  }
});

for(const late of ['success','failure'])test('a late '+late+' for the previous board cannot replace the new choice',async t=>{
  const slow=Promise.withResolvers();
  const h=setup(t,{check:async proof=>{
    if(proof.board.id===art.id)await slow.promise;
    return proof;
  }});
  await h.start();
  const old=h.selectBoard(art.id);
  await flush();
  assert.equal(h.pin.state,'loading');
  await h.confirm();
  assert.deepEqual(h.approvals,[]);
  await h.selectBoard(photo.id);
  assert.equal(h.pins[0].signal.aborted,true);
  assert.equal(h.picker.boardId,photo.id);
  assert.equal(h.pin.state,'ready');
  if(late==='success')slow.resolve();
  else slow.reject(Error('Alte Prüfung fehlgeschlagen.'));
  await old;
  assert.equal(h.picker.boardId,photo.id);
  assert.equal(h.pin.selected,true);
  h.choose('threads',false);
  await h.confirm();
  assert.equal(h.approvals.length,1);
  assert.equal(h.approvals[0].proof,h.pins[1].proof);
});

test('changing a ready board removes the old approval, and clearing a pending choice keeps Pinterest out',async t=>{
  const slow=Promise.withResolvers();
  const h=setup(t,{check:async proof=>{
    if(proof.board.id===photo.id)await slow.promise;
    return proof;
  }});
  await h.start();
  await h.selectBoard(art.id);
  assert.equal(h.pin.selected,true);
  const pending=h.selectBoard(photo.id);
  await flush();
  assert.equal(h.pin.selected,false);
  await h.confirm();
  assert.deepEqual(h.approvals,[]);
  await h.selectBoard('');
  assert.equal(h.pins[1].signal.aborted,true);
  slow.resolve();
  await pending;
  assert.equal(h.pin.state,'choose');
  assert.equal(h.pin.selected,false);
  h.choose('pinterest',true);
  await h.confirm();
  assert.deepEqual(h.approvals.map(call=>call.provider),['threads']);
});

test('returning to the same board after a switch uses the last proof even when the first response arrives last',async t=>{
  const slow=Promise.withResolvers();
  let first=true;
  const h=setup(t,{check:async proof=>{
    if(first){first=false;await slow.promise;}
    return proof;
  }});
  await h.start();
  const pending=h.selectBoard(art.id);
  await flush();
  await h.selectBoard(photo.id);
  await h.selectBoard(art.id);
  slow.resolve();
  await pending;
  assert.deepEqual(h.pins.map(call=>call.board.id),[art.id,photo.id,art.id]);
  assert.equal(h.pin.boardName,art.name);
  h.choose('threads',false);
  await h.confirm();
  assert.equal(h.approvals[0].proof,h.pins[2].proof);
});

test('a planner change during the board check aborts that preview and invalidates every selected channel',async t=>{
  const slow=Promise.withResolvers();
  const h=setup(t,{check:async proof=>{await slow.promise;return proof;}});
  await h.start();
  const pending=h.selectBoard(art.id);
  await flush();
  h.current=false;
  await h.confirm();
  assert.equal(h.pins[0].signal.aborted,true);
  slow.resolve();
  await pending;
  assert.ok(h.view.rows.every(row=>row.state==='blocked'&&!row.selected));
  await h.confirm();
  assert.deepEqual(h.approvals,[]);
});

test('closing during page or preview retrieval cancels it and ignores late replies',async t=>{
  for(const waiting of ['first','next','preview']){
    const slow=Promise.withResolvers();
    const h=setup(t,{
      boards:key=>waiting==='first'||key?slow.promise:page([art],'next'),
      check:async proof=>{await slow.promise;return proof;}
    });
    if(waiting!=='first')await h.start();
    const pending=waiting==='first'?h.start():waiting==='next'?h.moreBoards():h.selectBoard(art.id);
    await flush();
    const call=waiting==='preview'?h.pins.at(-1):h.reads.at(-1);
    assert.equal(h.close(),true);
    assert.equal(call.signal.aborted,true);
    const count=h.updates.length;
    slow.resolve(page([photo]));
    await pending;
    await h.selectBoard(photo.id);
    await h.confirm();
    assert.equal(h.updates.length,count);
    assert.equal(h.pins.length,waiting==='preview'?1:0);
    assert.deepEqual(h.approvals,[]);
  }
});

test('an interrupted approval holds its receipt and never accepts a board switch or a second write',async t=>{
  const slow=Promise.withResolvers();
  const h=setup(t,{submit:()=>slow.promise});
  await h.start();
  await h.selectBoard(art.id);
  h.choose('threads',false);
  const pending=h.confirm();
  assert.equal(h.close(),false);
  await h.selectBoard(photo.id);
  await h.confirm();
  slow.reject(Error('Antwort fehlt.'));
  await pending;
  await h.confirm();
  await h.start();
  assert.equal(h.approvals.length,1);
  assert.equal(h.pins.length,1);
  assert.equal(h.reads.length,1);
  assert.equal(h.pin.state,'unconfirmed');
  assert.equal(h.pin.href,'/pinterest-publish.html#receipt='+h.pins[0].proof.id);
});
