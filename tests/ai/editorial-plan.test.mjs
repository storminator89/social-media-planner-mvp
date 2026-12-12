import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planDates,planDrafts,proposalTime,channelBatches} from '../../public/ai-plan.js';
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

test('AI channel copies only fill missing variants of selected drafts in groups of five',()=>{
  const items=rows.map((r,i)=>({...r,selected:true,variantTexts:i===1?{linkedin:'Handgeschrieben'}:{}}));
  const jobs=channelBatches(items,['linkedin','x']);
  assert.deepEqual(jobs.map(j=>[j.id,j.batch.length]),[['linkedin',5],['x',5],['x',1]]);
  assert.ok(!jobs[0].batch.includes(items[1]));
  items[2].selected=false;
  assert.ok(channelBatches(items,['x']).every(j=>!j.batch.includes(items[2])));
  const [draft]=planDrafts([items[1]],['linkedin','x'],zone,[],now);
  assert.deepEqual(draft.variantTexts,{linkedin:'Handgeschrieben'});
  assert.equal(draft.status,'draft');
  assert.throws(()=>planDrafts([{...items[1],variantTexts:{x:'a'.repeat(281)}}],['x'],zone,[],now),/280/);
  const input={kind:'adapt',count:1,prompt:'Anpassen',channels:['linkedin']};
  assert.ok(normalizeAIInput(input));
  assert.equal(normalizeAIInput({...input,channels:['x','linkedin']}),null);
  assert.equal(parseAIResult('{"posts":[]}',input),null);
});

test('plan cannot silently omit a requested image or attach one with no alt text',()=>{
  const make=extras=>planDrafts([{...rows[1],wantsImage:true,...extras}],['facebook'],zone,[],now);
  assert.throws(()=>make({}),/Bild erstellen/);
  assert.throws(()=>make({media:{id:'pic'},alt:'  '}),/Alternativtext/);
});
