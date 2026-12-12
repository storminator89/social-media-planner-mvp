import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planDates,planDrafts,proposalTime} from '../../public/ai-plan.js';
import {normalizeAIInput,parseAIResult} from '../../modules/ai/contracts.mjs';

const zone='Europe/Berlin',now=new Date('2026-12-12T13:00Z');
const rows=planDates('2026-12-13',2,[1,3,5],'10:00').map((local,i)=>({local,text:'Beitrag '+i,title:'Idee '+i,selected:i!==0}));
test('weekly editorial draft suggestions stay outside scheduled delivery',()=>{
  assert.equal(rows.length,6);
  const drafts=planDrafts(rows,['linkedin','facebook'],zone,[],now);
  assert.equal(drafts.length,5);
  assert.equal(proposalTime(drafts[0],zone).local,'2026-12-16T10:00');
  for(const p of drafts){
    assert.equal(p.status,'draft');
    assert.equal(p.scheduledAt,null);assert.equal(p.scheduledInstant,null);assert.equal(p.scheduleBinding,null);
    assert.equal(proposalTime({...p,status:'scheduled'},zone),null);
  }
  assert.throws(()=>planDrafts(rows,['linkedin'],zone,drafts,now),/belegt/);
  assert.equal(planDrafts(rows,['x'],zone,drafts,now).length,5);
});
test('editorial review detects conflicts, time changes and copy length',()=>{
  const make=items=>planDrafts(items,['x'],zone,[],now);
  assert.throws(()=>make([{...rows[1],local:'2027-03-28T02:30'}]));
  assert.throws(()=>make([{...rows[1],local:'2026-12-12T10:30'}]),/zukünftigen/);
  assert.throws(()=>make([rows[1],rows[1]]),/belegt/);
  assert.throws(()=>make([{...rows[1],text:'x'.repeat(281)}]),/280/);
});
test('AI may provide copy only for the exact requested number of posts',()=>{
  const body={kind:'plan',channels:['linkedin'],count:2,prompt:'Redaktionsplan'};
  const input=normalizeAIInput(body);
  assert.ok(input);
  assert.equal(normalizeAIInput({...body,count:6}),null);
  const posts=rows.slice(0,2).map(({title,text})=>({title,text}));
  const read=items=>parseAIResult(JSON.stringify({posts:items}),input);
  assert.deepEqual(read(posts),{posts});
  assert.equal(read([posts[0]]),null);
  assert.equal(read([posts[0],posts[0]]),null);
  assert.equal(read([posts[0],{...posts[1],status:'scheduled'}]),null);
});
